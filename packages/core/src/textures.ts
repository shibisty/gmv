// Texture library: open archives, separate files, dictionaries (TXD) and a cache of decoded images.
import { decodeText, normPath, stripExt } from './binary';
import type { Archive, ArchiveEntry, BlobFile, DecodedImage, VFile } from './types';

/** Where to take a texture from: a file (decoded by extension) or an already decoded image. */
export type TextureSource = VFile;

export interface ImageDecoder {
  decodeImage(file: VFile): Promise<DecodedImage>;
}

interface LooseTexture { file: BlobFile; key: string; base: string }

export class TextureLibrary {
  private readonly loose: LooseTexture[] = [];
  private readonly dict = new Map<string, VFile>();
  private readonly cache = new WeakMap<object, DecodedImage>();
  private memoMap = new Map<string, unknown>();

  constructor(
    private readonly decoder: ImageDecoder,
    /** Live list of the session's archives. */
    readonly archives: readonly Archive[],
  ) {}

  /** Separate texture files (keys: path without extension and file name). */
  addFiles(files: readonly BlobFile[]): void {
    for (const f of files) {
      const key = stripExt(normPath(f.webkitRelativePath || f.name));
      this.loose.push({ file: f, key, base: key.split('/').pop()! });
    }
  }

  /** Texture from a dictionary (TXD) by name without extension. */
  addDecoded(name: string, image: DecodedImage, origin = 'dict'): void {
    this.dict.set(name.toLowerCase(), { name: `${name}.${origin}`, decoded: image, arrayBuffer: async () => new ArrayBuffer(0) });
  }

  get looseCount(): number { return this.loose.length; }

  /**
   * Key variants for a name from a model: the normalized path without extension and its "tails".
   * "P:/Doom/base/textures/x/y.tga" (an artist's absolute path) -> …, "base/textures/x/y", "textures/x/y", "x/y".
   */
  static candidates(name: string): string[] {
    const n = stripExt(normPath(name)).replace(/^[a-z]:\//, '').replace(/^(\.\/)+/, '').replace(/^\/+/, '');
    const parts = n.split('/'), out: string[] = [];
    for (let i = 0; i < parts.length; i++) {
      const k = parts.slice(i).join('/');
      if (i > 0 && parts[i - 1] === 'data') { out.unshift(k); continue; } // Bethesda "Data\Textures\…": drop data/ right away
      out.push(k);
    }
    return [...new Set(out)];
  }

  /** Find a texture by a name/path from the model: dictionaries -> archives -> separate files; then by path "tails". */
  find(name: string | undefined | null): TextureSource | null {
    if (!name) return null;
    const cands = TextureLibrary.candidates(name), full = cands.includes(stripExt(normPath(name))) ? stripExt(normPath(name)) : cands[0]!;
    const base = full.split('/').pop()!;
    const d = this.dict.get(base);
    if (d) return d;
    for (const n of cands) {
      for (const a of this.archives) {
        const e = a.byKey.get(n) ?? a.byKey.get('textures/' + n) ?? a.byKey.get('models/' + n);
        if (e) return a.fileOf(e);
      }
      if (n.includes('/') || n === base) {
        const t = this.loose.find((x) => x.key === n) ?? this.loose.find((x) => x.key.endsWith('/' + n));
        if (t) return t.file;
      }
    }
    const t = this.loose.find((x) => x.base === base);
    if (t) return t.file;
    // archives where not all names are known (path hashes): by the exact path from the model
    for (const a of this.archives) { const e = a.findTexture?.(name); if (e) return a.fileOf(e); }
    // last chance: by file name in any archive (ZIP/PAK store only full paths: prebuild/textures/pct/…)
    const hit = this.baseIndex().get(base);
    return hit ? hit[0].fileOf(hit[1]) : null;
  }

  /** File name without extension -> archive entry (first seen), for finding textures without a path. */
  private baseIndex(): Map<string, [Archive, ArchiveEntry]> {
    const key = '\0baseIndex:' + this.archives.length;
    let m = this.memoMap.get(key) as Map<string, [Archive, ArchiveEntry]> | undefined;
    if (!m) {
      m = new Map();
      for (const a of this.archives)
        for (const [k, e] of a.byKey) { const b = k.slice(k.lastIndexOf('/') + 1); if (!m.has(b)) m.set(b, [a, e]); }
      this.memoMap.set(key, m);
    }
    return m;
  }

  /** Find a file by path in all archives (falling back to no materials/ prefix). */
  findEntry(path: string): [Archive, ArchiveEntry] | null {
    for (const p of [path, path.replace(/^materials\//, '')])
      for (const a of this.archives) {
        const e = a.lookup(p);
        if (e) return [a, e];
      }
    return null;
  }

  /** Find a file by name (without folder) in the "Game folder" indexes. */
  findByBase(base: string): [Archive, ArchiveEntry] | null {
    for (const a of this.archives) {
      const e = a.byBase?.get(base);
      if (e) return [a, e];
    }
    return null;
  }

  async readText(hit: [Archive, ArchiveEntry]): Promise<string> {
    return decodeText(await hit[0].read(hit[1]));
  }

  /** Cache of derived data (parsed materials and the like), cleared when archives change. */
  async memo<T>(key: string, make: () => Promise<T>): Promise<T> {
    if (this.memoMap.has(key)) return this.memoMap.get(key) as T;
    const v = await make();
    this.memoMap.set(key, v);
    return v;
  }

  invalidate(): void { this.memoMap = new Map(); }
  /** Forget loose textures and texture dictionaries (ViewerSession.clearResources). */
  clear(): void { this.loose.length = 0; this.dict.clear(); this.memoMap = new Map(); }

  async decode(src: TextureSource): Promise<DecodedImage> {
    if (src.decoded) return src.decoded;
    let img = this.cache.get(src);
    if (!img) { img = await this.decoder.decodeImage(src); this.cache.set(src, img); }
    return img;
  }
}
