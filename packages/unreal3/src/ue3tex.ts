// Unreal Engine 3 textures and materials: Texture2D mips (inline bulk data or, for streamed mips, data stored in the
// package file that owns the texture), DXT1/3/5, A8R8G8B8, G8; materials resolved to a diffuse texture
// (MaterialInstanceConstant parameters → parent material → ReferencedTextures).
import { decodeDXT } from '@gmvjs/core/images/dds';
import { untileXenon } from './xenon';
import { bulkCompression, BULK_COMPRESSED, decompressChunk, objectBody, propNum3, propObj3, readBulk, readProps3, skipBulk, Reader3, type Export3, type Prop3, type UPackage3 } from './ue3pkg';

export const TEXTURE3_CLASSES = new Set(['Texture2D', 'ShadowMapTexture2D', 'LightMapTexture2D', 'TextureFlipBook']);
export const MATERIAL3_CLASSES = new Set(['Material', 'MaterialInstanceConstant', 'MaterialInstanceTimeVarying', 'DecalMaterial']);

/** Open packages by name (lower case): imports and streamed mips are looked up here. */
export const opened3 = new Map<string, UPackage3>();
/** Texture file caches (Textures.tfc, CharTextures.tfc… next to the packages) by name without extension, lower case. */
export const tfc3 = new Map<string, Blob>();
const byPath = new WeakMap<UPackage3, Map<string, number>>();

export type Hit3 = { pkg: UPackage3; exp: Export3; ref: number };

function pathIndex(p: UPackage3): Map<string, number> {
  let m = byPath.get(p);
  if (!m) { m = new Map(); p.exports.forEach((e, i) => { const k = p.objPath(i + 1).toLowerCase(); if (!m!.has(k)) m!.set(k, i + 1); }); byPath.set(p, m); }
  return m;
}

/** Export by its path inside the package (case-insensitive, without the package name). */
export function exportByPath3(p: UPackage3, path: string): Hit3 | null {
  const i = pathIndex(p).get(path.toLowerCase());
  return i ? { pkg: p, exp: p.exports[i - 1]!, ref: i } : null;
}

/** Object by reference: an export, or an import found in an open package (cooked packages also keep copies of imported objects). */
export function resolve3(pkg: UPackage3, ref: number): Hit3 | null {
  if (ref > 0) { const exp = pkg.exports[ref - 1]; return exp ? { pkg, exp, ref } : null; }
  if (ref < 0) {
    const im = pkg.imports[-ref - 1];
    if (!im) return null;
    const path = pkg.objPath(ref).toLowerCase(), top = path.split('.')[0]!, rest = path.slice(top.length + 1);
    for (const p of [opened3.get(top), ...opened3.values()]) {
      if (!p) continue;
      const m = pathIndex(p);
      const i = m.get(path) ?? (p === opened3.get(top) ? m.get(rest) : undefined);
      if (i && p.exports[i - 1]!.className === im.className) return { pkg: p, exp: p.exports[i - 1]!, ref: i };
    }
  }
  return null;
}

interface Mip { w: number; h: number; flags: number; count: number; size: number; offset: number; data: Uint8Array | null }

/** Texture2D: properties, SourceArt (bulk), then mips (bulk + SizeX + SizeY). */
export async function readTexture3(pkg: UPackage3, e: Export3): Promise<{ props: Map<string, Prop3>; mips: Mip[] }> {
  const r = await pkg.reader(e), props = objectBody(r, e);
  skipBulk(r);
  const mips: Mip[] = [];
  const n = r.i32();
  for (let i = 0; i < n && i < 20; i++) {
    const p0 = r.pos, flags = r.u32(), count = r.i32(), size = r.i32(), offset = r.i32();
    r.pos = p0;
    const data = await readBulk(r);
    mips.push({ w: r.i32(), h: r.i32(), flags, count, size, offset, data });
  }
  return { props, mips };
}

const PF: Record<string, number> = { PF_DXT1: 1, PF_DXT3: 3, PF_DXT5: 5 };

/** Bytes per block (DXT: 4×4 texels) and byte swap of a format on Xbox 360. */
function xenonLayout(format: string): { bpp: number; block: number; swap: 0 | 2 | 4 } | null {
  if (format === 'PF_DXT1') return { bpp: 8, block: 4, swap: 2 };
  if (format === 'PF_DXT3' || format === 'PF_DXT5') return { bpp: 16, block: 4, swap: 2 };
  if (format === 'PF_A8R8G8B8') return { bpp: 4, block: 1, swap: 4 };
  if (format === 'PF_G8') return { bpp: 1, block: 1, swap: 0 };
  return null;
}

