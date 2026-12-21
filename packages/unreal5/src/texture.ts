// Texture2D of cooked UE5 packages: the native data after the properties — strip flags, cooked platform data per pixel
// format (FTexturePlatformData): size, format, mips with bulk data (inline / .ubulk / .uptnl) or virtual texture data
// (tiles with borders in Morton order, grouped into chunks). Decoding to RGBA goes through the core BC decoders.
import { decodeBC45 } from '@gmvjs/core/images/bc45';
import { decodeBC7 } from '@gmvjs/core/images/bc7';
import { decodeDXT } from '@gmvjs/core/images/dds';
import type { DecodedImage } from '@gmvjs/core/types';
import { Reader } from './props';
import type { BulkEntry, ZenPackage } from './zen';

export class TextureError extends Error {}
const fail = (what: string): never => { throw new TextureError(`текстура UE5: ${what}`); };

/** Where a bulk payload lives: inline bytes, or a range of a companion file of the package. */
export type BulkRef = { inline: Uint8Array } | { file: BulkFile; offset: number; size: number };
export type BulkFile = 'ubulk' | 'uptnl' | 'm.ubulk';
/** Reads a range of the package's companion file. */
export type BulkReader = (file: BulkFile, offset: number, size: number) => Promise<Uint8Array>;

const F_INLINE = 0x40, F_SEPARATE = 0x100, F_OPTIONAL = 0x800, F_MEMMAP = 0x1000;

/** FByteBulkData of a zen package with a bulk data map: an index into the map; inline payloads follow in the stream. */
export function readBulk(r: Reader, bulk: readonly BulkEntry[]): BulkRef | null {
  const i = r.i32();
  if (i < 0) return null;
  const e = bulk[i] ?? fail(`bulk-данные ${i} вне карты (${bulk.length})`);
  if (e.flags & F_INLINE || !(e.flags & (F_SEPARATE | F_OPTIONAL | F_MEMMAP))) return { inline: r.bytes(e.size) };
  const file: BulkFile = e.flags & F_OPTIONAL ? 'uptnl' : e.flags & F_MEMMAP ? 'm.ubulk' : 'ubulk';
  return { file, offset: e.offset, size: e.size };
}

export const loadBulk = (ref: BulkRef, read: BulkReader): Promise<Uint8Array> =>
  'inline' in ref ? Promise.resolve(ref.inline) : read(ref.file, ref.offset, ref.size);

export interface TextureMip { width: number; height: number; data: BulkRef | null }

export interface VirtualTexture {
  layers: string[];
  width: number;
  height: number;
  tileSize: number;
  border: number;
  numMips: number;
  /** Bytes of one tile of each layer: cumulative offsets (last = tile size). */
  tileDataOffsetPerLayer: number[];
  chunkIndexPerMip: number[];
  baseOffsetPerMip: number[];
  tileOffsetData: Array<{ width: number; height: number; maxAddress: number; addresses: number[]; offsets: number[] }>;
  chunks: Array<{ size: number; codec: number[]; data: BulkRef | null }>;
}

export interface UeTexture {
  width: number;
  height: number;
  format: string;
  slices: number;
  mips: TextureMip[];
  vt: VirtualTexture | null;
}

const u32arr = (r: Reader): number[] => { const n = r.i32(); if (n < 0 || n > 1 << 24) fail(`массив ${n}`); return Array.from({ length: n }, () => r.u32()); };

/** Read the native part of a Texture2D export (r positioned right after the properties). */
export function readTexture2D(r: Reader, pkg: ZenPackage): UeTexture | null {
  if (r.bool32()) r.bytes(16); // object GUID
  r.u16(); // UTexture strip flags
  r.u16(); // UTexture2D strip flags
  if (!r.bool32()) return null; // not cooked
  const serializeMips = r.bool32(); // UE 5.3+
  let found: UeTexture | null = null;
  for (;;) {
    const fmt = r.fname();
    if (fmt === 'None') break;
    const at = r.p;
    const skip = at + r.i64();
    if (!found) found = readPlatformData(r, pkg, serializeMips);
    r.p = skip;
  }
  return found;
}

