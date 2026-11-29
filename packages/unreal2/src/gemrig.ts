// Unreal II Golem blueprints (GemBlueprint) assembled into one model: weapons, turrets, ships.
// A blueprint has a Golem model (often a stub with only a skeleton), StaticMesh parts from .usx packages attached to
// bones (AttachStaticMesh / AttachStaticMeshNode) and other blueprints attached to it (AttachBlueprint: the first-person
// hands, whose skeleton and skin live in another .gem, e.g. Meshes/Weapons/PlayerHand/PlayerHand.gem).
// The parts share one space: the hand bone of the gun skeleton (_hand_right) coincides with the hand bone of the hands.
import { boundsOf, computeNormals, makeIndices, skinnedBounds, sumTris } from '@gmvjs/core/geometry';
import { mulCol, quatMat, rigidInv } from '@gmvjs/core/math';
import { NodeSkeleton, type SkeletonNode } from '@gmvjs/core/skeleton';
import type { Archive, Bounds, Mesh, Model, NodeChannel, NodeMotion, VFile } from '@gmvjs/core/types';
import { gemBones, gemMesh, gemMotion, type GemBone, type GemFile, type GemObject, parseGem } from './gem';

const refObj = (g: GemFile, o: GemObject | undefined, k: string) => { const v = o?.props.get(k)?.[0]; return typeof v === 'number' && v >= 0 ? g.objects[v] : undefined; };
const strs = (o: GemObject, k: string) => (o.props.get(k) ?? []).map((x) => String(x ?? ''));
const triCount = (g: GemFile, m: GemObject | undefined) => { const t = refObj(g, m, 'Triangles'); return t && t.data.byteLength >= 4 ? t.data.getUint32(0, true) : 0; };

/** Blueprints worth showing: those with attached StaticMesh parts (copies and duplicates last). */
export function gemBlueprints(g: GemFile): GemObject[] {
  return g.objects.filter((o) => o.cls === 'GemBlueprint' && (o.props.get('AttachStaticMesh')?.length ?? 0) > 0)
    .sort((a, b) => Number(/_copy$/i.test(a.name)) - Number(/_copy$/i.test(b.name)) || Number(!a.props.has('AttachBlueprint')) - Number(!b.props.has('AttachBlueprint')));
}

interface Part { g: GemFile; bp: GemObject; off: number; bones: GemBone[]; hierarchy?: GemObject }

class Rig {
  bones: GemBone[] = [];
  world: Float64Array[] = [];
  parts: Part[] = [];
  meshes: Mesh[] = [];
  missing: string[] = [];
  addBones(list: GemBone[]): number {
    const off = this.bones.length;
    for (const b of list) {
      const parent = b.parent >= 0 ? b.parent + off : -1, local = quatMat([b.q[3]!, b.q[0]!, b.q[1]!, b.q[2]!], b.t, b.s);
      this.world.push(parent >= 0 && parent < this.bones.length ? mulCol(this.world[parent]!, local) : local);
      this.bones.push({ ...b, parent });
    }
    return off;
  }
  /** A bone by name: in the given part first, then anywhere. */
  find(name: string, part?: Part): number {
    const n = name.toLowerCase();
    if (part) { const i = part.bones.findIndex((b) => b.name.toLowerCase() === n); if (i >= 0) return part.off + i; }
    return this.bones.findIndex((b) => b.name.toLowerCase() === n);
  }
}

/** A Golem model skinned to the rig (bones shifted by the part offset). */
function addGemModel(rig: Rig, part: Part, model: GemObject): void {
  const gm = gemMesh(part.g, model), nv = gm.vPoint.length, pos = new Float32Array(nv * 3), bone = new Float32Array(nv * 4), weight = new Float32Array(nv * 4);
  for (let i = 0; i < nv; i++) {
    const p = gm.vPoint[i]! * 3;
    pos.set([gm.points[p]!, gm.points[p + 1]!, gm.points[p + 2]!], i * 3);
    const l = (gm.weights[gm.vPoint[i]!] ?? []).filter(([b]) => b < part.bones.length).sort((a, b) => b[1] - a[1]).slice(0, 4), sum = l.reduce((s, x) => s + x[1], 0) || 1;
    l.forEach(([b, w], k) => { bone[i * 4 + k] = b + part.off; weight[i * 4 + k] = w / sum; });
    if (!l.length) { bone[i * 4] = part.off; weight[i * 4] = 1; }
  }
  for (const [m, idx] of [...gm.byMat].sort((a, b) => a[0] - b[0])) {
    const tex = gm.textures[m] || gm.matNames[m] || `material ${m}`;
    rig.meshes.push({ name: `${model.name} · ${tex}`, texture: tex, shader: '', vertexCount: nv, pos, nor: computeNormals(pos, idx), uv: gm.uv, bone, weight, indices: makeIndices(nv, idx), skinned: true });
  }
}

