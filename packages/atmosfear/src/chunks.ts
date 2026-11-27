// AtmosFear (Action Forms: Vivisector, Cryostasis) chunk streams: u32 id, u32 size, data — flat, no nesting.
// CMF models start with "UBFC" + u32; CSF level sectors and CHA animations are bare chunk streams.

export interface Chunk { id: number; off: number; size: number }

export const UBFC = 0x43464255;

/** Chunks of a stream from `start` (8 after the UBFC header); stops at the first chunk that does not fit. */
export function readChunks(u8: Uint8Array, start = 0): Chunk[] {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), out: Chunk[] = [];
  let p = start;
  while (p + 8 <= u8.length) {
    const id = dv.getUint32(p, true), size = dv.getUint32(p + 4, true);
    if (p + 8 + size > u8.length) break;
    out.push({ id, off: p + 8, size });
    p += 8 + size;
  }
  return out;
}

export class ChunkReader {
  readonly dv: DataView;
  constructor(readonly u8: Uint8Array) { this.dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength); }
  u32(c: Chunk, i = 0): number { return this.dv.getUint32(c.off + i * 4, true); }
  u32s(c: Chunk): Uint32Array { return new Uint32Array(this.u8.buffer.slice(this.u8.byteOffset + c.off, this.u8.byteOffset + c.off + (c.size & ~3))); }
  u16s(c: Chunk): Uint16Array { return new Uint16Array(this.u8.buffer.slice(this.u8.byteOffset + c.off, this.u8.byteOffset + c.off + (c.size & ~1))); }
  f32s(c: Chunk, from = 0): Float32Array { return new Float32Array(this.u8.buffer.slice(this.u8.byteOffset + c.off + from, this.u8.byteOffset + c.off + from + ((c.size - from) & ~3))); }
  /** Fixed-size zero-terminated strings (32 bones, 64/128 texture names). */
  fixed(c: Chunk, width: number): string[] {
    const out: string[] = [];
    for (let o = 0; o + width <= c.size; o += width) out.push(this.cstr(c.off + o, width));
    return out;
  }
  /** u16 length + bytes, repeated (shader name lists). */
  pascal(c: Chunk): string[] {
    const out: string[] = [];
    for (let o = c.off; o + 2 <= c.off + c.size;) {
      const n = this.dv.getUint16(o, true);
      out.push(this.cstr(o + 2, n));
      o += 2 + n;
    }
    return out;
  }
  cstr(o: number, max: number): string {
    let s = '';
    for (let i = 0; i < max && this.u8[o + i]; i++) s += String.fromCharCode(this.u8[o + i]!);
    return s;
  }
}