function readPlatformData(r: Reader, pkg: ZenPackage, serializeMips: boolean): UeTexture {
  if (r.u8()) fail('данные из кэша DDC (не cooked)');
  r.bytes(15);
  const width = r.i32(), height = r.i32(), packed = r.u32();
  const format = r.fstring();
  if (packed & (1 << 30)) r.bytes(8); // FOptTexturePlatformData
  if (packed & (1 << 29)) fail('CPU-копия текстуры не поддерживается');
  r.i32(); // FirstMipToSerialize
  const n = r.i32();
  if (n < 0 || n > 32) fail(`число мипов ${n}`);
  const mips: TextureMip[] = [];
  for (let i = 0; i < n; i++) {
    const data = serializeMips ? readBulk(r, pkg.bulk) : null;
    const w = r.i32(), h = r.i32();
    r.i32(); // SizeZ
    mips.push({ width: w, height: h, data });
  }
  const vt = r.bool32() ? readVt(r, pkg) : null;
  return { width: vt?.width ?? mips[0]?.width ?? width, height: vt?.height ?? mips[0]?.height ?? height, format, slices: packed & 0x1fffffff, mips, vt };
}

function readVt(r: Reader, pkg: ZenPackage): VirtualTexture {
  r.bool32(); // cooked
  const nLayers = r.u32();
  if (nLayers < 1 || nLayers > 8) fail(`слоёв VT ${nLayers}`);
  r.u32(); r.u32(); // width / height in UDIM blocks
  const tileSize = r.u32(), border = r.u32();
  const tileDataOffsetPerLayer = u32arr(r);
  const numMips = r.u32(), width = r.u32(), height = r.u32();
  const chunkIndexPerMip = u32arr(r), baseOffsetPerMip = u32arr(r);
  const nTod = r.i32();
  const tileOffsetData = Array.from({ length: nTod }, () => ({ width: r.u32(), height: r.u32(), maxAddress: r.u32(), addresses: u32arr(r), offsets: u32arr(r) }));
  u32arr(r); u32arr(r); // TileIndexPerChunk, TileIndexPerMip (legacy)
  if (u32arr(r).length) fail('устаревший формат VT (TileOffsetInChunk)');
  const layers = Array.from({ length: nLayers }, () => r.fstring());
  for (let i = 0; i < nLayers; i++) r.bytes(16); // fallback colors
  const nChunks = r.i32();
  const chunks = Array.from({ length: nChunks }, () => {
    r.bytes(20); // SHA hash
    const size = r.u32();
    r.u32(); // codec payload size
    const codec: number[] = [];
    for (let l = 0; l < nLayers; l++) { codec.push(r.u8()); r.u32(); }
    return { size, codec, data: readBulk(r, pkg.bulk) };
  });
  return { layers, width, height, tileSize, border, numMips, tileDataOffsetPerLayer, chunkIndexPerMip, baseOffsetPerMip, tileOffsetData, chunks };
}

const halfFloat = (h: number): number => {
  const e = (h >> 10) & 31, m = h & 1023, s = h & 0x8000 ? -1 : 1;
  return e === 0 ? s * m * 2 ** -24 : e === 31 ? (m ? 0 : s * 65504) : s * (1 + m / 1024) * 2 ** (e - 15);
};

interface Fmt { block: number; bytes: number; decode(u: Uint8Array, w: number, h: number): Uint8Array }
const dxt = (kind: 1 | 3 | 5) => (u: Uint8Array, w: number, h: number) => decodeDXT(new DataView(u.buffer, u.byteOffset, u.byteLength), 0, w, h, kind);
const FORMATS: Record<string, Fmt> = {
  PF_DXT1: { block: 4, bytes: 8, decode: dxt(1) },
  PF_DXT3: { block: 4, bytes: 16, decode: dxt(3) },
  PF_DXT5: { block: 4, bytes: 16, decode: dxt(5) },
  PF_BC4: { block: 4, bytes: 8, decode: (u, w, h) => decodeBC45(u, 0, w, h, false) },
  PF_BC5: { block: 4, bytes: 16, decode: (u, w, h) => decodeBC45(u, 0, w, h, true) },
  PF_BC7: { block: 4, bytes: 16, decode: (u, w, h) => decodeBC7(u, 0, w, h) },
  PF_B8G8R8A8: { block: 1, bytes: 4, decode: (u) => { const o = u.slice(); for (let i = 0; i < o.length; i += 4) { o[i] = u[i + 2]!; o[i + 2] = u[i]!; } return o; } },
  PF_R8G8B8A8: { block: 1, bytes: 4, decode: (u) => u.slice() },
  PF_FloatRGBA: { block: 1, bytes: 8, decode: (u) => {
    const d = new DataView(u.buffer, u.byteOffset, u.byteLength), o = new Uint8Array(u.length / 2);
    for (let i = 0; i < o.length; i++) o[i] = Math.max(0, Math.min(255, Math.round(halfFloat(d.getUint16(i * 2, true)) * 255)));
    return o;
  } },
  PF_G8: { block: 1, bytes: 1, decode: (u) => { const o = new Uint8Array(u.length * 4); for (let i = 0; i < u.length; i++) { o[i * 4] = o[i * 4 + 1] = o[i * 4 + 2] = u[i]!; o[i * 4 + 3] = 255; } return o; } },
};

