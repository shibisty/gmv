// Game file lookup the way HPL does it: by the path from the map/entity, otherwise by file name anywhere in the
// "Game folder" (HPL resources are found by name in all resource folders), otherwise next to the opened file.
import type { LoadContext } from '@gmvjs/core/plugin';
import type { Archive, ArchiveEntry } from '@gmvjs/core/types';
import { parseMat, type HplMat } from './mat';

export const normPath = (p: string) => p.replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase();
export const fileBase = (p: string) => normPath(p).split('/').pop() ?? '';
export const setExt = (p: string, ext: string) => p.replace(/\.[^./]*$/, '') + '.' + ext;

export function findEntry(archives: readonly Archive[], path: string): [Archive, ArchiveEntry] | null {
  const p = normPath(path);
  for (const a of archives) { const e = a.lookup(p); if (e) return [a, e]; }
  const b = fileBase(p);
  for (const a of archives) { const e = a.byBase?.get(b); if (e) return [a, e]; }
  // archives without a name index: by path tail
  for (const a of archives) { const e = a.entries.find((x) => x.path === p || x.path.endsWith('/' + p) || x.path.endsWith('/' + b)); if (e) return [a, e]; }
  return null;
}

export interface GameFile { path: string; u8: Uint8Array }

export class GameFiles {
  private readonly cache = new Map<string, Promise<GameFile | null>>();
  private readonly mats = new Map<string, Promise<HplMat | null>>();
  constructor(readonly ctx: LoadContext) {}

  read(path: string): Promise<GameFile | null> {
    const key = normPath(path);
    let p = this.cache.get(key);
    if (!p) {
      p = (async () => {
        const hit = findEntry(this.ctx.archives, key);
        if (hit) return { path: hit[1].path, u8: await hit[0].read(hit[1]) };
        const u8 = await this.ctx.readPath(key);
        if (u8) return { path: key, u8 };
        const sib = await this.ctx.sibling(fileBase(key));
        return sib ? { path: key, u8: new Uint8Array(sib) } : null;
      })();
      this.cache.set(key, p);
    }
    return p;
  }

  async text(path: string): Promise<{ path: string; text: string } | null> {
    const f = await this.read(path);
    return f ? { path: f.path, text: new TextDecoder().decode(f.u8) } : null;
  }

  mat(path: string): Promise<HplMat | null> {
    const key = normPath(path.endsWith('.mat') ? path : setExt(path, 'mat'));
    let p = this.mats.get(key);
    if (!p) {
      p = this.text(key).then((t) => (t ? parseMat(t.text, t.path) : null));
      this.mats.set(key, p);
    }
    return p;
  }
}
