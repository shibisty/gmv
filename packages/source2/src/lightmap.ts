// CS2 baked lighting → one RGB8 lightmap for the viewer: irradiance (BC6H, indirect + sky) plus the sun
// (light_environment) through the baked shadow mask (direct_light_shadows), N·L rasterized in lightmap space.
// Geometry without lightmap coordinates (props lit by probes) gets a palette row: ambient + sun by N·L.
import { decodeBC6HBlock } from '@gmvjs/core/images/bc6h';
import type { Lightmap, Mesh } from '@gmvjs/core/types';
import { decodeVtex, vtexMip } from './texture';

export interface Sun { dir: [number, number, number]; color: [number, number, number]; shadowChannel: number }

/** Exposure: CS2 relies on auto-exposure; this maps a sunlit floor to about 1.2–1.5 in display units. */
const EXPOSURE = 0.55;
/** Lightmap byte for linear light: gamma-encoded, 127.5 = 1.0 (Lightmap.scale 2). */
const ENC = new Uint8Array(8192).map((_, i) => Math.min(255, Math.round(127.5 * Math.pow((i / 1024) * EXPOSURE, 1 / 2.2))));
const enc = (v: number) => ENC[v <= 0 ? 0 : v >= 7.999 ? 8191 : (v * 1024) | 0]!;
const srgbToLinear = (c: number) => { const x = c / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };

/** Sun from light_environment key/values: angles (pitch, yaw), color (sRGB 0..255), brightness. */
export function sunOf(angles: number[], color: number[], brightness: number, shadowChannel: number): Sun {
  const r = Math.PI / 180, p = (angles[0] ?? 50) * r, y = (angles[1] ?? 0) * r;
  // the light points along its forward vector; the direction towards the sun is the opposite
  const dir: [number, number, number] = [-Math.cos(p) * Math.cos(y), -Math.cos(p) * Math.sin(y), Math.sin(p)];
  const c = [0, 1, 2].map((k) => srgbToLinear(color[k] ?? 255) * brightness) as [number, number, number];
  return { dir, color: c, shadowChannel: Math.min(3, Math.max(0, shadowChannel)) };
}

/**
 * Bake into meshes' uv2 (raw map lightmap coordinates, or missing / negative for unlit parts): returns the lightmap;
 * uv2 are rewritten to its normalized coordinates (lightmap rows plus the palette rows below).
 */
