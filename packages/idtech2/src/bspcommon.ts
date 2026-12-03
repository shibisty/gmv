// Shared parts of the Quake / Quake II BSP loaders: entities, angles, polygon faces → meshes by texture,
// the lightmap atlas (16-unit luxels, first light style), palette images.
import type { DecodedImage, Lightmap, Mesh } from '@gmvjs/core/types';

export type Ent = Map<string, string>;
export function parseEntities(text: string): Ent[] {
  const out: Ent[] = [];
  for (const block of text.match(/\{[^{}]*\}/g) ?? []) {
    const e: Ent = new Map();
    for (const m of block.matchAll(/"([^"]*)"\s+"([^"]*)"/g)) if (!e.has(m[1]!.toLowerCase())) e.set(m[1]!.toLowerCase(), m[2]!);
    out.push(e);
  }
  return out;
}
export const vec3 = (s: string | undefined, def = [0, 0, 0]): number[] => {
  const v = (s ?? '').trim().split(/\s+/).map(Number);
  return v.length >= 3 && v.slice(0, 3).every(Number.isFinite) ? v.slice(0, 3) : def;
};

/** Quake angles (pitch, yaw, roll in degrees) + translation → 4×4 by columns. */
export function angleMatrix(ang: number[], org: number[], scale = 1): number[] {
  const r = Math.PI / 180, [p, y, rl] = [ang[0]! * r, ang[1]! * r, ang[2]! * r];
  const sp = Math.sin(p), cp = Math.cos(p), sy = Math.sin(y), cy = Math.cos(y), sr = Math.sin(rl), cr = Math.cos(rl);
  return [cp * cy * scale, cp * sy * scale, -sp * scale, 0,
    (sr * sp * cy - cr * sy) * scale, (sr * sp * sy + cr * cy) * scale, sr * cp * scale, 0,
    (cr * sp * cy + sr * sy) * scale, (cr * sp * sy - sr * cy) * scale, cr * cp * scale, 0,
    org[0]!, org[1]!, org[2]!, 1];
}
/** Entity orientation: "angles" (pitch yaw roll) or "angle" (yaw; -1 up, -2 down). */
export function entAngles(e: Ent): number[] {
  if (e.has('angles')) return vec3(e.get('angles'));
  const a = +(e.get('angle') ?? 0) || 0;
  return a === -1 ? [-90, 0, 0] : a === -2 ? [90, 0, 0] : [0, a, 0];
}

/** 8-bit indexed pixels → RGBA through a 768-byte palette (grey without one); `transparent` index gets alpha 0. */
export function paletteImage(px: Uint8Array, w: number, h: number, pal: Uint8Array | null, transparent = -1): DecodedImage {
  const rgba = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const c = px[i]!;
    if (pal) { rgba[i * 4] = pal[c * 3]!; rgba[i * 4 + 1] = pal[c * 3 + 1]!; rgba[i * 4 + 2] = pal[c * 3 + 2]!; }
    else rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = c;
    rgba[i * 4 + 3] = c === transparent ? 0 : 255;
  }
  return { width: w, height: h, rgba };
}

export interface BspTex { name: string; width: number; height: number; image: DecodedImage | null }
export interface BspFace {
  verts: number[][];
  normal: number[];
  tex: number;
  /** Texture axes: s = dot(p, sv.xyz) + sv[3]. */
  sv: number[];
  tv: number[];
  /** Offset of the lightmap samples (first style), -1 without one. */
  light: number;
  /** Mesh group: faces with the same key and texture form one mesh. */
  group: string;
  alpha?: number;
  alphaTest?: boolean;
  hidden?: boolean;
}

export interface BuiltFaces { meshes: Mesh[]; lightmap: Lightmap | null; unlitUV: [number, number]; lit: number }

/**
 * Faces → meshes by (group, texture) and a lightmap atlas. `light` is the lighting lump with `bpp` bytes per luxel
 * (1 = Quake brightness, 3 = RGB). Values are kept as is and shown ×2 (overbright: 128 = the texture's own brightness).
 * Faces are clockwise (id convention): triangles are a reversed fan.
 */
