// 4A textures (Metro 2033): raw headerless DXT blocks split into files by size.
// "name.512" holds level 512 and the whole mip chain below it; "name.1024", "name.2048" hold only their own top level.
// The format is determined by file size: DXT1 (8 bytes per 4×4 block) or DXT5 (16 bytes: alpha, *_bump relief maps).
const dxtSize = (w: number, h: number, bpb: number) => Math.max(1, Math.ceil(w / 4)) * Math.max(1, Math.ceil(h / 4)) * bpb;
const chain = (s: number, bpb: number) => { let t = 0; for (let w = s; w >= 1; w >>= 1) t += dxtSize(w, w, bpb); return t; };

/** Format and mip count of a piece from its size and side (from the extension). */
export function pieceFormat(side: number, bytes: number): { fourcc: 'DXT1' | 'DXT5'; mips: number } | null {
  for (const [fourcc, bpb] of [['DXT1', 8], ['DXT5', 16]] as const) {
    if (bytes === chain(side, bpb)) return { fourcc, mips: Math.log2(side) + 1 };
    if (bytes === dxtSize(side, side, bpb)) return { fourcc, mips: 1 };
  }
  return null;
}

/** Build a DDS from pieces: sizes are sides in descending order (2048, 1024, 512), the last piece carries the mip chain. */
export function ddsFromPieces(pieces: Array<{ side: number; data: Uint8Array }>): Uint8Array {
  const sorted = [...pieces].sort((a, b) => b.side - a.side);
  // take the continuous chain from the largest piece down to the piece with mip levels
  const used: typeof sorted = [];
  let fourcc: 'DXT1' | 'DXT5' | null = null, levels = 0;
  for (const p of sorted) {
    const f = pieceFormat(p.side, p.data.length);
    if (!f || (fourcc && f.fourcc !== fourcc)) continue;
    if (used.length && p.side * 2 !== used[used.length - 1]!.side) continue;
    fourcc = f.fourcc; used.push(p); levels += f.mips;
    if (f.mips > 1) break;
  }
  if (!fourcc || !used.length) throw new Error('4A: неизвестный формат текстуры');
  const top = used[0]!.side, body = used.reduce((a, p) => a + p.data.length, 0), u = new Uint8Array(128 + body), dv = new DataView(u.buffer);
  dv.setUint32(0, 0x20534444, true); dv.setUint32(4, 124, true); dv.setUint32(8, 0x1 | 0x2 | 0x4 | 0x1000 | 0x80000 | (levels > 1 ? 0x20000 : 0), true);
  dv.setUint32(12, top, true); dv.setUint32(16, top, true); dv.setUint32(20, dxtSize(top, top, fourcc === 'DXT1' ? 8 : 16), true); dv.setUint32(28, levels, true);
  dv.setUint32(76, 32, true); dv.setUint32(80, 0x4, true);
  for (let i = 0; i < 4; i++) dv.setUint8(84 + i, fourcc.charCodeAt(i));
  dv.setUint32(108, 0x1000 | (levels > 1 ? 0x400008 : 0), true);
  let p = 128;
  for (const x of used) { u.set(x.data, p); p += x.data.length; }
  return u;
}