/** Xbox 360 mip: untile and swap to the PC layout. */
function fromXenon(format: string, w: number, h: number, data: Uint8Array): Uint8Array {
  const l = xenonLayout(format);
  if (!l) throw new Error(`формат ${format} (Xbox 360) не поддерживается`);
  return untileXenon(data, Math.max(1, Math.ceil(w / l.block)), Math.max(1, Math.ceil(h / l.block)), l.bpp, l.swap);
}

function decodeMip(format: string, w: number, h: number, data: Uint8Array): Uint8Array {
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength), n = w * h;
  const dxt = PF[format];
  if (dxt) {
    const need = Math.max(1, (w + 3) >> 2) * Math.max(1, (h + 3) >> 2) * (dxt === 1 ? 8 : 16);
    if (data.length < need) throw new Error(`данные ${format} обрезаны (${data.length} < ${need})`);
    return decodeDXT(dv, 0, w, h, dxt as 1 | 3 | 5);
  }
  const out = new Uint8Array(n * 4);
  if (format === 'PF_A8R8G8B8') { for (let i = 0; i < n && i * 4 + 3 < data.length; i++) { out[i * 4] = data[i * 4 + 2]!; out[i * 4 + 1] = data[i * 4 + 1]!; out[i * 4 + 2] = data[i * 4]!; out[i * 4 + 3] = data[i * 4 + 3]!; } return out; }
  if (format === 'PF_G8') { for (let i = 0; i < n && i < data.length; i++) { out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = data[i]!; out[i * 4 + 3] = 255; } return out; }
  throw new Error(`формат ${format} не поддерживается`);
}

/** The largest mip whose data can be read: inline, or streamed from the owning package when it is open. */
export async function decodeTexture3(pkg: UPackage3, e: Export3, maxSize = 2048): Promise<{ width: number; height: number; rgba: Uint8Array }> {
  const { props, mips } = await readTexture3(pkg, e);
  const format = String(props.get('Format')?.value ?? 'PF_DXT1');
  const owner = opened3.get(pkg.outermost(pkg.exports.indexOf(e) + 1).toLowerCase());
  // mips in a texture file cache (.tfc): TextureFileCacheName names the file next to the packages
  const cacheName = String(props.get('TextureFileCacheName')?.value ?? '').toLowerCase();
  const cache = cacheName && cacheName !== 'none' ? tfc3.get(cacheName) : undefined;
  let lastErr = '';
  for (const m of mips) {
    if (m.w <= 0 || m.h <= 0 || m.w > maxSize || m.h > maxSize) continue;
    let data = m.data;
    if (!data && m.flags & 0x01 && !(m.flags & 0x20) && m.size > 0 && m.offset >= 0 && (cache || owner)) {
      try {
        const raw = cache ? new Uint8Array(await cache.slice(m.offset, m.offset + m.size).arrayBuffer()) : await owner!.readRaw(m.offset, m.offset + m.size);
        data = m.flags & BULK_COMPRESSED ? await decompressChunk(raw, bulkCompression(m.flags), m.count, pkg.le) : raw;
      } catch (err) { data = null; lastErr = err instanceof Error ? err.message : String(err); }
    }
    if (!data) continue;
    if (!pkg.le) data = fromXenon(format, m.w, m.h, data);
    return { width: m.w, height: m.h, rgba: decodeMip(format, m.w, m.h, data) };
  }
  const where = cacheName && cacheName !== 'none' ? `в кэше текстур «${cacheName}.tfc»${cache ? '' : ' (он не открыт)'}` : `в пакете «${pkg.outermost(pkg.exports.indexOf(e) + 1)}»`;
  throw new Error(`${e.name}: нет доступных мипов (${propNum3(props, 'SizeX')}×${propNum3(props, 'SizeY')}; потоковые мипы лежат ${where})${lastErr ? `: ${lastErr}` : ''}`);
}

/** Struct array property (TextureParameterValues…): count, then each element's tagged properties. */
export function structArray3(pkg: UPackage3, p: Prop3 | undefined): Array<Map<string, Prop3>> {
  if (!p || !(p.value instanceof Uint8Array)) return [];
  const r = new Reader3(p.value, pkg), n = r.i32(), out: Array<Map<string, Prop3>> = [];
  for (let i = 0; i < n && r.pos < r.u8.length; i++) out.push(readProps3(r));
  return out;
}

