// 4A Engine animations (Metro 2033): meshes/…/*.skeleton + motions/<skeleton folder>/**/*.motion.
// The format was worked out from game files (doors, a typewriter, humans, rats: every file is read byte for byte to the end).
// Chunks: 0 = u32 version (8), u32 skeleton crc (as in chunk 0x0d of .skeleton), u16 bone count, 128 bits telling which bones
//   (bit number = bone number in the skeleton file) the animation contains;
// 1 = u16 flags, f32 ×3, u32 key count, u16 0, u16 last frame, 32-byte mask;
// 2 = bone tracks one after another: u8 flags (bit 0 = keyed position, bit 1 = keyed rotation, bit 5 = "smallest three",
//   bit 2 does not affect parsing);
//   rotation: 8 bytes (hash), then 1 or N keys of s16 ×3 = quaternion x, y, z / 32767, w = √(1 − x² − y² − z²);
//   with bit 5, "smallest three": the index of the largest component (x, y, z, w) is in the low bits of the first two numbers (first number's bit is the high one),
//   the other three in order × √2 (hips, clavicles, hands, facial bones); verified by the walk: feet touch the floor (~0.15 m)
//   in every walking frame, the head is at 1.7 m, hands are symmetric;
//   keyed position: 8 bytes (hash), N keys of s16 ×3, f32 ×3 scale, f32 ×3 offset (p = key × scale + offset);
//   constant position: f32 ×3.
// The animation quaternion is the conjugate of the skeleton bone rotation in our notation (Ry·Rx·Rz by columns): checked on bones
// the animation does not change (fingers; 110 of 113 positions matched). Keys are 30 frames per second.
import type { NodeChannel, NodeMotion } from '@gmvjs/core/types';

const FPS = 30;

export interface MetroMotionHeader { skeletonCrc: number; bones: number[]; keys: number }

function chunks(u: Uint8Array): Map<number, Uint8Array> {
  const dv = new DataView(u.buffer, u.byteOffset, u.byteLength), out = new Map<number, Uint8Array>();
  for (let p = 0; p + 8 <= u.length;) {
    const id = dv.getUint32(p, true), size = dv.getUint32(p + 4, true);
    if (p + 8 + size > u.length) break;
    out.set(id, u.subarray(p + 8, p + 8 + size));
    p += 8 + size;
  }
  return out;
}

export function metroMotionHeader(u: Uint8Array): MetroMotionHeader {
  const c = chunks(u), h = c.get(0), i = c.get(1);
  if (!h || h.length < 26 || !i || i.length < 22) throw new Error('Не анимация 4A (.motion): нет заголовка');
  const dh = new DataView(h.buffer, h.byteOffset, h.byteLength), di = new DataView(i.buffer, i.byteOffset, i.byteLength);
  const bones: number[] = [];
  for (let b = 0; b < 128; b++) if (h[10 + (b >> 3)]! & (1 << (b & 7))) bones.push(b);
  return { skeletonCrc: dh.getUint32(4, true), bones, keys: di.getUint32(14, true) };
}

/**
 * Parse a .motion. remap: bone number in the skeleton file -> bone number in the model (after parent ordering).
 */
export function parseMetroMotion(u: Uint8Array, name: string, remap: (fileBone: number) => number): NodeMotion {
  const head = metroMotionHeader(u), d = chunks(u).get(2);
  if (!d) throw new Error('В .motion нет треков');
  const dv = new DataView(d.buffer, d.byteOffset, d.byteLength), N = head.keys, chan = new Map<number, NodeChannel>();
  let p = 0;
  const quat = (o: number, smallest3: boolean): number[] => {
    const a = dv.getInt16(o, true) / 32767, b = dv.getInt16(o + 2, true) / 32767, c = dv.getInt16(o + 4, true) / 32767;
    if (smallest3) {
      // "smallest three": the index of the dropped (largest) x/y/z/w component is in the low bits of the first two numbers,
      // the other three follow in order, multiplied by √2; the dropped one is reconstructed
      const idx = ((dv.getInt16(o, true) & 1) << 1) | (dv.getInt16(o + 2, true) & 1);
      const t = [a * Math.SQRT1_2, b * Math.SQRT1_2, c * Math.SQRT1_2];
      t.splice(idx, 0, Math.sqrt(Math.max(0, 1 - t[0]! * t[0]! - t[1]! * t[1]! - t[2]! * t[2]!)));
      return [t[3]!, -t[0]!, -t[1]!, -t[2]!];
    }
    const w = Math.sqrt(Math.max(0, 1 - a * a - b * b - c * c));
    return [w, -a, -b, -c]; // [w, x, y, z], conjugated
  };
  for (const fileBone of head.bones) {
    if (p >= d.length) throw new Error(`.motion: треки кончились на кости ${fileBone}`);
    const flags = d[p++]!, nRot = flags & 2 ? N : 1;
    p += 8;
    if (p + nRot * 6 > d.length) throw new Error('.motion: повреждён трек поворота');
    const rot: Array<[number, number[]]> = [];
    for (let k = 0; k < nRot; k++) rot.push([k, quat(p + k * 6, (flags & 0x20) !== 0)]);
    p += nRot * 6;
    let pos: Array<[number, number[]]>;
    if (flags & 1) {
      p += 8;
      const keysAt = p, sc = p + N * 6, off = sc + 12;
      if (off + 12 > d.length) throw new Error('.motion: повреждён трек позиции');
      const s = [0, 1, 2].map((k) => dv.getFloat32(sc + k * 4, true)), o = [0, 1, 2].map((k) => dv.getFloat32(off + k * 4, true));
      pos = [];
      for (let k = 0; k < N; k++) pos.push([k, [0, 1, 2].map((a) => dv.getInt16(keysAt + k * 6 + a * 2, true) * s[a]! + o[a]!)]);
      p = off + 12;
    } else {
      pos = [[0, [dv.getFloat32(p, true), dv.getFloat32(p + 4, true), dv.getFloat32(p + 8, true)]]];
      p += 12;
    }
    const bone = remap(fileBone);
    if (bone >= 0) chan.set(bone, { rot, pos, scl: null });
  }
  if (p !== d.length) throw new Error(`.motion: прочитано ${p} из ${d.length} байт треков`);
  return { kind: 'node', name, tps: FPS, chan, duration: Math.max(N - 1, 0) / FPS || 1 / FPS, frames: N };
}
