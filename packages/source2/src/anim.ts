// Source 2 skeletons and animation clips (AnimGraph 2, "NM"): model skeleton → NodeSkeleton,
// vnmskel_c bone list, vnmclip_c compressed poses (quaternions 48-bit, translation/scale 16-bit quantized) → NodeMotion.
// Layout after ValveResourceFormat (MIT): ModelAnimation2/AnimationClip.cs.
import { mulCol, quatMat, rigidInv } from '@gmvjs/core/math';
import { NodeSkeleton, type SkeletonNode } from '@gmvjs/core/skeleton';
import type { NodeChannel, NodeMotion } from '@gmvjs/core/types';
import { kvArr, kvNum, kvNums, kvObj, kvStr, readResource } from './resource';
import type { KV } from './kv3';

/** [x, y, z, w] (Source 2) → [w, x, y, z] (core). */
const wxyz = (q: number[]) => [q[3] ?? 1, q[0] ?? 0, q[1] ?? 0, q[2] ?? 0];

export interface ModelSkeleton { skeleton: NodeSkeleton; names: string[] }

/** The model's own skeleton (DATA m_modelSkeleton): bind pose from parent-space positions and rotations. */
export function modelSkeleton(data: Record<string, KV>): ModelSkeleton | null {
  const s = kvObj(data.m_modelSkeleton);
  const names = kvArr(s?.m_boneName).map((v) => kvStr(v));
  if (!s || !names.length) return null;
  const parents = kvNums(s.m_nParent), pos = kvArr(s.m_bonePosParent).map((v) => kvNums(v)), rot = kvArr(s.m_boneRotParent).map((v) => kvNums(v));
  const scl = kvNums(s.m_boneScaleParent);
  const local = names.map((_, i) => quatMat(wxyz(rot[i] ?? [0, 0, 0, 1]), pos[i] ?? [0, 0, 0], [scl[i] ?? 1, scl[i] ?? 1, scl[i] ?? 1]));
  const world: Float64Array[] = [];
  for (let i = 0; i < names.length; i++) { const p = parents[i] ?? -1; world.push(p >= 0 && p < i ? mulCol(world[p]!, local[i]!) : local[i]!); }
  const nodes: SkeletonNode[] = names.map((name, i) => ({ name, parent: parents[i] ?? -1, local: local[i]!, offset: rigidInv(world[i]!) }));
  return { skeleton: new NodeSkeleton(nodes), names };
}

/** Bone names of an NM skeleton (vnmskel_c). */
export function nmSkeletonBones(u8: Uint8Array): string[] {
  const d = kvObj(readResource(u8).kv('DATA'));
  return kvArr(d?.m_boneIDs).map((v) => kvStr(v));
}

const QMIN = -1 / Math.SQRT2, QLEN = 2 / Math.SQRT2;

export interface NmClip { skeleton: string; frames: number; duration: number; additive: boolean; motion: (bones: string[], map: Map<string, number>, name: string) => NodeMotion }

/** Parse a vnmclip_c; the motion is built against the clip skeleton's bone names and the model's name → bone index map. */
export function readNmClip(u8: Uint8Array): NmClip {
  const d = kvObj(readResource(u8).kv('DATA'));
  if (!d) throw new Error('vnmclip: нет данных');
  const frames = Math.max(1, kvNum(d.m_nNumFrames)), duration = kvNum(d.m_flDuration);
  const settings = kvArr(d.m_trackCompressionSettings).map((v) => kvObj(v)!);
  const raw = d.m_compressedPoseData;
  // a binary blob, or a typed array of UINT8 (read as numbers)
  const data = raw instanceof Uint8Array ? raw : ArrayBuffer.isView(raw) ? Uint8Array.from(raw as unknown as ArrayLike<number>) : new Uint8Array(0);
  const words = new Uint16Array(data.buffer.slice(data.byteOffset, data.byteOffset + (data.byteLength & ~1)));
  const offsets = kvNums(d.m_compressedPoseOffsets);
  const range = (o: Record<string, KV> | null, k: string) => { const r = kvObj(o?.[k]); return [kvNum(r?.m_flRangeStart), kvNum(r?.m_flRangeLength)] as const; };
  const tracks = settings.map((s) => ({
    tx: range(s, 'm_translationRangeX'), ty: range(s, 'm_translationRangeY'), tz: range(s, 'm_translationRangeZ'), sc: range(s, 'm_scaleRange'),
    q: wxyz(kvNums(s.m_constantRotation)), rs: s.m_bIsRotationStatic === true, ts: s.m_bIsTranslationStatic === true, ss: s.m_bIsScaleStatic === true,
  }));
  return {
    skeleton: kvStr(d.m_skeleton), frames, duration, additive: d.m_bIsAdditive === true,
    motion(bones, map, name) {
      const chan = new Map<number, NodeChannel>();
      const keys = tracks.map(() => ({ pos: [] as Array<[number, number[]]>, rot: [] as Array<[number, number[]]>, scl: [] as Array<[number, number[]]> }));
      const un = (v: number, r: readonly [number, number]) => (v / 65535) * r[1] + r[0];
      for (let f = 0; f < frames; f++) {
        let p = offsets[f] ?? 0;
        tracks.forEach((t, i) => {
          let q = t.q, pos = [t.tx[0], t.ty[0], t.tz[0]], s = t.sc[0];
          if (!t.rs) {
            const a = words[p]!, b = words[p + 1]!, c = words[p + 2]!;
            const v = [(a & 0x7fff) * (QLEN / 0x7fff) + QMIN, (b & 0x7fff) * (QLEN / 0x7fff) + QMIN, c * (QLEN / 0x7fff) + QMIN];
            const w = Math.sqrt(Math.max(0, 1 - v[0]! * v[0]! - v[1]! * v[1]! - v[2]! * v[2]!));
            const largest = ((a >> 14) & 2) | (b >> 15);
            // x y z w with the reconstructed component at the index it was omitted from
            const xyzw = largest === 0 ? [w, v[0]!, v[1]!, v[2]!] : largest === 1 ? [v[0]!, w, v[1]!, v[2]!] : largest === 2 ? [v[0]!, v[1]!, w, v[2]!] : [v[0]!, v[1]!, v[2]!, w];
            q = wxyz(xyzw);
            p += 3;
          }
          if (!t.ts) { pos = [un(words[p]!, t.tx), un(words[p + 1]!, t.ty), un(words[p + 2]!, t.tz)]; p += 3; }
          if (!t.ss) { s = un(words[p]!, t.sc); p += 1; }
          const k = keys[i]!;
          k.rot.push([f, q]); k.pos.push([f, pos]);
          if (Math.abs(s - 1) > 1e-4 || k.scl.length) k.scl.push([f, [s, s, s]]);
        });
      }
      tracks.forEach((_, i) => {
        const bi = map.get(bones[i] ?? '');
        if (bi === undefined) return;
        const k = keys[i]!;
        chan.set(bi, { pos: k.pos, rot: k.rot, scl: k.scl.length === frames ? k.scl : null });
      });
      const tps = duration > 0 ? (frames - 1) / duration : 30;
      return { kind: 'node', name, tps, chan, duration: frames > 1 ? (frames - 1) / tps : 0, frames };
    },
  };
}
