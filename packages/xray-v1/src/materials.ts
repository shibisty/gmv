// Detail textures of X-Ray levels. The colour map of the terrain is stretched over the whole level (a 2048² texture over a
// kilometre), so up close it is blurred; the game multiplies it by repeating detail textures (colour × 2 × detail):
// - terrain: the blender of its shader in shaders.xr (BmmD) names four R2 layers (R2-R, R2-G, R2-B, R2-A), chosen per texel by
//   the RGBA of `<texture>_mask` (weights, normalized to their sum); without a mask, its one "Detail map";
// - any material: the detail texture and its scale from textures.ltx [association] (Shadow of Chernobyl, builds) or the .thm
//   of the texture (chunk 0x815; Clear Sky, Call of Pripyat).
// The scale (repeats per UV unit) comes from the association of the colour texture; 100 when there is none.
import type { LoadContext } from '@gmvjs/core/plugin';
import type { DecodedImage, Model } from '@gmvjs/core/types';

/** A terrain blender: its one detail map and the four R2 layers (empty when it has none). */
export interface TerrainBlender { detail: string; layers: string[] }

interface Chunk { id: number; data: Uint8Array }
function chunkList(u: Uint8Array): Chunk[] {
  const dv = new DataView(u.buffer, u.byteOffset, u.byteLength), out: Chunk[] = [];
  for (let p = 0; p + 8 <= u.length;) {
    const id = dv.getUint32(p, true), size = dv.getUint32(p + 4, true);
    if (p + 8 + size > u.length) break;
    out.push({ id, data: u.subarray(p + 8, p + 8 + size) });
    p += 8 + size;
  }
  return out;
}

const cp1251 = new TextDecoder('windows-1251');
const bytesOf = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));

function indexOf(hay: Uint8Array, needle: Uint8Array, from = 0): number {
  outer: for (let i = from; i + needle.length <= hay.length; i++) {
    for (let k = 0; k < needle.length; k++) if (hay[i + k] !== needle[k]) continue outer;
    return i;
  }
  return -1;
}

/**
 * The string value after a property label: `label\0`, up to 8 bytes of the property's own data, then a printable string of at
 * least 4 characters ending in \0 (the first label occurrence from `from` where this holds).
 */
function stringAfter(blk: Uint8Array, label: string, from = 0): string | null {
  const L = bytesOf(label + '\0');
  for (let i = indexOf(blk, L, from); i >= 0; i = indexOf(blk, L, i + 1)) {
    const p = i + L.length;
    for (let skip = 0; skip <= 8; skip++) {
      let e = p + skip;
      while (e < blk.length && blk[e]! >= 0x20 && blk[e]! <= 0x7e) e++;
      if (e - (p + skip) >= 4 && e < blk.length && blk[e] === 0) return cp1251.decode(blk.subarray(p + skip, e)).toLowerCase();
    }
  }
  return null;
}

/** shaders.xr: terrain blenders (the ones with a "Detail map") by shader name, lower case. */
export function parseShadersXr(u: Uint8Array): Map<string, TerrainBlender> {
  const out = new Map<string, TerrainBlender>();
  const blenders = chunkList(u).find((c) => c.id === 2);
  if (!blenders) return out;
  const DM = bytesOf('Detail map\0');
  for (const { data: blk } of chunkList(blenders.data)) {
    if (blk.length < 140) continue;
    const at = indexOf(blk, DM);
    if (at < 0) continue;
    const z = blk.indexOf(0, 8), name = cp1251.decode(blk.subarray(8, z < 0 || z > 136 ? 136 : z)).toLowerCase();
    const layers = ['R2-R', 'R2-G', 'R2-B', 'R2-A'].map((l) => stringAfter(blk, l)).filter((x): x is string => !!x);
    out.set(name, { detail: stringAfter(blk, 'Name', at) ?? '', layers: layers.length === 4 ? layers : [] });
  }
  return out;
}

