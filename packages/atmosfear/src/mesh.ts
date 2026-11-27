// Geometry blocks → meshes: one mesh per block and material, vertices split by per-face UVs, smooth normals per source vertex.
import type { Mesh } from '@gmvjs/core/types';
import type { Shader } from './cfg';
import type { AtmosFile, GeoBlock } from './geometry';

/** Materials that are not drawn: volumes, portals, collision. */
const HIDDEN = /^(hidden|nomaterial|portal|collision|occluder|clip|trigger|invisible|skiptrace|shadow_?caster)|_volume$/i;
const HIDDEN_FX = /^(hidden|volume|portal|occluder|fog|shadow)/i;

export interface BuildOptions {
  shaders: Map<string, Shader>;
  /** Skinning to model bones (CMF with a skeleton): the bone count (indices past it, 0xFFFFFFFF, are dropped). */
  skin?: number;
  /** Per-corner colors as vertexShade (levels). */
  colors?: boolean;
  label?: string;
}

/** Material name, texture path and visibility of material `i` of a block. */
export function materialOf(file: AtmosFile, b: GeoBlock, i: number, shaders: Map<string, Shader>) {
  const name = b.shaders[i] ?? b.shaders[0] ?? file.entity ?? '';
  const sh = name ? shaders.get(name.toLowerCase()) : undefined;
  const tex = sh?.diffuse || (file.textures[i] ?? file.textures[0] ?? '').replace(/\\/g, '/').toLowerCase();
  const hidden = HIDDEN.test(name) || (!!sh && HIDDEN_FX.test(sh.effect.replace(/"/g, '')));
  return { name: name || tex.split('/').pop() || 'material', texture: tex, normal: sh?.normal ?? '', hidden, transparent: !!sh && /alpha|glass|ice|decal|blend/i.test(sh.effect) };
}

export function buildMeshes(file: AtmosFile, opts: BuildOptions): Mesh[] {
  const out: Mesh[] = [];
  file.blocks.forEach((b, bi) => {
    const nV = b.verts.length / 3, nF = b.faces.length / 4;
    // smooth normals per source vertex (quads split a→c)
    const vn = new Float32Array(nV * 3);
    const addN = (a: number, c: number, d: number) => {
      const P = b.verts;
      const ux = P[c * 3]! - P[a * 3]!, uy = P[c * 3 + 1]! - P[a * 3 + 1]!, uz = P[c * 3 + 2]! - P[a * 3 + 2]!;
      const vx = P[d * 3]! - P[a * 3]!, vy = P[d * 3 + 1]! - P[a * 3 + 1]!, vz = P[d * 3 + 2]! - P[a * 3 + 2]!;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const k of [a, c, d]) { vn[k * 3] += nx; vn[k * 3 + 1] += ny; vn[k * 3 + 2] += nz; }
    };
    const groups = new Map<number, number[]>();
    for (let f = 0; f < nF; f++) {
      const [a, bb, c, d] = [b.faces[f * 4]!, b.faces[f * 4 + 1]!, b.faces[f * 4 + 2]!, b.faces[f * 4 + 3]!];
      if (a >= nV || bb >= nV || c >= nV || d >= nV) continue;
      addN(a, c, bb);
      if (c !== d) addN(a, d, c);
      const m = b.faceMat?.[f] ?? 0;
      let g = groups.get(m);
      if (!g) { g = []; groups.set(m, g); }
      g.push(f);
    }
    for (let i = 0; i < nV; i++) { const l = Math.hypot(vn[i * 3]!, vn[i * 3 + 1]!, vn[i * 3 + 2]!) || 1; vn[i * 3] /= l; vn[i * 3 + 1] /= l; vn[i * 3 + 2] /= l; }
    for (const [mi, faces] of groups) {
      const mat = materialOf(file, b, mi, opts.shaders);
      const key = new Map<string, number>(), src: number[] = [], uvs: number[] = [], cols: number[] = [], idx: number[] = [];
      const corner = (f: number, k: number) => {
        const v = b.faces[f * 4 + k]!, u = b.uv[f * 8 + k] ?? 0, w = b.uv[f * 8 + 4 + k] ?? 0;
        const id = `${v}|${u}|${w}`;
        let n = key.get(id);
        if (n === undefined) {
          n = src.length; key.set(id, n); src.push(v); uvs.push(u, w);
          if (opts.colors && b.colors) cols.push(b.colors[(f * 4 + k) * 4]!, b.colors[(f * 4 + k) * 4 + 1]!, b.colors[(f * 4 + k) * 4 + 2]!, 255);
        }
        return n;
      };
      for (const f of faces) {
        const a = corner(f, 0), c1 = corner(f, 1), c2 = corner(f, 2);
        idx.push(a, c2, c1);
        if (b.faces[f * 4 + 3] !== b.faces[f * 4 + 2]) { const d = corner(f, 3); idx.push(a, d, c2); }
      }
      const n = src.length, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
      src.forEach((v, i) => { for (let k = 0; k < 3; k++) { pos[i * 3 + k] = b.verts[v * 3 + k]!; nor[i * 3 + k] = vn[v * 3 + k]!; } });
      let bone = new Float32Array(0), weight = new Float32Array(0);
      if (opts.skin && (b.bone0 || b.single)) {
        bone = new Float32Array(n * 4); weight = new Float32Array(n * 4);
        const nb = opts.skin;
        src.forEach((v, i) => {
          let b0 = b.bone0 ? b.bone0[v]! : b.single![v]!, w0 = b.bone0 ? (b.w0?.[v] ?? 1) : 1;
          let b1 = b.bone1 ? b.bone1[v]! : 0, w1 = b.bone1 ? (b.w1?.[v] ?? 0) : 0;
          if (b1 >= nb) w1 = 0;
          if (b0 >= nb) { if (w1 > 0) { b0 = b1; w0 = w1; w1 = 0; } else { b0 = 0; w0 = 1; } }
          const s = w0 + w1 || 1;
          bone[i * 4] = b0; weight[i * 4] = w0 / s;
          if (w1 > 0) { bone[i * 4 + 1] = b1; weight[i * 4 + 1] = w1 / s; }
        });
      }
      out.push({
        name: `${b.name ? b.name + ' · ' : opts.label ? opts.label + ' · ' : ''}${mat.name}`, texture: mat.texture || mat.name, material: mat.name,
        vertexCount: n, pos, nor, uv: Float32Array.from(uvs), bone, weight, indices: n > 65535 ? Uint32Array.from(idx) : Uint16Array.from(idx), skinned: bone.length > 0,
        ...(mat.normal ? { normalMap: mat.normal } : {}),
        ...(mat.hidden ? { defaultHidden: true } : {}),
        ...(cols.length ? { vertexShade: Uint8Array.from(cols) } : {}),
      });
      void bi;
    }
  });
  return out;
}
