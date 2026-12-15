// Early OGF (format versions 2 and 3: the 2001 demos and the builds of 2002 – summer 2004, before build 1893), as
// Fmesh.h / FVisual.cpp / FHierrarhyVisual.cpp / SkeletonX.cpp / BodyInstance.cpp of the X-Ray 1.0 sources describe it:
//   1 HEADER: u8 version, u8 type, u16 flags; 2 TEXTURE: name\0, shader\0; 3 TEXTURE_L (level-only links);
//   5 CHIELDS: u32 n, file names of the children (next to the model: "barby#0.ogf"); 6 BBOX; 7 VERTICES: u32 FVF, u32 n,
//   vertices (an FVF layout, or 0x12071980 — vertBoned1W: P, N, u, v, u32 bone; 2·0x12071980 — vertBoned2W:
//   u16 bone ×2, P1, N1, P2, N2, f32 w, u, v); 8 INDICES: u32 n, u16 ×n; 9 P_MAP (progressive); 11 BSPHERE;
//   13 BONE_NAMES: u32 n × (name\0, parent\0, Fobb); 14 MOTIONS: sub-chunk 0 = u32 n, sub-chunk i = name\0, u32 frames,
//   then for every bone `frames` × (i16 quaternion ×4 / 32767, f32 ×3 translation); 17 CHILDREN: embedded children.
// A skeleton has no bind pose in the file: its part vertices lie in their bone's space, so the model is put together in
// the first frame of its first animation, which then serves as the bind pose.
import type { XrayMotion, XrayTrack } from './motion';
import { parseMotionsChunk, type OgfBone, type OgfMesh, type XraySMParams } from './ogf';
import { XraySkeleton } from './skeleton';

const BONED1 = 0x12071980, BONED2 = (2 * 0x12071980) >>> 0;
const OLD_TYPES: Record<number, Record<number, string>> = {
  2: { 0: 'NORMAL', 1: 'HIERRARHY', 2: 'PROGRESSIVE', 4: 'SKELETON (?)', 7: 'SKELETON_PART (?)', 8: 'CACHED (?)', 9: 'PARTICLE_SYSTEM (?)' },
  3: { 0: 'NORMAL', 1: 'HIERRARHY', 2: 'PROGRESSIVE', 3: 'SKELETON_PART', 4: 'SKELETON', 5: 'SPRITE', 6: 'DETAIL_PATCH', 7: 'SKELETON_PART_STRIPPED', 8: 'CACHED', 9: 'PARTICLE_SYSTEM', 10: 'PROGRESSIVE_STRIPS', 11: 'LOD', 12: 'TREE', 13: 'PARTICLE_EFFECT', 14: 'PARTICLE_GROUP', 15: 'SKELETON_RIGID' },
};

interface Chunk { id: number; offset: number; size: number }
function chunks(dv: DataView, start: number, end: number): Chunk[] {
  const out: Chunk[] = [];
  for (let p = start; p + 8 <= end;) {
    const id = dv.getUint32(p, true) & 0x7fffffff, size = dv.getUint32(p + 4, true);
    if (p + 8 + size > end) break;
    out.push({ id, offset: p + 8, size });
    p += 8 + size;
  }
  return out;
}
const strz = (u8: Uint8Array, p: number, end: number): [string, number] => { let s = ''; while (p < end && u8[p]) s += String.fromCharCode(u8[p++]!); return [s, p + 1]; };

