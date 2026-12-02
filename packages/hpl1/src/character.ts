// HPL1 (Penumbra) characters: a skinned Collada model (ColladaMaya 0.86, Collada 1.4.0) with animations in separate
// .dae files listed by the entity (cMeshLoaderCollada::LoadAnimation, cEntityLoader):
//   <GRAPHICS ModelFile="character_dog_base.dae"/>
//   <ANIMATIONS><Animation File="character_dog_walk.dae" Name="Walk" Speed="1"/>…</ANIMATIONS>
// Joints are the scene nodes, skin joints are addressed by node id; animation keys are linear (tangents ignored), and
// bones without keys in an animation file take that file's node pose, as the engine does.
import { colladaMotion, parseColladaRig, type ColladaRig } from '@gmvjs/collada';
import { skinnedBounds } from '@gmvjs/core/geometry';
import { mulCol } from '@gmvjs/core/math';
import { NodeSkeleton } from '@gmvjs/core/skeleton';
import type { LoadContext } from '@gmvjs/core/plugin';
import type { Mesh, Model, NodeMotion, VFile } from '@gmvjs/core/types';
import { GameFiles, at, fileBase, normPath, xmlAll, xmlFirst } from '@gmvjs/hpl2';
import { isHelper, withMaterials } from './map';

/** Does the Collada text carry a skin? */
export const isSkinned = (xml: string) => /<instance_controller[\s>]/.test(xml) && /<skin[\s>]/.test(xml);
/** An animation-only Collada file (no geometry, only <library_animations>). */
export const isAnimationOnly = (xml: string) => /<library_animations[\s>]/.test(xml) && !/<(instance_geometry|instance_controller)[\s>]/.test(xml);

export interface EntAnimation { file: string; name: string; speed: number }

/** <ANIMATIONS> of an entity. */
export function entAnimations(ent: string): EntAnimation[] {
  const block = xmlFirst(ent, 'ANIMATIONS');
  if (!block) return [];
  return xmlAll(ent, 'Animation').map((a) => ({ file: (at(a, 'File') ?? '').trim(), name: (at(a, 'Name') ?? '').trim(), speed: +(at(a, 'Speed') ?? 1) || 1 }))
    .filter((a) => a.file);
}

/** Skeleton runtime and the joint lookup of a rig. */
function skeletonOf(rig: ColladaRig) {
  const sk = new NodeSkeleton(rig.nodes.map((n) => ({ name: n.name, parent: n.parent, local: n.local, offset: n.invBind, helper: !n.invBind })));
  const byKey = new Map<string, number>();
  rig.nodes.forEach((n, i) => { for (const k of [n.sid, n.name, n.id]) if (k) byKey.set(k.toLowerCase(), i); });
  const find = (id: string, name: string, sid: string) => byKey.get(id.toLowerCase()) ?? byKey.get(name.toLowerCase()) ?? byKey.get(sid.toLowerCase()) ?? -1;
  return { sk, find };
}

