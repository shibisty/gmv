// AtmosFear geometry blocks (0x2000 … 0x3000) of CMF models and CSF sectors: vertices, quads (a triangle repeats its
// last index), per-face UVs (4 u, then 4 v), per-face material, per-corner colors; skinning and the skeleton of CMF models.
import { ChunkReader, readChunks, UBFC } from './chunks';

export interface GeoBlock {
  /** Sector name (CSF, prefab CMF) or ''. */
  name: string;
  verts: Float32Array;
  /** 4 vertex indices per face; triangles have d == c. */
  faces: Uint32Array;
  /** Per face: 4 u then 4 v. */
  uv: Float32Array;
  /** Material index per face (into shaders or textures). */
  faceMat: Uint32Array | null;
  /** Per face corner RGBA, 128 = unlit (×2). */
  colors: Uint8Array | null;
  /** Shader names (Cryostasis: the material system in Scripts/description/Materials). */
  shaders: string[];
  /** Skinning: per vertex two bones and weights (or one bone). */
  bone0: Uint32Array | null; bone1: Uint32Array | null; w0: Float32Array | null; w1: Float32Array | null; single: Uint16Array | null;
}

export interface Bone { name: string; parent: number; pos: [number, number, number]; /** 3×3, rows */ rot: number[] }

export interface AtmosFile {
  blocks: GeoBlock[];
  /** Texture names of the older layout (0x0003: Vivisector, some Cryostasis props). */
  textures: string[];
  bones: Bone[];
  /** Mesh entity name (0x2041 outside a block in CMF: the model's shader / entity). */
  entity: string;
}

export function readAtmos(u8: Uint8Array): AtmosFile {
  const r = new ChunkReader(u8), dv = r.dv;
  const start = u8.length >= 8 && dv.getUint32(0, true) === UBFC ? 8 : 0;
  const chunks = readChunks(u8, start);
  const blocks: GeoBlock[] = [], textures: string[] = [];
  let sector = '', cur: GeoBlock | null = null, texCount = 0;
  let names: string[] = [], pos: Float32Array | null = null, parents: Int16Array | null = null, mats: Float32Array | null = null;
  const fresh = (): GeoBlock => ({ name: sector, verts: new Float32Array(0), faces: new Uint32Array(0), uv: new Float32Array(0), faceMat: null, colors: null, shaders: [], bone0: null, bone1: null, w0: null, w1: null, single: null });
  for (const c of chunks) {
    switch (c.id) {
      case 0x0002: texCount = r.u32(c); break;
      case 0x0003: {
        const width = texCount && c.size === texCount * 64 ? 64 : 128;
        textures.push(...r.fixed(c, width));
        break;
      }
      case 0x1003: sector = r.cstr(c.off, Math.min(64, c.size)); break;
      case 0x2000: cur = fresh(); break;
      case 0x3000: if (cur && cur.verts.length && cur.faces.length) blocks.push(cur); cur = null; break;
      case 0x2013: if (cur) cur.faces = r.u32s(c); break;
      case 0x2020: if (cur) cur.uv = r.f32s(c); break;
      case 0x201a: if (cur) cur.faceMat = r.u32s(c); break;
      case 0x201c: if (cur && !cur.faceMat) cur.faceMat = r.u32s(c); break;
      case 0x201b: if (cur) cur.colors = u8.slice(c.off, c.off + c.size); break;
      case 0x2023: if (cur) cur.verts = r.f32s(c); break;
      case 0x2041: if (cur) cur.shaders = r.pascal(c); break;
      case 0xf030: if (cur) cur.single = r.u16s(c); break;
      case 0xf040: if (cur) cur.bone0 = r.u32s(c); break;
      case 0xf041: if (cur) cur.bone1 = r.u32s(c); break;
      case 0xf050: if (cur) cur.w0 = r.f32s(c); break;
      case 0xf051: if (cur) cur.w1 = r.f32s(c); break;
      case 0xf011: names = r.fixed(c, 32); break;
      case 0xf012: pos = r.f32s(c); break;
      case 0xf014: parents = new Int16Array(r.u16s(c).buffer); break;
      case 0xf015: mats = r.f32s(c); break;
    }
  }
  const bones: Bone[] = names.map((name, i) => ({
    name, parent: parents && parents[i]! >= 0 && parents[i]! < i ? parents[i]! : -1,
    pos: pos ? [pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!] : [0, 0, 0],
    rot: mats ? Array.from(mats.subarray(i * 9, i * 9 + 9)) : [1, 0, 0, 0, 1, 0, 0, 0, 1],
  }));
  const entity = (() => { const c = chunks.find((x) => x.id === 0x2041); return c ? r.pascal(c)[0] ?? '' : ''; })();
  return { blocks, textures, bones, entity };
}
