// DOOM 3 BFG binary render models: "BRM" static models (generated/rendermodels/*.blwo, *.base — converted .lwo/.ase)
// and binary level geometry "PRO\x01" (generated/maps/**/*.bproc, the binary .proc).
// Integers and the half-float texture coordinates are big-endian; vectors (ReadVec3) and string lengths are little-endian.
import type { ProcModel, ProcSurface } from './proc';

class Cur {
  readonly dv: DataView;
  constructor(readonly u8: Uint8Array, public p = 0) { this.dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength); }
  i32(): number { const v = this.dv.getInt32(this.p); this.p += 4; return v; }
  u8b(): number { return this.u8[this.p++]!; }
  str(): string {
    const n = this.dv.getInt32(this.p, true); this.p += 4;
    if (n < 0 || this.p + n > this.u8.length) throw new Error('BRM: битая строка');
    let s = '';
    for (let i = 0; i < n; i++) s += String.fromCharCode(this.u8[this.p + i]!);
    this.p += n;
    return s;
  }
  skip(n: number): void { this.p += n; if (this.p > this.u8.length) throw new Error('BRM: выход за конец данных'); }
}

/** 'B' 'R' 'M' + version 108 ('l'). */
export const isBrm = (u8: Uint8Array, o = 0): boolean => u8[o] === 0x42 && u8[o + 1] === 0x52 && u8[o + 2] === 0x4d && u8[o + 3] === 108;

const half = (h: number): number => {
  const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, m = h & 1023;
  if (e === 0) return s * m * 2 ** -24;
  if (e === 31) return m ? NaN : s * Infinity;
  return s * (1 + m / 1024) * 2 ** (e - 15);
};

/** One idRenderModelStatic::WriteBinaryModel record. */
function readModel(c: Cur): { name: string; surfaces: ProcSurface[] } {
  if (!isBrm(c.u8, c.p)) throw new Error('Нет сигнатуры BRM');
  c.skip(4 + 8); // magic, timestamp
  const ns = c.i32(), surfaces: ProcSurface[] = [];
  for (let s = 0; s < ns; s++) {
    c.i32(); // surface id
    const material = c.str().toLowerCase();
    if (!c.u8b()) continue; // no geometry
    c.skip(24 + 4 + 4); // bounds, ambientViewCount, 4 flags
    const nv = c.i32(), withVerts = c.i32() > 0;
    const pos = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), nor = new Float32Array(nv * 3);
    if (withVerts) {
      const dv = c.dv;
      for (let v = 0; v < nv; v++, c.p += 32) {
        pos[v * 3] = dv.getFloat32(c.p, true); pos[v * 3 + 1] = dv.getFloat32(c.p + 4, true); pos[v * 3 + 2] = dv.getFloat32(c.p + 8, true);
        uv[v * 2] = half(dv.getUint16(c.p + 12)); uv[v * 2 + 1] = half(dv.getUint16(c.p + 14));
        for (let k = 0; k < 3; k++) nor[v * 3 + k] = c.u8[c.p + 16 + k]! / 255 * 2 - 1;
      }
      if (c.p > c.u8.length) throw new Error('BRM: выход за конец данных');
    }
    c.skip(c.i32() * 16); // pre-light shadow vertices
    const ni = c.i32(), idx = new Uint32Array(Math.max(0, ni));
    for (let i = 0; i < ni; i++) idx[i] = c.dv.getUint16(c.p + i * 2);
    c.skip(ni * 2);
    if (c.i32() > 0) c.skip(ni * 2); // silhouette indexes
    c.skip(c.i32() * 4); // mirrored verts
    c.skip(c.i32() * 8); // dup verts
    c.skip(c.i32() * 8); // silhouette edges
    if (c.u8b()) c.skip(nv * 16); // dominant tris
    c.skip(12); // shadow index counts, cap plane bits
    if (withVerts && nv && ni) surfaces.push({ material, pos, uv, nor, idx });
  }
  c.skip(24 + 12); // bounds, overlaysAdded, lastModifiedFrame, lastArchivedFrame
  const name = c.str();
  c.skip(9); // flags
  return { name, surfaces };
}

/** .blwo / .base: a single static model. */
export function parseBrm(u8: Uint8Array): ProcModel {
  return readModel(new Cur(u8));
}

/** .bproc: "PRO\x01", models (world areas "_areaN" and entity models) and the portal / node tables. */
export function parseBproc(u8: Uint8Array): { mapName: string; models: ProcModel[] } {
  if (!(u8[0] === 0x50 && u8[1] === 0x52 && u8[2] === 0x4f && u8[3] === 1)) throw new Error('Не .bproc (нет сигнатуры PRO\\x01)');
  const c = new Cur(u8, 4), n = c.i32(), mapName = c.str(), models: ProcModel[] = [];
  c.skip(8);
  for (let i = 0; i < n; i++) {
    const type = c.str().toLowerCase();
    if (type === 'model' || type === 'shadowmodel') { // the BFG writer labels every model "shadowmodel"
      c.str();
      const m = readModel(c);
      if (!/^_prelight/i.test(m.name)) models.push(m);
    } else if (type === 'interareaportals') {
      c.i32();
      const np = c.i32();
      for (let k = 0; k < np; k++) { const pts = c.i32(); c.skip(8 + pts * 12); }
    } else if (type === 'nodes') c.skip(c.i32() * 24);
    else throw new Error(`.bproc: неизвестная запись «${type}»`);
  }
  return { mapName, models };
}