export function buildFaces(faces: BspFace[], texs: BspTex[], light: Uint8Array | null, bpp: 1 | 3, label: string): BuiltFaces {
  const lmW = 1024;
  interface Slot { x: number; y: number; w: number; h: number; bs: number; bt: number }
  const slots = new Map<BspFace, Slot>();
  const list: Array<{ f: BspFace; s: Slot }> = [];
  if (light) for (const f of faces) {
    if (f.light < 0) continue;
    let s0 = Infinity, s1 = -Infinity, t0 = Infinity, t1 = -Infinity;
    for (const p of f.verts) {
      const s = p[0]! * f.sv[0]! + p[1]! * f.sv[1]! + p[2]! * f.sv[2]! + f.sv[3]!, t = p[0]! * f.tv[0]! + p[1]! * f.tv[1]! + p[2]! * f.tv[2]! + f.tv[3]!;
      s0 = Math.min(s0, s); s1 = Math.max(s1, s); t0 = Math.min(t0, t); t1 = Math.max(t1, t);
    }
    const bs = Math.floor(s0 / 16), bt = Math.floor(t0 / 16), w = Math.ceil(s1 / 16) - bs + 1, h = Math.ceil(t1 / 16) - bt + 1;
    if (w < 1 || h < 1 || w > 256 || h > 256 || f.light + w * h * bpp > light.length) continue;
    const s = { x: 0, y: 0, w, h, bs, bt };
    slots.set(f, s); list.push({ f, s });
  }
  list.sort((a, b) => b.s.h - a.s.h);
  let sx = 4, sy = 0, sh = 4;
  for (const { s } of list) {
    if (sx + s.w + 2 > lmW) { sx = 0; sy += sh + 2; sh = 0; }
    s.x = sx + 1; s.y = sy + 1; sx += s.w + 2; sh = Math.max(sh, s.h);
  }
  const lmH = list.length ? 1 << Math.ceil(Math.log2(sy + sh + 2)) : 0;
  let lightmap: Lightmap | null = null;
  if (light && lmH && lmH <= 8192) {
    const data = new Uint8Array(lmW * lmH * 3);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) data.fill(128, (y * lmW + x) * 3, (y * lmW + x) * 3 + 3);
    for (const { f, s } of list)
      for (let y = -1; y <= s.h; y++)
        for (let x = -1; x <= s.w; x++) {
          const cx = Math.min(s.w - 1, Math.max(0, x)), cy = Math.min(s.h - 1, Math.max(0, y)), so = f.light + (cy * s.w + cx) * bpp, o = ((s.y + y) * lmW + s.x + x) * 3;
          for (let k = 0; k < 3; k++) data[o + k] = light[so + (bpp === 3 ? k : 0)]!;
        }
    lightmap = { width: lmW, height: lmH, data, rgb: true, scale: 2 };
  } else slots.clear();
  const unlitUV: [number, number] = [1.5 / lmW, 1.5 / (lmH || 1)];

  interface Batch { pos: number[]; nor: number[]; uv: number[]; uv2: number[]; idx: number[]; f: BspFace }
  const batches = new Map<string, Batch>();
  for (const f of faces) {
    const t = texs[f.tex];
    if (!t || f.verts.length < 3) continue;
    const key = `${f.group}|${f.tex}`;
    let b = batches.get(key);
    if (!b) { b = { pos: [], nor: [], uv: [], uv2: [], idx: [], f }; batches.set(key, b); }
    const sl = slots.get(f), base = b.pos.length / 3, n = f.verts.length;
    for (const p of f.verts) {
      const s = p[0]! * f.sv[0]! + p[1]! * f.sv[1]! + p[2]! * f.sv[2]! + f.sv[3]!, tt = p[0]! * f.tv[0]! + p[1]! * f.tv[1]! + p[2]! * f.tv[2]! + f.tv[3]!;
      b.pos.push(p[0]!, p[1]!, p[2]!);
      b.nor.push(f.normal[0]!, f.normal[1]!, f.normal[2]!);
      b.uv.push(s / t.width, tt / t.height);
      if (sl) b.uv2.push((sl.x + s / 16 - sl.bs + 0.5) / lmW, (sl.y + tt / 16 - sl.bt + 0.5) / lmH);
      else b.uv2.push(unlitUV[0], unlitUV[1]);
    }
    for (let k = 1; k + 1 < n; k++) b.idx.push(base, base + k + 1, base + k);
  }
  const meshes: Mesh[] = [];
  for (const b of batches.values()) {
    const t = texs[b.f.tex]!, nv = b.pos.length / 3, alpha = b.f.alpha ?? 1;
    meshes.push({
      name: `${label} · ${t.name}${alpha < 1 ? ` (прозрачность ${Math.round(alpha * 100)}%)` : ''}`, texture: t.name, ...(t.image ? { image: t.image } : {}),
      vertexCount: nv, pos: Float32Array.from(b.pos), nor: Float32Array.from(b.nor), uv: Float32Array.from(b.uv),
      ...(lightmap ? { uv2: Float32Array.from(b.uv2) } : {}),
      ...(alpha < 1 ? { vertexAlpha: new Float32Array(nv).fill(alpha) } : {}),
      ...(b.f.alphaTest ? { alphaTest: true } : {}),
      ...(b.f.hidden ? { defaultHidden: true } : {}),
      bone: new Float32Array(0), weight: new Float32Array(0), indices: nv > 65535 ? Uint32Array.from(b.idx) : Uint16Array.from(b.idx), skinned: false,
    } as Mesh);
  }
  return { meshes, lightmap, unlitUV, lit: list.length };
}

