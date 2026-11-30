// A UE2 package as an archive: objects are entries. Textures and materials are "<package>/<group>/<name>.utex" (decoded to RGBA,
// materials follow the chain to the base texture), static meshes are ".ue2sm", skeletal ones ".ue2skm".
// References between packages (a mesh from .usx → a material from .utx) are resolved against the session's open packages (by package name).
import { createArchive, readRange } from '@gmvjs/core/archives/common';
import type { Archive, ArchiveEntry, BlobFile } from '@gmvjs/core/types';
import { isSdc, packageRanges, unpackSdc, UPackage, type UExport } from './ue2pkg';
import { UE1_MESH_CLASSES } from './ue1mesh';
import { decodeUeTexture, resolveMaterial, TEXTURE_CLASSES, type ObjResolver } from './ue2tex';

export interface Ue2Entry extends ArchiveEntry { exp: number; kind: 'tex' | 'sm' | 'skm' | 'lm' | 'lego' }
export type Ue2Archive = Archive & { ue2: UPackage };

/** Open packages by name (lower case, without extension). */
const opened = new Map<string, UPackage>();
/** The open packages (by lower-case name). */
export const openedPackages = (): ReadonlyMap<string, UPackage> => opened;
/** Makes pkg the open package of that file name (Double Agent: the most complete of several copies). */
export const registerPackage = (fileName: string, pkg: UPackage): void => { opened.set(packageName(fileName), pkg); };
const pathIndex = new WeakMap<UPackage, Map<string, UExport>>();

export const packageName = (file: string): string => file.replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '').toLowerCase();

function exportsByPath(pkg: UPackage): Map<string, UExport> {
  let m = pathIndex.get(pkg);
  if (!m) {
    m = new Map();
    pkg.exports.forEach((e, i) => { const k = pkg.objPath(i + 1).toLowerCase(); if (!m!.has(k) || TEXTURE_CLASSES.has(e.className)) m!.set(k, e); m!.set(`${k}|${e.className.toLowerCase()}`, e); });
    pathIndex.set(pkg, m);
  }
  return m;
}

/** Object by reference: an export of this package or an import from another open package. */
export const resolveObj: ObjResolver = async (pkg, ref) => {
  if (ref > 0) { const exp = pkg.exports[ref - 1]; return exp ? { pkg, exp } : null; }
  if (ref < 0) {
    const im = pkg.imports[-ref - 1];
    if (!im) return null;
    // the path inside the source package and the package itself, along the outer chain
    const parts: string[] = [im.name];
    let o = im.outer, top = '';
    for (let k = 0; o && k < 16; k++) {
      const p = o < 0 ? pkg.imports[-o - 1] : pkg.exports[o - 1];
      if (!p) break;
      if (o < 0 && !(p as { outer: number }).outer) { top = p.name; break; }
      parts.unshift(p.name); o = p.outer;
    }
    const src = opened.get(top.toLowerCase());
    if (!src) return null;
    const idx = exportsByPath(src), key = parts.join('.').toLowerCase();
    const exp = idx.get(`${key}|${im.className.toLowerCase()}`) ?? idx.get(key);
    return exp ? { pkg: src, exp } : null;
  }
  return null;
};

/** An object of an open package by its full path ("Package.Group.Name") and class. */
export function findObject(path: string, cls: string): { pkg: UPackage; exp: UExport } | null {
  const [top, ...rest] = path.split('.');
  const pkg = opened.get((top ?? '').toLowerCase());
  if (!pkg || !rest.length) return null;
  const idx = exportsByPath(pkg), key = rest.join('.').toLowerCase();
  const exp = idx.get(`${key}|${cls.toLowerCase()}`) ?? null;
  return exp ? { pkg, exp } : null;
}

/** Texture/material by object name in all open packages (for Lineage II character models the game assigns textures). */
let nameIndex: { size: number; map: Map<string, { pkg: UPackage; ref: number }> } | null = null;
export function findMaterialByName(name: string): { pkg: UPackage; ref: number } | null {
  if (!nameIndex || nameIndex.size !== opened.size) {
    const map = new Map<string, { pkg: UPackage; ref: number }>();
    for (const pkg of opened.values()) pkg.exports.forEach((e, i) => { if (TEXTURE_CLASSES.has(e.className)) { const k = e.name.toLowerCase(); if (!map.has(k) || e.className !== 'Texture') map.set(k, { pkg, ref: i + 1 }); } });
    nameIndex = { size: opened.size, map };
  }
  return nameIndex.map.get(name.toLowerCase()) ?? null;
}
/** The first texture (alphabetically) whose name matches the pattern. */
export function findMaterialMatching(re: RegExp): { pkg: UPackage; ref: number } | null {
  findMaterialByName('');
  let best: string | null = null;
  for (const k of nameIndex!.map.keys()) if (re.test(k) && (best === null || k < best)) best = k;
  return best ? nameIndex!.map.get(best)! : null;
}

