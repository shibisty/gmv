// GoldSrc (Half-Life 1, MDL "IDST" v10): skeleton, animations, external T.mdl / 01.mdl.
import { cstr } from '@gmvjs/core/binary';
import { boundsOf, computeNormals, makeIndices, skinnedBounds, sumTris } from '@gmvjs/core/geometry';
import { quatMat } from '@gmvjs/core/math';
import { NodeSkeleton, type SkeletonNode } from '@gmvjs/core/skeleton';
import type { LoadContext } from '@gmvjs/core/plugin';
import type { DecodedImage, Mesh, Model, Motion, NodeChannel, NodeMotion, VFile } from '@gmvjs/core/types';

// ================= GoldSrc =================
const angleQuat = (a: number[]): number[] => { // Quake AngleQuaternion -> [w,x,y,z]
  const sy = Math.sin(a[2]! * 0.5), cy = Math.cos(a[2]! * 0.5), sp = Math.sin(a[1]! * 0.5), cp = Math.cos(a[1]! * 0.5), sr = Math.sin(a[0]! * 0.5), cr = Math.cos(a[0]! * 0.5);
  return [cr * cp * cy + sr * sp * sy, sr * cp * cy - cr * sp * sy, cr * sp * cy + sr * cp * sy, cr * cp * sy - sr * sp * cy];
};
/** mstudioanimvalue_t RLE stream. */
function animValue(u8: Uint8Array, dv: DataView, base: number, off: number, frame: number): number {
  let p = base + off, k = frame, valid = u8[p]!, total = u8[p + 1]!, guard = 0;
  while (total <= k && total > 0 && guard++ < 4096) { k -= total; p += (valid + 1) * 2; valid = u8[p]!; total = u8[p + 1]!; }
  return dv.getInt16(valid > k ? p + (k + 1) * 2 : p + valid * 2, true);
}

export interface GoldsrcExtra { tex?: ArrayBuffer | null; seq?: Map<number, ArrayBuffer> }

