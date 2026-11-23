// Synthetic GoldSrc files: WAD3 and BSP v30 (a few axis-aligned quads, textures, a lightmap, brush entities).
import { Bin } from './bin';

/** A miptex: name, size, all pixels = `color` palette index, palette entry k = (k, 255 - k, 7). */
export function miptex(name: string, w: number, h: number, color: number, withPixels = true): Uint8Array {
  const b = new Bin();
  b.fixed(name, 16).u32(w).u32(h);
  if (!withPixels) { b.u32(0).u32(0).u32(0).u32(0); return b.toU8(); }
  const m0 = 40, m1 = m0 + w * h, m2 = m1 + (w >> 1) * (h >> 1), m3 = m2 + (w >> 2) * (h >> 2);
  b.u32(m0).u32(m1).u32(m2).u32(m3);
  b.bytes(new Uint8Array(w * h + (w >> 1) * (h >> 1) + (w >> 2) * (h >> 2) + (w >> 3) * (h >> 3)).fill(color));
  b.u16(256);
  for (let k = 0; k < 256; k++) b.u8(k).u8(255 - k).u8(7);
  b.u16(0);
  return b.toU8();
}

export function makeWad3(textures: Uint8Array[], names: string[]): ArrayBuffer {
  const b = new Bin();
  b.ascii('WAD3').u32(textures.length).u32(0);
  const at: number[] = [];
  for (const t of textures) { at.push(b.pos); b.bytes(t); }
  const dir = b.pos;
  textures.forEach((t, i) => { b.i32(at[i]!).i32(t.length).i32(t.length).u8(0x43).u8(0).u16(0).fixed(names[i]!, 16); });
  b.patchU32(8, dir);
  return b.toArrayBuffer();
}

export interface BspQuad {
  /** 4 corners (counter-clockwise seen from the front; written clockwise as the game stores them). */
  v: number[][];
  normal: number[];
  /** texture index */
  tex: number;
  /** brush model: 0 world, 1.. entities */
  model?: number;
  /** no lightmap */
  special?: boolean;
}

/**
 * BSP v30: textures (embedded or WAD-only), quads by model, lightmap 2×2 luxels per quad filled with `light`, entities text.
 * `blueShift` swaps the entities and planes lumps (Half-Life: Blue Shift).
 */
