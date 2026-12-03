// Doom level lumps (doomdata.h) and graphics (r_data.c):
//   VERTEXES i16 x, y · LINEDEFS u16 v1, v2, flags, special, tag, sidenum[2] (0xFFFF: none)
//   SIDEDEFS i16 textureoffset, rowoffset, char top[8], bottom[8], mid[8], u16 sector
//   SECTORS  i16 floorheight, ceilingheight, char floorpic[8], ceilingpic[8], i16 lightlevel, special, tag
//   SEGS     u16 v1, v2, i16 angle, u16 linedef, i16 side, i16 offset · SSECTORS u16 numsegs, firstseg
//   NODES    i16 x, y, dx, dy, bbox[2][4], u16 children[2] (bit 15: a subsector) · THINGS i16 x, y, angle, type, flags
// Pictures (patches, sprites): i16 width, height, leftoffset, topoffset, u32 column offsets; a column is posts of
// u8 topdelta (0xFF ends), u8 length, a pad byte, the pixels, a pad byte. Flats: 64×64 bytes. Composite wall textures:
// TEXTURE1/2 = i32 count, i32 offsets; a texture is name[8], i32 masked, i16 width, height, i32 obsolete, i16 patch count,
// then per patch i16 originx, originy, patch (an index in PNAMES: i32 count, name[8]…), stepdir, colormap.
import { inflateZlib } from '@gmvjs/core/codecs/zlib';
import type { DecodedImage } from '@gmvjs/core/types';

export interface Sector {
  floor: number; ceil: number; floorPic: string; ceilPic: string; light: number; special: number; tag: number;
  /** Doom 64: RGB of the floor, ceiling, things, upper and lower walls. */
  colors?: number[][];
}
export interface Side { xoff: number; yoff: number; top: string; bottom: string; mid: string; sector: number }
export interface Line { v1: number; v2: number; flags: number; special: number; tag: number; front: number; back: number }
export interface Seg { v1: number; v2: number; line: number; side: number; offset: number }
/** Children: a node number, or −1 − subsector number. */
export interface Node { x: number; y: number; dx: number; dy: number; children: [number, number] }
export interface Thing { x: number; y: number; angle: number; type: number; flags: number; /** Doom 64: height above the floor. */ z?: number }
export interface DoomMap {
  name: string;
  verts: Float64Array; // x, y pairs
  lines: Line[]; sides: Side[]; sectors: Sector[]; segs: Seg[];
  subsectors: Array<{ count: number; first: number }>;
  nodes: Node[]; things: Thing[];
  /** Extended nodes read (XNOD / ZNOD), or a format not read (GL nodes): then the level has no floors. */
  extendedNodes?: { format: string; read: boolean };
  /** Doom 64: the level format, and the convex polygon (vertex numbers) of every subsector from LEAFS. */
  doom64?: boolean;
  leafs?: number[][];
}

/** Doom 64 EX / the remaster: levels name textures by this hash of the T_START…T_END lump names (wad::LumpHash). */
export function textureHash(name: string): number {
  let h = 1315423911;
  for (let i = 0; i < 8 && i < name.length; i++) h = (h ^ (((h << 5) >>> 0) + name.toUpperCase().charCodeAt(i) + (h >>> 2))) >>> 0;
  return h & 0xffff;
}

/**
 * A Doom 64 level (doomdata.h of Doom 64 EX): VERTEXES are 16.16 x, y; THINGS i16 x, y, z, angle, type, flags, tid;
 * LINEDEFS u16 v1, v2, u32 flags, i16 special, tag, u16 sides[2]; SIDEDEFS i16 offsets, u16 texture hashes ×3, sector;
 * SECTORS i16 heights, u16 flat hashes ×2, u16 colours ×5 (below 256 a grey level, else LIGHTS[n − 256]), special,
 * tag, flags; LIGHTS u8 r, g, b, a, i16 tag; LEAFS per subsector u16 count, then (u16 vertex, i16 seg) ×count.
 */