/** A Direct3D FVF code → byte offsets of the position, the normal and the first UV set; null for an unknown layout. */
export function fvfLayout(fvf: number): { stride: number; pos: number; nor: number; uv: number; blend: number } | null {
  const posType = fvf & 0x0e;
  const posSize: Record<number, number> = { 0x2: 12, 0x4: 16, 0x6: 16, 0x8: 20, 0xa: 24, 0xc: 28, 0xe: 32 };
  if (!(posType in posSize)) return null;
  let o = posSize[posType]!;
  const blend = posType >= 0x6 ? (posType - 0x4) / 2 : 0; // number of beta values after XYZ
  const nor = fvf & 0x10 ? o : -1; if (nor >= 0) o += 12;
  if (fvf & 0x20) o += 4; // point size
  if (fvf & 0x40) o += 4; // diffuse
  if (fvf & 0x80) o += 4; // specular
  const tc = (fvf >> 8) & 0xf, uv = tc ? o : -1;
  for (let i = 0; i < tc; i++) { const f = (fvf >> (16 + i * 2)) & 3; o += [8, 12, 16, 4][f]!; }
  return { stride: o, pos: 0, nor, uv, blend };
}

export interface OldOgf {
  version: number; type: string; meshes: OgfMesh[]; bones: OgfBone[]; motions: XrayMotion[];
  /** Bone matrices of the bind pose (row vectors, local to the parent), when the model is a skeleton. */
  bindLocal: Float32Array[] | null; children: string[]; missing: string[];
  /** Where the bind pose came from: IK data of the bones (2003–2004) or a frame of an animation. */
  bindFrom?: 'ik' | 'motion';
}

function geometry(u8: Uint8Array, dv: DataView, top: Chunk[], name: string): OgfMesh | null {
  const find = (id: number) => top.find((c) => c.id === id);
  const vc = find(7), ic = find(8);
  if (!vc || !ic) return null;
  const fvf = dv.getUint32(vc.offset, true), n = dv.getUint32(vc.offset + 4, true), base = vc.offset + 8;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), bone = new Float32Array(n * 4), weight = new Float32Array(n * 4);
  const f = (o: number) => dv.getFloat32(o, true);
  let skinned = false, stride: number;
  if (fvf === BONED1 || fvf === BONED2) {
    skinned = true;
    stride = fvf === BONED1 ? 36 : 64;
    if (n * stride > vc.size - 8) return null;
    for (let i = 0; i < n; i++) {
      const o = base + i * stride;
      if (fvf === BONED1) {
        for (let k = 0; k < 3; k++) { pos[i * 3 + k] = f(o + 4 * k); nor[i * 3 + k] = f(o + 12 + 4 * k); }
        uv[i * 2] = f(o + 24); uv[i * 2 + 1] = f(o + 28);
        bone[i * 4] = dv.getUint32(o + 32, true); weight[i * 4] = 1;
      } else {
        // two bones: positions in each bone's space; until the skeleton is known, the first one is kept (resolved in assemble)
        for (let k = 0; k < 3; k++) { pos[i * 3 + k] = f(o + 4 + 4 * k); nor[i * 3 + k] = f(o + 16 + 4 * k); }
        uv[i * 2] = f(o + 56); uv[i * 2 + 1] = f(o + 60);
        const w = f(o + 52);
        bone[i * 4] = dv.getUint16(o, true); bone[i * 4 + 1] = dv.getUint16(o + 2, true); weight[i * 4] = 1 - w; weight[i * 4 + 1] = w;
      }
    }
  } else {
    const L = fvfLayout(fvf);
    if (!L || n * L.stride > vc.size - 8) return null;
    stride = L.stride;
    for (let i = 0; i < n; i++) {
      const o = base + i * L.stride;
      for (let k = 0; k < 3; k++) pos[i * 3 + k] = f(o + 4 * k);
      if (L.nor >= 0) for (let k = 0; k < 3; k++) nor[i * 3 + k] = f(o + L.nor + 4 * k);
      if (L.uv >= 0) { uv[i * 2] = f(o + L.uv); uv[i * 2 + 1] = f(o + L.uv + 4); }
      weight[i * 4] = 1;
    }
  }
  const cnt = dv.getUint32(ic.offset, true), indices = new Uint16Array(Math.min(cnt, (ic.size - 4) >> 1));
  for (let i = 0; i < indices.length; i++) indices[i] = dv.getUint16(ic.offset + 4 + i * 2, true);
  let texture = '', shader = '';
  const tc = find(2);
  if (tc) { let p: number; [texture, p] = strz(u8, tc.offset, tc.offset + tc.size); [shader] = strz(u8, p, tc.offset + tc.size); }
  // 2001 demos: "STD:goldeggs", "REFL:health.bmp" — a shader prefix and a file extension (textures are maps/*.tga)
  const pre = /^([A-Z]+):(.*)$/.exec(texture);
  if (pre) { if (!shader || shader === 'default') shader = pre[1]!; texture = pre[2]!; }
  texture = texture.replace(/\.(bmp|tga|dds)$/i, '');
  return { texture, shader, vertexCount: n, pos, nor, uv, bone, weight, indices, skinned, stride, name };
}

