// Sega Rally Championship (PC) models: .MDL is a data-only PE module; its .data section holds object blocks linked by
// absolute pointers (marked by the base relocations). A block (Saturn SGL style):
//   u16 pointCount, u16 polygonCount, then pointers: points (s16 ×3), polygons, texture table (or −1), vertex normals
//   (s16 ×3, Q14; or −1), 0.
//   Polygon: u16 attribute (bit 0 — triangle: 3 vertices, else 4; bit 6 — textured), u16 colour (RGB555, or the texture
//   table offset ×8 when textured), vertex references (u16, index ×16).
//   Texture table: u32 count, then 8-byte entries as VDP1 commands — u16 CMDPMOD (draw mode: colour mode in bits 3–5),
//   u16 CMDCOLR (palette address / 8), u16 CMDSRCA (texture address / 8), u16 CMDSIZE (width / 8 << 8 | height).
import type { PeImage } from './pe';

export interface SrPoly { attr: number; col: number; idx: number[] }
export interface SrBlock { at: number; points: Int16Array; normals: Int16Array | null; polys: SrPoly[]; texTable: number }

export function parsePolys(img: Uint8Array, o: number, n: number, nPoints: number): SrPoly[] | null {
  const dv = new DataView(img.buffer, img.byteOffset, img.byteLength), out: SrPoly[] = [];
  for (let k = 0; k < n; k++) {
    if (o + 4 > img.length) return null;
    const attr = dv.getUint16(o, true), col = dv.getUint16(o + 2, true), nv = attr & 1 ? 3 : 4, idx: number[] = [];
    if (o + 4 + nv * 2 > img.length) return null;
    for (let i = 0; i < nv; i++) { const v = dv.getUint16(o + 4 + i * 2, true); if (v & 15 || v >> 4 >= nPoints) return null; idx.push(v >> 4); }
    out.push({ attr, col, idx });
    o += 4 + nv * 2;
  }
  return out;
}

/** All object blocks of a model module (blocks whose polygons do not parse — pointer tables, other layouts — are skipped). */
export function parseMdl(pe: PeImage): SrBlock[] {
  const { image: img, base, relocs } = pe, dv = new DataView(img.buffer, img.byteOffset, img.byteLength), out: SrBlock[] = [];
  const ptr = (o: number): number => (relocs.has(o) ? dv.getUint32(o, true) - base : dv.getInt32(o, true) === -1 ? -1 : -2);
  const sorted = [...relocs].sort((a, b) => a - b);
  for (const h of sorted) {
    if (relocs.has(h - 4) || h < 4) continue; // a block header starts a run of pointers
    const pts = ptr(h), pol = ptr(h + 4), tex = ptr(h + 8), nor = ptr(h + 12);
    if (pts < 0 || pol < 0 || tex === -2 || nor === -2) continue;
    const nP = dv.getUint16(h - 4, true), nPoly = dv.getUint16(h - 2, true);
    if (!nP || !nPoly || pts + nP * 6 > img.length) continue;
    const polys = parsePolys(img, pol, nPoly, nP);
    if (!polys) continue;
    const points = new Int16Array(nP * 3);
    for (let i = 0; i < nP * 3; i++) points[i] = dv.getInt16(pts + i * 2, true);
    let normals: Int16Array | null = null;
    if (nor > 0 && nor + nP * 6 <= img.length) { normals = new Int16Array(nP * 3); for (let i = 0; i < nP * 3; i++) normals[i] = dv.getInt16(nor + i * 2, true); }
    out.push({ at: h, points, normals, polys, texTable: tex });
  }
  return out;
}