function parseMap64(name: string, lumps: Map<string, Uint8Array>, textures: readonly string[]): DoomMap {
  const need = (n: string) => { const l = lumps.get(n); if (!l) throw new Error(`${name}: нет лампа ${n}`); return l; };
  const rows = <T>(u8: Uint8Array, size: number, f: (d: DataView, o: number) => T) => { const d = dvOf(u8), out: T[] = []; for (let o = 0; o + size <= u8.length; o += size) out.push(f(d, o)); return out; };
  const byHash = new Map<number, string>();
  textures.forEach((t) => { const h = textureHash(t); if (!byHash.has(h)) byHash.set(h, t); });
  const tex = (h: number) => { const t = byHash.get(h) ?? textures[0] ?? '-'; return t === 'BLANK' || t === '?' ? '-' : t; };
  const vx = need('VERTEXES'), vd = dvOf(vx), verts = new Float64Array((vx.length >> 3) * 2);
  for (let i = 0; i < verts.length; i++) verts[i] = vd.getInt32(i * 4, true) / 65536;
  const lt = lumps.get('LIGHTS') ?? new Uint8Array(0), lights: number[][] = [];
  for (let o = 0; o + 6 <= lt.length; o += 6) lights.push([lt[o]!, lt[o + 1]!, lt[o + 2]!]);
  const colour = (c: number) => (c < 256 ? [c, c, c] : lights[c - 256] ?? [255, 255, 255]);
  const none = (x: number) => (x === 0xffff ? -1 : x);
  const child = (c: number) => (c & 0x8000 ? -1 - (c & 0x7fff) : c);
  const sd = need('SIDEDEFS'), sc = need('SECTORS');
  const leafs: number[][] = [], lf = lumps.get('LEAFS');
  if (lf) {
    const d = dvOf(lf);
    for (let p = 0; p + 2 <= lf.length;) {
      const n = d.getUint16(p, true), poly: number[] = [];
      p += 2;
      for (let k = 0; k < n && p + 4 <= lf.length; k++, p += 4) poly.push(d.getUint16(p, true));
      leafs.push(poly);
    }
  }
  return {
    name, verts, doom64: true, leafs,
    lines: rows(need('LINEDEFS'), 16, (d, o) => ({ v1: d.getUint16(o, true), v2: d.getUint16(o + 2, true), flags: d.getUint32(o + 4, true), special: d.getUint16(o + 8, true), tag: d.getUint16(o + 10, true), front: none(d.getUint16(o + 12, true)), back: none(d.getUint16(o + 14, true)) })),
    sides: rows(sd, 12, (d, o) => ({ xoff: d.getInt16(o, true), yoff: d.getInt16(o + 2, true), top: tex(d.getUint16(o + 4, true)), bottom: tex(d.getUint16(o + 6, true)), mid: tex(d.getUint16(o + 8, true)), sector: d.getUint16(o + 10, true) })),
    sectors: rows(sc, 24, (d, o) => ({ floor: d.getInt16(o, true), ceil: d.getInt16(o + 2, true), floorPic: tex(d.getUint16(o + 4, true)), ceilPic: tex(d.getUint16(o + 6, true)),
      colors: [0, 1, 2, 3, 4].map((k) => colour(d.getUint16(o + 8 + k * 2, true))), light: 255, special: d.getInt16(o + 18, true), tag: d.getInt16(o + 20, true) })),
    segs: rows(lumps.get('SEGS') ?? new Uint8Array(0), 12, (d, o) => ({ v1: d.getUint16(o, true), v2: d.getUint16(o + 2, true), line: d.getUint16(o + 6, true), side: d.getInt16(o + 8, true), offset: d.getInt16(o + 10, true) })),
    subsectors: rows(lumps.get('SSECTORS') ?? new Uint8Array(0), 4, (d, o) => ({ count: d.getUint16(o, true), first: d.getUint16(o + 2, true) })),
    nodes: rows(lumps.get('NODES') ?? new Uint8Array(0), 28, (d, o) => ({ x: d.getInt16(o, true), y: d.getInt16(o + 2, true), dx: d.getInt16(o + 4, true), dy: d.getInt16(o + 6, true), children: [child(d.getUint16(o + 24, true)), child(d.getUint16(o + 26, true))] as [number, number] })),
    things: rows(need('THINGS'), 14, (d, o) => ({ x: d.getInt16(o, true), y: d.getInt16(o + 2, true), z: d.getInt16(o + 4, true), angle: d.getInt16(o + 6, true), type: d.getInt16(o + 8, true), flags: d.getInt16(o + 10, true) })),
  };
}

