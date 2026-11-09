// Survarium archives (Vostok Games; the engine descends from X-Ray 2.0): game/resources.NN.db.
// Each .db is an in-memory tree snapshot: "little-endian", u32 node count, u32 index size, at 0x3c0 a pointer to the first node.
// Node (pointers are file offsets): +0 size / +8 data offset (for a folder +8 is the first child), +0x10 link target,
// +0x30 next sibling, +0x48 u16 flags, u8, null-terminated name. Flags: 1 = folder, 4 = file, 0x200 = a link to an identical file
// (data is taken from the target), 0x800 = a file deleted by an update. Archives with a higher number are updates and override lower ones.
// Models are "*.model" / "*.skinned_model" folders (render/<part>/converted_model, settings…); for the resource list
// they are added as a separate entry with the folder path.
import { createArchive, readRange } from '@gmvjs/core/archives/common';
import type { Archive, ArchiveEntry, BlobFile } from '@gmvjs/core/types';

interface DbEntry extends ArchiveEntry { file: BlobFile | null; off: number; size: number; text?: string }

const DB_RE = /^resources\.(\d+)\.db$/i;
export const MODEL_DIR_RE = /\.(skinned_)?model$/;
/** Contents of a model folder entry: a marker + the path. */
export const MODEL_MARK = 'VOSTOK-MODEL\n';
/** A character outfit: a marker + part folders, one per line. */
export const OUTFIT_MARK = 'VOSTOK-OUTFIT\n';
/** A level: a marker + the client_project path. */
export const LEVEL_MARK = 'VOSTOK-LEVEL\n';

const OUTFIT_EXTRA = ['boot', 'hand', 'helmet', 'mask', 'back'];

/**
 * Character outfits: models/character/<race>/<folder>/ hold parts "<outfit>_torso_s1", "…_legs_s1", "…_boot", "…_hand"…
 * (s1–s3 = size, _prem = variant). The "<outfit>[_prem]_sN.outfit" entry lists the parts and the head (head_default,
 * head_default_helmet with a helmet, head_default_mask with a mask).
 */
export function outfitEntries(paths: ReadonlySet<string>): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const p of paths) {
    const m = /^(models\/character\/([^/]+)\/[^/]+)\/(.+?)_(torso|legs)_(s\d)(_prem)?\.skinned_model$/.exec(p);
    if (!m || m[4] !== 'torso') continue;
    const [, folder, race, set, , size, prem = ''] = m;
    const legs = `${folder}/${set}_legs_${size}${prem}.skinned_model`;
    const parts = [p, ...(paths.has(legs) ? [legs] : [])];
    for (const x of OUTFIT_EXTRA) { const d = `${folder}/${set}_${x}.skinned_model`; if (paths.has(d)) parts.push(d); }
    if (race === 'human') {
      const hasHelmet = parts.some((d) => d.endsWith('_helmet.skinned_model')), hasMask = parts.some((d) => d.endsWith('_mask.skinned_model'));
      const head = `models/character/human/head/head_default${hasMask ? '_mask' : hasHelmet ? '_helmet' : ''}.skinned_model`;
      if (paths.has(head)) parts.push(head);
      else if (paths.has('models/character/human/head/head_default.skinned_model')) parts.push('models/character/human/head/head_default.skinned_model');
    }
    out.set(`${folder}/${set}${prem}_${size}.outfit`, parts);
  }
  return out;
}

export interface DbNode { path: string; flags: number; size: number; off: number }

export function parseDbIndex(u: Uint8Array): DbNode[] {
  const dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
  if (String.fromCharCode(...u.subarray(0, 13)) !== 'little-endian') throw new Error('Не архив Survarium (нет «little-endian»)');
  const Q = (o: number) => Number(dv.getBigUint64(o, true));
  const out: DbNode[] = [];
  const seen = new Set<number>();
  const walk = (start: number, prefix: string, depth: number) => {
    for (let S = start; S; S = Q(S + 0x30)) {
      if (S + 0x4c > u.length || seen.has(S) || depth > 64) throw new Error('Индекс .db повреждён');
      seen.add(S);
      const fl = dv.getUint16(S + 0x48, true);
      let e = S + 0x4b, name = '';
      while (e < u.length && u[e]) name += String.fromCharCode(u[e++]!);
      const path = prefix + name.toLowerCase();
      if (fl & 1) { walk(Q(S + 8), path + '/', depth + 1); continue; }
      let T = S;
      if (fl & 0x200) T = Q(S + 0x10);
      out.push({ path, flags: fl, size: T ? Q(T) : 0, off: T ? Q(T + 8) : 0 });
    }
  };
  walk(Q(0x3c0), '', 0);
  return out;
}

async function readIndex(f: BlobFile): Promise<DbNode[]> {
  const head = await readRange(f, 0, 0x400);
  const isz = new DataView(head.buffer, head.byteOffset, head.byteLength).getUint32(0x14, true);
  return parseDbIndex(await readRange(f, 0, Math.min(f.size, isz + 0x400)));
}

/** All resources.NN.db files as one archive (updates on top of the base ones); opened via the first selected. */
export async function openVostokDb(file: BlobFile, siblings: readonly BlobFile[]): Promise<Archive | null> {
  const dbs = siblings.filter((f) => DB_RE.test(f.name)).sort((a, b) => +DB_RE.exec(a.name)![1]! - +DB_RE.exec(b.name)![1]!);
  if (!dbs.length) dbs.push(file);
  if (dbs[0] !== file) return null; // the other .db files are already part of the archive
  const map = new Map<string, DbEntry>();
  for (const f of dbs) {
    for (const n of await readIndex(f)) {
      if (n.flags & 0x800) { map.delete(n.path); continue; }
      map.set(n.path, { path: n.path, size: n.size, file: f, off: n.off });
    }
  }
  const dirs = new Set<string>();
  for (const p of map.keys()) {
    const m = /^(.*?\.(?:skinned_)?model)\//.exec(p);
    if (m) dirs.add(m[1]!);
  }
  for (const d of dirs) if (!map.has(d)) map.set(d, { path: d, size: 0, file: null, off: 0 });
  const virt = new Map<string, string>();
  for (const [path, parts] of outfitEntries(dirs)) virt.set(path, OUTFIT_MARK + parts.join('\n'));
  // levels: projects/<level>/<mode>/client_project -> projects/<level>/<mode>.vlevel
  for (const p of map.keys()) {
    const m = /^(projects\/[^/]+\/[^/]+)\/client_project$/.exec(p);
    if (m) virt.set(`${m[1]}.vlevel`, LEVEL_MARK + p);
  }
  for (const [path, text] of virt) if (!map.has(path)) map.set(path, { path, size: 0, file: null, off: 0, text });
  return createArchive<DbEntry>({
    name: dbs.length > 1 ? `${dbs[0]!.name} … ${dbs[dbs.length - 1]!.name}` : file.name,
    kind: 'vostok-db',
    version: 1,
    entries: [...map.values()],
    async read(e) {
      if (!e.file) return new TextEncoder().encode(e.text ?? MODEL_MARK + e.path);
      return readRange(e.file, e.off, e.off + e.size);
    },
  });
}
