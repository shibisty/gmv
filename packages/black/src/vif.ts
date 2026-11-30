// VIF1 packets of Black geometry: every material part is a DMA "ret" packet (tag id 6) with batches of
// STMOD/STCYCL(1,3) + UNPACKs into three interleaved slots (0 — position, 1 — UV, 2 — colour) + ITOP (vertex count)
// + MSCNT (draw). Vertices form triangle strips: bit 15 of the position W (ADC) skips the triangle ending there.

export interface VifUnpack { /** VN×4 + VL: 0 S-32 … 12 V4-32, 13 V4-16, 14 V4-8, 15 V4-5. */ fmt: number; num: number; addr: number; unsigned: boolean; off: number }
export interface VifBatch { unpacks: VifUnpack[]; count: number }

const SIZE = [4, 2, 1, 2]; // bytes per component by VL

/** VIF commands from off to end: UNPACKs grouped into batches closed by ITOP. */
export function vifBatches(d: Uint8Array, off: number, end: number): VifBatch[] {
  const dv = new DataView(d.buffer, d.byteOffset, d.byteLength), out: VifBatch[] = [];
  let cur: VifUnpack[] = [], o = off;
  while (o + 4 <= end) {
    const w = dv.getUint32(o, true), cmd = (w >>> 24) & 0x7f, num = (w >>> 16) & 0xff, imm = w & 0xffff;
    o += 4;
    if (cmd >= 0x60) {
      const vn = (cmd >> 2) & 3, vl = cmd & 3, n = num || 256;
      const size = vl === 3 ? n * 2 : n * (vn + 1) * SIZE[vl]!;
      cur.push({ fmt: (vn << 2) | vl, num: n, addr: imm & 0x3ff, unsigned: (imm & 0x4000) !== 0, off: o });
      o += (size + 3) & ~3;
    } else if (cmd === 0x20) o += 4; // STMASK
    else if (cmd === 0x30 || cmd === 0x31) o += 16; // STROW / STCOL
    else if (cmd === 0x4a) o += (num || 256) * 8; // MPG
    else if (cmd === 0x50 || cmd === 0x51) o += (imm || 65536) * 16; // DIRECT / DIRECTHL
    else if (cmd === 0x04) { out.push({ unpacks: cur, count: imm & 0x3ff }); cur = []; } // ITOP
  }
  return out;
}

/** A material part: the DMA tag at off (qword count in the low 16 bits) and its batches. */
export function packetBatches(d: Uint8Array, off: number): VifBatch[] {
  if (off + 16 > d.length) return [];
  const qwc = (d[off]! | (d[off + 1]! << 8));
  return vifBatches(d, off + 8, Math.min(d.length, off + 16 + qwc * 16));
}

export interface StripVertices {
  /** Positions: floats (V4-32) or 16-bit fixed point ÷128 (V4-16, still without the 128 m cell offset). */
  pos: Float32Array;
  fixed: boolean;
  /** Triangle skip flags (ADC). */
  skip: Uint8Array;
  uv: Float32Array;
  /** Second UV set (lightmap), when slot 1 holds V4-16. */
  uv2: Float32Array | null;
  /** RGBA, 0x80 = 1.0. */
  color: Uint8Array | null;
  count: number;
}

/** Decodes a batch: slot 0 V4-32 / V4-16 / V3-32, slot 1 V2-16 / V2-32 / V4-16 (two UV sets, ÷4096), slot 2 V4-8. */
export function decodeBatch(d: Uint8Array, b: VifBatch): StripVertices | null {
  const dv = new DataView(d.buffer, d.byteOffset, d.byteLength);
  const p = b.unpacks.find((u) => u.addr === 0);
  if (!p) return null;
  const n = Math.min(b.count || p.num, p.num), pos = new Float32Array(n * 3), skip = new Uint8Array(n);
  let fixed = false;
  if (p.fmt === 12) for (let i = 0; i < n; i++) { const o = p.off + i * 16; pos[i * 3] = dv.getFloat32(o, true); pos[i * 3 + 1] = dv.getFloat32(o + 4, true); pos[i * 3 + 2] = dv.getFloat32(o + 8, true); skip[i] = (dv.getUint32(o + 12, true) >>> 15) & 1; }
  else if (p.fmt === 13) { fixed = true; for (let i = 0; i < n; i++) { const o = p.off + i * 8; pos[i * 3] = dv.getInt16(o, true) / 128; pos[i * 3 + 1] = dv.getInt16(o + 2, true) / 128; pos[i * 3 + 2] = dv.getInt16(o + 4, true) / 128; skip[i] = (dv.getUint16(o + 6, true) >>> 15) & 1; } }
  else if (p.fmt === 8) for (let i = 0; i < n; i++) { const o = p.off + i * 12; pos[i * 3] = dv.getFloat32(o, true); pos[i * 3 + 1] = dv.getFloat32(o + 4, true); pos[i * 3 + 2] = dv.getFloat32(o + 8, true); }
  else return null;
  const uv = new Float32Array(n * 2);
  let uv2: Float32Array | null = null, color: Uint8Array | null = null;
  const t = b.unpacks.find((u) => u.addr === 1);
  if (t?.fmt === 5) for (let i = 0; i < Math.min(n, t.num); i++) { uv[i * 2] = dv.getInt16(t.off + i * 4, true) / 4096; uv[i * 2 + 1] = dv.getInt16(t.off + i * 4 + 2, true) / 4096; }
  else if (t?.fmt === 4) for (let i = 0; i < Math.min(n, t.num); i++) { uv[i * 2] = dv.getFloat32(t.off + i * 8, true); uv[i * 2 + 1] = dv.getFloat32(t.off + i * 8 + 4, true); }
  else if (t?.fmt === 13) {
    uv2 = new Float32Array(n * 2);
    for (let i = 0; i < Math.min(n, t.num); i++) {
      const o = t.off + i * 8;
      uv[i * 2] = dv.getInt16(o, true) / 4096; uv[i * 2 + 1] = dv.getInt16(o + 2, true) / 4096;
      uv2[i * 2] = dv.getInt16(o + 4, true) / 4096; uv2[i * 2 + 1] = dv.getInt16(o + 6, true) / 4096;
    }
  }
  const c = b.unpacks.find((u) => u.addr === 2);
  if (c?.fmt === 14) { color = new Uint8Array(n * 4); color.set(d.subarray(c.off, c.off + Math.min(n, c.num) * 4)); }
  return { pos, fixed, skip, uv, uv2, color, count: n };
}

/** Strip → triangle list (local indices), alternating winding; ADC vertices close no triangle. */
export function stripTriangles(skip: Uint8Array, count: number): number[] {
  const out: number[] = [];
  for (let i = 2; i < count; i++) {
    if (skip[i]) continue;
    if (i & 1) out.push(i - 1, i - 2, i); else out.push(i - 2, i - 1, i);
  }
  return out;
}
