// Textures, flats, sprites and the palette of a level, looked up along its WAD chain (wad.ts wadChain): the first WAD
// that has a name wins, as a source port loads the IWAD first and the PWADs over it.
import { composeTexture, readPicture, readPnames, readTextures, toImage, type Picture, type TexDef } from './data';
import type { Lump, Namespace, WadInfo } from './wad';
import type { DecodedImage } from '@gmvjs/core/types';
import { decodePng, isPng, paint, type PngImage } from './png';

export interface Tex { image: DecodedImage; masked: DecodedImage; width: number; height: number }
export interface SpriteImg { image: DecodedImage; left: number; top: number; flip: boolean }

export class Resources {
  private texDefs = new Map<WadInfo, Map<string, TexDef>>();
  private pics = new Map<string, Picture | null>();
  private bytes = new Map<Lump, Uint8Array>();
  pal: Uint8Array = new Uint8Array(768);
  palFound = false;
  missingPatches = new Set<string>();

  constructor(readonly chain: readonly WadInfo[]) {}

  private async read(w: WadInfo, l: Lump) { let b = this.bytes.get(l); if (!b) this.bytes.set(l, (b = await w.read(l))); return b; }
  private find(ns: Namespace[], name: string): [WadInfo, Lump] | null {
    for (const w of this.chain) for (const k of ns) { const l = w.ns[k].get(name); if (l) return [w, l]; }
    return null;
  }

  async init(): Promise<void> {
    const hit = this.find(['lumps'], 'PLAYPAL');
    if (hit) { this.pal = (await this.read(...hit)).slice(0, 768); this.palFound = true; }
    else for (let i = 0; i < 256; i++) this.pal.fill(i, i * 3, i * 3 + 3);
    for (const w of this.chain) {
      const pn = w.ns.lumps.get('PNAMES'), defs = new Map<string, TexDef>();
      const pnames = pn ? readPnames(await this.read(w, pn)) : null;
      for (const t of ['TEXTURE1', 'TEXTURE2']) {
        const l = w.ns.lumps.get(t);
        if (l && pnames) for (const d of readTextures(await this.read(w, l), pnames)) if (!defs.has(d.name)) defs.set(d.name, d);
      }
      this.texDefs.set(w, defs);
    }
  }

  private async picture(ns: Namespace[], name: string): Promise<Picture | null> {
    const key = ns.join() + ':' + name;
    if (this.pics.has(key)) return this.pics.get(key)!;
    const hit = this.find(ns, name), pic = hit ? readPicture(await this.read(...hit)) : null;
    this.pics.set(key, pic);
    return pic;
  }

  /** A composite wall texture: opaque (holes black, as the game draws one-sided walls) and masked (holes see-through). */
  private pngs = new Map<string, PngImage | null>();
  private async png(ns: Namespace[], name: string): Promise<PngImage | null> {
    const key = ns.join() + ':' + name;
    if (this.pngs.has(key)) return this.pngs.get(key)!;
    const hit = this.find(ns, name);
    let img: PngImage | null = null;
    if (hit) { const u8 = await this.read(...hit); if (isPng(u8)) img = await decodePng(u8); }
    this.pngs.set(key, img);
    return img;
  }

  async texture(name: string): Promise<Tex | null> {
    if (!name || name === '-') return null;
    // Doom 64 remaster: textures are PNG lumps between T_START and T_END
    const png = await this.png(['textures'], name);
    if (png) {
      const opaque = { width: png.width, height: png.height, rgba: png.image.rgba!.slice() };
      for (let i = 3; i < opaque.rgba.length; i += 4) opaque.rgba[i] = 255;
      return { image: opaque, masked: png.image, width: png.width, height: png.height };
    }
    for (const w of this.chain) {
      const def = this.texDefs.get(w)?.get(name);
      if (!def) continue;
      const pics = new Map<string, Picture | null>();
      for (const p of def.patches) if (!pics.has(p.patch)) pics.set(p.patch, await this.picture(['patches', 'lumps', 'sprites'], p.patch));
      const c = composeTexture(def, (n) => pics.get(n) ?? null);
      for (const [n, p] of pics) if (!p) this.missingPatches.add(n);
      return { image: toImage(c, this.pal, true), masked: toImage(c, this.pal), width: c.width, height: c.height };
    }
    return null;
  }

  async flat(name: string): Promise<DecodedImage | null> {
    const png = (await this.png(['flats'], name)) ?? (await this.png(['textures'], name));
    if (png) return png.image;
    const hit = this.find(['flats'], name);
    if (!hit) return null;
    const u8 = await this.read(...hit), size = u8.length >= 4096 ? 64 : Math.floor(Math.sqrt(u8.length));
    if (!size) return null;
    return toImage({ width: size, height: size, pixels: u8.subarray(0, size * size) }, this.pal);
  }

  /** The front view of a sprite frame ("TROOA"): rotation 0 or 1, possibly the mirrored half of a pair (TROOA2A8). */
  async sprite(frame: string, palette = 0): Promise<SpriteImg | null> {
    for (const w of this.chain) {
      let lump: string | null = null, flip = false;
      for (const n of w.spriteNames) {
        if (!n.startsWith(frame.slice(0, 4))) continue;
        if (n.slice(4, 6) === frame[4] + '0' || n.slice(4, 6) === frame[4] + '1') { lump = n; flip = false; break; }
        if (n.length >= 8 && n.slice(6, 8) === frame[4] + '1') { lump = n; flip = true; }
      }
      if (!lump) continue;
      const png = await this.png(['sprites'], lump);
      if (png) {
        let image = png.image;
        // Doom 64: monster variants are the same sprite through another palette (PALTROO1: the nightmare imp)
        const pal = palette && png.indices ? this.find(['lumps'], `PAL${frame.slice(0, 4)}${palette}`) : null;
        if (pal) { image = { width: png.width, height: png.height, rgba: new Uint8Array(png.width * png.height * 4) }; paint(image, png.indices!, await this.read(...pal), png.trns); }
        return { image, left: png.left, top: png.top, flip };
      }
      const pic = await this.picture(['sprites'], lump);
      if (!pic) continue;
      return { image: toImage(pic, this.pal), left: pic.left, top: pic.top, flip };
    }
    return null;
  }
}
