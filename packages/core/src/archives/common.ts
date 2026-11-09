// Common archive plumbing: path and texture indexes, file-like entry objects.
import { baseName, stripExt, toArrayBuffer } from '../binary';
import type { Archive, ArchiveEntry, BlobFile, VFile } from '../types';

/** Extensions that put an entry into the texture index (path without extension). */
export const TEXTURE_RE = /\.(dds|tga|png|jpe?g|pcx|bmp|webp|paa|pac|pct|tex|xbt)$/;

export interface ArchiveSpec<E extends ArchiveEntry> {
  name: string;
  kind: string;
  version: number;
  entries: E[];
  read(entry: E): Promise<Uint8Array>;
  /** Custom lookup function (for example, by path suffix). */
  lookup?(path: string): E | null;
  byBase?: Map<string, E>;
  /** Extra texture keys (default: the full path without extension). */
  textureKeys?(entry: E): string[];
  /** Display file name (default: the last path segment). */
  displayName?(entry: E): string;
  /** On a duplicate texture key keep the first entry (default: the last one, as in game archives). */
  keepFirstTextureKey?: boolean;
  /** Custom file contents (without a copy via read). */
  fileBytes?(entry: E): Promise<ArrayBuffer>;
  /** Source file of the entry (folder). */
  blobOf?(entry: E): BlobFile | null;
  /** Texture at an exact path that is not in the entry list. */
  findTexture?(path: string): E | null;
}

export function createArchive<E extends ArchiveEntry>(spec: ArchiveSpec<E>): Archive {
  const index = new Map<string, ArchiveEntry>(), byKey = new Map<string, ArchiveEntry>(), files = new Map<ArchiveEntry, VFile>();
  for (const e of spec.entries) {
    index.set(e.path, e); // duplicate path (mods, appended archives): the last entry wins
    if (TEXTURE_RE.test(e.path)) {
      for (const k of spec.textureKeys ? spec.textureKeys(e) : [stripExt(e.path)]) if (!spec.keepFirstTextureKey || !byKey.has(k)) byKey.set(k, e);
    }
  }
  const arch: Archive = {
    name: spec.name,
    kind: spec.kind,
    version: spec.version,
    entries: spec.entries,
    index,
    byKey,
    byBase: spec.byBase,
    lookup: (p) => (spec.lookup ? spec.lookup(p) : (index.get(p) as E | undefined) ?? null),
    read: (e) => spec.read(e as E),
    blobOf: spec.blobOf ? (e) => spec.blobOf!(e as E) : undefined,
    findTexture: spec.findTexture ? (p) => spec.findTexture!(p) : undefined,
    fileOf(e) {
      let f = files.get(e);
      if (!f) {
        f = {
          name: spec.displayName ? spec.displayName(e as E) : baseName(e.path),
          path: e.path,
          archive: arch,
          arrayBuffer: spec.fileBytes ? () => spec.fileBytes!(e as E) : async () => toArrayBuffer(await spec.read(e as E)),
        };
        files.set(e, f);
      }
      return f;
    },
  };
  return arch;
}

/** Read a byte range of the file. */
export const readRange = async (file: Blob, start: number, end: number): Promise<Uint8Array> =>
  new Uint8Array(await file.slice(start, end).arrayBuffer());