function boneNames(u8: Uint8Array, c: Chunk): OgfBone[] {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), end = c.offset + c.size, list: Array<[string, string]> = [];
  const n = dv.getUint32(c.offset, true);
  let p = c.offset + 4;
  for (let i = 0; i < n && p < end; i++) { let a: string, b: string; [a, p] = strz(u8, p, end); [b, p] = strz(u8, p, end); p += 60; list.push([a, b]); }
  const idx = new Map(list.map(([a], i) => [a.toLowerCase(), i]));
  return list.map(([a, b]) => ({ name: a, parent: b ? idx.get(b.toLowerCase()) ?? -1 : -1, rot: [0, 0, 0], pos: [0, 0, 0] }));
}

function motionsOf(dv: DataView, u8: Uint8Array, c: Chunk, nBones: number): XrayMotion[] {
  const sub = chunks(dv, c.offset, c.offset + c.size), out: XrayMotion[] = [];
  const head = sub.find((s) => s.id === 0), count = head && head.size >= 4 ? dv.getUint32(head.offset, true) : sub.length - 1;
  for (let m = 1; m <= count; m++) {
    const s = sub.find((x) => x.id === m);
    if (!s) continue;
    const end = s.offset + s.size;
    let [name, p] = strz(u8, s.offset, end);
    const frames = dv.getUint32(p, true);
    p += 4;
    if (!frames || p + nBones * frames * 20 > end) continue;
    const tracks: XrayTrack[] = [];
    for (let b = 0; b < nBones; b++) {
      const rot = new Int16Array(frames * 4), trans = new Float32Array(frames * 3);
      for (let k = 0; k < frames; k++, p += 20) {
        for (let q = 0; q < 4; q++) rot[k * 4 + q] = dv.getInt16(p + q * 2, true);
        for (let q = 0; q < 3; q++) trans[k * 3 + q] = dv.getFloat32(p + 8 + q * 4, true);
      }
      tracks.push({ rot, trans });
    }
    out.push({ kind: 'xray', name, frames, duration: frames / 30, tracks } as XrayMotion);
  }
  return out;
}

/** Bone local matrix (row vectors) from a quantized quaternion and a translation, as Fmatrix::mk_xform does. */
function keyMatrix(r: Int16Array, t: Float32Array, k: number): Float32Array {
  let x = r[k * 4]! / 32767, y = r[k * 4 + 1]! / 32767, z = r[k * 4 + 2]! / 32767, w = r[k * 4 + 3]! / 32767;
  const l = Math.hypot(x, y, z, w) || 1; x /= l; y /= l; z /= l; w /= l;
  const o = new Float32Array(16);
  o[0] = 1 - 2 * (y * y + z * z); o[1] = 2 * (x * y - w * z); o[2] = 2 * (x * z + w * y);
  o[4] = 2 * (x * y + w * z); o[5] = 1 - 2 * (x * x + z * z); o[6] = 2 * (y * z - w * x);
  o[8] = 2 * (x * z - w * y); o[9] = 2 * (y * z + w * x); o[10] = 1 - 2 * (x * x + y * y);
  o[12] = t[k * 3]!; o[13] = t[k * 3 + 1]!; o[14] = t[k * 3 + 2]!; o[15] = 1;
  return o;
}
const mulRow = (a: Float32Array, b: Float32Array) => {
  const o = new Float32Array(16);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) o[r * 4 + c] = a[r * 4]! * b[c]! + a[r * 4 + 1]! * b[4 + c]! + a[r * 4 + 2]! * b[8 + c]! + a[r * 4 + 3]! * b[12 + c]!;
  return o;
};