/**
 * StaticMesh parts on a bone: placed at the bone's bind position in the model's own axes (not the bone's), then moved
 * rigidly with the bone. Unreal axes (left-handed: X forward, Y right, Z up) map to Golem (Y up) as X → +Z, Y → −X,
 * Z → +Y; 1 Unreal unit = 1 Golem unit. staticMeshParts gives (X, −Y, Z)·0.01.
 */
async function addStaticMesh(rig: Rig, path: string, node: number): Promise<void> {
  const { findObject } = await import('./ue2archive');
  const { staticMeshParts } = await import('./ue2mesh');
  const hit = findObject(path, 'StaticMesh');
  if (!hit) { rig.missing.push(`${path}: пакет «${path.split('.')[0]}» не открыт`); return; }
  const sm = await staticMeshParts(hit.pkg, hit.exp);
  rig.missing.push(...sm.missing);
  const W = rig.world[node]!;
  for (const m of sm.meshes) {
    const n = m.vertexCount, pos = new Float32Array(n * 3), bone = new Float32Array(n * 4), weight = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const x = m.pos[i * 3 + 1]! * 100, y = m.pos[i * 3 + 2]! * 100, z = m.pos[i * 3]! * 100;
      pos[i * 3] = x + W[12]!; pos[i * 3 + 1] = y + W[13]!; pos[i * 3 + 2] = z + W[14]!;
      bone[i * 4] = node; weight[i * 4] = 1;
    }
    rig.meshes.push({ ...m, name: `${path.split('.').pop()} · ${m.name}`, pos, nor: computeNormals(pos, m.indices), indices: m.indices, bone, weight, skinned: true });
  }
}

/** Another .gem in the game folder whose skeleton has all the given bones (the first-person hands). */
async function findSkeletonGem(archives: readonly Archive[], nodes: string[]): Promise<{ g: GemFile; model: GemObject; hierarchy: GemObject } | null> {
  const want = nodes.map((n) => n.toLowerCase());
  const cands = archives.flatMap((a) => a.entries.filter((e) => /\.gem$/i.test(e.path)).map((e) => ({ a, e })))
    .sort((x, y) => Number(!/hand/i.test(x.e.path)) - Number(!/hand/i.test(y.e.path)));
  for (const { a, e } of cands.slice(0, 400)) {
    if (/characters|creatures|decorations/i.test(e.path) && !/hand/i.test(e.path)) continue;
    try {
      const g = parseGem(await a.read(e));
      for (const model of g.objects.filter((o) => o.cls === 'GemModel' && triCount(g, o) > 1)) {
        const hierarchy = refObj(g, refObj(g, model, 'BonePoints'), 'BoneHierarchy');
        if (!hierarchy) continue;
        const names = new Set(gemBones(g, hierarchy).map((b) => b.name.toLowerCase()));
        if (want.every((n) => names.has(n))) return { g, model, hierarchy };
      }
    } catch { /* not Golem */ }
  }
  return null;
}

async function addBlueprint(rig: Rig, g: GemFile, bp: GemObject, archives: readonly Archive[], depth = 0): Promise<void> {
  const model = refObj(g, bp, 'Model'), nodes = strs(bp, 'AttachStaticMeshNode'), paths = strs(bp, 'AttachStaticMesh');
  let part: Part | undefined;
  const hierarchy = refObj(g, refObj(g, model, 'BonePoints'), 'BoneHierarchy');
  if (hierarchy) {
    const bones = gemBones(g, hierarchy);
    part = { g, bp, off: rig.addBones(bones), bones, hierarchy };
    if (triCount(g, model) > 1) addGemModel(rig, part, model!);
  } else if (nodes.some((n) => rig.find(n) < 0)) {
    // no own skeleton: the bones of the parts come from another model (first-person hands)
    const ext = await findSkeletonGem(archives, nodes.filter((n) => rig.find(n) < 0));
    if (ext) {
      const bones = gemBones(ext.g, ext.hierarchy);
      part = { g, bp, off: rig.addBones(bones), bones };
      addGemModel(rig, { ...part, g: ext.g }, ext.model);
    } else rig.missing.push(`${bp.name}: не найден скелет с костями ${nodes.join(', ')}`);
  }
  if (part) rig.parts.push(part);
  for (let i = 0; i < paths.length; i++) {
    const node = rig.find(nodes[i] ?? '', part);
    if (paths[i] && node >= 0) await addStaticMesh(rig, paths[i]!, node);
  }
  const sub = refObj(g, bp, 'AttachBlueprint');
  if (sub && depth < 4) await addBlueprint(rig, g, sub, archives, depth + 1);
}

