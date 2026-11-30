// Splinter Cell: Chaos Theory `System/dynamic-pc.umd` (Conviction's EPCK containers: lead.ts): a plain container of the single-player packages (animations,
// static meshes, textures, sounds, lipsync…). The packages inside are opened as Unreal packages, all in one archive.
//   Footer (20 bytes): magic 0x9FE3C5A3, directory offset, file size, version (1), checksum.
//   Directory: compact count; per file: compact name length (with the null), name ("Data\Textures\X.utx"), u32 offset,
//   u32 size, u32 flags (0). Files are stored as is.
import { createArchive, readRange } from '@gmvjs/core/archives/common';
import type { Archive, ArchiveEntry, BlobFile } from '@gmvjs/core/types';
import { openUe2Package } from './ue2archive';
import { UReader } from './ue2pkg';

export const UMD_MAGIC = 0x9fe3c5a3;

export interface UmdFile { name: string; offset: number; size: number }

/** Directory of a .umd container. */
export async function readUmdDirectory(file: Blob): Promise<UmdFile[]> {
  if (file.size < 20) throw new Error('UMD: файл слишком мал');
  const foot = await readRange(file, file.size - 20, file.size), dv = new DataView(foot.buffer, foot.byteOffset, 20);
  if (dv.getUint32(0, true) !== UMD_MAGIC) throw new Error('Не контейнер UMD Splinter Cell (нет сигнатуры в конце файла)');
  const dirOff = dv.getUint32(4, true);
  if (dirOff >= file.size - 20) throw new Error('UMD: повреждённый каталог');
  const r = new UReader(await readRange(file, dirOff, file.size - 20));
  const n = r.idx(), out: UmdFile[] = [];
  if (n < 0 || n > 1_000_000) throw new Error(`UMD: число файлов ${n}`);
  for (let i = 0; i < n; i++) {
    const len = r.idx();
    const name = new TextDecoder('latin1').decode(r.bytes(len)).replace(/\0$/, '');
    const offset = r.u32(), size = r.u32();
    r.u32();
    if (offset + size > file.size) throw new Error(`UMD: ${name} за концом файла`);
    out.push({ name, offset, size });
  }
  return out;
}

interface UmdEntry extends ArchiveEntry { inner: Archive; e: ArchiveEntry }

/** The packages of a .umd (.u, .usx, .utx, .ukx) as one archive of their objects. */
export async function openUmd(file: BlobFile, siblings: readonly BlobFile[] = []): Promise<Archive> {
  // Splinter Cell: Conviction: EPCK containers
  const { isLeadContainer, openLeadUmd } = await import('./lead');
  if (isLeadContainer(await readRange(file, 0, Math.min(file.size, 64)))) return openLeadUmd(file, siblings);
  const dir = await readUmdDirectory(file);
  const entries: UmdEntry[] = [];
  for (const f of dir) {
    if (!/\.(u|usx|utx|ukx)$/i.test(f.name)) continue;
    const name = f.name.slice(f.name.lastIndexOf('\\') + 1);
    const blob = Object.assign(file.slice(f.offset, f.offset + f.size), { name }) as BlobFile;
    try {
      const inner = await openUe2Package(blob);
      for (const e of inner.entries) entries.push({ path: e.path, size: e.size, inner, e });
    } catch { /* a package of another kind */ }
  }
  const arch = createArchive<UmdEntry>({
    name: file.name, kind: 'umd', version: 1, entries,
    textureKeys: (e) => { const k = e.path.replace(/\.utex$/, ''); return [k, k.slice(k.indexOf('/') + 1)]; },
    keepFirstTextureKey: true,
    read: (e) => e.inner.read(e.e),
  });
  // the loaders take the package from the entry's own archive
  arch.fileOf = (e) => (e as UmdEntry).inner.fileOf((e as UmdEntry).e);
  return arch;
}