export async function openUe2Package(file: BlobFile): Promise<Ue2Archive> {
  const head = await readRange(file, 0, Math.min(file.size, 128));
  let pkg: UPackage;
  if (isSdc(head)) pkg = UPackage.fromBytes(await unpackSdc(new Uint8Array(await file.arrayBuffer()), file.name), file.name); // Versus .utc
  else { const rr = packageRanges((s, e) => readRange(file, s, e), head, file.name); pkg = await UPackage.open(rr.read, rr.size(file.size), file.name); }
  return packageArchive(pkg, file.name);
}

/**
 * Archive of an opened package's objects (registered among the open packages by name). keep: which objects to list
 * (Splinter Cell: Conviction lists only those whose data is in the opened containers).
 */
export function packageArchive(pkg: UPackage, fileName: string, keep?: (e: UExport, i: number, kind: Ue2Entry['kind']) => boolean): Ue2Archive {
  const pname = packageName(fileName);
  opened.set(pname, pkg);
  const entries: Ue2Entry[] = [];
  pkg.exports.forEach((e, i) => {
    // LegoPreset: a Splinter Cell: Conviction NPC assembled from parts
    const kind = TEXTURE_CLASSES.has(e.className) ? 'tex' : e.className === 'StaticMesh' ? 'sm' : e.className === 'SkeletalMesh' ? 'skm' : UE1_MESH_CLASSES.has(e.className) ? 'lm' : e.className === 'LegoPreset' ? 'lego' : null;
    if (!kind || e.size <= 0 || (keep && !keep(e, i, kind))) return;
    const path = `${pname}/${pkg.objPath(i + 1).toLowerCase().replace(/\./g, '/')}.${kind === 'tex' ? 'utex' : kind === 'sm' ? 'ue2sm' : kind === 'lm' ? 'ue1lm' : kind === 'lego' ? 'ue2lego' : 'ue2skm'}`;
    entries.push({ path, exp: i, kind, size: e.size });
  });
  const arch = createArchive<Ue2Entry>({
    name: fileName, kind: 'ue2', version: pkg.ver, entries,
    // textures: keys with and without the package (model references are "Package.Group.Name" or just "Name")
    textureKeys: (e) => { const k = e.path.replace(/\.utex$/, ''); return [k, k.slice(k.indexOf('/') + 1)]; },
    keepFirstTextureKey: true,
    async read(e) {
      if (e.kind === 'tex') {
        const t = await resolveMaterial(pkg, e.exp + 1, resolveObj);
        if (!t) throw new Error(`${pkg.objPath(e.exp + 1)}: у материала не найдена базовая текстура`);
        const img = await decodeUeTexture(t.pkg, t.exp, resolveObj);
        return packRgba(img.width, img.height, img.rgba);
      }
      // mesh: export number and package name (the loader takes the package itself from the archive)
      return new TextEncoder().encode(JSON.stringify({ exp: e.exp }));
    },
  }) as Ue2Archive;
  arch.ue2 = pkg;
  return arch;
}

/** RGBA into a simple container for the "utex" codec: "GMVR", width, height, pixels. */
export function packRgba(w: number, h: number, rgba: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + rgba.length), dv = new DataView(out.buffer);
  out.set([0x47, 0x4d, 0x56, 0x52]); dv.setUint32(4, w, true); dv.setUint32(8, h, true); out.set(rgba, 12);
  return out;
}
export function unpackRgba(buf: ArrayBuffer): { width: number; height: number; rgba: Uint8Array } {
  const dv = new DataView(buf);
  if (buf.byteLength < 12 || dv.getUint32(0, true) !== 0x52564d47) throw new Error('Не текстура пакета Unreal');
  const width = dv.getUint32(4, true), height = dv.getUint32(8, true);
  return { width, height, rgba: new Uint8Array(buf, 12, width * height * 4) };
}

export const ue2PackageOf = (a: Archive | undefined): UPackage | null => (a && 'ue2' in a ? (a as Ue2Archive).ue2 : null);