export function loadGoldsrc(buf: ArrayBuffer, extra: GoldsrcExtra = {}): Model {
  const dv = new DataView(buf), u8 = new Uint8Array(buf), I = (o: number) => dv.getInt32(o, true), F = (o: number) => dv.getFloat32(o, true);
  if (buf.byteLength < 244 || I(0) !== 0x54534449 || I(4) !== 10) throw new Error('Не GoldSrc MDL (IDST v10)');
  const nBones = I(140), oBones = I(144), nSeq = I(164), oSeq = I(168), nSeqGroups = I(172), nTex = I(180), oTex = I(184), oSkin = I(200), nBody = I(204), oBody = I(208);
  if (!nBody && nTex) throw new Error('Это файл текстур GoldSrc (*T.mdl) — откройте основную модель, текстуры подхватятся сами');
  // textures: inside the file or in an external *T.mdl
  // the external *T.mdl holds both the textures and the skin table (skinref -> texture)
  let tb = { dv, u8, n: nTex, o: oTex, nSkinRef: I(192), oSkin };
  if (!nTex && extra.tex) {
    const d = new DataView(extra.tex);
    tb = { dv: d, u8: new Uint8Array(extra.tex), n: d.getInt32(180, true), o: d.getInt32(184, true), nSkinRef: d.getInt32(192, true), oSkin: d.getInt32(200, true) };
  }
  const skinTex = (ref: number) => (ref < tb.nSkinRef ? tb.dv.getInt16(tb.oSkin + ref * 2, true) : ref);
  const textures: Array<{ name: string; width: number; height: number; image: DecodedImage }> = [];
  for (let i = 0; i < tb.n; i++) {
    const o = tb.o + i * 80, flags = tb.dv.getInt32(o + 64, true), w = tb.dv.getInt32(o + 68, true), h = tb.dv.getInt32(o + 72, true), idx = tb.dv.getInt32(o + 76, true);
    const rgba = new Uint8Array(w * h * 4), pal = idx + w * h;
    for (let k = 0; k < w * h; k++) {
      const c = tb.u8[idx + k]!;
      rgba[k * 4] = tb.u8[pal + c * 3]!; rgba[k * 4 + 1] = tb.u8[pal + c * 3 + 1]!; rgba[k * 4 + 2] = tb.u8[pal + c * 3 + 2]!;
      rgba[k * 4 + 3] = flags & 0x40 && c === 255 ? 0 : 255;
    }
    textures.push({ name: cstr(tb.u8, o, 64), width: w, height: h, image: { width: w, height: h, rgba } });
  }
  // bones (bind = default values)
  const bones: Array<{ name: string; parent: number; val: number[]; sc: number[] }> = [];
  for (let i = 0; i < nBones; i++) {
    const o = oBones + i * 112, val: number[] = [], sc: number[] = [];
    for (let k = 0; k < 6; k++) { val.push(F(o + 64 + k * 4)); sc.push(F(o + 88 + k * 4)); }
    bones.push({ name: cstr(u8, o, 32), parent: I(o + 32), val, sc });
  }
  const nodes: SkeletonNode[] = bones.map((b) => ({ name: b.name, parent: b.parent, local: quatMat(angleQuat([b.val[3]!, b.val[4]!, b.val[5]!]), [b.val[0]!, b.val[1]!, b.val[2]!]), offset: null }));
  // geometry: submodel 0 of every body part
  const meshes: Mesh[] = [];
  for (let bp = 0; bp < nBody; bp++) {
    const nm = I(oBody + bp * 76 + 64), mi = I(oBody + bp * 76 + 72);
    if (!nm) continue;
    // submodel 0; if it is empty (gibs: "concgibs1" without meshes), the first non-empty one
    let m0 = mi;
    for (let k = 0; k < nm && !I(m0 + 72); k++) m0 = mi + (k + 1) * 112;
    if (m0 >= mi + nm * 112) continue;
    const nMesh = I(m0 + 72), oMesh = I(m0 + 76), oVInfo = I(m0 + 84), oVert = I(m0 + 88), oNorm = I(m0 + 100);
    for (let k = 0; k < nMesh; k++) {
      const mo2 = oMesh + k * 20, oTri = I(mo2 + 4), skinref = I(mo2 + 8), ti = skinTex(skinref);
      const tex = textures[ti] ?? { width: 256, height: 256, name: '', image: undefined };
      const map = new Map<string, number>(), pos: number[] = [], nor: number[] = [], uv: number[] = [], bone: number[] = [], tris: number[] = [];
      const vert = (vi: number, ni: number, s: number, t: number) => {
        const key = `${vi}|${ni}|${s}|${t}`;
        let v = map.get(key);
        if (v === undefined) {
          v = map.size; map.set(key, v);
          pos.push(F(oVert + vi * 12), F(oVert + vi * 12 + 4), F(oVert + vi * 12 + 8));
          nor.push(F(oNorm + ni * 12), F(oNorm + ni * 12 + 4), F(oNorm + ni * 12 + 8));
          uv.push(s / tex.width, t / tex.height);
          bone.push(u8[oVInfo + vi]!);
        }
        return v;
      };
      for (let p = oTri; ;) {
        let n = dv.getInt16(p, true);
        p += 2;
        if (n === 0) break;
        const fan = n < 0;
        n = Math.abs(n);
        const vs: number[] = [];
        for (let i = 0; i < n; i++, p += 8) vs.push(vert(dv.getInt16(p, true), dv.getInt16(p + 2, true), dv.getInt16(p + 4, true), dv.getInt16(p + 6, true)));
        for (let i = 2; i < n; i++) {
          if (fan) tris.push(vs[0]!, vs[i - 1]!, vs[i]!);
          else if (i & 1) tris.push(vs[i - 1]!, vs[i - 2]!, vs[i]!);
          else tris.push(vs[i - 2]!, vs[i - 1]!, vs[i]!);
        }
      }
      const nv = map.size, b4 = new Float32Array(nv * 4), w4 = new Float32Array(nv * 4);
      for (let v = 0; v < nv; v++) { b4[v * 4] = Math.min(bone[v]!, nBones - 1); w4[v * 4] = 1; }
      meshes.push({ name: `body ${bp} / mesh ${k}`, texture: tex.name, shader: '', image: tex.image, vertexCount: nv, pos: Float32Array.from(pos), nor: Float32Array.from(nor), uv: Float32Array.from(uv),
        bone: b4, weight: w4, indices: Uint16Array.from(tris), skinned: true });
    }
  }
  if (!meshes.length) throw new Error('В MDL нет геометрии');
  const sk = new NodeSkeleton(nodes), bounds = skinnedBounds(sk, meshes), motions: NodeMotion[] = [];
  for (let s = 0; s < nSeq; s++) {
    const o = oSeq + s * 176, label = cstr(u8, o, 32), fps = F(o + 32) || 30, frames = I(o + 56), animIdx = I(o + 124), group = I(o + 156);
    const ext = group === 0 ? null : extra.seq?.get(group);
    const src = group === 0 ? { dv, u8 } : ext ? { dv: new DataView(ext), u8: new Uint8Array(ext) } : null;
    if (!src || frames <= 0) continue;
    const chan = new Map<number, NodeChannel>();
    for (let b = 0; b < nBones; b++) {
      const base = animIdx + b * 12, offs: number[] = [];
      for (let j = 0; j < 6; j++) offs.push(src.dv.getUint16(base + j * 2, true));
      const pos: Array<[number, number[]]> = [], rot: Array<[number, number[]]> = [];
      for (let f = 0; f < frames; f++) {
        const v: number[] = [];
        for (let j = 0; j < 6; j++) v.push(bones[b]!.val[j]! + (offs[j] ? animValue(src.u8, src.dv, base, offs[j]!, f) * bones[b]!.sc[j]! : 0));
        pos.push([f, [v[0]!, v[1]!, v[2]!]]);
        rot.push([f, angleQuat([v[3]!, v[4]!, v[5]!])]);
      }
      chan.set(b, { pos, rot, scl: null });
    }
    motions.push({ kind: 'node', name: label, tps: fps, chan, duration: frames / fps, frames });
  }
  const info = [`GoldSrc MDL: костей ${nBones}, мешей ${meshes.length}, треугольников ${sumTris(meshes)}, текстур ${textures.length}`,
    `Анимаций: ${motions.length} из ${nSeq}${nSeqGroups > 1 && motions.length < nSeq ? ' (нет внешних файлов NN.mdl с остальными)' : ''}`];
  if (!nTex && !extra.tex) info.push('Текстуры во внешнем файле *T.mdl — выберите его вместе с моделью или откройте «Папку игры…»');
  return { meshes, skeleton: sk, motions, bounds, flipZ: false, defaultZUp: true, cameraYaw: Math.PI / 2, info };
}

// ================= Source 1 =================

/** GoldSrc .mdl: textures from an external *T.mdl and sequence groups *01.mdl… are taken from next to it. */
export async function loadGoldsrcMdl(main: VFile, ctx: LoadContext): Promise<Model> {
  const buf = await main.arrayBuffer(), dv = new DataView(buf);
  if (buf.byteLength < 8 || dv.getInt32(0, true) !== 0x54534449 || dv.getInt32(4, true) !== 10) throw new Error('Не GoldSrc MDL (нужна сигнатура IDST и версия 10)');
  const base = main.name.toLowerCase().replace(/\.mdl$/, ''), extra: GoldsrcExtra = { seq: new Map() }, nGroups = dv.getInt32(172, true);
  extra.tex = await ctx.sibling(base + 't.mdl');
  for (let g = 1; g < nGroups; g++) { const b = await ctx.sibling(`${base}${String(g).padStart(2, '0')}.mdl`); if (b) extra.seq!.set(g, b); }
  return loadGoldsrc(buf, extra);
}