const dvOf = (u8: Uint8Array) => new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
export const name8 = (u8: Uint8Array, o: number) => { let s = ''; for (let i = 0; i < 8 && u8[o + i]; i++) s += String.fromCharCode(u8[o + i]!); return s.toUpperCase(); };

export async function parseMap(name: string, lumps: Map<string, Uint8Array>, textures: readonly string[] = []): Promise<DoomMap> {
  if (lumps.has('LEAFS') || lumps.has('LIGHTS')) return parseMap64(name, lumps, textures);
  if (lumps.has('BEHAVIOR')) throw new Error(`${name}: уровень в формате Hexen (BEHAVIOR) пока не поддерживается`);
  const need = (n: string) => { const l = lumps.get(n); if (!l) throw new Error(`${name}: нет лампа ${n}`); return l; };
  const vx = need('VERTEXES'), v = dvOf(vx), orgVerts = vx.length >> 2;
  const rows = <T>(u8: Uint8Array, size: number, f: (d: DataView, o: number) => T) => { const d = dvOf(u8), out: T[] = []; for (let o = 0; o + size <= u8.length; o += size) out.push(f(d, o)); return out; };
  const ld = need('LINEDEFS'), sd = need('SIDEDEFS'), sc = need('SECTORS');
  const none = (x: number) => (x === 0xffff ? -1 : x);
  const sig = (n: string) => { const l = lumps.get(n); return l && l.length >= 4 ? String.fromCharCode(l[0]!, l[1]!, l[2]!, l[3]!) : ''; };
  const ext = [sig('NODES'), sig('SSECTORS'), sig('SEGS')].find((s) => /^(XNOD|ZNOD|XGLN|ZGLN|XGL2|ZGL2|XGL3|ZGL3|gNd\d)/.test(s));
  let segs: Seg[], subsectors: DoomMap['subsectors'], nodes: Node[], extra: number[] = [], extendedNodes: DoomMap['extendedNodes'];
  if (ext === 'XNOD' || ext === 'ZNOD') {
    const raw = lumps.get('NODES')!, x = ext === 'ZNOD' ? await inflateZlib(raw.subarray(4)) : raw.subarray(4);
    ({ segs, subsectors, nodes, extra } = readXnod(x, orgVerts));
    extendedNodes = { format: ext, read: true };
  } else if (ext) {
    segs = []; subsectors = []; nodes = []; extendedNodes = { format: ext, read: false };
  } else {
    const child = (c: number) => (c & 0x8000 ? -1 - (c & 0x7fff) : c);
    segs = rows(lumps.get('SEGS') ?? new Uint8Array(0), 12, (d, o) => ({ v1: d.getUint16(o, true), v2: d.getUint16(o + 2, true), line: d.getUint16(o + 6, true), side: d.getInt16(o + 8, true), offset: d.getInt16(o + 10, true) }));
    subsectors = rows(lumps.get('SSECTORS') ?? new Uint8Array(0), 4, (d, o) => ({ count: d.getUint16(o, true), first: d.getUint16(o + 2, true) }));
    nodes = rows(lumps.get('NODES') ?? new Uint8Array(0), 28, (d, o) => ({ x: d.getInt16(o, true), y: d.getInt16(o + 2, true), dx: d.getInt16(o + 4, true), dy: d.getInt16(o + 6, true), children: [child(d.getUint16(o + 24, true)), child(d.getUint16(o + 26, true))] as [number, number] }));
  }
  const verts = new Float64Array(orgVerts * 2 + extra.length);
  for (let i = 0; i < orgVerts * 2; i++) verts[i] = v.getInt16(i * 2, true);
  verts.set(extra, orgVerts * 2);
  return {
    name, verts, segs, subsectors, nodes, ...(extendedNodes ? { extendedNodes } : {}),
    lines: rows(ld, 14, (d, o) => ({ v1: d.getUint16(o, true), v2: d.getUint16(o + 2, true), flags: d.getUint16(o + 4, true), special: d.getUint16(o + 6, true), tag: d.getUint16(o + 8, true), front: none(d.getUint16(o + 10, true)), back: none(d.getUint16(o + 12, true)) })),
    sides: rows(sd, 30, (d, o) => ({ xoff: d.getInt16(o, true), yoff: d.getInt16(o + 2, true), top: name8(sd, o + 4), bottom: name8(sd, o + 12), mid: name8(sd, o + 20), sector: d.getUint16(o + 28, true) })),
    sectors: rows(sc, 26, (d, o) => ({ floor: d.getInt16(o, true), ceil: d.getInt16(o + 2, true), floorPic: name8(sc, o + 4), ceilPic: name8(sc, o + 12), light: d.getInt16(o + 20, true), special: d.getInt16(o + 22, true), tag: d.getInt16(o + 24, true) })),
    things: rows(need('THINGS'), 10, (d, o) => ({ x: d.getInt16(o, true), y: d.getInt16(o + 2, true), angle: d.getInt16(o + 4, true), type: d.getInt16(o + 6, true), flags: d.getInt16(o + 8, true) })),
  };
}