export function bakeLightmap(meshes: Mesh[], uvScale: [number, number], irradiance: Uint8Array, shadows: Uint8Array | null, sun: Sun | null): Lightmap | null {
  const irr = vtexMip(irradiance, 4096);
  if (irr.info.format !== 19) return null;
  const W = irr.w, H = irr.h, PAL = 4, HT = H + PAL;
  const L = sun?.dir ?? [0, 0, 1];
  // pass 1: N·L per texel (0..254), 255 = no geometry
  const ndl = new Uint8Array(W * H).fill(255);
  for (const m of meshes) {
    const uv2 = m.uv2;
    if (!uv2) continue;
    const idx = m.indices, P = uv2, N = m.nor;
    for (let t = 0; t + 2 < idx.length; t += 3) {
      const a = idx[t]!, b = idx[t + 1]!, c = idx[t + 2]!;
      if (P[a * 2]! < 0 || P[b * 2]! < 0 || P[c * 2]! < 0) continue;
      const ax = P[a * 2]! * uvScale[0] * W - 0.5, ay = P[a * 2 + 1]! * uvScale[1] * H - 0.5;
      const bx = P[b * 2]! * uvScale[0] * W - 0.5, by = P[b * 2 + 1]! * uvScale[1] * H - 0.5;
      const cx = P[c * 2]! * uvScale[0] * W - 0.5, cy = P[c * 2 + 1]! * uvScale[1] * H - 0.5;
      const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      if (Math.abs(area) < 1e-9) continue;
      const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx)));
      const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(H - 1, Math.ceil(Math.max(ay, by, cy)));
      if ((x1 - x0 + 1) * (y1 - y0 + 1) > 1 << 22) continue;
      const na = N[a * 3]! * L[0] + N[a * 3 + 1]! * L[1] + N[a * 3 + 2]! * L[2];
      const nb = N[b * 3]! * L[0] + N[b * 3 + 1]! * L[1] + N[b * 3 + 2]! * L[2];
      const nc = N[c * 3]! * L[0] + N[c * 3 + 1]! * L[1] + N[c * 3 + 2]! * L[2];
      const inv = 1 / area, eps = -0.02;
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const w0 = ((bx - x) * (cy - y) - (by - y) * (cx - x)) * inv;
          const w1 = ((cx - x) * (ay - y) - (cy - y) * (ax - x)) * inv;
          const w2 = 1 - w0 - w1;
          if (w0 < eps || w1 < eps || w2 < eps) continue;
          const d = w0 * na + w1 * nb + w2 * nc;
          ndl[y * W + x] = Math.round(Math.max(0, Math.min(1, d)) * 254);
        }
    }
  }
  // grow the covered texels by two so bilinear sampling at chart borders reads lit values
  for (let pass = 0; pass < 2; pass++) {
    const src = ndl.slice();
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (src[i] !== 255) continue;
        const v = x + 1 < W && src[i + 1] !== 255 ? src[i + 1]! : x > 0 && src[i - 1] !== 255 ? src[i - 1]! : y + 1 < H && src[i + W] !== 255 ? src[i + W]! : y > 0 && src[i - W] !== 255 ? src[i - W]! : 255;
        if (v !== 255) ndl[i] = v;
      }
  }
  // the sun's visibility from the shadow mask (1 - channel)
  let vis: Uint8Array | null = null;
  if (shadows && sun) {
    try {
      const s = decodeVtex(shadows, W);
      if (s.width === W && s.height === H) vis = s.rgba!;
    } catch { /* unsupported shadow format: unshadowed sun */ }
  }
  // pass 2: irradiance block by block + the sun
  const out = new Uint8Array(W * HT * 3), px = new Float32Array(48);
  const sc = sun?.color ?? [0, 0, 0], ch = sun?.shadowChannel ?? 0;
  let sumR = 0, sumG = 0, sumB = 0, count = 0;
  for (let by = 0; by < H; by += 4)
    for (let bx = 0; bx < W; bx += 4) {
      decodeBC6HBlock(irr.src, irr.so + ((by >> 2) * (W >> 2) + (bx >> 2)) * 16, px);
      for (let y = 0; y < 4; y++)
        for (let x = 0; x < 4; x++) {
          const i = (by + y) * W + bx + x, q = (y * 4 + x) * 3, n = ndl[i]!;
          let r = px[q]!, g = px[q + 1]!, b = px[q + 2]!;
          if (n !== 255) {
            sumR += r; sumG += g; sumB += b; count++;
            const k = (n / 254) * (vis ? 1 - vis[i * 4 + ch]! / 255 : 1);
            r += sc[0] * k; g += sc[1] * k; b += sc[2] * k;
          }
          out[i * 3] = enc(r); out[i * 3 + 1] = enc(g); out[i * 3 + 2] = enc(b);
        }
    }
  // palette rows: average ambient + the sun by N·L (props are mostly outdoors, take it as 70% visible)
  const amb = count ? [sumR / count, sumG / count, sumB / count] : [0.3, 0.3, 0.3];
  // palette: PW texels of N·L 0..1, then (wide maps) the last 4 texels 1.0 for unlit surfaces (sky)
  const PW = W > 8 ? Math.min(256, W - 8) : W;
  for (let y = H; y < HT; y++)
    for (let x = 0; x < W; x++) {
      const k = (Math.min(PW - 1, x) / Math.max(1, PW - 1)) * 0.7, o = (y * W + x) * 3;
      for (let c = 0; c < 3; c++) out[o + c] = W > 8 && x >= W - 4 ? 128 : enc(amb[c]! + sc[c]! * k);
    }
  // uv2 → normalized lightmap coordinates; parts without lightmap coordinates → palette by their N·L
  const vPal = (H + PAL / 2) / HT;
  for (const m of meshes) {
    const n = m.vertexCount;
    let uv2 = m.uv2;
    if (!uv2) { uv2 = new Float32Array(n * 2).fill(-1); m.uv2 = uv2; }
    for (let i = 0; i < n; i++) {
      if (uv2[i * 2]! >= 0) { uv2[i * 2] = uv2[i * 2]! * uvScale[0]; uv2[i * 2 + 1] = uv2[i * 2 + 1]! * uvScale[1] * H / HT; continue; }
      const d = Math.max(0, m.nor[i * 3]! * L[0] + m.nor[i * 3 + 1]! * L[1] + m.nor[i * 3 + 2]! * L[2]);
      uv2[i * 2] = (Math.round(d * (PW - 1)) + 0.5) / W; uv2[i * 2 + 1] = vPal;
    }
  }
  return { width: W, height: HT, data: out, rgb: true, scale: 2 };
}

/** Lightmap coordinates of the texel that leaves a surface unchanged (sky). */
export const unlitUV = (lm: Lightmap): [number, number] => [(lm.width - 2) / lm.width, (lm.height - 2) / lm.height];
