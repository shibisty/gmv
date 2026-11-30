// Unreal Engine 3 packages as archives: textures (.ue3tex, decoded through the codec), StaticMesh (.ue3sm),
// SkeletalMesh (.ue3skm). Only the summary and tables are read on opening; objects are read on selection.
import { createArchive, readRange } from '@gmvjs/core/archives/common';
import type { Archive, ArchiveEntry, BlobFile } from '@gmvjs/core/types';
import { UPackage3 } from './ue3pkg';
import { decodeTexture3, opened3, tfc3 } from './ue3tex';

export interface Ue3Entry extends ArchiveEntry { exp: number; kind: 'tex' | 'sm' | 'skm' | 'lvl'; streaming?: boolean }
export type Ue3Archive = Archive & { ue3: UPackage3 };

const EXT = { tex: 'ue3tex', sm: 'ue3sm', skm: 'ue3skm' } as const;

export async function openUe3Package(file: BlobFile, siblings: readonly BlobFile[] = []): Promise<Ue3Archive> {
  for (const f of siblings) if (/\.tfc$/i.test(f.name)) tfc3.set(f.name.replace(/^.*[\\/]/, '').replace(/\.tfc$/i, '').toLowerCase(), f);
  const pkg = await UPackage3.open((s, e) => readRange(file, s, e), file.size, file.name);
  const pname = file.name.replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '').toLowerCase();
  opened3.set(pname, pkg);
  const entries: Ue3Entry[] = [];
  pkg.exports.forEach((e, i) => {
    const kind = e.className === 'Texture2D' ? 'tex' : e.className === 'StaticMesh' ? 'sm' : e.className === 'SkeletalMesh' ? 'skm' : null;
    if (!kind || e.size <= 0 || e.name.startsWith('Default__')) return;
    entries.push({ path: `${pname}/${pkg.objPath(i + 1).toLowerCase().replace(/\./g, '/')}.${EXT[kind]}`, exp: i, kind, size: e.size });
  });
  // a level package (a map, a streaming level): the level itself, and with its streaming levels when it has any
  const level = pkg.exports.findIndex((e) => e.className === 'Level' && !e.name.startsWith('Default__'));
  if (level >= 0) {
    entries.push({ path: `${pname}/${pname}.ue3lvl`, exp: level, kind: 'lvl', size: pkg.exports[level]!.size });
    if (pkg.exports.some((e) => /^LevelStreaming/.test(e.className) && !e.name.startsWith('Default__')))
      entries.push({ path: `${pname}/${pname} + подуровни.ue3lvl`, exp: level, kind: 'lvl', streaming: true, size: pkg.exports[level]!.size });
  }
  const arch = createArchive<Ue3Entry>({
    name: file.name, kind: 'ue3', version: pkg.ver, entries,
    textureKeys: (e) => { const k = e.path.replace(/\.ue3tex$/, ''); return [k, k.slice(k.indexOf('/') + 1)]; },
    keepFirstTextureKey: true,
    async read(e) {
      if (e.kind === 'tex') { const img = await decodeTexture3(pkg, pkg.exports[e.exp]!); return packRgba3(img.width, img.height, img.rgba); }
      return new TextEncoder().encode(JSON.stringify({ exp: e.exp, ...(e.streaming ? { streaming: true } : {}) }));
    },
  }) as Ue3Archive;
  arch.ue3 = pkg;
  return arch;
}

export const ue3PackageOf = (a: Archive | undefined): UPackage3 | null => (a && 'ue3' in a ? (a as Ue3Archive).ue3 : null);

/** RGBA in a small container for the "ue3tex" codec: "GMVR", width, height, pixels. */
export function packRgba3(w: number, h: number, rgba: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + rgba.length), dv = new DataView(out.buffer);
  out.set([0x47, 0x4d, 0x56, 0x52]); dv.setUint32(4, w, true); dv.setUint32(8, h, true); out.set(rgba, 12);
  return out;
}
export function unpackRgba3(buf: ArrayBuffer): { width: number; height: number; rgba: Uint8Array } {
  const dv = new DataView(buf);
  if (buf.byteLength < 12 || dv.getUint32(0, true) !== 0x52564d47) throw new Error('Не текстура пакета Unreal Engine 3');
  const width = dv.getUint32(4, true), height = dv.getUint32(8, true);
  return { width, height, rgba: new Uint8Array(buf, 12, width * height * 4) };
}