/** Read an early OGF; `child` reads a neighbouring file named by the model (CHIELDS). */
/** 2001 demo meshes written straight from the 3ds Max exporter (chunks 100–105): 101 vertices (P, uv, u32),
 *  102 normals (N, u32), 103 bones (one ROOT for rigid models), 104 materials (u32 colour, f32 ×3, "Material #N:texture"),
 *  105 faces (u16 vertex ×3, u16 normal ×3, u16 material). Normals are per face corner, so corners become vertices. */
function exportedMesh(u8: Uint8Array, dv: DataView, top: Chunk[]): OgfMesh | null {
  const find = (id: number) => top.find((c) => c.id === id);
  const vc = find(101), nc = find(102), fc = find(105), mc = find(104);
  if (!vc || !fc) return null;
  const nv = dv.getUint32(vc.offset, true), nn = nc ? dv.getUint32(nc.offset, true) : 0, nf = dv.getUint32(fc.offset, true);
  if (4 + nv * 24 > vc.size || 4 + nf * 14 > fc.size || (nc && 4 + nn * 16 > nc.size)) return null;
  const f = (o: number) => dv.getFloat32(o, true), n = nf * 3;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), bone = new Float32Array(n * 4), weight = new Float32Array(n * 4);
  const indices = new Uint16Array(n);
  for (let i = 0; i < nf; i++) for (let c = 0; c < 3; c++) {
    const o = fc.offset + 4 + i * 14, v = dv.getUint16(o + c * 2, true), q = dv.getUint16(o + 6 + c * 2, true), k = i * 3 + c;
    if (v >= nv) return null;
    const vo = vc.offset + 4 + v * 24;
    for (let a = 0; a < 3; a++) pos[k * 3 + a] = f(vo + a * 4);
    uv[k * 2] = f(vo + 12); uv[k * 2 + 1] = f(vo + 16);
    if (nc && q < nn) for (let a = 0; a < 3; a++) nor[k * 3 + a] = f(nc.offset + 4 + q * 16 + a * 4);
    weight[k * 4] = 1; indices[k] = k;
  }
  let texture = '';
  if (mc && dv.getUint32(mc.offset, true) > 0) {
    const [name] = strz(u8, mc.offset + 20, mc.offset + mc.size);
    texture = name.includes(':') ? name.slice(name.lastIndexOf(':') + 1) : name;
  }
  return { texture, shader: '', vertexCount: n, pos, nor, uv, bone, weight, indices, skinned: false, stride: 0, name: '' } as unknown as OgfMesh;
}

