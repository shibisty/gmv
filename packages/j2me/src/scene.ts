// M3G scene graph → Model: every Node is a skeleton node (local = T · R · S · M, the JSR-184 order); plain meshes
// follow their node rigidly, SkinnedMesh vertices are blended between bone references with the at-rest pose taken
// from the loaded transforms (as SkinnedMesh.addTransform does); AnimationTracks of nodes grouped by
// AnimationController become animations (TRANSLATION / ORIENTATION / SCALE, times in ms).
import { computeNormals, skinnedBounds } from '@gmvjs/core/geometry';
import { mulCol, transpose } from '@gmvjs/core/math';
import { NodeSkeleton, type SkeletonNode } from '@gmvjs/core/skeleton';
import type { DecodedImage, Mesh, Model, NodeChannel, NodeMotion } from '@gmvjs/core/types';
import {
  PROP, T, TYPE_NAME, type AppearanceO, type CompositingO, type ControllerO, type GroupO, type Image2DO, type KeySeqO, type M3GFile, type MaterialO,
  type MeshO, type NodeO, type Texture2DO, type TrackO, type TransformableO, type TriStripO, type VertexArrayO, type VertexBufferO,
} from './m3g';

const IMG = { ALPHA: 96, LUMINANCE: 97, LUMINANCE_ALPHA: 98, RGB: 99, RGBA: 100 } as const;
const BLEND = { ALPHA: 64, ALPHA_ADD: 65, MODULATE: 66, MODULATE_X2: 67, REPLACE: 68 } as const;

/** Image2D → RGBA (palette entries have the image format; pixels are then 8-bit indices). */
export function decodeImage2D(im: Image2DO): DecodedImage | null {
  const bpp = im.format === IMG.RGBA ? 4 : im.format === IMG.RGB ? 3 : im.format === IMG.LUMINANCE_ALPHA ? 2 : 1;
  const n = im.width * im.height;
  if (!n || n > 4096 * 4096) return null;
  const rgba = new Uint8Array(n * 4);
  const pal = im.palette.length ? im.palette : null;
  if (pal ? im.pixels.length < n : im.pixels.length < n * bpp) return null;
  for (let i = 0; i < n; i++) {
    const src = pal ? pal : im.pixels, o = pal ? im.pixels[i]! * bpp : i * bpp, d = i * 4;
    switch (im.format) {
      case IMG.ALPHA: rgba[d] = rgba[d + 1] = rgba[d + 2] = 255; rgba[d + 3] = src[o]!; break;
      case IMG.LUMINANCE: rgba[d] = rgba[d + 1] = rgba[d + 2] = src[o]!; rgba[d + 3] = 255; break;
      case IMG.LUMINANCE_ALPHA: rgba[d] = rgba[d + 1] = rgba[d + 2] = src[o]!; rgba[d + 3] = src[o + 1]!; break;
      case IMG.RGB: rgba[d] = src[o]!; rgba[d + 1] = src[o + 1]!; rgba[d + 2] = src[o + 2]!; rgba[d + 3] = 255; break;
      default: rgba[d] = src[o]!; rgba[d + 1] = src[o + 1]!; rgba[d + 2] = src[o + 2]!; rgba[d + 3] = src[o + 3]!;
    }
  }
  return { width: im.width, height: im.height, rgba };
}

/** Node local matrix (column-major): T · R(angle, axis) · S · M. */
export function localMatrix(t: TransformableO): Float64Array {
  const a = (t.angle * Math.PI) / 180, l = Math.hypot(t.axis[0]!, t.axis[1]!, t.axis[2]!) || 1;
  const [x, y, z] = [t.axis[0]! / l, t.axis[1]! / l, t.axis[2]! / l], c = Math.cos(a), s = Math.sin(a), C = 1 - c;
  const R = [x * x * C + c, y * x * C + z * s, z * x * C - y * s, 0, x * y * C - z * s, y * y * C + c, z * y * C + x * s, 0, x * z * C + y * s, y * z * C - x * s, z * z * C + c, 0, 0, 0, 0, 1];
  const TRS = R.slice();
  for (let col = 0; col < 3; col++) for (let row = 0; row < 3; row++) TRS[col * 4 + row]! *= t.sc[col]!;
  TRS[12] = t.tr[0]!; TRS[13] = t.tr[1]!; TRS[14] = t.tr[2]!;
  return t.matrix ? mulCol(TRS, transpose(t.matrix)) : Float64Array.from(TRS);
}

const isNode = (type: number) => type === T.Group || type === T.World || type === T.Mesh || type === T.SkinnedMesh || type === T.MorphingMesh || type === T.Sprite || type === T.Camera || type === T.Light;
const isMesh = (type: number) => type === T.Mesh || type === T.SkinnedMesh || type === T.MorphingMesh;

