// X-Ray 2.0 (S.T.A.L.K.E.R. 2 prototype, GSC 2011): every resource such as a model is a vfs snapshot — the archive FAT
// written as an in-memory node tree (xray/vfs/sources/saving_node.cpp, mount_archive.cpp; 64-bit pointers).
// Header: "little-endian" padded to 16 bytes, u32 node count, u32 FAT size; then the FAT (pointers are offsets from byte 24),
// then the file data (positions are offsets from the start of the file).
// Root: archive_folder_mount_root_node, its folder at FAT+0x3a8. A pointer to a node points at its base_node:
//   base+24 next sibling, base+48 u16 flags, base+51 null-terminated name; before base_node the node class fields:
//   folder: base−16 first child; file: base−24 u32 size, base−16 u64 position, base−8 hash;
//   compressed file: base−32 size, base−24 position, base−8 uncompressed size; hard link: base−8 target node.
// Flags: 1 folder, 4 archive, 0x10 compressed, 0x40 inlined, 0x200 hard link (an identical file), 0x800 erased.
// Survarium (Vostok Engine, the successor) keeps the same tree, but its pointers point at the start of the node and the root is at 0x3c0.

export interface VfsFile { path: string; flags: number; size: number; off: number }

const SIG = 'little-endian';
export const isXr2Vfs = (h: Uint8Array): boolean => h.length >= 24 && String.fromCharCode(...h.subarray(0, 13)) === SIG && h[13] === 0;

export function parseVfs(u: Uint8Array): Map<string, VfsFile> {
  if (!isXr2Vfs(u)) throw new Error('Не ресурс X-Ray 2 (нет заголовка «little-endian»)');
  const dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
  const fatSize = dv.getUint32(20, true), F = 24;
  if (F + fatSize > u.length || fatSize < 0x3a8 + 8) throw new Error('Индекс ресурса X-Ray 2 повреждён');
  const Q = (o: number) => { if (o < 0 || F + o + 8 > F + fatSize) throw new Error('Индекс ресурса X-Ray 2 повреждён'); return Number(dv.getBigUint64(F + o, true)); };
  const flagsAt = (p: number) => dv.getUint16(F + p + 48, true);
  const out = new Map<string, VfsFile>(), seen = new Set<number>();
  const file = (p: number) => {
    const fl = flagsAt(p);
    if (fl & 0x40) throw new Error('Встроенные (inline) файлы X-Ray 2 не поддерживаются');
    return fl & 0x10 ? { size: dv.getUint32(F + p - 32, true), off: Q(p - 24), fl } : { size: dv.getUint32(F + p - 24, true), off: Q(p - 16), fl };
  };
  const walk = (start: number, prefix: string, depth: number) => {
    for (let p = start; p; p = Q(p + 24)) {
      if (seen.has(p) || depth > 64 || p + 52 > fatSize) throw new Error('Индекс ресурса X-Ray 2 повреждён');
      seen.add(p);
      const fl = flagsAt(p);
      let e = F + p + 51, name = '';
      while (e < F + fatSize && u[e]) name += String.fromCharCode(u[e++]!);
      const path = prefix + name.toLowerCase();
      if (fl & 0x800) continue;
      if (fl & 1) { walk(Q(p - 16), path + '/', depth + 1); continue; }
      let t = p;
      for (let k = 0; flagsAt(t) & 0x200; k++) { if (k > 8) throw new Error('Цикл жёстких ссылок в ресурсе X-Ray 2'); t = Q(t - 8); }
      if (flagsAt(t) & 1) continue; // a link to a folder (hq_collision → collision): an alias, not needed
      const f = file(t);
      if (f.fl & 0x10) throw new Error(`Сжатые файлы X-Ray 2 не поддерживаются (${path})`);
      if (f.off + f.size > u.length) throw new Error(`Файл ${path} выходит за конец ресурса`);
      out.set(path, { path, flags: fl, size: f.size, off: f.off });
    }
  };
  walk(Q(0x3a8), '', 0);
  return out;
}

export const vfsBytes = (u: Uint8Array, f: VfsFile | undefined): Uint8Array | null => (f ? u.subarray(f.off, f.off + f.size) : null);