/** Rigid meshes on a skin joint: into the bind (scene) pose, since that joint's skin matrix carries its inverse bind. */
function fixRigid(rig: ColladaRig): void {
  for (const m of rig.meshes) {
    const ni = m.bone[0]!, n = rig.nodes[ni];
    if (!n?.invBind || m.weight[1] || m.world !== n.world) continue;
    const W = n.world;
    for (let v = 0; v < m.vertexCount; v++) {
      const x = m.pos[v * 3]!, y = m.pos[v * 3 + 1]!, z = m.pos[v * 3 + 2]!, a = m.nor[v * 3]!, b = m.nor[v * 3 + 1]!, c = m.nor[v * 3 + 2]!;
      for (let r = 0; r < 3; r++) { m.pos[v * 3 + r] = W[r]! * x + W[4 + r]! * y + W[8 + r]! * z + W[12 + r]!; m.nor[v * 3 + r] = W[r]! * a + W[4 + r]! * b + W[8 + r]! * c; }
    }
    m.world = mulCol(W, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  }
}

/** The entity of a model opened on its own: an .ent in the same folder whose GRAPHICS ModelFile is this file. */
async function findEnt(main: VFile, ctx: LoadContext): Promise<{ path: string; text: string } | null> {
  const p = normPath(main.path ?? main.name), dir = p.includes('/') ? p.slice(0, p.lastIndexOf('/') + 1) : '', me = fileBase(p);
  const cands: Array<{ path: string; read: () => Promise<Uint8Array> }> = [];
  for (const f of ctx.files) if (/\.ent$/i.test(f.name)) cands.push({ path: f.name, read: async () => new Uint8Array(await f.arrayBuffer()) });
  if (dir) for (const a of ctx.archives) {
    if (!a.lookup(p)) continue;
    for (const e of a.entries) if (e.path.startsWith(dir) && !e.path.slice(dir.length).includes('/') && e.path.endsWith('.ent')) cands.push({ path: e.path, read: () => a.read(e) });
    break;
  }
  // the shortest name first: character_dog.ent before character_dog_longer_howl.ent
  cands.sort((a, b) => a.path.length - b.path.length);
  for (const c of cands) {
    const text = new TextDecoder().decode(await c.read());
    if (fileBase(at(xmlFirst(text, 'GRAPHICS'), 'ModelFile') ?? '') === me) return { path: c.path, text };
  }
  return null;
}

/** Sibling animation files "<prefix>_*.dae" of "<prefix>_base.dae" when no entity lists them. */
function siblingAnimations(main: VFile, ctx: LoadContext): EntAnimation[] {
  const p = normPath(main.path ?? main.name), dir = p.includes('/') ? p.slice(0, p.lastIndexOf('/') + 1) : '';
  const prefix = fileBase(p).replace(/\.dae$/, '').replace(/_base$/, '') + '_';
  const out: EntAnimation[] = [];
  const add = (path: string) => { const b = fileBase(path); if (b.startsWith(prefix) && b !== fileBase(p) && b.endsWith('.dae')) out.push({ file: path, name: b.slice(prefix.length, -4), speed: 1 }); };
  for (const f of ctx.files) add(f.name);
  if (dir) for (const a of ctx.archives) {
    if (!a.lookup(p)) continue;
    for (const e of a.entries) if (e.path.startsWith(dir) && !e.path.slice(dir.length).includes('/')) add(e.path);
    break;
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** Skinned HPL1 model with the entity's animations (loaded when picked). */
export async function loadHpl1Character(main: VFile, ctx: LoadContext, xml: string, ent?: { path: string; text: string } | null, overrides?: Map<string, string>): Promise<Model> {
  const files = new GameFiles(ctx);
  const rig = parseColladaRig(xml, { skip: isHelper });
  if (!rig.meshes.length) throw new Error(`${main.name}: в модели нет геометрии`);
  fixRigid(rig);
  const { sk, find } = skeletonOf(rig);
  const meshes: Mesh[] = await withMaterials(files, rig.meshes, '', overrides);
  const entity = ent === undefined ? await findEnt(main, ctx) : ent;
  const list = entity ? entAnimations(entity.text) : siblingAnimations(main, ctx);
  const entDir = entity && entity.path.includes('/') ? entity.path.slice(0, entity.path.lastIndexOf('/') + 1) : '';
  const motions: NodeMotion[] = list.map((a) => ({
    kind: 'node', name: a.name, tps: 30, chan: new Map(), duration: 0, source: 'model',
    load: async () => {
      const f = (entDir ? await files.text(entDir + a.file) : null) ?? await files.text(a.file);
      if (!f) throw new Error(`не найден файл анимации ${a.file}`);
      const m = colladaMotion(f.text, a.name, find);
      return { ...m, source: 'model', ...(a.speed !== 1 ? { tps: m.tps * a.speed, duration: m.duration / a.speed } : {}) };
    },
  }) as NodeMotion);
  // an animation file of the character (geometry + skin + keys) opened on its own: its own animation first
  if (/<library_animations[\s>]/.test(xml)) motions.unshift({ ...colladaMotion(xml, fileBase(main.name).replace(/\.dae$/, ''), find), source: 'model' });
  const vis = meshes.filter((m) => !m.defaultHidden);
  const info = [
    `HPL1 персонаж · ${main.name}${entity ? ` (${fileBase(entity.path)})` : ''}`,
    `сеток: ${meshes.length}, треугольников: ${Math.round(meshes.reduce((s, m) => s + m.indices.length / 3, 0))}`,
    `костей: ${rig.nodes.filter((n) => n.invBind).length} (узлов ${rig.nodes.length}), скинов: ${rig.skins}, анимаций: ${motions.length}${entity ? '' : ' (по соседним файлам)'}`,
  ];
  return { meshes, skeleton: sk, motions, bounds: skinnedBounds(sk, vis.length ? vis : meshes), defaultZUp: false, cameraYaw: 0, info,
    loadMotions: async (f: VFile) => [colladaMotion(new TextDecoder().decode(await f.arrayBuffer()), f.name.replace(/\.dae$/i, ''), find)] };
}
