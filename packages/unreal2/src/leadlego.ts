// Splinter Cell: Conviction NPCs assembled from parts: LegoPreset objects of animations/legopresets/*.ulx. A preset lists
// MeshParts (a SkeletalMesh part — head, torso, hands, legs, feet — and texture overrides) and Attachments (a StaticMesh on a
// bone: hat, glasses, gear, with the bone-space matrix BoneMat). All parts share one biped skeleton (the same bone names).
import type { LoadContext } from '@gmvjs/core/plugin';
import type { SkeletonNode } from '@gmvjs/core/skeleton';
import type { Mesh, Model, VFile } from '@gmvjs/core/types';
import { mulCol } from '@gmvjs/core/math';
import { resolveObj } from './ue2archive';
import { propObj, readProps, UReader, type UExport, type UPackage, type UProp } from './ue2pkg';
import { exportOf, leadModel, leadSkeletalParts, staticMeshParts, structArray } from './ue2mesh';

const S = 0.01;

/** Properties of a tagged struct value (LEAD: Matrix → XPlane… → X, Y, Z, W). */
function structProps(pkg: UPackage, p: UProp | undefined): Map<string, UProp> {
  const v = p?.value as { data?: Uint8Array } | undefined;
  if (!v?.data) return new Map();
  try { return readProps(pkg, new UReader(v.data, pkg.ver, pkg.lic)); } catch { return new Map(); }
}
const num = (m: Map<string, UProp>, k: string): number => { const v = m.get(k)?.value; return typeof v === 'number' ? v : 0; };

/**
 * BoneMat (rows XPlane, YPlane, ZPlane, WPlane: the axes and the position in the bone's frame, scale included) into our
 * space: column-major, mirrored Y (F · M · F), centimetres × 0.01.
 */
export function leadBoneMat(pkg: UPackage, p: UProp | undefined): Float64Array | null {
  const m = structProps(pkg, p), rows = ['XPlane', 'YPlane', 'ZPlane', 'WPlane'].map((k) => structProps(pkg, m.get(k)));
  if (rows.some((r) => !r.size)) return null;
  const o = new Float64Array(16);
  rows.forEach((r, i) => { o[i * 4] = num(r, 'X'); o[i * 4 + 1] = num(r, 'Y'); o[i * 4 + 2] = num(r, 'Z'); o[i * 4 + 3] = i === 3 ? 1 : 0; });
  o[12] = o[12]! * S; o[13] = o[13]! * S; o[14] = o[14]! * S;
  for (const k of [1, 4, 6, 9, 13]) o[k] = -o[k]!;
  return o;
}

/** World matrices of the bind pose. */
function bindWorld(nodes: readonly SkeletonNode[]): Float64Array[] {
  const w: Float64Array[] = [];
  nodes.forEach((n, i) => { w[i] = n.parent >= 0 ? mulCol(w[n.parent]!, n.local) : Float64Array.from(n.local); });
  return w;
}

export async function loadLeadLego(main: VFile, ctx?: LoadContext): Promise<Model> {
  const { pkg, exp, r } = await exportOf(main);
  const a = await assembleLego(pkg, exp, r);
  return leadModel('npc', a.meshes, a.nodes, a.info, ctx);
}