/** Object reference array property. */
export function objArray3(pkg: UPackage3, p: Prop3 | undefined): number[] {
  if (!p || !(p.value instanceof Uint8Array)) return [];
  const r = new Reader3(p.value, pkg);
  return r.arr((x) => x.i32(), 4096);
}

/** Blend mode of a material (BLEND_Opaque, BLEND_Masked, BLEND_Translucent, BLEND_Additive, BLEND_Modulate): from the Material at the root of the instance chain. */
export async function materialBlend3(pkg: UPackage3, ref: number, depth = 0): Promise<string> {
  if (!ref || depth > 8) return 'BLEND_Opaque';
  const hit = resolve3(pkg, ref);
  if (!hit || TEXTURE3_CLASSES.has(hit.exp.className)) return 'BLEND_Opaque';
  const props = objectBody(await hit.pkg.reader(hit.exp), hit.exp);
  const own = props.get('BlendMode')?.value;
  if (typeof own === 'string') return own;
  const parent = propObj3(props, 'Parent');
  if (parent) return materialBlend3(hit.pkg, parent, depth + 1);
  return typeof own === 'number' ? ['BLEND_Opaque', 'BLEND_Masked', 'BLEND_Translucent', 'BLEND_Additive', 'BLEND_Modulate'][own] ?? 'BLEND_Opaque' : 'BLEND_Opaque';
}

/**
 * Textures of a cooked Material from its native FMaterial resource (expressions are stripped on consoles, Silent Hill:
 * Downpour): CompileErrors, TextureDependencyLengthMap, MaxTextureDependencyLength, Id, NumUserTexCoords,
 * UniformExpressionTextures. The reader stands right after the properties.
 */
function materialResourceTextures3(r: Reader3): number[] {
  try {
    const n = r.i32();
    if (n < 0 || n > 256) return [];
    for (let i = 0; i < n; i++) r.str();
    const m = r.i32();
    if (m < 0 || m > 4096) return [];
    r.skip(m * 8);
    r.i32(); r.skip(16); r.i32();
    const k = r.i32();
    if (k <= 0 || k > 256) return [];
    const out: number[] = [];
    for (let i = 0; i < k; i++) out.push(r.i32());
    return out;
  } catch { return []; }
}

const DIFFUSE = /diff|albedo|base|color|_d\d*$|_d_|tex$/i;

/** Diffuse texture of a material (references in pkg), or null. */
export async function materialTexture3(pkg: UPackage3, ref: number, depth = 0): Promise<Hit3 | null> {
  if (!ref || depth > 8) return null;
  const hit = resolve3(pkg, ref);
  if (!hit) return null;
  const { pkg: p, exp: e } = hit;
  if (TEXTURE3_CLASSES.has(e.className)) return hit;
  const reader = await p.reader(e), props = objectBody(reader, e);
  const params = structArray3(p, props.get('TextureParameterValues'))
    .map((m) => ({ name: String(m.get('ParameterName')?.value ?? ''), tex: propObj3(m, 'ParameterValue') })).filter((x) => x.tex);
  // DiffuseMap / DiffuseTexture before DiffuseMask, DamageDiffuse (Silent Hill: Downpour) and service textures (hit zones)
  const aux = /mask|damage|hitzone|height|detail/i;
  const pick = params.find((x) => /diff/i.test(x.name) && !aux.test(x.name)) ?? params.find((x) => /diff/i.test(x.name)) ?? params.find((x) => !/norm|spec|emis|mask|cube|env|hitzone|sss|height/i.test(x.name));
  if (pick) { const t = resolve3(p, pick.tex); if (t && TEXTURE3_CLASSES.has(t.exp.className)) return t; }
  const parent = propObj3(props, 'Parent');
  if (parent) { const t = await materialTexture3(p, parent, depth + 1); if (t) return t; }
  let refList = objArray3(p, props.get('ReferencedTextures'));
  if (!refList.length && e.className === 'Material') refList = materialResourceTextures3(reader);
  const refs = refList.map((x) => resolve3(p, x)).filter((x): x is Hit3 => !!x && TEXTURE3_CLASSES.has(x.exp.className));
  return refs.find((t) => DIFFUSE.test(t.exp.name) && !/_n\d*$|norm|spec|_s\d*$|mask|emis/i.test(t.exp.name)) ?? refs.find((t) => !/_n\d*$|norm|spec|_s\d*$|mask|emis/i.test(t.exp.name)) ?? null;
}
