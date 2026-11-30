// Black: a level unit (unit_NN.bin) or the whole level (level.awd: every unit_*.bin of the folder) as a model.
// World chunks carry a shadow bake and a diffuse texture per part (the bakes go into one lightmap atlas); props are
// placed models with prelit vertex colours (vertexShade, 0x80 = 1.0); only the nearest LOD is shown.
import { boundsOf, computeNormals } from '@gmvjs/core/geometry';
import type { DecodedImage, Lightmap, Mesh, Model, VFile } from '@gmvjs/core/types';
import {
  decodeBatch, isUnit, packetBatches, placeFixed, readBlackTexture, readDict, readHeader, readModel, readPlacements, readWorld, stripTriangles,
  type BlackModel, type BlackTexture,
} from './unit';
import type { StripVertices } from './vif';

interface Bucket { key: string; label: string; image: DecodedImage | null; pos: number[]; uv: number[]; uv2: number[] | null; shade: number[] | null; idx: number[]; alpha: boolean }

interface UnitData { name: string; d: Uint8Array }
interface PropPiece { mat: string; lm: string; alpha: boolean; v: StripVertices; idx: number[] }

/** Row-vector matrix (right, up, at, position) applied to positions in place. */
function transform(p: Float32Array, M: number[]): Float32Array {
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i]!, y = p[i + 1]!, z = p[i + 2]!;
    p[i] = x * M[0]! + y * M[3]! + z * M[6]! + M[9]!; p[i + 1] = x * M[1]! + y * M[4]! + z * M[7]! + M[10]!; p[i + 2] = x * M[2]! + y * M[5]! + z * M[8]! + M[11]!;
  }
  return p;
}

/** Lightmap UV with its atlas cell (clamped half a texel inside), resolved once the atlas size is known. */
function pushLm(out: number[], cell: number, uv2: Float32Array, i: number): void {
  const e = 0.5 / LM;
  out.push(cell, Math.min(1 - e, Math.max(e, uv2[i * 2]!)), Math.min(1 - e, Math.max(e, uv2[i * 2 + 1]!)));
}

/** Lightmap cell in the atlas (pixels). */
const LM = 256;

export async function loadBlackLevel(main: VFile): Promise<Model> {
  const path = main.path ?? main.name, base = path.replace(/^.*[\\/]/, '');
  const units: UnitData[] = [];
  if (/\.awd$/i.test(base)) {
    // the whole level: all unit_NN.bin next to level.awd
    const a = main.archive, dir = path.replace(/[^\\/]*$/, '');
    const list = a?.entries.filter((e) => e.path.startsWith(dir) && /^unit_\d+\.bin$/i.test(e.path.slice(dir.length))) ?? [];
    for (const e of list.sort((x, y) => x.path.localeCompare(y.path))) units.push({ name: e.path.slice(dir.length), d: new Uint8Array(await a!.read(e)) });
    if (!units.length) throw new Error(`${base}: рядом нет unit_*.bin`);
  } else units.push({ name: base, d: new Uint8Array(await main.arrayBuffer()) });
  return buildLevel(units, base);
}

