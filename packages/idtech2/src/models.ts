// id Tech 2: Quake MDL and Quake II MD2 — per-frame vertex animation.
import { cstr, decodeText } from '@gmvjs/core/binary';
import { boundsOf, computeNormals, makeIndices, skinnedBounds, sumTris } from '@gmvjs/core/geometry';
import { mulCol, quatMat, rigidInv } from '@gmvjs/core/math';
import { NodeSkeleton, type SkeletonNode } from '@gmvjs/core/skeleton';
import type { Mesh, Model, Motion, NodeChannel, NodeMotion, VertexMotion } from '@gmvjs/core/types';

import { frameMesh, frameModel, type FrameMesh } from './frames';

// ---------- Quake II: MD2 ----------
export function loadMd2(buf: ArrayBuffer): Model {
  const dv = new DataView(buf), u8 = new Uint8Array(buf);
  if (buf.byteLength < 68 || dv.getUint32(0, true) !== 0x32504449 || dv.getInt32(4, true) !== 8) throw new Error('Не MD2 (IDP2 v8)');
  const I = (o: number) => dv.getInt32(o, true);
  const skinW = I(8), skinH = I(12), frameSize = I(16), nSkins = I(20), nTris = I(32), nFrames = I(40);
  const oSkins = I(44), oSt = I(48), oTris = I(52), oFrames = I(56);
  const map = new Map<number, number>(), xyzOf: number[] = [], stOf: number[] = [], indices: number[] = [];
  for (let t = 0; t < nTris; t++)
    for (let c = 0; c < 3; c++) {
      const xi = dv.getUint16(oTris + t * 12 + c * 2, true), si = dv.getUint16(oTris + t * 12 + 6 + c * 2, true), key = xi + si * 65536;
      let v = map.get(key);
      if (v === undefined) { v = xyzOf.length; map.set(key, v); xyzOf.push(xi); stOf.push(si); }
      indices.push(v);
    }
  const nv = xyzOf.length, uv = new Float32Array(nv * 2);
  for (let v = 0; v < nv; v++) { uv[v * 2] = dv.getInt16(oSt + stOf[v]! * 4, true) / skinW; uv[v * 2 + 1] = dv.getInt16(oSt + stOf[v]! * 4 + 2, true) / skinH; }
  const framePos: Float32Array[] = [], names: string[] = [];
  for (let f = 0; f < nFrames; f++) {
    const b = oFrames + f * frameSize;
    const sc = [dv.getFloat32(b, true), dv.getFloat32(b + 4, true), dv.getFloat32(b + 8, true)], tr = [dv.getFloat32(b + 12, true), dv.getFloat32(b + 16, true), dv.getFloat32(b + 20, true)];
    names.push(cstr(u8, b + 24, 16));
    const pos = new Float32Array(nv * 3);
    for (let v = 0; v < nv; v++) { const o = b + 40 + xyzOf[v]! * 4; for (let k = 0; k < 3; k++) pos[v * 3 + k] = u8[o + k]! * sc[k]! + tr[k]!; }
    framePos.push(pos);
  }
  if (!framePos.length) throw new Error('В MD2 нет кадров');
  const skin = nSkins ? cstr(u8, oSkins, 64) : '';
  const m = frameMesh('md2', skin, uv, indices, framePos);
  return frameModel([m], names, 10, [`Quake II MD2: вершин ${nv}, треугольников ${nTris}, кадров ${nFrames}`, skin ? `Скин: ${skin}` : 'Скин не указан (выберите текстуру вручную)']);
}

// ---------- Quake: MDL ----------
export function loadMdl(buf: ArrayBuffer, palette: Uint8Array | null): Model {
  const dv = new DataView(buf), u8 = new Uint8Array(buf);
  if (buf.byteLength < 84 || dv.getUint32(0, true) !== 0x4f504449 || dv.getInt32(4, true) !== 6) throw new Error('Не MDL (IDPO v6)');
  const F = (o: number) => dv.getFloat32(o, true), I = (o: number) => dv.getInt32(o, true);
  const sc = [F(8), F(12), F(16)], tr = [F(20), F(24), F(28)], nSkins = I(48), sw = I(52), sh = I(56), nV = I(60), nT = I(64), nF = I(68);
  let p = 84, skin: Uint8Array | null = null;
  for (let i = 0; i < nSkins; i++) {
    const group = I(p);
    p += 4;
    if (group === 0) { if (!skin) skin = u8.slice(p, p + sw * sh); p += sw * sh; }
    else { const n = I(p); p += 4 + n * 4; if (!skin) skin = u8.slice(p, p + sw * sh); p += n * sw * sh; }
  }
  const st: Array<{ seam: number; s: number; t: number }> = [];
  for (let i = 0; i < nV; i++, p += 12) st.push({ seam: I(p), s: I(p + 4), t: I(p + 8) });
  const tris: Array<{ front: number; v: number[] }> = [];
  for (let i = 0; i < nT; i++, p += 16) tris.push({ front: I(p), v: [I(p + 4), I(p + 8), I(p + 12)] });
  const map = new Map<number, number>(), vOf: number[] = [], uvArr: number[] = [], indices: number[] = [];
  for (const t of tris)
    for (const vi of t.v) {
      const back = !t.front && st[vi]!.seam, key = vi * 2 + (back ? 1 : 0);
      let v = map.get(key);
      if (v === undefined) { v = vOf.length; map.set(key, v); vOf.push(vi); uvArr.push((st[vi]!.s + (back ? sw / 2 : 0) + 0.5) / sw, (st[vi]!.t + 0.5) / sh); }
      indices.push(v);
    }
  const frames: Float32Array[] = [], names: string[] = [];
  const readFrame = (q: number) => {
    names.push(cstr(u8, q + 8, 16));
    const pos = new Float32Array(vOf.length * 3);
    for (let v = 0; v < vOf.length; v++) for (let k = 0; k < 3; k++) pos[v * 3 + k] = u8[q + 24 + vOf[v]! * 4 + k]! * sc[k]! + tr[k]!;
    frames.push(pos);
    return q + 24 + nV * 4;
  };
  for (let f = 0; f < nF; f++) {
    const type = I(p);
    p += 4;
    if (type === 0) p = readFrame(p);
    else { const n = I(p); p += 4 + 8 + n * 4; for (let k = 0; k < n; k++) p = readFrame(p); }
  }
  if (!frames.length) throw new Error('В MDL нет кадров');
  const m = frameMesh('mdl', '', Float32Array.from(uvArr), indices, frames);
  const rgba = new Uint8Array(sw * sh * 4);
  if (skin)
    for (let i = 0; i < sw * sh; i++) {
      const c = skin[i]!;
      if (palette) { rgba[i * 4] = palette[c * 3]!; rgba[i * 4 + 1] = palette[c * 3 + 1]!; rgba[i * 4 + 2] = palette[c * 3 + 2]!; }
      else rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = c;
      rgba[i * 4 + 3] = 255;
    }
  m.image = { width: sw, height: sh, rgba };
  return frameModel([m], names, 10, [`Quake MDL: вершин ${vOf.length}, треугольников ${nT}, кадров ${frames.length}`,
    palette ? 'Палитра: gfx/palette.lmp' : 'Палитра Quake не найдена (откройте pak0.pak) — текстура в градациях серого']);
}

