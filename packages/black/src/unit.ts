// Black level unit (levels/level_NN/unit_NN.bin): a u32 0x18 and 16 section offsets.
//   [6]  world chunk list: 0x30 records — bounding sphere, chunk offset, part count, …, 64-bit id;
//   [7]  model dictionary (64-bit id → model);   [8] texture dictionary (64-bit id → texture);
//   [10] placements: 0x50 records — matrix rows right / up / at / position (vec4), model id, instance id.
// Dictionaries: 64-bit type hash, u32 count, u32 header size, then (u64 id, u32 offset from the dictionary, u32) entries.
import { GsMemory, readTexture, PSMT4, PSMT8 } from './gs';
import { decodeBatch, packetBatches, stripTriangles, type StripVertices } from './vif';

export interface BlackTexture { name: string; width: number; height: number; rgba: Uint8Array; psm: number; off: number }

const u32 = (dv: DataView, o: number): number => dv.getUint32(o, true);
const cstr = (d: Uint8Array, o: number, max = 64): string => {
  let s = '';
  for (let i = 0; i < max && o + i < d.length && d[o + i]; i++) s += String.fromCharCode(d[o + i]!);
  return s;
};

export interface UnitHeader { sections: number[] }

export function isUnit(d: Uint8Array): boolean {
  if (d.length < 0x48) return false;
  const dv = new DataView(d.buffer, d.byteOffset, d.byteLength);
  if (u32(dv, 0) !== 0x18) return false;
  const s = Array.from({ length: 16 }, (_, i) => u32(dv, 4 + i * 4));
  return s.every((x) => x === 0 || (x >= 0x48 && x < d.length)) && s[6]! > 0 && s[7]! > 0 && s[8]! > 0;
}

export function readHeader(d: Uint8Array): UnitHeader {
  const dv = new DataView(d.buffer, d.byteOffset, d.byteLength);
  return { sections: Array.from({ length: 16 }, (_, i) => u32(dv, 4 + i * 4)) };
}

/** Dictionary entries: id (as a hex string: 64-bit) → absolute offset. */
export function readDict(d: Uint8Array, at: number): Array<{ id: string; off: number }> {
  const dv = new DataView(d.buffer, d.byteOffset, d.byteLength), n = u32(dv, at + 8), hs = u32(dv, at + 12), out: Array<{ id: string; off: number }> = [];
  if (n > 100000 || hs > 0x1000) return out;
  for (let i = 0; i < n; i++) {
    const e = at + hs + i * 16;
    if (e + 16 > d.length) break;
    out.push({ id: idAt(dv, e), off: at + u32(dv, e + 8) });
  }
  return out;
}

export const idAt = (dv: DataView, o: number): string => u32(dv, o + 4).toString(16).padStart(8, '0') + u32(dv, o).toString(16).padStart(8, '0');

/**
 * Texture: header with TEX0 at +0x3c and the name at +0xa8; from +0x100 a DMA list (cnt — data inline, ref — at an
 * offset from the texture start) of GIF packets: BITBLTBUF/TRXPOS/TRXREG + IMAGE for the levels and the CLUT. TEX0
 * holds relative block numbers; the CLUT is the upload to another block.
 */