export function buildLevel(units: UnitData[], title: string): Model {
  const info: string[] = [], buckets = new Map<string, Bucket>();
  const lmList: BlackTexture[] = [];
  let nChunks = 0, nFar = 0, nPass = 0, nProps = 0, nModels = 0, nTex = 0, missing = 0;
  const lmIndex = new Map<BlackTexture, number>();
  const lmCellOf = (t: BlackTexture): number => {
    if (!lmIndex.has(t)) { lmIndex.set(t, lmList.length); lmList.push(t); }
    return lmIndex.get(t)!;
  };
  const bucket = (key: string, label: string, image: DecodedImage | null, kind: 'lm' | 'shade' | 'plain', alpha: boolean): Bucket => {
    let b = buckets.get(key);
    if (!b) buckets.set(key, (b = { key, label, image, pos: [], uv: [], uv2: kind === 'lm' ? [] : null, shade: kind === 'shade' ? [] : null, idx: [], alpha }));
    return b;
  };
  // textures by name over all units (models may use a texture stored in another unit)
  const global = new Map<string, { u: UnitData; off: number }>(), caches = new Map<UnitData, Map<number, BlackTexture | null>>();
  for (const u of units) if (isUnit(u.d)) for (const t of readDict(u.d, readHeader(u.d).sections[8]!)) {
    const nm = cstrAt(u.d, t.off + 0xa8).toLowerCase();
    if (nm && !global.has(nm)) global.set(nm, { u, off: t.off });
  }
  const texOf = (u: UnitData, off: number): BlackTexture | null => {
    let cache = caches.get(u);
    if (!cache) caches.set(u, (cache = new Map()));
    if (!cache.has(off)) {
      let t: BlackTexture | null = null;
      try { t = readBlackTexture(u.d, off); } catch (e) { info.push(`${u.name}: текстура @0x${off.toString(16)}: ${(e as Error).message}`); }
      cache.set(off, t);
    }
    return cache.get(off)!;
  };
  const missingNames = new Set<string>();
  for (const u of units) {
    if (!isUnit(u.d)) { info.push(`${u.name}: не раздел уровня`); continue; }
    const h = readHeader(u.d), s = h.sections;
    // textures: decoded on demand, by offset (world) and by name (models)
    const texDict = readDict(u.d, s[8]!), texAt = new Set(texDict.map((t) => t.off)), byName = new Map<string, number>();
    nTex += texDict.length;
    for (const t of texDict) { const nm = cstrAt(u.d, t.off + 0xa8); if (nm) byName.set(nm.toLowerCase(), t.off); }
    const tex = (off: number): BlackTexture | null => texOf(u, off);
    /** A texture by material name: this unit first, then the other units of the level. */
    const named = (name: string): BlackTexture | null => {
      if (!name) return null;
      const k = name.toLowerCase(), off = byName.get(k);
      if (off !== undefined) return tex(off);
      const g = global.get(k);
      if (g) return texOf(g.u, g.off);
      missingNames.add(name);
      return null;
    };
    const image = (t: BlackTexture | null): DecodedImage | null => (t ? ({ width: t.width, height: t.height, rgba: t.rgba, name: t.name } as DecodedImage) : null);
    const hasAlpha = (t: BlackTexture | null): boolean => { if (!t) return false; for (let i = 3; i < t.rgba.length; i += 4) if (t.rgba[i]! < 128) return true; return false; };

    // ---- world ----
    const chunks = readWorld(u.d, h, texAt);
    nChunks += chunks.length;
    for (const c of chunks) for (const r of c.records) {
      // single-texture parts with vertex colours (flags 0x10) are the far version of the terrain and trees: they lie
      // over the detailed parts, so they are skipped
      if (r.flags & 0x10) { nFar++; continue; }
      if (!r.textures.length) { nPass++; continue; }
      const two = r.textures.length >= 2, diff = r.textures.length ? tex(r.textures[two ? 1 : 0]!) : null, lm = two ? tex(r.textures[0]!) : null;
      const lmCell = lm ? lmCellOf(lm) : -1;
      if (!diff) missing++;
      const key = `w:${u.name}:${diff?.off ?? 'none'}:${lmCell >= 0 ? 'lm' : 'c'}`;
      for (const part of r.parts) for (const p of part.packets) for (const bt of packetBatches(u.d, p)) {
        const v = decodeBatch(u.d, bt);
        if (!v) continue;
        placeFixed(v, part);
        if (r.flags & 2) v.color = null; // normals, not colours
        const b = bucket(key, diff?.name ?? 'мир', image(diff), lmCell >= 0 && v.uv2 ? 'lm' : v.color ? 'shade' : 'plain', hasAlpha(diff));
        const v0 = b.pos.length / 3;
        for (let i = 0; i < v.count; i++) {
          b.pos.push(v.pos[i * 3]!, v.pos[i * 3 + 1]!, v.pos[i * 3 + 2]!);
          b.uv.push(v.uv[i * 2]!, v.uv[i * 2 + 1]!);
          if (b.uv2) pushLm(b.uv2, lmCell, v.uv2!, i);
          if (b.shade) for (let k = 0; k < 4; k++) b.shade.push(v.color ? v.color[i * 4 + k]! : 128);
        }
        for (const t of stripTriangles(v.skip, v.count)) b.idx.push(v0 + t);
      }
    }

    // ---- props ----
    const models = new Map<string, number>();
    for (const e of readDict(u.d, s[7]!)) models.set(e.id, e.off);
    const local = new Map<string, PropPiece[]>();
    const geometry = (id: string): PropPiece[] => {
      if (local.has(id)) return local.get(id)!;
      let m: BlackModel | null = null;
      const off = models.get(id);
      try { m = off !== undefined ? readModel(u.d, off, id) : null; } catch (e) { info.push(`${u.name}: модель ${id}: ${(e as Error).message}`); }
      if (m) nModels++;
      const out: PropPiece[] = [];
      if (m) for (const g of m.groups) {
        if (g.lod !== 0) continue;
        // no material number: an untextured extra pass (reflection) over the same surface
        if (g.material < 0) { nPass++; continue; }
        const N = g.node >= 0 ? m.nodes[g.node] : undefined;
        for (const part of g.parts) for (const p of part) for (const bt of packetBatches(u.d, p)) {
          const v = decodeBatch(u.d, bt);
          if (!v) continue;
          if (N) transform(v.pos, N);
          // material flag 2: slot 2 holds normals for dynamic lighting, not prelit colours
          if (g.flags & 2) v.color = null;
          out.push({ mat: m.materials[g.material] ?? '', lm: g.lightmap >= 0 ? m.materials[g.lightmap] ?? '' : '', alpha: g.alpha !== 0, v, idx: stripTriangles(v.skip, v.count) });
        }
      }
      local.set(id, out);
      return out;
    };
    for (const pl of readPlacements(u.d, h)) {
      const geo = geometry(pl.model);
      if (!geo.length) continue;
      nProps++;
      for (const g of geo) {
        const t = named(g.mat), lm = g.v.uv2 ? named(g.lm) : null;
        if (!t) missing++;
        const cell = lm ? lmCellOf(lm) : -1;
        const b = bucket(`m:${u.name}:${t?.off ?? g.mat}:${cell >= 0 ? 'lm' : 's'}`, t?.name ?? (g.mat || 'модель'), image(t), cell >= 0 ? 'lm' : 'shade', g.alpha || hasAlpha(t));
        const v0 = b.pos.length / 3, v = g.v, n = v.count, P = transform(Float32Array.from(v.pos), pl.m);
        for (let i = 0; i < n; i++) {
          b.pos.push(P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!);
          b.uv.push(v.uv[i * 2]!, v.uv[i * 2 + 1]!);
          if (b.uv2) pushLm(b.uv2, cell, v.uv2!, i);
          if (b.shade) for (let k = 0; k < 4; k++) b.shade.push(v.color ? v.color[i * 4 + k]! : 128);
        }
        for (const t2 of g.idx) b.idx.push(v0 + t2);
      }
    }
  }

  // lightmap atlas: square-ish grid of LM×LM cells
  let lightmap: Lightmap | undefined;
  const cols = lmCols(lmList.length), rows = Math.ceil(lmList.length / cols) || 1;
  if (lmList.length) {
    const W = cols * LM, H = rows * LM, data = new Uint8Array(W * H * 3);
    lmList.forEach((t, i) => {
      const cx = (i % cols) * LM, cy = Math.floor(i / cols) * LM;
      for (let y = 0; y < LM; y++) for (let x = 0; x < LM; x++) {
        const sx = Math.floor((x * t.width) / LM), sy = Math.floor((y * t.height) / LM), s = (sy * t.width + sx) * 4, o = ((cy + y) * W + cx + x) * 3;
        // shadow bake: a dark layer blended over the diffuse by its alpha → brightness (1 − A) + A·RGB
        const A = t.rgba[s + 3]! / 255;
        for (let k = 0; k < 3; k++) data[o + k] = Math.round(255 * (1 - A) + A * t.rgba[s + k]!);
      }
    });
    lightmap = { width: W, height: H, data, rgb: true, scale: 1 };
  }

  const meshes: Mesh[] = [];
  for (const b of buckets.values()) {
    if (!b.idx.length) continue;
    const n = b.pos.length / 3, pos = Float32Array.from(b.pos);
    let uv2: Float32Array | undefined;
    if (b.uv2) {
      uv2 = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) {
        const cell = b.uv2[i * 3]!, cx = cell % cols, cy = Math.floor(cell / cols);
        uv2[i * 2] = (cx + b.uv2[i * 3 + 1]!) / cols; uv2[i * 2 + 1] = (cy + b.uv2[i * 3 + 2]!) / rows;
      }
    }
    meshes.push({
      name: b.label, texture: b.image?.name ?? '', shader: '', vertexCount: n, pos, nor: computeNormals(pos, b.idx), uv: Float32Array.from(b.uv),
      bone: new Float32Array(0), weight: new Float32Array(0), indices: n > 65535 ? Uint32Array.from(b.idx) : Uint16Array.from(b.idx), skinned: false,
      ...(b.image ? { image: b.image } : { color: [0.6, 0.6, 0.6] }),
      ...(b.alpha ? { alphaTest: true } : {}),
      ...(uv2 ? { uv2 } : {}),
      ...(b.shade ? { vertexShade: Uint8Array.from(b.shade) } : {}),
    } as Mesh);
  }
  info.unshift(`Black: ${title} — разделов ${units.length}, участков мира ${nChunks}, объектов ${nProps} (моделей ${nModels}), текстур ${nTex}, карт освещения ${lmList.length}`);
  if (nFar) info.push(`Дальний вариант ландшафта и деревьев (частей ${nFar}) не показан: он лежит поверх подробного`);
  if (nPass) info.push(`Проходы без текстуры (отражения поверх поверхностей) не показаны: ${nPass}`);
  if (missing) info.push(`Частей без текстуры: ${missing}${missingNames.size ? ` (нет в разделах уровня: ${[...missingNames].slice(0, 12).join(', ')}${missingNames.size > 12 ? '…' : ''})` : ''}`);
  return { meshes, skeleton: null, motions: [], bounds: boundsOf(meshes), flipZ: false, defaultZUp: false, cameraYaw: 0, info, ...(lightmap ? { lightmap } : {}) };
}

const lmCols = (n: number): number => Math.max(1, Math.ceil(Math.sqrt(n)));

function cstrAt(d: Uint8Array, o: number): string {
  let s = '';
  for (let i = 0; i < 64 && o + i < d.length && d[o + i]; i++) s += String.fromCharCode(d[o + i]!);
  return s;
}
