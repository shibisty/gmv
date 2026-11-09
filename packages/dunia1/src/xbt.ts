// Dunia (Far Cry 2) .xbt textures: "TBX\0", u32 version 0x0b, u32 DDS offset (header size), u32 2, 12 bytes,
// the path "…_mip0.xbt" (if the top level lives in a separate file), then a regular DDS (DXT1/DXT5, mips).
import { decodeDDS } from '@gmvjs/core/images/dds';
import type { DecodedImage } from '@gmvjs/core/types';

export function xbtDds(buf: ArrayBuffer): ArrayBuffer {
  const dv = new DataView(buf);
  if (buf.byteLength < 0x20 || dv.getUint32(0, true) !== 0x00584254) throw new Error('Не текстура Dunia (нет «TBX»)');
  const off = dv.getUint32(8, true);
  if (off + 128 > buf.byteLength || dv.getUint32(off, true) !== 0x20534444) throw new Error('XBT: нет DDS после заголовка');
  return buf.slice(off);
}

export const decodeXbt = (buf: ArrayBuffer): DecodedImage => decodeDDS(xbtDds(buf));