/** textures.ltx [association]: `texture = detail, scale[, usage[diffuse…]]` → texture → [detail, scale] (diffuse details only). */
export function parseAssociations(text: string): Map<string, [string, number]> {
  const out = new Map<string, [string, number]>();
  const i = text.indexOf('[association]');
  if (i < 0) return out;
  for (const raw of text.slice(i + 13).split(/\r?\n/)) {
    const line = raw.split(';')[0]!.trim();
    if (line.startsWith('[')) break;
    const m = /^(\S+)\s*=\s*([^,\s]+)\s*,\s*([\d.]+)\s*(?:,\s*usage\[(\w+)\])?/.exec(line);
    if (m && (m[4] ?? 'diffuse').startsWith('diffuse')) out.set(m[1]!.toLowerCase(), [m[2]!.toLowerCase(), parseFloat(m[3]!)]);
  }
  return out;
}

/** .thm chunk 0x815: the detail texture and its scale. */
export function thmDetail(u: Uint8Array): [string, number] | null {
  const c = chunkList(u).find((x) => x.id === 0x815)?.data;
  if (!c || c.length <= 5) return null;
  const z = c.indexOf(0), name = cp1251.decode(c.subarray(0, z < 0 ? c.length - 4 : Math.min(z, c.length - 4))).toLowerCase();
  const scale = new DataView(c.buffer, c.byteOffset, c.byteLength).getFloat32(c.length - 4, true);
  return name && scale > 0.01 && scale < 4096 ? [name, scale] : null;
}

/** Halve an image (box filter) until its side is at most `max`. */
export function shrink(img: DecodedImage, max: number): DecodedImage {
  let { width: w, height: h } = img, src = img.rgba;
  if (!src) return img;
  while ((w > max || h > max) && w > 1 && h > 1) {
    const W = w >> 1, H = h >> 1, out = new Uint8Array(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const a = ((y * 2) * w + x * 2) * 4, b = a + w * 4, o = (y * W + x) * 4;
      for (let k = 0; k < 4; k++) out[o + k] = (src[a + k]! + src[a + 4 + k]! + src[b + k]! + src[b + 4 + k]! + 2) >> 2;
    }
    src = out; w = W; h = H;
  }
  return src === img.rgba ? img : { width: w, height: h, rgba: src };
}

/** Bring images to one size (the smallest side among them, at most `max`) for a texture array. */
function sameSize(list: DecodedImage[], max: number): DecodedImage[] {
  const side = Math.min(max, ...list.map((x) => Math.min(x.width, x.height)));
  return list.map((x) => (x.width === side && x.height === side ? x : shrink(x, side))).map((x) => (x.width === side && x.height === side ? x : resize(x, side)));
}
/** Nearest resampling to a square (non-square or non-power-of-two details: rare). */
function resize(img: DecodedImage, side: number): DecodedImage {
  const src = img.rgba!, out = new Uint8Array(side * side * 4);
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    const sx = Math.floor((x * img.width) / side), sy = Math.floor((y * img.height) / side), o = (y * side + x) * 4, i = (sy * img.width + sx) * 4;
    out[o] = src[i]!; out[o + 1] = src[i + 1]!; out[o + 2] = src[i + 2]!; out[o + 3] = src[i + 3]!;
  }
  return { width: side, height: side, rgba: out };
}

/** Largest side of a detail texture on the GPU: the 2048² details of the game are halved (16 → 4 MB each), the eye does not see it. */
const DETAIL_MAX = 1024;

/**
 * Detail textures for the meshes of a level (Mesh.detail): reads shaders.xr, textures.ltx / .thm, the masks and the detail
 * textures from the open folders and archives. Returns lines for the model info; missing files only leave details out.
 */