export function makeBsp30(o: { textures: Uint8Array[]; quads: BspQuad[]; entities: string; light?: number; blueShift?: boolean }): ArrayBuffer {
  const verts: number[][] = [], planes: Array<[number[], number]> = [], edges: Array<[number, number]> = [[0, 0]], surfedges: number[] = [];
  const texinfo: Array<{ s: number[]; t: number[]; tex: number; flags: number }> = [], faces: number[][] = [];
  const models = new Map<number, number[]>();
  const lighting: number[] = [];
  o.quads.forEach((q, qi) => {
    const n = q.normal, d = n[0]! * q.v[0]![0]! + n[1]! * q.v[0]![1]! + n[2]! * q.v[0]![2]!;
    planes.push([n, d]);
    // texture axes: two axes perpendicular to the normal, 1 texel per unit
    const ax = Math.abs(n[2]!) > 0.5 ? [[1, 0, 0], [0, -1, 0]] : Math.abs(n[0]!) > 0.5 ? [[0, 1, 0], [0, 0, -1]] : [[1, 0, 0], [0, 0, -1]];
    texinfo.push({ s: [...ax[0]!, 0], t: [...ax[1]!, 0], tex: q.tex, flags: q.special ? 1 : 0 });
    const first = surfedges.length;
    // clockwise as stored: reverse of the counter-clockwise input
    const cw = [q.v[0]!, q.v[3]!, q.v[2]!, q.v[1]!];
    const vi = cw.map((p) => { verts.push(p); return verts.length - 1; });
    for (let k = 0; k < 4; k++) { edges.push([vi[k]!, vi[(k + 1) % 4]!]); surfedges.push(edges.length - 1); }
    const lightofs = q.special ? -1 : lighting.length;
    if (!q.special) {
      // luxel grid from the texture extents: quads here are 16×16 units at multiples of 16 -> 2×2 luxels
      for (let k = 0; k < 2 * 2; k++) lighting.push(o.light ?? 200, o.light ?? 200, o.light ?? 200);
    }
    faces.push([qi, 0, first, 4, qi, q.special ? 255 : 0, lightofs]);
    const m = q.model ?? 0;
    if (!models.has(m)) models.set(m, []);
    models.get(m)!.push(qi);
  });
  // faces sorted by model so each model has a contiguous range
  const order = [...models.keys()].sort((a, b) => a - b).flatMap((m) => models.get(m)!);
  const ranges = new Map<number, [number, number]>();
  let at = 0;
  for (const m of [...models.keys()].sort((a, b) => a - b)) { ranges.set(m, [at, models.get(m)!.length]); at += models.get(m)!.length; }

  const lump = (fill: (b: Bin) => void) => { const b = new Bin(); fill(b); return b.toU8(); };
  const L: Uint8Array[] = [];
  L[0] = lump((b) => b.ascii(o.entities).u8(0));
  L[1] = lump((b) => { for (const [n, d] of planes) b.f32s(...n, d).i32(0); });
  L[2] = lump((b) => {
    b.i32(o.textures.length);
    let off = 4 + o.textures.length * 4;
    for (const t of o.textures) { b.i32(off); off += t.length; }
    for (const t of o.textures) b.bytes(t);
  });
  L[3] = lump((b) => { for (const v of verts) b.f32s(...v); });
  L[4] = new Uint8Array(0); L[5] = new Uint8Array(0);
  L[6] = lump((b) => { for (const ti of texinfo) b.f32s(...ti.s, ...ti.t).i32(ti.tex).i32(ti.flags); });
  L[7] = lump((b) => { for (const qi of order) { const f = faces[qi]!; b.u16(f[0]!).u16(f[1]!).i32(f[2]!).u16(f[3]!).u16(f[4]!).u8(f[5]!).u8(255).u8(255).u8(255).i32(f[6]!); } });
  L[8] = Uint8Array.from(lighting);
  L[9] = new Uint8Array(0); L[10] = new Uint8Array(0); L[11] = new Uint8Array(0);
  L[12] = lump((b) => { for (const [a, c] of edges) b.u16(a).u16(c); });
  L[13] = lump((b) => { for (const s of surfedges) b.i32(s); });
  L[14] = lump((b) => {
    const max = Math.max(...models.keys());
    for (let m = 0; m <= max; m++) { const [first, num] = ranges.get(m) ?? [0, 0]; b.f32s(-1e4, -1e4, -1e4, 1e4, 1e4, 1e4, 0, 0, 0).i32(0).i32(0).i32(0).i32(0).i32(0).i32(first).i32(num); }
  });
  if (o.blueShift) [L[0], L[1]] = [L[1]!, L[0]!];
  const b = new Bin();
  b.i32(30);
  const dirAt = b.pos;
  b.zeros(15 * 8);
  for (let i = 0; i < 15; i++) {
    while (b.pos & 3) b.u8(0);
    const ofs = b.pos;
    b.bytes(L[i]!);
    b.patchI32(dirAt + i * 8, L[i]!.length ? ofs : 0).patchI32(dirAt + i * 8 + 4, L[i]!.length);
  }
  return b.toArrayBuffer();
}

/** GoldSrc sprite (IDSP v2), one frame w×h: palette of `colors` entries, pixels = index `color`; texFormat 3 — the last color is transparent. */
export function makeSprite(w: number, h: number, color: number, texFormat = 3, colors = 4): ArrayBuffer {
  const b = new Bin();
  b.ascii('IDSP').i32(2).i32(2).i32(texFormat).f32(Math.hypot(w, h) / 2).i32(w).i32(h).i32(1).f32(0).i32(0);
  b.u16(colors);
  for (let k = 0; k < colors; k++) b.u8(k * 10).u8(100).u8(200);
  b.i32(0).i32(-(w >> 1)).i32(h >> 1).i32(w).i32(h);
  b.bytes(new Uint8Array(w * h).fill(color));
  return b.toArrayBuffer();
}