function invert(m: ArrayLike<number>): Float64Array {
  const a = Array.from(m), o = new Float64Array(16);
  const [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = a as [number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number];
  const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10, b03 = a01 * a12 - a02 * a11;
  const b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12, b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30;
  const b08 = a20 * a33 - a23 * a30, b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
  let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  if (!det) { o[0] = o[5] = o[10] = o[15] = 1; return o; }
  det = 1 / det;
  o[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det; o[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
  o[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det; o[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
  o[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det; o[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
  o[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det; o[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
  o[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det; o[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
  o[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det; o[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
  o[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det; o[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
  o[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det; o[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
  return o;
}

export interface SceneOpts {
  label?: string;
  /** Images of external references (ExternalReference object index → decoded PNG). */
  external?: Map<number, DecodedImage>;
  /**
   * Texture for placeholder images (≤ 4×4 pixels, filled by the game's code at run time — Fishlabs atlases):
   * a guess made by the caller.
   */
  fallback?: { name: string; image: DecodedImage } | null;
}

export function m3gModel(f: M3GFile, opts: SceneOpts = {}): Model {
  const O = f.objects;
  const get = <X>(i: number, type?: number | number[]): X | null => {
    const o = O[i];
    if (!o) return null;
    if (type !== undefined && !(Array.isArray(type) ? type.includes(o.type) : o.type === type)) return null;
    return o as unknown as X;
  };
  // children of each node: Group.children, SkinnedMesh.skeleton
  const childrenOf = (o: NodeO): number[] => {
    const out: number[] = [];
    if ('children' in o) out.push(...(o as GroupO).children);
    const sk = (o as MeshO).skeleton;
    if (sk) out.push(sk);
    return out.filter((c) => O[c] && isNode(O[c]!.type));
  };
  const referenced = new Set<number>();
  for (const o of O) if (o && isNode(o.type)) for (const c of childrenOf(o as NodeO)) referenced.add(c);
  const worlds = O.filter((o) => o?.type === T.World).map((o) => o!.index);
  const roots = worlds.length ? worlds.filter((w) => !referenced.has(w)) : O.filter((o) => o && isNode(o.type) && !referenced.has(o.index)).map((o) => o!.index);

  // depth-first node list (parents first); a node reachable twice is kept once
  const nodeIndex = new Map<number, number>(), sk: SkeletonNode[] = [], objOf: number[] = [];
  const world: Float64Array[] = [];
  const visit = (oi: number, parent: number) => {
    if (nodeIndex.has(oi)) return;
    const o = O[oi] as NodeO, me = sk.length, local = localMatrix(o);
    nodeIndex.set(oi, me);
    objOf.push(oi);
    sk.push({ name: `${TYPE_NAME[o.type] ?? 'Node'} ${o.userID || oi}`, parent, local, offset: null, ...(isMesh(o.type) || o.type === T.Camera || o.type === T.Light ? { helper: true } : {}) });
    world.push(parent >= 0 ? mulCol(world[parent]!, local) : local);
    for (const c of childrenOf(o)) visit(c, me);
  };
  for (const r of roots) visit(r, -1);

  const meshes: Mesh[] = [];
  const imgCache = new Map<number, DecodedImage | null>();
  let tris = 0, skinnedCount = 0, sprites = 0;
  const info: string[] = [];
  for (const oi of objOf) {
    const o = O[oi]!;
    if (o.type === T.Sprite) { sprites++; continue; }
    if (!isMesh(o.type)) continue;
    const mo = o as MeshO, ni = nodeIndex.get(oi)!;
    const vb = get<VertexBufferO>(mo.vertexBuffer, T.VertexBuffer);
    const pa = vb ? get<VertexArrayO>(vb.positions, T.VertexArray) : null;
    if (!vb || !pa) continue;
    const n = pa.vertexCount, pc = pa.componentCount;
    const pos = new Float32Array(n * 3);
    for (let v = 0; v < n; v++) for (let k = 0; k < 3; k++) pos[v * 3 + k] = vb.posScale * (k < pc ? pa.values[v * pc + k]! : 0) + vb.posBias[k]!;
    const na = get<VertexArrayO>(vb.normals, T.VertexArray);
    let nor: Float32Array | null = null;
    if (na && na.vertexCount >= n && na.componentCount >= 3) {
      nor = new Float32Array(n * 3);
      const d = na.componentSize === 1 ? 127 : 32767;
      for (let v = 0; v < n; v++) {
        const x = na.values[v * na.componentCount]! / d, y = na.values[v * na.componentCount + 1]! / d, z = na.values[v * na.componentCount + 2]! / d, l = Math.hypot(x, y, z) || 1;
        nor[v * 3] = x / l; nor[v * 3 + 1] = y / l; nor[v * 3 + 2] = z / l;
      }
    }
    const tc = vb.texcoords[0], ta = tc ? get<VertexArrayO>(tc.array, T.VertexArray) : null;
    const uv = new Float32Array(n * 2);
    if (tc && ta) for (let v = 0; v < Math.min(n, ta.vertexCount); v++) for (let k = 0; k < 2; k++) uv[v * 2 + k] = tc.scale * ta.values[v * ta.componentCount + k]! + tc.bias[k]!;
    const ca = get<VertexArrayO>(vb.colors, T.VertexArray);
    let shade: Uint8Array | undefined;
    if (ca && ca.componentSize === 1 && ca.vertexCount >= n) {
      // colours are unsigned bytes stored as signed: multiply like the texture (×2 shading, 128 = unchanged)
      shade = new Uint8Array(n * 4);
      for (let v = 0; v < n; v++) for (let k = 0; k < 4; k++) shade[v * 4 + k] = k < ca.componentCount ? ((ca.values[v * ca.componentCount + k]! & 255) * 128 / 255) | 0 : 128;
    }
    // skinning: rigid (bone = own node, offset none) or blended between bone references
    const bone = new Float32Array(n * 4), weight = new Float32Array(n * 4);
    for (let v = 0; v < n; v++) { bone[v * 4] = ni; weight[v * 4] = 1; }
    if (mo.bones?.length) {
      skinnedCount++;
      const acc: Array<Array<[number, number]>> = Array.from({ length: n }, () => []);
      for (const b of mo.bones) {
        const bi = nodeIndex.get(b.node);
        if (bi === undefined || b.weight <= 0) continue;
        if (!sk[bi]!.offset) sk[bi]!.offset = mulCol(invert(world[bi]!), world[ni]!);
        for (let v = b.first; v < Math.min(n, b.first + b.count); v++) acc[v]!.push([bi, b.weight]);
      }
      for (let v = 0; v < n; v++) {
        const list = acc[v]!.sort((x, y) => y[1] - x[1]).slice(0, 4), sum = list.reduce((s, x) => s + x[1], 0);
        if (!sum) continue;
        bone.fill(0, v * 4, v * 4 + 4); weight.fill(0, v * 4, v * 4 + 4);
        list.forEach(([bi, w], k) => { bone[v * 4 + k] = bi; weight[v * 4 + k] = w / sum; });
      }
    }
    mo.submeshes.forEach((sm, si) => {
      const ib = get<TriStripO>(sm.indices, T.TriangleStripArray);
      if (!ib) return;
      const idx: number[] = [];
      let p = 0;
      for (const len of ib.strips) {
        for (let k = 0; k + 2 < len; k++) {
          const a = ib.indices[p + k]!, b = ib.indices[p + k + 1]!, c = ib.indices[p + k + 2]!;
          if (a === b || b === c || a === c || a >= n || b >= n || c >= n) continue;
          if (k & 1) idx.push(b, a, c); else idx.push(a, b, c);
        }
        p += len;
      }
      if (!idx.length) return;
      tris += idx.length / 3;
      const app = get<AppearanceO>(sm.appearance, T.Appearance);
      const tex = app?.textures.length ? get<Texture2DO>(app.textures[0]!, T.Texture2D) : null;
      let image: DecodedImage | null = null;
      if (tex) {
        if (!imgCache.has(tex.image)) { const im = get<Image2DO>(tex.image, T.Image2D); imgCache.set(tex.image, im ? decodeImage2D(im) : opts.external?.get(tex.image) ?? null); }
        image = imgCache.get(tex.image) ?? null;
      }
      let texKey = image ? `m3g:${opts.label ?? ''}:${tex!.image}` : '';
      if (tex && opts.fallback && (!image || image.width * image.height <= 16)) { image = opts.fallback.image; texKey = `m3g-guess:${opts.fallback.name}`; }
      const comp = app ? get<CompositingO>(app.compositing, T.CompositingMode) : null;
      const mat = app ? get<MaterialO>(app.material, T.Material) : null;
      const additive = comp?.blending === BLEND.ALPHA_ADD;
      const label = `${opts.label ? opts.label + ' · ' : ''}${TYPE_NAME[o.type]} ${mo.userID || oi}${mo.submeshes.length > 1 ? ` · ${si}` : ''}`;
      const m: Mesh = {
        name: label, texture: texKey, ...(image ? { image } : {}),
        vertexCount: n, pos, nor: nor ?? computeNormals(pos, idx), uv, bone, weight,
        indices: n > 65535 ? Uint32Array.from(idx) : Uint16Array.from(idx), skinned: true,
        ...(shade ? { vertexShade: shade } : {}),
        ...(!image && mat ? { color: mat.diffuse.slice(0, 3) } : !image && !shade ? { color: vb.defaultColor.slice(0, 3) } : {}),
        ...(comp && (comp.alphaThreshold > 0 || comp.blending === BLEND.ALPHA) && image ? { alphaTest: true } : {}),
        ...(!mo.render || additive ? { defaultHidden: true } : {}),
      };
      meshes.push(m);
    });
  }

  // animations: tracks of nodes grouped by controller
  const motions: NodeMotion[] = [];
  const byCtl = new Map<string | number, Array<{ node: number; track: TrackO; seq: KeySeqO }>>();
  const ctlKeys = new Map<string, number>();
  const ctlKey = (c: ControllerO) => { const k = `${c.speed}|${c.start}|${c.end}|${c.refSeq}|${c.refWorld}`; if (!ctlKeys.has(k)) ctlKeys.set(k, c.index); return k; };
  for (const [oi, ni] of nodeIndex) {
    for (const ti of O[oi]!.tracks) {
      const track = get<TrackO>(ti, T.AnimationTrack), seq = track ? get<KeySeqO>(track.sequence, T.KeyframeSequence) : null;
      if (!track || !seq || !seq.times.length) continue;
      if (track.property !== PROP.TRANSLATION && track.property !== PROP.ORIENTATION && track.property !== PROP.SCALE) continue;
      // exporters often give every track its own controller: controllers with the same timing are one animation
      const c = get<ControllerO>(track.controller, T.AnimationController);
      const key = c ? ctlKey(c) : 0;
      (byCtl.get(key) ?? byCtl.set(key, []).get(key)!).push({ node: ni, track, seq });
    }
  }
  let ci = 0;
  for (const [key, list] of byCtl) {
    const c = typeof key === 'string' ? get<ControllerO>(ctlKeys.get(key)!, T.AnimationController) : null;
    const chan = new Map<number, NodeChannel>();
    let dur = 0;
    for (const { node, track, seq } of list) {
      const ch = chan.get(node) ?? { pos: null, rot: null, scl: null };
      chan.set(node, ch);
      const keys: Array<[number, number[]]> = [];
      const cc = seq.components;
      for (let k = 0; k < seq.times.length; k++) {
        const v = Array.from(seq.values.subarray(k * cc, k * cc + cc));
        if (track.property === PROP.ORIENTATION) keys.push([seq.times[k]!, [v[3] ?? 1, v[0] ?? 0, v[1] ?? 0, v[2] ?? 0]]);
        else if (track.property === PROP.SCALE) keys.push([seq.times[k]!, cc >= 3 ? v.slice(0, 3) : [v[0]!, v[0]!, v[0]!]]);
        else keys.push([seq.times[k]!, [v[0] ?? 0, v[1] ?? 0, v[2] ?? 0]]);
      }
      if (track.property === PROP.ORIENTATION) ch.rot = keys; else if (track.property === PROP.SCALE) ch.scl = keys; else ch.pos = keys;
      dur = Math.max(dur, seq.duration, seq.times[seq.times.length - 1]!);
    }
    ci++;
    const speed = c && c.speed > 0 ? c.speed : 1;
    motions.push({ kind: 'node', name: c?.userID ? `анимация ${c.userID}` : `анимация ${ci}`, tps: 1000 * speed, chan, duration: dur / 1000 / speed, frames: Math.round(dur / 1000 * 30) + 1 } as NodeMotion);
  }

  if (!meshes.length) throw new Error(`M3G: нет мешей (объектов ${O.length - 1}${sprites ? `, спрайтов ${sprites}` : ''})`);
  const skeleton = new NodeSkeleton(sk);
  const vis = meshes.filter((m) => !m.defaultHidden);
  const counts = new Map<string, number>();
  for (const o of O) if (o) counts.set(TYPE_NAME[o.type] ?? String(o.type), (counts.get(TYPE_NAME[o.type] ?? String(o.type)) ?? 0) + 1);
  info.push(`M3G ${f.version}${f.authoring ? ` (${f.authoring})` : ''}: мешей ${meshes.length}, треугольников ${tris}, узлов ${sk.length}${skinnedCount ? `, со скиннингом ${skinnedCount}` : ''}${motions.length ? `, анимаций ${motions.length}` : ''}`);
  info.push(`Объекты: ${[...counts].filter(([k]) => k !== 'Header').map(([k, v]) => `${k} ${v}`).join(', ')}`);
  if (f.externals.length) info.push(`Внешние ссылки: ${f.externals.slice(0, 4).join(', ')}${f.externals.length > 4 ? '…' : ''}`);
  if (sprites) info.push(`Спрайты (${sprites}) не показываются`);
  return { meshes, skeleton, motions, bounds: skinnedBounds(skeleton, vis.length ? vis : meshes), defaultZUp: false, cameraYaw: 0, info };
}

