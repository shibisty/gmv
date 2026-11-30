// Default properties of UnrealScript classes (UE1 / UE2 .u packages), for map actors that keep only the values they
// change: Mesh, Skin, MultiSkins, DrawType, DrawScale, bHidden… come from the class and its superclasses.
// A UClass export is: UField (SuperField, Next), UStruct (ScriptText, Children, FriendlyName, Line, TextPos, ScriptSize,
// bytecode), UState (probe masks, label table, state flags), UClass (flags, GUID, dependencies, package imports,
// ClassWithin, ConfigName…), then the defaults as a tagged property list up to "None" at the end of the export.
// Bytecode is stored with compact indices (its serialized size differs from ScriptSize), so instead of walking it the
// defaults are found as the earliest offset from which a valid tag list runs exactly to the end of the export; every
// tag must name a property declared in the open packages, which rules out chance matches inside the bytecode.
import { openedPackages, resolveObj } from './ue2archive';
import { readProps, UReader, type UExport, type UPackage, type UProp } from './ue2pkg';

let propNameCache: { n: number; set: Set<string> } | null = null;

/** Names of all declared properties in the open packages (Engine.u declares Actor's: Mesh, DrawScale…). */
function propertyNames(): Set<string> {
  const pk = openedPackages();
  if (propNameCache && propNameCache.n === pk.size) return propNameCache.set;
  const set = new Set<string>();
  for (const p of pk.values()) for (const e of p.exports) if (e.className.endsWith('Property')) set.add(e.name.toLowerCase());
  propNameCache = { n: pk.size, set };
  return set;
}

/** Number of properties if a strict tag list starts at p and ends with None exactly at the end; −1 otherwise. */
function tagChain(pkg: UPackage, u8: Uint8Array, p: number, names: Set<string>): number {
  const r = new UReader(u8, pkg.ver, pkg.lic);
  r.pos = p;
  try {
    for (let n = 0; n < 512; n++) {
      const ni = r.idx();
      if (ni < 0 || ni >= pkg.names.length) return -1;
      const name = pkg.names[ni]!;
      if (name === 'None') return r.pos === u8.length && n > 0 ? n : -1;
      if (!names.has(name.toLowerCase())) return -1;
      const info = r.u8v(), type = info & 15, sz = (info >> 4) & 7, isArr = !!(info & 0x80);
      if (type === 0 || type === 14) return -1;
      if (type === 10) { const si = r.idx(); if (si <= 0 || si >= pkg.names.length) return -1; }
      let size: number;
      switch (sz) { case 0: size = 1; break; case 1: size = 2; break; case 2: size = 4; break; case 3: size = 12; break; case 4: size = 16; break; case 5: size = r.u8v(); break; case 6: size = r.u16(); break; default: size = r.i32(); }
      if ((type === 2 || type === 4) && size !== 4) return -1;
      if (type === 1 && size !== 1) return -1;
      if ((type === 5 || type === 6 || type === 8) && (size < 1 || size > 5)) return -1;
      if ((type === 11 || type === 12) && size !== 12) return -1;
      if (size < 0 || size > u8.length) return -1;
      if (isArr && type !== 3) { const b = r.u8v(); if (b >= 128) r.u8v(); if (b >= 192) { r.u8v(); r.u8v(); } }
      if (type !== 3) { if (r.pos + size > u8.length) return -1; r.pos += size; }
    }
  } catch { return -1; }
  return -1;
}

/** The defaults of a class export: the earliest offset from which a valid tag list runs to the end (null: none). */
export function defaultsAt(pkg: UPackage, u8: Uint8Array, names: Set<string>): Map<string, UProp> | null {
  for (let p = 0; p < u8.length; p++) {
    if (tagChain(pkg, u8, p, names) > 0) { try { const r = new UReader(u8, pkg.ver, pkg.lic); r.pos = p; return readProps(pkg, r); } catch { /* a chance match: keep looking */ } }
  }
  return null;
}

const cache = new WeakMap<UPackage, Map<number, Promise<Map<string, UProp> | null>>>();

/** The class's own defaults (only the values it changes against its superclass). */
async function ownDefaults(pkg: UPackage, e: UExport, ref: number): Promise<Map<string, UProp> | null> {
  let c = cache.get(pkg);
  if (!c) cache.set(pkg, (c = new Map()));
  let v = c.get(ref);
  if (!v) {
    v = (async () => {
      const u8 = (await pkg.reader(e)).u8;
      return defaultsAt(pkg, u8, propertyNames());
    })();
    c.set(ref, v);
  }
  return v;
}

/** A class export with this name in any open package. */
function classByName(name: string): { pkg: UPackage; exp: UExport } | null {
  const low = name.toLowerCase();
  for (const p of openedPackages().values()) { const exp = p.exports.find((e) => e.className === 'Class' && e.name.toLowerCase() === low); if (exp) return { pkg: p, exp }; }
  return null;
}

/** Properties with the package their object references belong to. */
export interface PropSet { props: Map<string, UProp>; pkgOf: Map<string, UPackage> }

/** Defaults of a class (a reference in pkg: export or import of class "Class") merged with its superclasses (subclass wins). */
const setCache = new WeakMap<UPackage, Map<string, Promise<PropSet>>>();

export function classDefaults(pkg: UPackage, classRef: number): Promise<PropSet> {
  let c = setCache.get(pkg);
  if (!c) setCache.set(pkg, (c = new Map()));
  // keyed by the number of open packages: opening more of them may resolve more classes
  const k = `${classRef}|${openedPackages().size}`;
  let v = c.get(k);
  if (!v) { v = classDefaultsUncached(pkg, classRef); c.set(k, v); }
  return v;
}