export async function parseOldOgf(buf: ArrayBuffer, child: (name: string) => Promise<ArrayBuffer | null>, depth = 0): Promise<OldOgf> {
  const u8 = new Uint8Array(buf), dv = new DataView(buf), top = chunks(dv, 0, buf.byteLength);
  const hc = top.find((c) => c.id === 1);
  if (!hc) throw new Error('Не OGF файл: нет заголовка');
  const version = u8[hc.offset]!, typeId = u8[hc.offset + 1]!;
  const res: OldOgf = { version, type: OLD_TYPES[version]?.[typeId] ?? String(typeId), meshes: [], bones: [], motions: [], bindLocal: null, children: [], missing: [] };
  const own = geometry(u8, dv, top, '') ?? exportedMesh(u8, dv, top);
  if (own) res.meshes.push(own);
  // children: file names next to the model (CHIELDS) or embedded (CHILDREN, 2004)
  const cc = top.find((c) => c.id === 5);
  if (cc && depth < 4) {
    const n = dv.getUint32(cc.offset, true);
    let p = cc.offset + 4;
    for (let i = 0; i < n; i++) {
      let nm: string;
      [nm, p] = strz(u8, p, cc.offset + cc.size);
      res.children.push(nm);
      const b = await child(nm);
      if (!b) { res.missing.push(nm); continue; }
      const sub = await parseOldOgf(b, child, depth + 1);
      for (const m of sub.meshes) res.meshes.push({ ...m, name: nm.replace(/\.ogf$/i, '') });
    }
  }
  const emb = top.find((c) => c.id === 17);
  if (emb && depth < 4)
    for (const s of chunks(dv, emb.offset, emb.offset + emb.size)) {
      const sub = await parseOldOgf(buf.slice(s.offset, s.offset + s.size), child, depth + 1);
      res.meshes.push(...sub.meshes);
    }
  const bn = top.find((c) => c.id === 13), mc = top.find((c) => c.id === 14);
  if (bn) {
    res.bones = boneNames(u8, bn);
    // 2003–2004: MOTIONS2 (26) — keys as in OGF v4 (t_present, quantized quaternions, translation ×size + init),
    // body parts and descriptions in SMPARAMS2 (20); bind angles of the bones in IKDATA (25, earlier 23)
    const m2 = top.find((c) => c.id === 26);
    if (m2) {
      const pc = top.find((c) => c.id === 20);
      try { res.motions = parseMotionsChunk(buf, { ...m2, comp: false }, res.bones, pc ? smParams2(u8, pc, res.bones) : null); } catch { /* keep the model */ }
    } else if (mc) res.motions = motionsOf(dv, u8, mc, res.bones.length);
    // IKDATA 25 (1580 on) holds the bind angles (setXYZi). IKDATA 23 (1475 – 1569) has bind_hpb, but the models of those
    // builds do not assemble by it (checked on 1475), so there the first animation frame is used while there is one
    const ik25 = top.find((c) => c.id === 25), ik = ik25 ?? (res.motions.length ? undefined : top.find((c) => c.id === 23));
    if (ik && ikBind(u8, ik, res.bones, !ik25)) bindFromIK(res);
    else assemble(res);
  }
  return res;
}

/**
 * SMPARAMS2 of 2003–2004 builds (version 1): u16 version, u16 parts × (name\0, u16 n, u32 bone ids), u16 descriptions ×
 * (name\0, u32 flags, u16 part or bone, u16 motion, f32 speed, power, accrue, falloff). Tracks go in bone order.
 */
function smParams2(u8: Uint8Array, c: Chunk, bones: readonly OgfBone[]): XraySMParams | null {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), end = c.offset + c.size;
  try {
    let p = c.offset;
    const version = dv.getUint16(p, true), nParts = dv.getUint16(p + 2, true), parts: XraySMParams['parts'] = [];
    p += 4;
    for (let i = 0; i < nParts; i++) {
      let name: string; [name, p] = strz(u8, p, end);
      const n = dv.getUint16(p, true); p += 2;
      const list: string[] = [];
      for (let k = 0; k < n; k++, p += 4) list.push(bones[dv.getUint32(p, true)]?.name ?? '');
      parts.push({ name, bones: list });
    }
    const defs: XraySMParams['defs'] = [];
    const nd = p + 2 <= end ? dv.getUint16(p, true) : 0; p += 2;
    for (let k = 0; k < nd && p < end; k++) {
      let name: string; [name, p] = strz(u8, p, end);
      if (p + 24 > end) break;
      defs.push({ name, flags: dv.getUint32(p, true), boneOrPart: dv.getUint16(p + 4, true), motion: dv.getUint16(p + 6, true), speed: dv.getFloat32(p + 8, true) });
      p += 24;
    }
    if (p > end + 2) return null;
    return { version, trackBones: bones.map((b) => b.name), parts, defs };
  } catch { return null; }
}