/** A preset assembled in the bind pose: meshes in model space (our axes, metres; feet at z = 0), the merged skeleton. */
export async function assembleLego(pkg: UPackage, exp: UExport, r: UReader): Promise<{ meshes: Mesh[]; nodes: SkeletonNode[]; info: string[] }> {
  const props = readProps(pkg, r);
  // a part and its material swaps: TexOverride_ids[k] replaces the part's material k (another colour of the clothes, the
  // arms' skin matching the head); TexOverride / TexOverride_id1 are always empty
  const partList = structArray(pkg, props.get('MeshParts')).filter((m) => propObj(m, 'Part'));
  const parts = partList.map((m) => propObj(m, 'Part'));
  let swaps = 0;
  const atts = structArray(pkg, props.get('Attachments'));
  if (!parts.length) throw new Error(`${exp.name}: в пресете нет деталей (данные объекта не найдены в открытых .umd)`);
  // the skeleton: bones of all parts by name, the first part's bind pose wins (heads differ in the face bones by millimetres)
  const nodes: SkeletonNode[] = [], byName = new Map<string, number>(), meshes: Mesh[] = [], info: string[] = [], names: string[] = [], missing: string[] = [];
  for (const m of partList) {
    const ref = propObj(m, 'Part'), hit = await resolveObj(pkg, ref);
    const swap: Array<{ pkg: UPackage; ref: number } | undefined> = [];
    for (const p of m.values()) if (p.name === 'TexOverride_ids' && typeof p.value === 'number' && p.value) { swap[p.index] = { pkg, ref: p.value }; swaps++; }
    if (!hit || hit.exp.className !== 'SkeletalMesh') { missing.push(pkg.objPath(ref)); continue; }
    let part;
    try { part = await leadSkeletalParts(hit.pkg, hit.exp, await hit.pkg.reader(hit.exp), swap); }
    catch (e) { missing.push(`${hit.exp.name} (${(e as Error).message})`); continue; }
    const map = part.nodes.map((n) => {
      let i = byName.get(n.name);
      if (i === undefined) {
        i = nodes.length; byName.set(n.name, i);
        nodes.push({ ...n, parent: n.parent >= 0 ? byName.get(part.nodes[n.parent]!.name) ?? -1 : -1 });
      }
      return i;
    });
    for (const m of part.meshes) {
      if (m.skinned) m.bone = m.bone.map((b) => map[b] ?? 0);
      m.name = `${hit.exp.name} · ${m.name}`;
      meshes.push(m);
    }
    names.push(hit.exp.name);
    info.push(...part.info.slice(2));
  }
  if (!meshes.length) throw new Error(`${exp.name}: ни одна деталь не найдена в открытых пакетах (${missing.join(', ')})`);
  // attachments: rigid on their bone, placed in the bind pose (world of the bone · BoneMat)
  const world = bindWorld(nodes), base = parts.length ? nodes : [];
  let attached = 0;
  for (const a of atts) {
    const ref = propObj(a, 'Attachment'), bone = Math.trunc(num(a, 'Boneid')), M = leadBoneMat(pkg, a.get('BoneMat'));
    const hit = ref ? await resolveObj(pkg, ref) : null;
    if (!hit || !M || bone < 0 || bone >= base.length) { if (ref) missing.push(pkg.objPath(ref)); continue; }
    let sm;
    try { sm = await staticMeshParts(hit.pkg, hit.exp); } catch (e) { missing.push(`${hit.exp.name} (${(e as Error).message})`); continue; }
    const X = mulCol(world[bone]!, M);
    for (const m of sm.meshes) {
      const P = m.pos, N = m.nor;
      for (let i = 0; i < m.vertexCount; i++) {
        const x = P[i * 3]!, y = P[i * 3 + 1]!, z = P[i * 3 + 2]!;
        P[i * 3] = X[0]! * x + X[4]! * y + X[8]! * z + X[12]!; P[i * 3 + 1] = X[1]! * x + X[5]! * y + X[9]! * z + X[13]!; P[i * 3 + 2] = X[2]! * x + X[6]! * y + X[10]! * z + X[14]!;
        if (N.length) {
          const a0 = N[i * 3]!, a1 = N[i * 3 + 1]!, a2 = N[i * 3 + 2]!;
          const nx = X[0]! * a0 + X[4]! * a1 + X[8]! * a2, ny = X[1]! * a0 + X[5]! * a1 + X[9]! * a2, nz = X[2]! * a0 + X[6]! * a1 + X[10]! * a2, l = Math.hypot(nx, ny, nz) || 1;
          N[i * 3] = nx / l; N[i * 3 + 1] = ny / l; N[i * 3 + 2] = nz / l;
        }
      }
      m.bone = new Float32Array(m.vertexCount * 4).map((_, k) => (k % 4 ? 0 : bone));
      m.weight = new Float32Array(m.vertexCount * 4).map((_, k) => (k % 4 ? 0 : 1));
      m.skinned = true;
      m.name = `${hit.exp.name} · ${m.name}`;
      meshes.push(m);
    }
    attached++;
  }
  const head = [`Splinter Cell: Conviction NPC в сборе: ${pkg.objPath(pkg.exports.indexOf(exp) + 1)}`, `Детали: ${names.join(', ')}${attached ? `; на костях: ${attached}` : ''}${swaps ? `; замен материалов: ${swaps}` : ''}; костей ${nodes.length}`];
  if (missing.length) head.push(`Не найдено: ${missing.join('; ')}`);
  return { meshes, nodes, info: [...head, ...new Set(info)] };
}

const legoCache = new WeakMap<UPackage, Map<number, Promise<Mesh[] | null>>>();
/**
 * A map actor's preset (LegoSytemPreset, a reference in the map's package) as plain geometry in the bind pose, for the
 * level builder; null if the preset or its parts are not in the opened containers.
 */
export function legoStatic(pkg: UPackage, ref: number): Promise<Mesh[] | null> {
  let m = legoCache.get(pkg);
  if (!m) legoCache.set(pkg, (m = new Map()));
  let p = m.get(ref);
  if (!p) {
    p = (async () => {
      const hit = await resolveObj(pkg, ref);
      if (!hit || hit.exp.className !== 'LegoPreset') return null;
      try {
        const a = await assembleLego(hit.pkg, hit.exp, await hit.pkg.reader(hit.exp));
        for (const x of a.meshes) x.skinned = false;
        return a.meshes;
      } catch { return null; }
    })();
    m.set(ref, p);
  }
  return p;
}