export const textureFormatSupported = (f: string): boolean => f in FORMATS;

/** Pick the mip level whose size fits `maxSize` (the largest such). */
const pickLevel = (w: number, h: number, levels: number, maxSize: number) => {
  let l = 0;
  while (l < levels - 1 && Math.max(w >> l, h >> l) > maxSize) l++;
  return l;
};

/** Decode a texture to RGBA at the largest mip not bigger than `maxSize`. */
export async function decodeTexture(t: UeTexture, read: BulkReader, maxSize = 2048): Promise<DecodedImage> {
  const fmt = FORMATS[t.vt ? t.vt.layers[0]! : t.format] ?? fail(`формат ${t.vt ? t.vt.layers[0] : t.format} не поддерживается`);
  if (t.vt) return decodeVt(t.vt, fmt, read, maxSize);
  const avail = t.mips.filter((m) => m.data);
  if (!avail.length) fail('нет данных мипов');
  const m = avail.find((x) => Math.max(x.width, x.height) <= maxSize) ?? avail.at(-1)!;
  const data = await loadBulk(m.data!, read);
  const need = Math.ceil(m.width / fmt.block) * Math.ceil(m.height / fmt.block) * fmt.bytes;
  if (data.length < need) fail(`мало данных мипа: ${data.length} < ${need}`);
  return { width: m.width, height: m.height, rgba: fmt.decode(data, m.width, m.height) };
}

/** Morton code of (x, y): bits interleaved, x in the even bits. */
export const morton2 = (x: number, y: number): number => {
  let r = 0;
  for (let i = 0; i < 16; i++) r |= (((x >> i) & 1) << (2 * i)) | (((y >> i) & 1) << (2 * i + 1));
  return r >>> 0;
};

function tileOffset(t: VirtualTexture['tileOffsetData'][number], addr: number): number {
  const a = t.addresses;
  if (!a.length) return 0xffffffff;
  let lo = 0, hi = a.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (a[mid]! <= addr) lo = mid; else hi = mid - 1; }
  const base = t.offsets[lo]!;
  return base === 0xffffffff ? base : base + (addr - a[lo]!);
}

async function decodeVt(vt: VirtualTexture, fmt: Fmt, read: BulkReader, maxSize: number): Promise<DecodedImage> {
  const level = pickLevel(vt.width, vt.height, vt.numMips, maxSize);
  const w = Math.max(1, vt.width >> level), h = Math.max(1, vt.height >> level);
  const tod = vt.tileOffsetData[level] ?? fail(`нет таблицы тайлов мипа ${level}`);
  const chunkIdx = vt.chunkIndexPerMip[level]!, base = vt.baseOffsetPerMip[level]!;
  const chunk = vt.chunks[chunkIdx] ?? fail(`нет чанка ${chunkIdx}`);
  if (chunk.codec[0] !== 4) fail(`кодек тайлов VT ${chunk.codec[0]}`);
  const data = chunk.data ? await loadBulk(chunk.data, read) : fail('нет данных чанка VT');
  const tileBytes = vt.tileDataOffsetPerLayer.at(-1)!;
  const phys = vt.tileSize + 2 * vt.border;
  if (vt.border % fmt.block || vt.tileSize % fmt.block) fail('граница тайла не кратна блоку');
  const pb = phys / fmt.block, inner = vt.tileSize / fmt.block, bOff = vt.border / fmt.block;
  const bw = Math.ceil(w / fmt.block), bh = Math.ceil(h / fmt.block);
  const out = new Uint8Array(bw * bh * fmt.bytes);
  for (let ty = 0; ty < tod.height; ty++) {
    for (let tx = 0; tx < tod.width; tx++) {
      const to = tileOffset(tod, morton2(tx, ty));
      if (to === 0xffffffff || base === 0xffffffff) continue;
      const src = base + to * tileBytes;
      if (src + tileBytes > data.length) fail('тайл за концом чанка');
      for (let y = 0; y < inner; y++) {
        const oy = ty * inner + y;
        if (oy >= bh) break;
        const cols = Math.min(inner, bw - tx * inner);
        if (cols <= 0) break;
        const s = src + ((y + bOff) * pb + bOff) * fmt.bytes;
        out.set(data.subarray(s, s + cols * fmt.bytes), (oy * bw + tx * inner) * fmt.bytes);
      }
    }
  }
  return { width: w, height: h, rgba: fmt.decode(out, w, h) };
}

/**
 * Decode a part of a texture: `rect` in 0..1 of the texture (x0, y0, x1, y1), at the finest mip where the part is not
 * bigger than `maxSize`. Virtual textures read only the tiles the part touches; others are decoded whole and cropped.
 */
