// id Tech 3: Quake III MD3 — per-frame vertex animation (shared frame code is @gmvjs/idtech2/frames).
import { cstr, decodeText } from '@gmvjs/core/binary';
import { boundsOf, computeNormals, makeIndices, skinnedBounds, sumTris } from '@gmvjs/core/geometry';
import { mulCol, quatMat, rigidInv } from '@gmvjs/core/math';
import { NodeSkeleton, type SkeletonNode } from '@gmvjs/core/skeleton';
import type { Mesh, Model, Motion, NodeChannel, NodeMotion, VertexMotion } from '@gmvjs/core/types';

import { frameMesh, frameModel, type FrameMesh } from '@gmvjs/idtech2/frames';

// ---------- Quake III: MD3 ----------
export function loadMd3(buf: ArrayBuffer): Model {
  const dv = new DataView(buf), u8 = new Uint8Array(buf);
  if (buf.byteLength < 108 || dv.getUint32(0, true) !== 0x33504449 || dv.getInt32(4, true) !== 15) throw new Error('Не MD3 (IDP3 v15)');
  const nFrames = dv.getInt32(76, true), nTags = dv.getInt32(80, true), nSurf = dv.getInt32(84, true), oSurf = dv.getInt32(100, true);
  const meshes: FrameMesh[] = [];
  let off = oSurf, tris = 0;
  for (let s = 0; s < nSurf; s++) {
    const I = (o: number) => dv.getInt32(off + o, true);
    const name = cstr(u8, off + 4, 64), nF = I(72), nSh = I(76), nV = I(80), nT = I(84), oT = I(88), oSh = I(92), oSt = I(96), oX = I(100), end = I(104);
    const idx: number[] = [];
    for (let k = 0; k < nT * 3; k++) idx.push(dv.getInt32(off + oT + k * 4, true));
    const uv = new Float32Array(nV * 2);
    for (let k = 0; k < nV * 2; k++) uv[k] = dv.getFloat32(off + oSt + k * 4, true);
    const framePos: Float32Array[] = [];
    for (let f = 0; f < nF; f++) {
      const p = new Float32Array(nV * 3);
      for (let v = 0; v < nV; v++) { const o = off + oX + (f * nV + v) * 8; for (let k = 0; k < 3; k++) p[v * 3 + k] = dv.getInt16(o + k * 2, true) / 64; }
      framePos.push(p);
    }
    meshes.push(frameMesh(name || `surface ${s}`, nSh ? cstr(u8, off + oSh, 64) : '', uv, idx, framePos));
    tris += nT;
    off += end;
  }
  if (!meshes.length) throw new Error('В MD3 нет поверхностей');
  const names = Array.from({ length: nFrames }, () => '');
  const model = frameModel(meshes, names, 15, [`Quake III MD3: поверхностей ${meshes.length}, треугольников ${tris}, кадров ${nFrames}, тегов ${nTags}`, 'Теги (привязка частей игрока/оружия) не используются.']);
  if (nFrames > 1) model.motions = [{ kind: 'vertex', name: 'все кадры', start: 0, count: nFrames, fps: 15, duration: nFrames / 15 }];
  return model;
}

