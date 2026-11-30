// ANM — skeletons and animations of Silent Hill (PlayStation) characters.
//   Header (20 bytes): s16 keyframesOffset, u8 rotationCount, u8 translationCount, s16 keyframeSize (= rotations·9 +
//     translations·3), s16 boneCount, s32 flags, s32 endOffset, u16 keyframeCount, u8 translationShift, u8.
//   Bones (6 bytes each): s8 parent, s8 rotation index, s8 translation index (−1: none), s8 ×3 bind translation.
//   Keyframes from keyframesOffset: translations (s8 ×3, scaled by << shift), then rotations (3×3, s8 Q0.7, row-major,
//     applied to column vectors as by the GTE).
// A keyframe is one pose of the whole skeleton; the game cuts the frame list into clips with tables of its code, so the
// list is shown as one timeline (the player's base file HB_BASE.ANM holds several hundred frames).

export interface AnmBone { parent: number; rot: number; tr: number; bind: number[] }
export interface Anm { bones: AnmBone[]; frames: number; rotCount: number; trCount: number; shift: number; kfOff: number; kfSize: number; u8: Uint8Array }

export function parseAnm(u8: Uint8Array): Anm {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const kfOff = dv.getInt16(0, true), rotCount = u8[2]!, trCount = u8[3]!, kfSize = dv.getInt16(4, true), nb = dv.getInt16(6, true);
  const frames = dv.getUint16(16, true), shift = u8[18]!;
  if (kfOff <= 0 || nb <= 0 || nb > 128 || kfSize !== rotCount * 9 + trCount * 3 || 20 + nb * 6 > kfOff) throw new Error('ANM: неверный заголовок');
  const bones: AnmBone[] = [];
  for (let i = 0; i < nb; i++) {
    const o = 20 + i * 6;
    bones.push({ parent: dv.getInt8(o), rot: dv.getInt8(o + 1), tr: dv.getInt8(o + 2), bind: [dv.getInt8(o + 3) << shift, dv.getInt8(o + 4) << shift, dv.getInt8(o + 5) << shift] });
  }
  const avail = Math.max(0, Math.floor((u8.length - kfOff) / kfSize));
  return { bones, frames: Math.min(frames, avail), rotCount, trCount, shift, kfOff, kfSize, u8 };
}

/** Local transforms of all bones at a keyframe, PSX space: rotation (row-major 3×3) and translation (model units). */
export function anmPose(a: Anm, frame: number): Array<{ r: number[]; t: number[] }> {
  const dv = new DataView(a.u8.buffer, a.u8.byteOffset, a.u8.byteLength), base = a.kfOff + frame * a.kfSize;
  return a.bones.map((b) => {
    let t = b.bind, r = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    if (b.tr >= 0 && b.tr < a.trCount) { const o = base + b.tr * 3; t = [dv.getInt8(o) << a.shift, dv.getInt8(o + 1) << a.shift, dv.getInt8(o + 2) << a.shift]; }
    if (b.rot >= 0 && b.rot < a.rotCount) { const o = base + a.trCount * 3 + b.rot * 9; r = []; for (let k = 0; k < 9; k++) r.push(dv.getInt8(o + k) / 128); }
    return { r, t };
  });
}