export function readBlackTexture(d: Uint8Array, r: number): BlackTexture {
  const dv = new DataView(d.buffer, d.byteOffset, d.byteLength);
  const name = cstr(d, r + 0xa8), lo = u32(dv, r + 0x3c), hi = u32(dv, r + 0x40);
  const tbp = lo & 0x3fff, tbw = (lo >>> 14) & 0x3f, psm = (lo >>> 20) & 0x3f, tw = (lo >>> 26) & 15, th = ((lo >>> 30) | (hi << 2)) & 15;
  const w = 1 << tw, h = 1 << th;
  if (tw > 11 || th > 11) throw new Error(`${name}: размер ${w}×${h}`);
  let o = r + 0x100;
  for (; o < r + 0x400; o += 16) {
    const id = (u32(dv, o) >>> 28) & 7, vif = u32(dv, o + 12) >>> 24;
    if ((id === 1 || id === 3) && (vif & 0x7f) === 0x50) break;
  }
  if (o >= r + 0x400) throw new Error(`${name}: нет списка передачи`);
  const gs = new GsMemory();
  for (let k = 0; k < 64 && o + 16 <= d.length; k++) {
    const tag = u32(dv, o), qwc = tag & 0xffff, id = (tag >>> 28) & 7, addr = u32(dv, o + 4) & 0x7fffffff;
    if (!qwc || (id !== 1 && id !== 3)) break;
    if (id === 1) { gs.runGif(d, o + 16, Math.min(d.length, o + 16 + qwc * 16)); o += 16 + qwc * 16; }
    else { gs.runGif(d, r + addr, Math.min(d.length, r + addr + qwc * 16)); o += 16; }
  }
  // CLUT: the last upload (to its own block or a free corner of the image buffer)
  const pal = psm === PSMT4 || psm === PSMT8 ? gs.uploads.filter((u) => u.dpsm === 0 || u.dpsm === 2 || u.dpsm === 10).pop() : undefined;
  const rgba = readTexture(gs, { tbp, tbw, psm, w, h, cbp: pal?.dbp ?? 0, cpsm: pal?.dpsm ?? 0, cx: pal?.dx ?? 0, cy: pal?.dy ?? 0, cbw: pal?.dbw ?? 1 });
  return { name, width: w, height: h, rgba, psm, off: r };
}

// ---------- models ----------

export interface ModelGroup {
  lod: number; alpha: number; flags: number;
  /** Material numbers (0-based): the diffuse texture and, for lightmapped props, the shadow bake. */
  material: number; lightmap: number;
  /** Node whose matrix places the group (-1: none). */
  node: number;
  parts: number[][]; // DMA packets per part
}
export interface BlackModel { id: string; name: string; materials: string[]; groups: ModelGroup[]; sphere: number[]; /** Node matrices in model space (12: right, up, at, position). */ nodes: number[][] }

/** Row-vector matrices (right, up, at, position): a · b. */
export function mulRows(a: number[], b: number[]): number[] {
  const o: number[] = [];
  for (let r = 0; r < 4; r++) for (let k = 0; k < 3; k++) o.push(a[r * 3]! * b[k]! + a[r * 3 + 1]! * b[3 + k]! + a[r * 3 + 2]! * b[6 + k]! + (r === 3 ? b[9 + k]! : 0));
  return o;
}

/**
 * Model (type …b8d40a8295): bounding sphere, then the object: header size at +0xc, a group count at +0x14, material
 * entries at +0x28 (flags, then one material number — two for lightmapped props: bake, diffuse; 1-based), material
 * names at +0x3c/+0x40, nodes (+0x44 matrices, +0x48 parents, +0x4c count; offsets from the record). Before the
 * groups, a (node, 8·(n+1), offset) u16 triple per group; groups of 0x30 at +[+0xc] − 0x10: offset to the parts, part
 * count, LOD level, alpha flag. A part: max, min, offsets (from the part) of its DMA packets.
 */
