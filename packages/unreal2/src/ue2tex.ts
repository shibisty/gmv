// Unreal Engine 2 textures and materials: UTexture (DXT1/3/5 mips, RGBA8, palettized P8, L8, G16) and material chains
// (Shader, FinalBlend, Combiner, Tex* modifiers) down to a base texture that can be shown.
import { decodeDXT } from '@gmvjs/core/images/dds';
import { propNum, propObj, readProps, type UExport, type UPackage, type UProp, type UReader } from './ue2pkg';

/** ETextureFormat UE2. */
export const TEXF = { P8: 0, RGBA7: 1, RGB16: 2, DXT1: 3, RGB8: 4, RGBA8: 5, NODATA: 6, DXT3: 7, DXT5: 8, L8: 9, G16: 10, RRRGGGBBB: 11 } as const;

/** UE1 procedural textures (FractalTexture subclasses): pictures are computed in the game. */
export const PROCEDURAL = new Set(['FireTexture', 'WaterTexture', 'WaveTexture', 'WetTexture', 'IceTexture', 'FractalTexture']);

export const TEXTURE_CLASSES = new Set(['Texture', ...PROCEDURAL, 'Cubemap', 'ScriptedTexture', 'Shader', 'FinalBlend', 'Combiner', 'TexPanner', 'TexScaler', 'TexRotator', 'TexOscillator',
  'TexEnvMap', 'TexCoordSource', 'TexMatrix', 'TexModifier', 'VariableTexPanner', 'MaterialSwitch', 'MaterialSequence', 'ColorModifier', 'OpacityModifier', 'ConstantColor', 'FadeColor', 'ParticleMaterial']);

/** Material properties followed to the base texture (in priority order). */
const CHAIN: Record<string, string[]> = {
  Shader: ['Diffuse', 'SelfIllumination', 'Specular', 'Opacity'],
  FinalBlend: ['Material'],
  Combiner: ['Material1', 'Material2', 'Mask'],
  MaterialSwitch: ['Materials[0]', 'Materials', 'Current'],
  MaterialSequence: ['SequenceItems'],
  ColorModifier: ['Material'],
  OpacityModifier: ['Material'],
  ParticleMaterial: ['BitmapMaterial'],
  // Splinter Cell: Chaos Theory materials
  SCX_basic_material: ['Base'], SCX_glow_material: ['Base'], SCX_glass_material: ['Base', 'Environment'], SCX_unlit_material: ['Base'],
  SCX_combine_material: ['Materials', 'Materials[1]'], SCX_state_material: ['Default', 'Off', 'Damaged'],
  // Chaos Theory Versus: lit specular materials and vision modifiers (thermal / EMF textures aside)
  LitSpecularMaterial: ['Diffuse', 'SelfIllumination', 'Specular'],
  SpecialVisionTextureModifier: ['Material'], HeatTextureModifier: ['Material'], EMFTextureModifier: ['Material'],
  // Double Agent multiplayer "modern" materials: TwoDInputTexture structs (TwoDTexture)
  // (Texture is the colour map, _MainMap the normal map)
  BasicModernMaterial: ['Texture', '_MainMap'], TranspBasicModernMaterial: ['Texture', '_MainMap'], EmissiveModernMaterial: ['Texture', '_MainMap'],
  TranspEmissiveModernMaterial: ['Texture', '_MainMap'], EvolvedModernMaterial: ['Texture', 'Texture2', '_MainMap'],
};
/** An object property, or the TwoDTexture of a TwoDInputTexture struct (Double Agent). */
const matRef = (props: Map<string, UProp>, k: string): number => {
  const v = props.get(k)?.value as { props?: Map<string, UProp> } | number | undefined;
  if (typeof v === 'number') return v;
  return v?.props ? propObj(v.props, 'TwoDTexture') || propObj(v.props, 'Texture') : 0;
};
const MODIFIER = ['Material'];

/** Object reference: package and number (for imports, in another package). */
export type ObjResolver = (pkg: UPackage, ref: number) => Promise<{ pkg: UPackage; exp: UExport } | null>;

export interface UeTextureInfo { pkg: UPackage; exp: UExport; alpha: 'none' | 'test' | 'blend'; twoSided: boolean }

