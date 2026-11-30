// Minimal PE reader for data-only DLLs (Sega Rally Championship PC keeps models and textures in .mdl / .tex modules):
// the image (sections mapped at their virtual addresses), the preferred base and the base relocations (HIGHLOW sites —
// they mark every absolute pointer inside the data).
export interface PeImage { image: Uint8Array; base: number; relocs: Set<number>; sections: Array<{ name: string; va: number; size: number }> }

export function parsePe(u8: Uint8Array): PeImage {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (dv.getUint16(0, true) !== 0x5a4d) throw new Error('не PE-модуль (нет «MZ»)');
  const pe = dv.getUint32(0x3c, true);
  if (dv.getUint32(pe, true) !== 0x4550) throw new Error('не PE-модуль (нет «PE»)');
  const nSec = dv.getUint16(pe + 6, true), optSize = dv.getUint16(pe + 20, true), opt = pe + 24;
  const base = dv.getUint32(opt + 28, true), imageSize = dv.getUint32(opt + 56, true);
  const relocRva = dv.getUint32(opt + 96 + 5 * 8, true), relocSize = dv.getUint32(opt + 96 + 5 * 8 + 4, true);
  const image = new Uint8Array(imageSize), sections: PeImage['sections'] = [];
  for (let i = 0; i < nSec; i++) {
    const s = opt + optSize + i * 40;
    let name = ''; for (let k = 0; k < 8 && u8[s + k]; k++) name += String.fromCharCode(u8[s + k]!);
    const vsize = dv.getUint32(s + 8, true), va = dv.getUint32(s + 12, true), rawSize = dv.getUint32(s + 16, true), raw = dv.getUint32(s + 20, true);
    image.set(u8.subarray(raw, raw + Math.min(rawSize, vsize || rawSize, imageSize - va)), va);
    sections.push({ name, va, size: vsize || rawSize });
  }
  const relocs = new Set<number>(), idv = new DataView(image.buffer);
  for (let o = relocRva; relocSize && o < relocRva + relocSize;) {
    const page = idv.getUint32(o, true), size = idv.getUint32(o + 4, true);
    if (size < 8) break;
    for (let k = 8; k < size; k += 2) { const e = idv.getUint16(o + k, true); if (e >> 12 === 3) relocs.add(page + (e & 0xfff)); }
    o += size;
  }
  return { image, base, relocs, sections };
}
