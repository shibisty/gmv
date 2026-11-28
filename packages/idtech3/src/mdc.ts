// Return to Castle Wolfenstein / Enemy Territory MDC: MD3 with compressed frames. Each frame is a base frame
// (MD3-style int16 xyz / 64) plus, for compressed frames, an 8-bit-per-axis offset (×0.05, centred on 127).
// Layout from qfiles.h (mdcHeader_t / mdcSurface_t) and R_MDC_DecodeXyzCompressed.
import { cstr } from '@gmvjs/core/binary';
import type { Model } from '@gmvjs/core/types';
import { frameMesh, frameModel, type FrameMesh } from '@gmvjs/idtech2/frames';

export const MDC_IDENT = 0x43504449; // "IDPC"

export function loadMdc(buf: ArrayBuffer): Model {
  const dv = new DataView(buf), u8 = new Uint8Array(buf);
  if (buf.byteLength < 112 || dv.getUint32(0, true) !== MDC_IDENT) throw new Error('Не MDC (IDPC)');
  const version = dv.getInt32(4, true);
  if (version !== 2 && version !== 1) throw new Error(`MDC версии ${version} не поддержан`);
  const nFrames = dv.getInt32(76, true), nTags = dv.getInt32(80, true), nSurf = dv.getInt32(84, true), oSurf = dv.getInt32(104, true);
  const meshes: FrameMesh[] = [];
  let off = oSurf, tris = 0;
  for (let s = 0; s < nSurf && off + 124 <= buf.byteLength; s++) {
    const I = (o: number) => dv.getInt32(off + o, true);
    const name = cstr(u8, off + 4, 64), nComp = I(72), nBase = I(76), nSh = I(80), nV = I(84), nT = I(88);
    const oT = I(92), oSh = I(96), oSt = I(100), oXyz = I(104), oComp = I(108), oFB = I(112), oFC = I(116), end = I(120);
    const idx: number[] = [];
    for (let k = 0; k < nT * 3; k++) idx.push(dv.getInt32(off + oT + k * 4, true));
    const uv = new Float32Array(nV * 2);
    for (let k = 0; k < nV * 2; k++) uv[k] = dv.getFloat32(off + oSt + k * 4, true);
    const frames: Float32Array[] = [];
    for (let f = 0; f < nFrames; f++) {
      const bf = dv.getInt16(off + oFB + f * 2, true), cf = dv.getInt16(off + oFC + f * 2, true);
      const p = new Float32Array(nV * 3);
      if (bf >= 0 && bf < nBase)
        for (let v = 0; v < nV; v++) {
          const o = off + oXyz + (bf * nV + v) * 8;
          for (let k = 0; k < 3; k++) p[v * 3 + k] = dv.getInt16(o + k * 2, true) / 64;
        }
      if (cf >= 0 && cf < nComp)
        for (let v = 0; v < nV; v++) {
          const c = dv.getUint32(off + oComp + (cf * nV + v) * 4, true);
          for (let k = 0; k < 3; k++) p[v * 3 + k]! += (((c >>> (k * 8)) & 0xff) - 127) * 0.05;
        }
      frames.push(p);
    }
    if (!frames.length) frames.push(new Float32Array(nV * 3));
    meshes.push(frameMesh(name || `surface ${s}`, nSh ? cstr(u8, off + oSh, 64) : '', uv, idx, frames));
    tris += nT;
    off += end;
  }
  if (!meshes.length) throw new Error('В MDC нет поверхностей');
  const model = frameModel(meshes, Array.from({ length: nFrames }, () => ''), 20, [`RTCW / ET MDC: поверхностей ${meshes.length}, треугольников ${tris}, кадров ${nFrames}, тегов ${nTags}`]);
  if (nFrames > 1) model.motions = [{ kind: 'vertex', name: 'все кадры', start: 0, count: nFrames, fps: 20, duration: nFrames / 20 }];
  return model;
}