export async function applyDetails(model: Model, levelPath: string, ctx: LoadContext): Promise<string[]> {
  // the game root: what is before levels/<name>/level ("gamedata/", "" for archives with game paths)
  const k = levelPath.toLowerCase().lastIndexOf('levels/'), root = k >= 0 ? levelPath.slice(0, k) : '';
  const read = async (rel: string): Promise<Uint8Array | null> => {
    for (const p of new Set([root + rel, 'gamedata/' + rel, rel])) {
      const u = await ctx.readPath(p).catch(() => null);
      if (u) return u;
    }
    return null;
  };
  const shx = await read('shaders.xr').then((u) => (u ? parseShadersXr(u) : new Map<string, TerrainBlender>()));
  const ltx = await read('textures/textures.ltx');
  const assoc = ltx ? parseAssociations(cp1251.decode(ltx)) : new Map<string, [string, number]>();
  const { decodeDDS } = await import('@gmvjs/core/images/dds');
  const { decodeTGA } = await import('@gmvjs/core/images/tga');
  const images = new Map<string, Promise<DecodedImage | null>>();
  /** A texture by its game name ("detail\\detail_grnd_grass"): .dds, or .tga in the early builds. */
  const image = (name: string, max: number): Promise<DecodedImage | null> => {
    const key = `${name}|${max}`;
    let p = images.get(key);
    if (!p) {
      p = (async () => {
        const rel = 'textures/' + name.replace(/\\/g, '/').toLowerCase();
        for (const [ext, dec] of [['.dds', decodeDDS], ['.tga', decodeTGA]] as const) {
          const u = await read(rel + ext);
          if (!u) continue;
          try { return shrink(dec(u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer), max); } catch { return null; }
        }
        return null;
      })();
      images.set(key, p);
    }
    return p;
  };
  const thm = new Map<string, Promise<[string, number] | null>>();
  const detailOf = (tex: string): Promise<[string, number] | null> => {
    const a = assoc.get(tex);
    if (a) return Promise.resolve(a);
    let p = thm.get(tex);
    if (!p) { p = read('textures/' + tex.replace(/\\/g, '/') + '.thm').then((u) => (u ? thmDetail(u) : null)); thm.set(tex, p); }
    return p;
  };
  const sets = new Map<string, DecodedImage[]>();
  const missing = new Set<string>();
  let terrain = 0, single = 0, note = '', noteLayers = 0;
  for (const m of model.meshes) {
    const tex = (m.texture ?? '').toLowerCase(), shader = (m.shader ?? '').toLowerCase();
    if (!tex || m.vertexAlpha) continue;
    const det = await detailOf(tex), blender = shx.get(shader), scale = det?.[1] ?? 100;
    let names: string[] = [], mask: DecodedImage | null = null;
    if (blender?.layers.length) {
      mask = await image(tex + '_mask', 2048);
      if (mask) names = blender.layers;
    }
    if (!names.length) {
      const one = blender?.detail || det?.[0];
      if (one) names = [one];
    }
    if (!names.length) continue;
    const key = names.join('|');
    let list = sets.get(key);
    if (!list) {
      const got = await Promise.all(names.map((n) => image(n, DETAIL_MAX)));
      names.forEach((n, i) => { if (!got[i]) missing.add(n); });
      list = got.every(Boolean) ? sameSize(got as DecodedImage[], DETAIL_MAX) : [];
      sets.set(key, list);
    }
    if (!list.length) continue;
    m.detail = { images: list, scale, multiply: 2, names, ...(mask && list.length > 1 ? { mask } : {}) };
    if (m.detail.mask) {
      terrain++;
      // the note names the richest set of layers (a "_noblend" shader repeats one layer four times)
      const distinct = new Set(names).size;
      if (distinct > noteLayers) { noteLayers = distinct; note = `${tex}: маска ${tex}_mask, слои ${names.join(', ')}, масштаб ${scale}`; }
    }
    else single++;
  }
  const info: string[] = [];
  if (terrain || single) info.push(`Детальные текстуры: ${terrain ? `террейн по маске — мешей ${terrain}` : ''}${terrain && single ? '; ' : ''}${single ? `с одной деталью — мешей ${single}` : ''}`);
  if (note) info.push(`Террейн: ${note}`);
  if (missing.size) info.push(`Детальные текстуры не найдены: ${[...missing].slice(0, 8).join(', ')}${missing.size > 8 ? '…' : ''} (откройте папку gamedata или архивы игры)`);
  if (!shx.size && !assoc.size) info.push('Детальные текстуры: нет shaders.xr и textures/textures.ltx — террейн без деталей (откройте папку gamedata или архивы игры)');
  return info;
}
