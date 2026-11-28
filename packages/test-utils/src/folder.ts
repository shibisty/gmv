// An in-memory "Game folder" for engine tests: one archive with the given files and a LoadContext over it.
import type { LoadContext } from '@gmvjs/core/plugin';
import type { Archive, ArchiveEntry } from '@gmvjs/core/types';

export function memFolder(files: Record<string, Uint8Array | string>): { ctx: LoadContext; file: (p: string) => never; archive: Archive } {
  const data: Record<string, Uint8Array> = {};
  for (const [k, v] of Object.entries(files)) data[k] = typeof v === 'string' ? new TextEncoder().encode(v) : v;
  const entries: ArchiveEntry[] = Object.keys(data).map((path) => ({ path, size: data[path]!.length }));
  const byBase = new Map(entries.map((e) => [e.path.split('/').pop()!, e] as const));
  const archive = {
    name: 'game', kind: 'folder', version: 0, entries, index: new Map(), byKey: new Map(), byBase,
    lookup: (p: string) => entries.find((e) => e.path === p.toLowerCase()) ?? null,
    read: async (e: ArchiveEntry) => data[e.path]!,
    fileOf: (e: ArchiveEntry) => ({ name: e.path.split('/').pop()!, path: e.path, arrayBuffer: async () => data[e.path]!.slice().buffer }),
  } as unknown as Archive;
  const ctx: LoadContext = { files: [], archives: [archive], sibling: async () => null, readPath: async (p) => data[p.toLowerCase()] ?? null };
  const file = (p: string) => ({ name: p.split('/').pop()!, path: p, arrayBuffer: async () => data[p]!.slice().buffer }) as never;
  return { ctx, file, archive };
}