/**
 * ZDoom extended nodes (XNOD; ZNOD is the same compressed with zlib), after the signature: u32 original vertices,
 * u32 new vertices, new vertices as 16.16 x, y; u32 subsectors, u32 seg count each; u32 segs, each u32 v1, v2, u16 line,
 * u8 side; u32 nodes, each i16 x, y, dx, dy, bbox[2][4], u32 children (bit 31: a subsector).
 */
export function readXnod(u8: Uint8Array, orgVerts: number): { segs: Seg[]; subsectors: DoomMap['subsectors']; nodes: Node[]; extra: number[] } {
  const d = dvOf(u8);
  let p = 0;
  const u32 = () => { const x = d.getUint32(p, true); p += 4; return x; };
  const org = u32(), nNew = u32(), extra: number[] = [];
  for (let i = 0; i < nNew; i++) { extra.push(d.getInt32(p, true) / 65536, d.getInt32(p + 4, true) / 65536); p += 8; }
  // vertex numbers ≥ the count stated here are new vertices, placed right after the map's own ones
  const vert = (i: number) => (i < org ? i : orgVerts + (i - org));
  const subsectors: DoomMap['subsectors'] = [];
  let first = 0;
  for (let i = 0, n = u32(); i < n; i++) { const c = u32(); subsectors.push({ count: c, first }); first += c; }
  const segs: Seg[] = [];
  for (let i = 0, n = u32(); i < n; i++) { segs.push({ v1: vert(d.getUint32(p, true)), v2: vert(d.getUint32(p + 4, true)), line: d.getUint16(p + 8, true), side: u8[p + 10]!, offset: 0 }); p += 11; }
  const nodes: Node[] = [];
  const child = (c: number) => (c & 0x80000000 ? -1 - (c & 0x7fffffff) : c);
  for (let i = 0, n = u32(); i < n; i++) {
    nodes.push({ x: d.getInt16(p, true), y: d.getInt16(p + 2, true), dx: d.getInt16(p + 4, true), dy: d.getInt16(p + 6, true), children: [child(d.getUint32(p + 24, true)), child(d.getUint32(p + 28, true))] });
    p += 32;
  }
  return { segs, subsectors, nodes, extra };
}