export function readModel(d: Uint8Array, r: number, id: string): BlackModel {
  const dv = new DataView(d.buffer, d.byteOffset, d.byteLength), o = r + 16;
  const sphere = [0, 4, 8, 12].map((k) => dv.getFloat32(r + k, true));
  const ngroups = u32(dv, o + 0x14), matTab = r + u32(dv, o + 0x28), matEnd = matTab + u32(dv, o + 0x2c);
  const namesAt = r + u32(dv, o + 0x3c), nNames = u32(dv, o + 0x40);
  const nNodes = u32(dv, o + 0x4c), mAt = r + u32(dv, o + 0x44), parAt = r + u32(dv, o + 0x48);
  if (ngroups > 256 || nNames > 256 || nNodes > 256) throw new Error('модель: неверный заголовок');
  const materials = Array.from({ length: nNames }, (_, k) => cstr(d, r + u32(dv, namesAt + k * 4)));
  // nodes: local matrices composed up the parent chain
  const local: number[][] = [], nodes: number[][] = [];
  for (let n = 0; n < nNodes; n++) {
    const m: number[] = [];
    for (let row = 0; row < 4; row++) for (let k = 0; k < 3; k++) m.push(dv.getFloat32(mAt + n * 64 + row * 16 + k * 4, true));
    local.push(m);
  }
  for (let n = 0; n < nNodes; n++) {
    let m = local[n]!, p = dv.getInt32(parAt + n * 4, true), guard = 0;
    while (p >= 0 && p < nNodes && guard++ < 64) { m = mulRows(m, local[p]!); p = dv.getInt32(parAt + p * 4, true); }
    nodes.push(m);
  }
  const gb = o + u32(dv, o + 0xc) - 0x10;
  // node per group: u16 triples (node, 8·(n+1), offset) just before the groups
  const nodeOf: number[] = new Array(ngroups).fill(-1);
  for (let st = gb - ngroups * 6 - 16; st <= gb - ngroups * 6; st += 2) {
    let ok = ngroups > 0;
    for (let k = 0; k < ngroups && ok; k++) ok = dv.getUint16(st + k * 6 + 2, true) === 8 * (k + 1);
    if (ok) { for (let k = 0; k < ngroups; k++) { const n = dv.getUint16(st + k * 6, true); nodeOf[k] = n < nNodes ? n : -1; } break; }
  }
  const groups: ModelGroup[] = [];
  let mo = matTab;
  for (let g = 0; g < ngroups; g++) {
    const b = gb + g * 0x30, rel = u32(dv, b), cnt = u32(dv, b + 4), parts: number[][] = [];
    for (let e = 0; e < Math.min(cnt, 256); e++) {
      const eo = b + rel + e * 0x30;
      if (eo + 0x30 > d.length) break;
      const offs: number[] = [];
      for (let k = 0; k < 4; k++) { const x = u32(dv, eo + 0x20 + k * 4); if (x) offs.push(eo + x); }
      parts.push(offs);
    }
    let flags = 0, material = 0, lightmap = -1;
    if (mo + 8 <= matEnd) {
      flags = u32(dv, mo);
      if (flags & 1 && mo + 12 <= matEnd) { lightmap = u32(dv, mo + 4) - 1; material = u32(dv, mo + 8) - 1; mo += 12; }
      else { material = u32(dv, mo + 4) - 1; mo += 8; }
    }
    groups.push({ lod: d[b + 8]!, alpha: d[b + 9]!, flags, material, lightmap, node: nodeOf[g]!, parts });
  }
  return { id, name: materials.find((m) => m) ?? id, materials, groups, sphere, nodes };
}

// ---------- world ----------

export interface WorldPart { min: number[]; max: number[]; packets: number[] }
export interface WorldRecord { flags: number; textures: number[] /* texture offsets: [lightmap, diffuse] or [diffuse] */; parts: WorldPart[] }
export interface WorldChunk { id: string; sphere: number[]; records: WorldRecord[] }

function validRecord(d: Uint8Array, dv: DataView, r: number): boolean {
  if (r < 0 || r + 0x40 > d.length) return false;
  const a = u32(dv, r), b = u32(dv, r + 4), rel = u32(dv, r + 16), n = u32(dv, r + 20);
  if (b <= a || b - a > 0x100 || (b - a) & 15 || u32(dv, r + 8) || u32(dv, r + 12) || !n || n > 255 || !rel || rel > 0x400000) return false;
  const e0 = r + 16 + rel;
  if (e0 + n * 0x30 > d.length) return false;
  for (let e = 0; e < n; e++) {
    let any = false;
    for (let k = 0; k < 4; k++) {
      const x = u32(dv, e0 + e * 0x30 + 0x20 + k * 4);
      if (!x) continue;
      const t = e0 + e * 0x30 + x;
      if (t + 4 > d.length || u32(dv, t) >>> 16 !== 0x6000) return false;
      any = true;
    }
    if (!any) return false;
  }
  return true;
}