async function classDefaultsUncached(pkg: UPackage, classRef: number): Promise<PropSet> {
  const props = new Map<string, UProp>(), pkgOf = new Map<string, UPackage>();
  let cur = classRef ? await resolveObj(pkg, classRef) : null;
  // classes moved between packages (early Unreal maps import Health from UnrealI, later it lives in UnrealShare)
  if ((!cur || cur.exp.className !== 'Class') && classRef < 0) cur = classByName(pkg.imports[-classRef - 1]?.name ?? '');
  for (let depth = 0; cur && depth < 16; depth++) {
    const ref = cur.pkg.exports.indexOf(cur.exp) + 1;
    const own = cur.exp.className === 'Class' ? await ownDefaults(cur.pkg, cur.exp, ref) : null;
    if (own) for (const [k, v] of own) if (!props.has(k)) { props.set(k, v); pkgOf.set(k, cur.pkg); }
    cur = cur.exp.superIndex ? await resolveObj(cur.pkg, cur.exp.superIndex) : null;
  }
  return { props, pkgOf };
}

/** FCompactIndex bytes of a value. */
function encIdx(v: number): number[] {
  let a = Math.abs(v);
  const out = [(v < 0 ? 0x80 : 0) | (a & 0x3f) | (a > 0x3f ? 0x40 : 0)];
  a >>= 6;
  while (a) { out.push((a & 0x7f) | (a > 0x7f ? 0x80 : 0)); a >>= 7; }
  return out;
}

function indexOfBytesCI(hay: Uint8Array, needle: number[]): boolean {
  const low = (b: number) => (b >= 65 && b <= 90 ? b + 32 : b);
  outer: for (let i = 0; i + needle.length <= hay.length; i++) {
    for (let k = 0; k < needle.length; k++) if (low(hay[i + k]!) !== needle[k]) continue outer;
    return true;
  }
  return false;
}

function indexOfBytes(hay: Uint8Array, needle: number[]): boolean {
  outer: for (let i = 0; i + needle.length <= hay.length; i++) {
    for (let k = 0; k < needle.length; k++) if (hay[i + k] !== needle[k]) continue outer;
    return true;
  }
  return false;
}

export interface MeshUser { name: string; pkg: UPackage; props: Map<string, UProp>; pkgOf: Map<string, UPackage> }
const userCache = new WeakMap<UExport, Promise<MeshUser[]>>();

/**
 * Classes of the open packages whose defaults draw this mesh (Mesh, PickupViewMesh; SelectionMesh / SpecialMesh of UT99 players): their Skin / MultiSkins give the
 * textures a vertex mesh leaves to the class (UT99 players, Unreal pickups). Class exports are prefiltered by the bytes
 * of the mesh reference in their package.
 */
export function meshUsers(meshPkg: UPackage, mesh: UExport): Promise<MeshUser[]> {
  let v = userCache.get(mesh);
  if (!v) {
    v = (async () => {
      const out: MeshUser[] = [], meshName = mesh.name.toLowerCase(), meshTop = meshPkg.fileName.replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '').toLowerCase();
      for (const p of openedPackages().values()) {
        // the mesh reference as seen from package p
        let ref = 0;
        if (p === meshPkg) ref = meshPkg.exports.indexOf(mesh) + 1;
        else {
          const i = p.imports.findIndex((im) => im.name.toLowerCase() === meshName && (im.className === mesh.className || /Mesh$/.test(im.className)) && p.objPath(-(p.imports.indexOf(im) + 1)).toLowerCase().startsWith(meshTop + '.'));
          if (i >= 0) ref = -(i + 1);
        }
        const pat = ref ? encIdx(ref) : null, nameBytes = [...meshName].map((c) => c.charCodeAt(0));
        for (let i = 0; i < p.exports.length; i++) {
          const e = p.exports[i]!;
          if (e.className !== 'Class') continue;
          let u8: Uint8Array;
          try { u8 = (await p.reader(e)).u8; } catch { continue; }
          // the reference, or the mesh name in a string property ("Botpack.SelectionMale1")
          if (!(pat && indexOfBytes(u8, pat)) && !indexOfBytesCI(u8, nameBytes)) continue;
          const d = await classDefaults(p, i + 1);
          const same = (pr: UProp | undefined, k: string) => {
            if (typeof pr?.value === 'string') return pr.value.toLowerCase() === `${meshTop}.${meshName}`;
            if (!pr || typeof pr.value !== 'number' || !pr.value) return false; const q = d.pkgOf.get(k) ?? p; return q === meshPkg ? pr.value === meshPkg.exports.indexOf(mesh) + 1 : q.objPath(pr.value).toLowerCase().endsWith('.' + meshName) || q.objPath(pr.value).toLowerCase() === meshName; };
          // the drawn mesh, the pickup view, and UT99 player menu meshes (SelectionMesh, trophy SpecialMesh) skinned the same way
          if (['Mesh', 'PickupViewMesh', 'SelectionMesh', 'SpecialMesh'].some((k) => same(d.props.get(k), k))) out.push({ name: `${p.fileName.replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '')}.${e.name}`, pkg: p, props: d.props, pkgOf: d.pkgOf });
        }
      }
      return out;
    })();
    userCache.set(mesh, v);
  }
  return v;
}
