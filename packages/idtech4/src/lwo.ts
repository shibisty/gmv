// LightWave LWO2 static models as id Tech 4 reads them (Model_lwo.cpp / ConvertLWOToModelSurfaces): the first layer only,
// triangles only, the surface (polygon tag) name is the material, positions (x, z, y), UV from TXUV (VMAD per polygon
// overrides VMAP per point), t inverted. The result is in the same convention as .proc surfaces.
import type { ProcModel, ProcSurface } from './proc';

const id4 = (u8: Uint8Array, o: number) => String.fromCharCode(u8[o]!, u8[o + 1]!, u8[o + 2]!, u8[o + 3]!);

export const isLwo2 = (u8: Uint8Array): boolean => id4(u8, 0) === 'FORM' && id4(u8, 8) === 'LWO2';

export function parseLwo(u8: Uint8Array): ProcModel {
  if (!isLwo2(u8)) throw new Error(id4(u8, 8) === 'LWOB' ? 'LWOB (LightWave 5) не поддерживается' : 'Не LWO2');
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), end = Math.min(u8.length, 8 + dv.getUint32(4));
  const str = (o: number): [string, number] => { // S0: zero-terminated, padded to even length
    let s = '', p = o;
    while (p < u8.length && u8[p]) s += String.fromCharCode(u8[p++]!);
    p++;
    return [s, p + ((p - o) & 1)];
  };
  const vx = (o: number): [number, number] => (u8[o] === 0xff ? [dv.getUint32(o) & 0xffffff, o + 4] : [dv.getUint16(o), o + 2]);
  const tags: string[] = [];
  let pts: Float32Array | null = null, polys: number[][] = [], polyTag: Int32Array | null = null, layers = 0;
  const vmap = new Map<number, [number, number]>(), vmad = new Map<string, [number, number]>();
  for (let o = 12; o + 8 <= end;) {
    const ck = id4(u8, o), size = dv.getUint32(o + 4), b = o + 8, e = Math.min(end, b + size);
    o = e + (size & 1);
    if (ck === 'LAYR') { if (++layers > 1) break; continue; } // only the first layer
    if (ck === 'TAGS') { for (let p = b; p < e;) { const [s, n] = str(p); tags.push(s); p = n; } }
    else if (ck === 'PNTS') {
      pts = new Float32Array(((e - b) / 12 | 0) * 3);
      for (let i = 0, p = b; p + 12 <= e; i++, p += 12) { pts[i * 3] = dv.getFloat32(p); pts[i * 3 + 1] = dv.getFloat32(p + 8); pts[i * 3 + 2] = dv.getFloat32(p + 4); }
    } else if (ck === 'POLS') {
      if (id4(u8, b) !== 'FACE') continue;
      polys = [];
      for (let p = b + 4; p + 2 <= e;) {
        const nv = dv.getUint16(p) & 0x3ff, v: number[] = [];
        p += 2;
        for (let k = 0; k < nv; k++) { const [x, n] = vx(p); v.push(x); p = n; }
        polys.push(v);
      }
      polyTag = new Int32Array(polys.length).fill(-1);
    } else if (ck === 'PTAG') {
      if (id4(u8, b) !== 'SURF' || !polyTag) continue;
      for (let p = b + 4; p < e;) { const [pi, n] = vx(p); if (pi < polyTag.length) polyTag[pi] = dv.getUint16(n); p = n + 2; }
    } else if (ck === 'VMAP' || ck === 'VMAD') {
      if (id4(u8, b) !== 'TXUV') continue;
      const dim = dv.getUint16(b + 4);
      let p = str(b + 6)[1];
      while (p < e) {
        const [v, n1] = vx(p);
        let q = n1, poly = -1;
        if (ck === 'VMAD') { const [pp, n2] = vx(q); poly = pp; q = n2; }
        const uv: [number, number] = [dim > 0 ? dv.getFloat32(q) : 0, 1 - (dim > 1 ? dv.getFloat32(q + 4) : 0)];
        p = q + dim * 4;
        if (ck === 'VMAP') { if (!vmap.has(v)) vmap.set(v, uv); }
        else vmad.set(`${poly}:${v}`, uv);
      }
    }
  }
  if (!pts || !polys.length) throw new Error('LWO: нет точек или полигонов');
  // unique (point, uv) per surface
  const bySurf = new Map<number, { pos: number[]; uv: number[]; idx: number[]; map: Map<string, number> }>();
  polys.forEach((poly, pi) => {
    if (poly.length !== 3) return;
    const t = polyTag![pi]!;
    let s = bySurf.get(t);
    if (!s) bySurf.set(t, (s = { pos: [], uv: [], idx: [], map: new Map() }));
    for (const v of poly) {
      const uv = vmad.get(`${pi}:${v}`) ?? vmap.get(v) ?? [0, 0], key = `${v}:${uv[0]}:${uv[1]}`;
      let i = s.map.get(key);
      if (i === undefined) {
        i = s.pos.length / 3;
        s.map.set(key, i);
        s.pos.push(pts![v * 3] ?? 0, pts![v * 3 + 1] ?? 0, pts![v * 3 + 2] ?? 0);
        s.uv.push(uv[0], uv[1]);
      }
      s.idx.push(i);
    }
  });
  const surfaces: ProcSurface[] = [];
  for (const [t, s] of bySurf) {
    const pos = Float32Array.from(s.pos), idx = Uint32Array.from(s.idx);
    surfaces.push({ material: (tags[t] ?? '').toLowerCase().replace(/\\/g, '/').replace(/\.(tga|jpe?g|png|dds|bmp|pcx)$/, ''), pos, uv: Float32Array.from(s.uv), nor: faceNormals(pos, idx), idx });
  }
  return { name: '', surfaces };
}

/** Smooth vertex normals of clockwise (id Tech 4) triangles. */
export function faceNormals(pos: Float32Array, idx: Uint32Array): Float32Array {
  const n = new Float32Array(pos.length);
  for (let i = 0; i + 2 < idx.length; i += 3) {
    const a = idx[i]! * 3, b = idx[i + 1]! * 3, c = idx[i + 2]! * 3;
    const ux = pos[c]! - pos[a]!, uy = pos[c + 1]! - pos[a + 1]!, uz = pos[c + 2]! - pos[a + 2]!;
    const vx = pos[b]! - pos[a]!, vy = pos[b + 1]! - pos[a + 1]!, vz = pos[b + 2]! - pos[a + 2]!;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const k of [a, b, c]) { n[k] += nx; n[k + 1] += ny; n[k + 2] += nz; }
  }
  for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i]!, n[i + 1]!, n[i + 2]!) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; }
  return n;
}