export async function decodeTextureRegion(t: UeTexture, read: BulkReader, rect: readonly [number, number, number, number], maxSize = 1024): Promise<DecodedImage> {
  const [x0, y0, x1, y1] = rect.map((v) => Math.min(1, Math.max(0, v))) as [number, number, number, number];
  if (!(x1 > x0 && y1 > y0)) fail('пустая область текстуры');
  const fmt = FORMATS[t.vt ? t.vt.layers[0]! : t.format] ?? fail(`формат ${t.vt ? t.vt.layers[0] : t.format} не поддерживается`);
  if (!t.vt) {
    const span = Math.max(x1 - x0, y1 - y0);
    return crop(await decodeTexture(t, read, Math.max(1, Math.ceil(maxSize / span))), x0, y0, x1, y1);
  }
  const vt = t.vt;
  let level = 0;
  while (level < vt.numMips - 1 && Math.max((x1 - x0) * vt.width, (y1 - y0) * vt.height) / (1 << level) > maxSize) level++;
  const w = Math.max(1, vt.width >> level), h = Math.max(1, vt.height >> level);
  const tod = vt.tileOffsetData[level] ?? fail(`нет таблицы тайлов мипа ${level}`);
  const chunk = vt.chunks[vt.chunkIndexPerMip[level]!] ?? fail('нет чанка VT');
  if (chunk.codec[0] !== 4) fail(`кодек тайлов VT ${chunk.codec[0]}`);
  const base = vt.baseOffsetPerMip[level]!, tileBytes = vt.tileDataOffsetPerLayer.at(-1)!;
  const T = vt.tileSize, phys = T + 2 * vt.border, pb = phys / fmt.block, inner = T / fmt.block, bOff = vt.border / fmt.block;
  // pixel rectangle of the part at this level, tiles it touches
  const px0 = Math.floor(x0 * w), py0 = Math.floor(y0 * h), px1 = Math.max(px0 + 1, Math.ceil(x1 * w)), py1 = Math.max(py0 + 1, Math.ceil(y1 * h));
  const tx0 = Math.floor(px0 / T), ty0 = Math.floor(py0 / T), tx1 = Math.ceil(px1 / T), ty1 = Math.ceil(py1 / T);
  const tiles: Array<{ tx: number; ty: number; src: number }> = [];
  for (let ty = ty0; ty < ty1; ty++) for (let tx = tx0; tx < tx1; tx++) {
    const to = tileOffset(tod, morton2(tx, ty));
    if (to !== 0xffffffff && base !== 0xffffffff) tiles.push({ tx, ty, src: base + to * tileBytes });
  }
  const ow = (tx1 - tx0) * T, oh = (ty1 - ty0) * T, obw = ow / fmt.block;
  const out = new Uint8Array((ow / fmt.block) * (oh / fmt.block) * fmt.bytes);
  if (tiles.length) {
    // one read over the span of the tiles (Morton order keeps neighbours close)
    const lo = Math.min(...tiles.map((x) => x.src)), hi = Math.max(...tiles.map((x) => x.src)) + tileBytes;
    const d = chunk.data ?? fail('нет данных чанка VT');
    const data = 'inline' in d ? d.inline.subarray(lo, hi) : await read(d.file, d.offset + lo, hi - lo);
    if (data.length < hi - lo) fail('тайл за концом чанка');
    for (const { tx, ty, src } of tiles) {
      for (let y = 0; y < inner; y++) {
        const s = src - lo + ((y + bOff) * pb + bOff) * fmt.bytes;
        out.set(data.subarray(s, s + inner * fmt.bytes), (((ty - ty0) * inner + y) * obw + (tx - tx0) * inner) * fmt.bytes);
      }
    }
  }
  const img = { width: ow, height: oh, rgba: fmt.decode(out, ow, oh) };
  const ox = tx0 * T, oy = ty0 * T;
  return crop(img, (px0 - ox) / ow, (py0 - oy) / oh, (px1 - ox) / ow, (py1 - oy) / oh);
}

function crop(img: DecodedImage, x0: number, y0: number, x1: number, y1: number): DecodedImage {
  const sx = Math.floor(x0 * img.width), sy = Math.floor(y0 * img.height);
  const w = Math.max(1, Math.round(x1 * img.width) - sx), h = Math.max(1, Math.round(y1 * img.height) - sy);
  if (sx === 0 && sy === 0 && w === img.width && h === img.height) return img;
  const src = img.rgba!, rgba = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) rgba.set(src.subarray(((sy + y) * img.width + sx) * 4, ((sy + y) * img.width + sx + w) * 4), y * w * 4);
  return { width: w, height: h, rgba };
}