/** Base texture of a material (with transparency flags along the path: FinalBlend/Shader with Opacity, a masked texture). */
export async function resolveMaterial(pkg: UPackage, ref: number, resolve: ObjResolver, depth = 0, acc: { alpha: UeTextureInfo['alpha']; twoSided: boolean } = { alpha: 'none', twoSided: false }): Promise<UeTextureInfo | null> {
  if (!ref || depth > 12) return null;
  const hit = await resolve(pkg, ref);
  if (!hit) return null;
  const { pkg: p, exp: e } = hit;
  if (PROCEDURAL.has(e.className)) {
    // water/ice over a source picture: show the source; fire and plain water: the texture itself (palette fill)
    const props = readProps(p, await p.reader(e));
    for (const k of ['SourceTexture', 'GlassTexture']) { const r = propObj(props, k); const t = r ? await resolveMaterial(p, r, resolve, depth + 1, acc) : null; if (t) return t; }
    return { pkg: p, exp: e, ...acc };
  }
  if (e.className === 'Texture' || e.className === 'Cubemap') {
    const props = readProps(p, await p.reader(e));
    if (acc.alpha === 'none' && (props.get('bMasked')?.value === true || props.get('bAlphaTexture')?.value === true)) acc.alpha = 'test';
    return { pkg: p, exp: e, ...acc };
  }
  const props = readProps(p, await p.reader(e));
  if (props.get('TwoSided')?.value === true) acc.twoSided = true;
  if (e.className === 'FinalBlend') { const fb = propNum(props, 'FrameBufferBlending'); if (fb === 2 || fb === 3) acc.alpha = acc.alpha === 'none' ? 'blend' : acc.alpha; if (props.get('AlphaTest')?.value === true) acc.alpha = 'test'; }
  if (e.className === 'Shader' && propObj(props, 'Opacity')) acc.alpha = acc.alpha === 'none' ? 'test' : acc.alpha;
  if (/ModernMaterial$/.test(e.className)) { if (props.get('AlphaTest')?.value === true) acc.alpha = 'test'; else if (/^Transp/.test(e.className)) acc.alpha = acc.alpha === 'none' ? 'blend' : acc.alpha; }
  let chain = CHAIN[e.className] ?? MODIFIER;
  // Double Agent single player Unreal3Material: Texture0…TextureN in no fixed order (normal, diffuse, specular, SSS):
  // the colour map is the one named …_d, then any that is not a normal / specular / scattering map
  if (e.className === 'Unreal3Material') {
    const named = Array.from({ length: 8 }, (_, k) => `Texture${k}`).filter((k) => props.has(k)).map((k) => ({ k, n: p.objName(matRef(props, k)) }));
    const rank = (n: string) => (/_d(iff(use)?)?$/i.test(n) ? 0 : /_(n|nm|norm(al)?|s|spec|sss|h|m|mask)$/i.test(n) ? 2 : 1);
    chain = named.sort((a, b) => rank(a.n) - rank(b.n)).map((x) => x.k);
  }
  if (e.className === 'Combiner') {
    const op = propNum(props, 'CombineOperation');
    chain = op === 0 ? ['Material1', 'Material2'] : op === 7 ? ['Mask', 'Material2', 'Material1'] : ['Material2', 'Material1'];
    // an environment map is not the base
    const m2 = propObj(props, 'Material2');
    if (op >= 2 && op <= 6 && m2 && /TexEnvMap/.test(p.objClass(m2))) chain = ['Material1', 'Material2'];
  }
  for (const k of chain) {
    const r = matRef(props, k);
    if (!r) continue;
    const t = await resolveMaterial(p, r, resolve, depth + 1, acc);
    if (t) return t;
  }
  return null;
}

/** Texture mip 0 in RGBA. */
/** Mip 0 as is: format, dimensions, data (for G16 height maps and masks). */
export async function readUeTextureMip(pkg: UPackage, e: UExport): Promise<{ fmt: number; w: number; h: number; data: Uint8Array; props: Map<string, UProp> }> {
  const r = await pkg.reader(e), props = readProps(pkg, r), fmt = propNum(props, 'Format');
  if (pkg.l2) r.i32(); // Lineage II: a field after the properties of every material
  if (pkg.u2) r.u8v(); // Unreal II: a byte after the properties of every material
  const m = readMips(r);
  if (!m) throw new Error(`${e.name}: у текстуры нет мипов`);
  return { fmt, ...m, props };
}

