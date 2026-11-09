// Dunia binary objects (.fcb, "nbCF" = FCbn in little-endian), version 2 (Far Cry 2).
// Header: u32 magic, u16 version 2, u16 flags 0, u32 total objects, u32 total values; then the root object.
// Object: child counter (u8; 0xFF = u32 follows; 0xFE = u32 number of an already read object, a reference),
//   u32 type hash (CRC-32 of the class name: "Sector", "Entity", "CGraphicComponent"…), value counter,
//   values: u32 name hash, size (counter; 0xFE = u32 back offset to an identical value), bytes; then the children.
// The file has no names, only CRC-32 (per the Gibbed.Dunia class descriptions, configs/Far Cry 2/binary_classes.xml).
import { crc32 } from '@gmvjs/core/writers/zip';

export interface FcbObject { type: number; values: Map<number, Uint8Array>; children: FcbObject[] }

/** CRC-32 of a class/field name, as in .fcb. */
export const fcbHash = (name: string): number => crc32(new TextEncoder().encode(name)) >>> 0;

export function parseFcb(u: Uint8Array): FcbObject {
  const dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
  if (u.length < 16 || dv.getUint32(0, true) !== 0x4643626e) throw new Error('Не .fcb (нет «nbCF»)');
  if (dv.getUint16(4, true) !== 2) throw new Error(`.fcb версии ${dv.getUint16(4, true)} не поддерживается (нужна 2 — Far Cry 2)`);
  let p = 16;
  const need = (n: number) => { if (p + n > u.length) throw new Error('.fcb обрезан'); };
  const count = (): [number, boolean] => {
    need(1);
    const b = u[p++]!;
    if (b < 0xfe) return [b, false];
    need(4); const v = dv.getUint32(p, true); p += 4;
    return [v, b === 0xfe];
  };
  const pointers: FcbObject[] = [];
  const obj = (depth: number): FcbObject => {
    if (depth > 64) throw new Error('.fcb: слишком глубокая вложенность');
    const [nChildren, isRef] = count();
    if (isRef) { const o = pointers[nChildren]; if (!o) throw new Error('.fcb: ссылка на неизвестный объект'); return o; }
    const o: FcbObject = { type: 0, values: new Map(), children: [] };
    pointers.push(o);
    need(4); o.type = dv.getUint32(p, true); p += 4;
    const [nValues] = count();
    for (let i = 0; i < nValues; i++) {
      need(4); const name = dv.getUint32(p, true); p += 4;
      const at = p;
      const [size, back] = count();
      if (back) {
        // the same value was written earlier: back offset from the start of this counter
        const save = p; p = at - size;
        const [s2, again] = count();
        if (again) throw new Error('.fcb: двойная ссылка значения');
        need(s2); o.values.set(name, u.subarray(p, p + s2)); p = save;
      } else { need(size); o.values.set(name, u.subarray(p, p + size)); p += size; }
    }
    for (let i = 0; i < nChildren; i++) o.children.push(obj(depth + 1));
    return o;
  };
  return obj(0);
}

const dvOf = (v: Uint8Array) => new DataView(v.buffer, v.byteOffset, v.byteLength);
export const fcbString = (v: Uint8Array | undefined): string | undefined => {
  if (!v) return undefined;
  let e = v.indexOf(0); if (e < 0) e = v.length;
  return new TextDecoder('latin1').decode(v.subarray(0, e));
};
export const fcbU32 = (v: Uint8Array | undefined): number | undefined => (v && v.length >= 4 ? dvOf(v).getUint32(0, true) : undefined);
export const fcbF32 = (v: Uint8Array | undefined): number | undefined => (v && v.length >= 4 ? dvOf(v).getFloat32(0, true) : undefined);
export const fcbVec3 = (v: Uint8Array | undefined): number[] | undefined => {
  if (!v || v.length < 12) return undefined;
  const d = dvOf(v); return [d.getFloat32(0, true), d.getFloat32(4, true), d.getFloat32(8, true)];
};

/** Tree walk: all objects of type `type`. */
export function fcbFind(root: FcbObject, type: number, out: FcbObject[] = [], seen = new Set<FcbObject>()): FcbObject[] {
  if (seen.has(root)) return out;
  seen.add(root);
  if (root.type === type) out.push(root);
  for (const c of root.children) fcbFind(c, type, out, seen);
  return out;
}