/** An 8-bit picture: palette indices with 0..255 and −1 (transparent). */
export interface Picture { width: number; height: number; left: number; top: number; pixels: Int16Array }

export function readPicture(u8: Uint8Array): Picture | null {
  if (u8.length < 8) return null;
  const d = dvOf(u8), width = d.getInt16(0, true), height = d.getInt16(2, true);
  if (width <= 0 || height <= 0 || width > 4096 || height > 4096 || 8 + width * 4 > u8.length) return null;
  const pixels = new Int16Array(width * height).fill(-1);
  for (let x = 0; x < width; x++) {
    let p = d.getUint32(8 + x * 4, true), top = -1;
    while (p < u8.length && u8[p] !== 0xff) {
      const delta = u8[p]!, len = u8[p + 1]!;
      top = delta <= top ? top + delta : delta; // tall patches: a delta not above the last one is relative
      for (let i = 0; i < len && p + 3 + i < u8.length; i++) { const y = top + i; if (y < height) pixels[y * width + x] = u8[p + 3 + i]!; }
      p += len + 4;
    }
  }
  return { width, height, left: d.getInt16(4, true), top: d.getInt16(6, true), pixels };
}

export function toImage(pic: { width: number; height: number; pixels: Int16Array | Uint8Array }, pal: Uint8Array, opaque = false): DecodedImage {
  const n = pic.width * pic.height, rgba = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const c = pic.pixels[i]!;
    if (c < 0) { if (opaque) rgba[i * 4 + 3] = 255; continue; }
    rgba[i * 4] = pal[c * 3]!; rgba[i * 4 + 1] = pal[c * 3 + 1]!; rgba[i * 4 + 2] = pal[c * 3 + 2]!; rgba[i * 4 + 3] = 255;
  }
  return { width: pic.width, height: pic.height, rgba };
}

export interface TexDef { name: string; width: number; height: number; patches: Array<{ x: number; y: number; patch: string }> }

export function readPnames(u8: Uint8Array): string[] {
  const n = Math.min(dvOf(u8).getInt32(0, true), (u8.length - 4) >> 3), out: string[] = [];
  for (let i = 0; i < n; i++) out.push(name8(u8, 4 + i * 8));
  return out;
}

export function readTextures(u8: Uint8Array, pnames: readonly string[]): TexDef[] {
  const d = dvOf(u8), n = d.getInt32(0, true), out: TexDef[] = [];
  for (let i = 0; i < n && 4 + i * 4 + 4 <= u8.length; i++) {
    const o = d.getInt32(4 + i * 4, true);
    if (o < 0 || o + 22 > u8.length) continue;
    const count = d.getInt16(o + 20, true), patches: TexDef['patches'] = [];
    for (let k = 0; k < count && o + 22 + k * 10 + 10 <= u8.length; k++) {
      const q = o + 22 + k * 10, p = pnames[d.getInt16(q + 4, true)];
      if (p) patches.push({ x: d.getInt16(q, true), y: d.getInt16(q + 2, true), patch: p });
    }
    out.push({ name: name8(u8, o), width: d.getInt16(o + 12, true), height: d.getInt16(o + 14, true), patches });
  }
  return out;
}

/** R_GenerateComposite: patches drawn in order over a transparent canvas. */
export function composeTexture(def: TexDef, patch: (name: string) => Picture | null): { width: number; height: number; pixels: Int16Array; missing: number } {
  const { width, height } = def, pixels = new Int16Array(width * height).fill(-1);
  let missing = 0;
  for (const p of def.patches) {
    const pic = patch(p.patch);
    if (!pic) { missing++; continue; }
    for (let y = 0; y < pic.height; y++) {
      const ty = p.y + y;
      if (ty < 0 || ty >= height) continue;
      for (let x = 0; x < pic.width; x++) {
        const tx = p.x + x, c = pic.pixels[y * pic.width + x]!;
        if (tx >= 0 && tx < width && c >= 0) pixels[ty * width + tx] = c;
      }
    }
  }
  return { width, height, pixels, missing };
}
