// IoStore containers as gmv archives: each .utoc with its .ucas partitions becomes an archive of files from the
// directory index (packages .uasset/.umap and their .ubulk/.uptnl/.m.ubulk). Paths are lower case; a package can also be
// looked up by its package name (/Game/…, /Engine/…, /<Plugin>/…), with an optional object name or companion extension.
// global.utoc (no file names) holds the ScriptObjects chunk: native classes for all packages of the game.
import { createArchive, readRange } from '@gmvjs/core/archives/common';
import { normPath } from '@gmvjs/core/binary';
import type { Archive, ArchiveEntry, BlobFile } from '@gmvjs/core/types';
import { IoStoreReader, parseUtoc, type Utoc } from './iostore';

export interface IoEntry extends ArchiveEntry { chunk: number }

/** IoStore data behind an archive opened by this plugin. */
export interface IoArchiveInfo { toc: Utoc; reader: IoStoreReader; /** Index of the ScriptObjects chunk (global.utoc), or -1. */ scriptObjects: number }

const INFO = new WeakMap<Archive, IoArchiveInfo>();
export const ioArchiveInfo = (a: Archive | undefined | null): IoArchiveInfo | null => (a ? INFO.get(a) ?? null : null);

/** Package name of a file path from the directory index: Stalker2/Content/X.uasset → /Game/X. */
export function packageNameOf(path: string): string | null {
  const p = path.replace(/\.(uasset|umap|ubulk|uptnl|m\.ubulk|uexp)$/i, '');
  const plugin = /(?:^|\/)plugins\/(?:.*\/)?([^/]+)\/content\/(.+)$/i.exec(p);
  if (plugin) return `/${plugin[1]}/${plugin[2]}`;
  const m = /^([^/]+)\/content\/(.+)$/i.exec(p);
  if (!m) return null;
  return m[1]!.toLowerCase() === 'engine' ? `/Engine/${m[2]}` : `/Game/${m[2]}`;
}

export async function openIoStore(file: BlobFile, siblings: readonly BlobFile[]): Promise<Archive> {
  const toc = parseUtoc(new Uint8Array(await file.arrayBuffer()));
  const base = file.name.replace(/\.utoc$/i, '').toLowerCase();
  const parts: BlobFile[] = [];
  for (let i = 0; i < toc.partitionCount; i++) {
    const want = `${base}${i ? `_s${i}` : ''}.ucas`;
    const f = siblings.find((s) => s.name.toLowerCase() === want);
    if (!f) throw new Error(`IoStore: рядом с ${file.name} нет ${want}`);
    parts.push(f);
  }
  const reader = new IoStoreReader(toc, parts.map((f) => (off: number, n: number) => readRange(f, off, off + n)));
  const entries: IoEntry[] = [];
  const byPackage = new Map<string, IoEntry>();
  toc.chunks.forEach((c, i) => {
    if (!c.path) return;
    const e: IoEntry = { path: normPath(c.path), size: c.size, chunk: i };
    entries.push(e);
    const pkg = packageNameOf(c.path);
    if (pkg) {
      const ext = /\.(ubulk|uptnl|m\.ubulk)$/i.exec(c.path)?.[1];
      byPackage.set((ext ? `${pkg}.${ext}` : pkg).toLowerCase(), e);
    }
  });
  const archive: Archive = createArchive<IoEntry>({
    name: file.name,
    kind: 'unreal5-iostore',
    version: toc.version,
    entries,
    read: (e) => reader.read(e.chunk),
    lookup(path) {
      const p = path.toLowerCase();
      const hit = byPackage.get(p) ?? byPackage.get(p.replace(/\.[^./]+$/, '')) ?? null;
      if (hit) return hit;
      return (archive.index.get(normPath(path)) as IoEntry | undefined) ?? null;
    },
  });
  INFO.set(archive, { toc, reader, scriptObjects: toc.chunks.findIndex((c) => c.type === 5) });
  return archive;
}