/**
 * Animations of the assembly: each part plays the animations named after its blueprint (P_FP + "Fire", P_H + "Fire"),
 * merged by that suffix into one motion.
 */
function rigMotions(rig: Rig): NodeMotion[] {
  const merged = new Map<string, NodeMotion>();
  for (const part of rig.parts) {
    const prefix = part.bp.name.toLowerCase();
    for (const a of part.g.objects) {
      if (a.cls !== 'GemBoneFrames' || !a.name.toLowerCase().startsWith(prefix)) continue;
      const h = a.props.get('BoneHierarchy')?.[0];
      if (part.hierarchy && h !== part.hierarchy.index) continue;
      const m = gemMotion(part.g, a, part.bones);
      if (!m) continue;
      const key = a.name.slice(prefix.length) || a.name;
      let out = merged.get(key);
      if (!out) merged.set(key, (out = { ...m, name: key, chan: new Map<number, NodeChannel>() }));
      out.duration = Math.max(out.duration, m.duration);
      for (const [n, c] of m.chan) out.chan.set(n + part.off, c);
    }
  }
  return [...merged.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Bounds of the bind pose together with the first frame of an animation (first-person hands are raised only in animations). */
function poseBounds(sk: NodeSkeleton, meshes: Mesh[], motion?: NodeMotion): Bounds {
  const b = skinnedBounds(sk, meshes);
  if (!motion) return b;
  sk.pose(motion, 0, false);
  for (const m of meshes)
    for (let v = 0; v < m.vertexCount; v++) {
      const M = sk.skinV[m.bone[v * 4]!]!, x = m.pos[v * 3]!, y = m.pos[v * 3 + 1]!, z = m.pos[v * 3 + 2]!;
      const o = [M[0]! * x + M[4]! * y + M[8]! * z + M[12]!, M[1]! * x + M[5]! * y + M[9]! * z + M[13]!, M[2]! * x + M[6]! * y + M[10]! * z + M[14]!];
      for (let k = 0; k < 3; k++) { if (o[k]! < b.min[k]!) b.min[k] = o[k]!; if (o[k]! > b.max[k]!) b.max[k] = o[k]!; }
    }
  sk.pose(null, 0, false);
  return b;
}

export async function loadGemBlueprint(main: VFile, g: GemFile, blueprints: GemObject[], ctx?: { options?: Readonly<Record<string, string>>; archives?: readonly Archive[] }): Promise<Model> {
  const bp = blueprints.find((b) => b.name === ctx?.options?.blueprint) ?? blueprints[0]!;
  const rig = new Rig();
  await addBlueprint(rig, g, bp, ctx?.archives ?? []);
  if (!rig.meshes.length) throw new Error(`${main.name}: ${bp.name} — детали не найдены (${[...new Set(rig.missing)].slice(0, 3).join('; ') || 'нет StaticMesh'}). Откройте «Папку игры» Unreal II, чтобы подключились пакеты StaticMeshes`);
  const nodes: SkeletonNode[] = rig.bones.map((b, i) => ({ name: b.name, parent: b.parent, local: b.parent >= 0 ? mulCol(rigidInv(rig.world[b.parent]!), rig.world[i]!) : rig.world[i]!, offset: rigidInv(rig.world[i]!) }));
  const skeleton = new NodeSkeleton(nodes), motions = rigMotions(rig);
  const info = [`Golem: сборка ${bp.name} — деталей ${rig.meshes.length}, треугольников ${sumTris(rig.meshes)}, костей ${rig.bones.length}, анимаций ${motions.length}`];
  if (rig.missing.length) info.push(`Не найдено: ${[...new Set(rig.missing)].slice(0, 6).join('; ')}`);
  return {
    meshes: rig.meshes, skeleton, motions, bounds: poseBounds(skeleton, rig.meshes, motions.find((m) => /^idle$/i.test(m.name)) ?? motions[0]), flipZ: false, info,
    ...(blueprints.length > 1 ? { options: [{ id: 'blueprint', label: 'Сборка', values: blueprints.map((b) => ({ id: b.name, label: b.name })), value: bp.name }] } : {}),
  };
}