/** Static copy of a mesh (first frame of a vertex-animated model) with constant lightmap coordinates. */
export function staticPart(m: Mesh, unlit: [number, number] | null): Mesh {
  const n = m.vertexCount;
  const { frames: _f, dynamic: _d, ...rest } = m as Mesh & { frames?: unknown; dynamic?: boolean };
  return { ...rest, pos: Float32Array.from(m.pos), nor: Float32Array.from(m.nor), bone: new Float32Array(0), weight: new Float32Array(0), skinned: false,
    ...(unlit ? { uv2: new Float32Array(n * 2).map((_, k) => unlit[k & 1]!) } : {}) } as Mesh;
}

/**
 * 2D sky cube around the level (Quake II R_DrawSkyBox, inherited by GoldSrc): sides ft +X, rt −Y, bk −X, lf +Y, up, dn,
 * images `<prefix><side>`; hidden by default (it closes the view from outside). `texture(side)` gives the image path
 * of a side or null when it is missing.
 */
export function skyCube(bounds: { min: number[]; max: number[] }, label: string, texture: (side: string) => string | null, unlit: [number, number] | null): Mesh[] {
  const c = [0, 1, 2].map((k) => (bounds.min[k]! + bounds.max[k]!) / 2);
  const s = 1.5 * Math.hypot(bounds.max[0]! - c[0]!, bounds.max[1]! - c[1]!, bounds.max[2]! - c[2]!) || 1000;
  const sides: Array<[string, number[], number[]]> = [['ft', [1, 0, 0], [0, -1, 0]], ['rt', [0, -1, 0], [-1, 0, 0]], ['bk', [-1, 0, 0], [0, 1, 0]], ['lf', [0, 1, 0], [1, 0, 0]]];
  const quads: Array<[string, (u: number, v: number) => number[], number[]]> = sides.map(([n, D, R]) => [n, (u: number, v: number) => [0, 1, 2].map((k) => c[k]! + s * (D[k]! + R[k]! * (2 * u - 1) + [0, 0, 1][k]! * (1 - 2 * v))), D]);
  quads.push(['up', (u, v) => [c[0]! + s * (2 * v - 1), c[1]! + s * (1 - 2 * u), c[2]! + s], [0, 0, 1]]);
  quads.push(['dn', (u, v) => [c[0]! + s * (1 - 2 * v), c[1]! + s * (1 - 2 * u), c[2]! - s], [0, 0, -1]]);
  const out: Mesh[] = [];
  for (const [n, P, D] of quads) {
    const tex = texture(n);
    if (!tex) continue;
    const uv = [0, 0, 1, 0, 1, 1, 0, 1], pos = new Float32Array(12);
    for (let i = 0; i < 4; i++) pos.set(P(uv[i * 2]!, uv[i * 2 + 1]!), i * 3);
    out.push({ name: `небо · ${label}${n}`, texture: tex, vertexCount: 4, pos, nor: new Float32Array(12).map((_, i) => -D[i % 3]!), uv: Float32Array.from(uv),
      ...(unlit ? { uv2: new Float32Array(8).map((_, k) => unlit[k & 1]!) } : {}),
      bone: new Float32Array(0), weight: new Float32Array(0), indices: Uint16Array.from([0, 2, 1, 0, 3, 2]), skinned: false, defaultHidden: true });
  }
  return out;
}