/**
 * IKDATA of 2003–2004 builds (CKinematics::Load): per bone game_mtl\0, SBoneShape (112 bytes), SJointIKData, bind angles
 * (setXYZi) and position, mass, centre of mass. The IK record size changed between builds, so it is taken as the one that
 * makes every bone fit the chunk exactly.
 */
function ikBind(u8: Uint8Array, c: Chunk, bones: OgfBone[], hpb: boolean): boolean {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), end = c.offset + c.size;
  for (let K = 16; K <= 160; K += 4) {
    let p = c.offset, ok = true;
    const got: Array<[number[], number[]]> = [];
    for (let i = 0; i < bones.length && ok; i++) {
      const [, q] = strz(u8, p, end);
      p = q + 112 + K;
      if (p + 40 > end) { ok = false; break; }
      got.push([[0, 1, 2].map((k) => dv.getFloat32(p + k * 4, true)), [0, 1, 2].map((k) => dv.getFloat32(p + 12 + k * 4, true))]);
      p += 40;
    }
    if (!ok || p !== end || got.some(([r, t]) => [...r, ...t].some((x) => !Number.isFinite(x) || Math.abs(x) > 1e4))) continue;
    got.forEach(([r, t], i) => { bones[i]!.rot = hpb ? [-r[1]!, -r[0]!, -r[2]!] : r; bones[i]!.pos = t; });
    return true;
  }
  return false;
}

/** Bind pose from IK data: part vertices go from their bone's space to the model's by the bind matrices. */
function bindFromIK(m: OldOgf): void {
  const s = new XraySkeleton(m.bones, false), world = s.bindWorldV;
  m.bindLocal = s.bindLocalV.map((x) => Float32Array.from(x));
  m.bindFrom = 'ik';
  toModelSpace(m, world);
}

function toModelSpace(m: OldOgf, world: ArrayLike<Float32Array | undefined>): void {
  const n = m.bones.length;
  for (const mesh of m.meshes) {
    if (!mesh.skinned) continue;
    for (let v = 0; v < mesh.vertexCount; v++) {
      const W = world[Math.min(n - 1, mesh.bone[v * 4]!)];
      if (!W) continue;
      const x = mesh.pos[v * 3]!, y = mesh.pos[v * 3 + 1]!, z = mesh.pos[v * 3 + 2]!;
      const nx = mesh.nor[v * 3]!, ny = mesh.nor[v * 3 + 1]!, nz = mesh.nor[v * 3 + 2]!;
      for (let k = 0; k < 3; k++) {
        mesh.pos[v * 3 + k] = x * W[k]! + y * W[4 + k]! + z * W[8 + k]! + W[12 + k]!;
        mesh.nor[v * 3 + k] = nx * W[k]! + ny * W[4 + k]! + nz * W[8 + k]!;
      }
    }
  }
}

/**
 * A skeleton without a bind pose: the first frame of the first animation (an "idle"/"stand" one if there is one) is the
 * bind pose; part vertices go from their bone's space to the model's.
 */
function assemble(m: OldOgf): void {
  const n = m.bones.length;
  const pick = m.motions.find((x) => /^(norm|stand)[^]*idle|^idle|stand/i.test(x.name)) ?? m.motions.find((x) => /idle/i.test(x.name) && !/^cr/i.test(x.name)) ?? m.motions[0];
  const local: Float32Array[] = [], world: Float32Array[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const t = pick?.tracks[i];
    if (t) local.push(keyMatrix(t.rot, t.trans, 0));
    else { const I = new Float32Array(16); I[0] = I[5] = I[10] = I[15] = 1; local.push(I); }
  }
  const done = new Uint8Array(n);
  const visit = (i: number): Float32Array => {
    if (done[i]) return world[i]!;
    const p = m.bones[i]!.parent;
    world[i] = p < 0 ? local[i]! : mulRow(local[i]!, visit(p));
    done[i] = 1;
    return world[i]!;
  };
  for (let i = 0; i < n; i++) visit(i);
  m.bindLocal = local;
  m.bindFrom = 'motion';
  toModelSpace(m, world);
}