/**
 * World chunks: from the chunk offset, the first run of 0x40 records (two run-time pointers, offset to the parts, part count);
 * 16 bytes before a record's parts: flags and texture pointers relative to that line (lightmap, diffuse).
 */
export function readWorld(d: Uint8Array, h: UnitHeader, textureAt: Set<number>): WorldChunk[] {
  const dv = new DataView(d.buffer, d.byteOffset, d.byteLength), s = h.sections, at = s[6]!;
  if (!at) return [];
  const end = Math.min(...s.filter((x) => x > at), d.length), out: WorldChunk[] = [];
  for (let c = at; c + 0x30 <= end; c += 0x30) {
    const sphere = [0, 4, 8, 12].map((k) => dv.getFloat32(c + k, true)), off = u32(dv, c + 16), cnt = u32(dv, c + 20);
    if (!off || off >= d.length || !cnt || cnt > 1000) continue;
    let base = off;
    while (base < off + 0x100000 && !validRecord(d, dv, base)) base += 16;
    if (base >= off + 0x100000) continue;
    const records: WorldRecord[] = [];
    for (let k = 0; k < cnt; k++) {
      const r = base + k * 0x40;
      if (!validRecord(d, dv, r)) break;
      const e0 = r + 16 + u32(dv, r + 16), n = u32(dv, r + 20), line = e0 - 16;
      const textures: number[] = [];
      for (let q = 1; q < 4; q++) { const p = dv.getInt32(line + q * 4, true); if (p && textureAt.has(line + p)) textures.push(line + p); }
      const parts: WorldPart[] = [];
      for (let e = 0; e < n; e++) {
        const eo = e0 + e * 0x30, packets: number[] = [];
        for (let q = 0; q < 4; q++) { const x = u32(dv, eo + 0x20 + q * 4); if (x) packets.push(eo + x); }
        parts.push({ max: [0, 4, 8].map((q) => dv.getFloat32(eo + q, true)), min: [0, 4, 8].map((q) => dv.getFloat32(eo + 16 + q, true)), packets });
      }
      records.push({ flags: u32(dv, line), textures, parts });
    }
    out.push({ id: idAt(dv, c + 32), sphere, records });
  }
  return out;
}

/**
 * World positions are 16-bit ÷128 relative to a 128 m cell chosen per batch (the batch itself does not say which):
 * the cell is the multiple of 128 that puts the batch inside its part's bounding box.
 */
export function placeFixed(v: StripVertices, part: WorldPart): void {
  if (!v.fixed) return;
  for (let ax = 0; ax < 3; ax++) {
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < v.count; i++) { const x = v.pos[i * 3 + ax]!; lo = Math.min(lo, x); hi = Math.max(hi, x); }
    let best = 0, bestErr = Infinity;
    for (let k = -8; k <= 8; k++) {
      const err = Math.max(0, part.min[ax]! - (lo + k * 128)) + Math.max(0, hi + k * 128 - part.max[ax]!);
      if (err < bestErr - 1e-3) { bestErr = err; best = k; }
    }
    if (best) for (let i = 0; i < v.count; i++) v.pos[i * 3 + ax] += best * 128;
  }
}

// ---------- placements ----------

export interface Placement { model: string; m: number[] /* 12: right, up, at, position */ }

export function readPlacements(d: Uint8Array, h: UnitHeader): Placement[] {
  const dv = new DataView(d.buffer, d.byteOffset, d.byteLength), at = h.sections[10]!;
  if (!at) return [];
  const end = Math.min(...h.sections.filter((x) => x > at), d.length), out: Placement[] = [];
  for (let o = at; o + 0x50 <= end; o += 0x50) {
    const m: number[] = [];
    for (let r = 0; r < 4; r++) for (let k = 0; k < 3; k++) m.push(dv.getFloat32(o + r * 16 + k * 4, true));
    if (m.some((x) => !Number.isFinite(x) || Math.abs(x) > 1e6)) continue;
    out.push({ model: idAt(dv, o + 0x40), m });
  }
  return out;
}

export { decodeBatch, packetBatches, stripTriangles };