export async function decodeUeTexture(pkg: UPackage, e: UExport, resolve: ObjResolver): Promise<{ width: number; height: number; rgba: Uint8Array }> {
  if (PROCEDURAL.has(e.className)) {
    const props = readProps(pkg, await pkg.reader(e));
    let mip: Awaited<ReturnType<typeof readUeTextureMip>> | null = null;
    try { mip = await readUeTextureMip(pkg, e); } catch { /* no stored picture */ }
    if (!mip || mip.data.every((b) => b === 0)) return paletteFill(await readPalette(pkg, propObj(props, 'Palette'), resolve), propNum(props, 'USize') || 64, propNum(props, 'VSize') || 64);
  }
  const { fmt, props, ...m } = await readUeTextureMip(pkg, e);
  const { w, h, data } = m, n = w * h, out = new Uint8Array(n * 4);
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  switch (fmt) {
    case TEXF.DXT1: case TEXF.DXT3: case TEXF.DXT5: {
      const bw = Math.max(1, (w + 3) >> 2), bh = Math.max(1, (h + 3) >> 2), need = bw * bh * (fmt === TEXF.DXT1 ? 8 : 16);
      if (data.length < need) throw new Error(`${e.name}: данные DXT обрезаны`);
      return { width: w, height: h, rgba: decodeDXT(dv, 0, w, h, fmt === TEXF.DXT1 ? 1 : fmt === TEXF.DXT3 ? 3 : 5) };
    }
    case TEXF.RGBA8: case TEXF.RGB8: {
      const bpp = fmt === TEXF.RGBA8 ? 4 : 3;
      for (let i = 0; i < n && i * bpp + bpp <= data.length; i++) { out[i * 4] = data[i * bpp + 2]!; out[i * 4 + 1] = data[i * bpp + 1]!; out[i * 4 + 2] = data[i * bpp]!; out[i * 4 + 3] = bpp === 4 ? data[i * bpp + 3]! : 255; }
      break;
    }
    case TEXF.L8: for (let i = 0; i < n && i < data.length; i++) { out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = data[i]!; out[i * 4 + 3] = 255; } break;
    case TEXF.G16: for (let i = 0; i < n && i * 2 + 1 < data.length; i++) { out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = data[i * 2 + 1]!; out[i * 4 + 3] = 255; } break;
    case TEXF.P8: {
      const pal = await readPalette(pkg, propObj(props, 'Palette'), resolve);
      const masked = props.get('bMasked')?.value === true;
      for (let i = 0; i < n && i < data.length; i++) {
        const c = data[i]!, o = c * 4;
        out[i * 4] = pal[o] ?? c; out[i * 4 + 1] = pal[o + 1] ?? c; out[i * 4 + 2] = pal[o + 2] ?? c; out[i * 4 + 3] = masked && c === 0 ? 0 : pal.length ? pal[o + 3] || 255 : 255;
      }
      break;
    }
    default: throw new Error(`${e.name}: формат текстуры ${fmt} не поддерживается`);
  }
  return { width: w, height: h, rgba: out };
}

/** FMipmap: a lazy array (end offset, compact length, data), USize, VSize, UBits, VBits. The first non-empty mip. */
function readMips(r: UReader): { w: number; h: number; data: Uint8Array } | null {
  const n = r.idx();
  for (let i = 0; i < n && i < 16; i++) {
    if (r.ver >= 63) r.i32();
    const len = r.idx(), data = r.bytes(len), w = r.i32(), h = r.i32();
    r.u8v(); r.u8v();
    if (len > 0 && w > 0 && h > 0) return { w, h, data };
  }
  return null;
}

/** A still for a procedural texture: a vertical gradient over the brighter half of its palette (fire, lava, water colours). */
function paletteFill(pal: Uint8Array, w: number, h: number): { width: number; height: number; rgba: Uint8Array } {
  const out = new Uint8Array(w * h * 4), n = pal.length / 4;
  for (let y = 0; y < h; y++) {
    const c = n ? Math.min(n - 1, Math.floor(n * (0.35 + 0.6 * (1 - y / h)))) : 0;
    for (let x = 0; x < w; x++) { const o = (y * w + x) * 4; out[o] = pal[c * 4] ?? 128; out[o + 1] = pal[c * 4 + 1] ?? 128; out[o + 2] = pal[c * 4 + 2] ?? 128; out[o + 3] = 255; }
  }
  return { width: w, height: h, rgba: out };
}

/** UPalette: properties, then TArray<FColor> (R, G, B, A). */
async function readPalette(pkg: UPackage, ref: number, resolve: ObjResolver): Promise<Uint8Array> {
  const hit = ref ? await resolve(pkg, ref) : null;
  if (!hit) return new Uint8Array(0);
  const r = await hit.pkg.reader(hit.exp);
  readProps(hit.pkg, r);
  const n = r.idx();
  return r.bytes(Math.max(0, Math.min(256, n)) * 4).slice();
}

export const isTextureProps = (p: Map<string, UProp>): boolean => p.has('Format') && p.has('USize');
