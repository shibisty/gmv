// HPL1 (Penumbra) levels: the map is a Collada file (maps/*.dae) whose node names carry the engine's meaning
// (cMeshLoaderCollada::LoadWorld / CreateHierarchyNodes):
//   _room<N>…             portal room, its children are level geometry;
//   _ref_<file>_<name>    entity <file>.ent placed at the node (children skipped); old style _ref_<name>_<file>;
//   _<other>              helpers: colliders, sounds, start points, areas, billboards, particle systems, AI nodes — skipped;
//   anything else with geometry — static level geometry.
// Entities (.ent, XML): <GRAPHICS ModelFile="name"/> (the model .dae, found by name; default = the .ent name),
// <SUBMESH Name="shape" MaterialFile="mat"/> material overrides. Materials: <texture name>.mat → <Diffuse File>.
import { parseCollada, type ColladaMesh } from '@gmvjs/collada';
import { boundsOf } from '@gmvjs/core/geometry';
import { LevelBuilder } from '@gmvjs/core/levelbuilder';
import type { LoadContext } from '@gmvjs/core/plugin';
import type { Mesh, Model, VFile } from '@gmvjs/core/types';
import { GameFiles, at, fileBase, setExt, xmlAll, xmlFirst } from '@gmvjs/hpl2';

const texBase = (p: string) => fileBase(p.replace(/\|/g, '/')).replace(/\.[^.]*$/, '');

/** Collada meshes with HPL1 materials: <texture>.mat (or an override by geometry/node name) → its diffuse texture. */
async function withMaterials(files: GameFiles, meshes: ColladaMesh[], label: string, overrides?: Map<string, string>): Promise<Mesh[]> {
  const out: Mesh[] = [];
  for (const m of meshes) {
    const over = overrides?.get((m.geometryName ?? '').toLowerCase()) ?? overrides?.get(m.nodeName.toLowerCase());
    const matName = over ?? (m.texture ? texBase(m.texture) : '');
    const mat = matName ? await files.mat(matName) : null;
    const name = label ? `${label} · ${m.nodeName}` : m.nodeName;
    const r: Mesh = { ...m, name, texture: mat?.diffuse || (m.texture ? m.texture.replace(/\|/g, ':') : matName), material: matName || m.material };
    if (mat?.normal) r.normalMap = mat.normal;
    if (mat?.alpha) r.alphaTest = true;
    if (mat?.hide) r.defaultHidden = true;
    out.push(r);
  }
  return out;
}

/** Engine helper nodes (everything starting with "_" except rooms). */
const isHelper = (name: string) => name.startsWith('_') && !/^_room/i.test(name);

/** Is the Collada text an HPL1 level (portal rooms or entity references)? */
export const isHpl1Map = (xml: string) => /name="_(room|ref_)/i.test(xml);

/** _ref_<file…>_<name> → entity file candidates (new style, then old style _ref_<name>_<file…>). */
export function refFiles(node: string): string[] {
  const p = node.replace(/^_/, '').split('_').filter(Boolean);
  if (p.length < 3 || p[0]!.toLowerCase() !== 'ref') return [];
  return [p.slice(1, -1).join('_'), p.slice(2).join('_')];
}

export async function loadHpl1Map(main: VFile, ctx: LoadContext, xml?: string): Promise<Model> {
  const text = xml ?? new TextDecoder().decode(await main.arrayBuffer());
  const files = new GameFiles(ctx);
  const scene = parseCollada(text, { skip: isHelper });
  const meshes: Mesh[] = await withMaterials(files, scene.meshes, '');
  const B = new LevelBuilder();
  const protos = new Map<string, Array<{ pi: number; parts: Mesh[] }>>();
  const missing = new Set<string>();
  let refs = 0, placed = 0;
  for (const n of scene.nodes) {
    if (!n.skipped || !/^_ref_/i.test(n.name)) continue;
    refs++;
    let pr: Array<{ pi: number; parts: Mesh[] }> | undefined;
    for (const file of refFiles(n.name)) {
      const key = file.toLowerCase();
      pr = protos.get(key);
      if (pr) break;
      const ent = await files.text(setExt(file, 'ent'));
      if (!ent) continue;
      const model = (at(xmlFirst(ent.text, 'GRAPHICS'), 'ModelFile') ?? '').trim() || file;
      const overrides = new Map<string, string>();
      for (const s of xmlAll(ent.text, 'SUBMESH')) { const nm = at(s, 'Name'), mf = at(s, 'MaterialFile'); if (nm && mf) overrides.set(nm.toLowerCase(), mf); }
      const dae = await files.text(/\.\w+$/.test(model) ? model : model + '.dae');
      const parts = dae ? await withMaterials(files, parseCollada(dae.text, { skip: isHelper }).meshes, file, overrides) : [];
      pr = [false, true].flatMap((hidden) => {
        const ps = parts.filter((m) => !!m.defaultHidden === hidden);
        return ps.length ? [{ pi: B.proto(key + (hidden ? '#fx' : ''), ps, hidden ? 'entity-fx' : 'entity', (q) => `${file} · ${q.material || q.texture}`, hidden), parts: ps }] : [];
      });
      if (!pr.length) missing.add(model);
      protos.set(key, pr);
      break;
    }
    if (!pr) { missing.add(refFiles(n.name)[0] + '.ent'); continue; }
    for (const q of pr) B.place(q.pi, q.parts, n.world, n.name.slice(5), 'entity');
    if (pr.length) placed++;
  }
  meshes.push(...B.build());
  if (!meshes.length) throw new Error(`${main.name}: в уровне нет геометрии`);
  const info = [
    `HPL1 map · ${main.name}`,
    `сеток: ${meshes.length}, треугольников: ${Math.round(meshes.reduce((s, m) => s + m.indices.length / 3, 0))}`,
    `комнат: ${scene.nodes.filter((n) => /^_room/i.test(n.name)).length}, сущностей (_ref): ${refs}, размещено: ${placed}`,
  ];
  if (missing.size) info.push(`не найдено: ${missing.size} (${[...missing].slice(0, 3).join(', ')}${missing.size > 3 ? '…' : ''}) — откройте «Папку игры…» (redist)`);
  const vis = meshes.filter((m) => !m.defaultHidden);
  return { meshes, instances: B.scene, skeleton: null, motions: [], bounds: boundsOf(vis.length ? vis : meshes), defaultZUp: false, cameraYaw: 0, info };
}

/** HPL1 .ent opened on its own: its model as static Collada with the entity's materials. */
export async function loadHpl1Ent(main: VFile, ctx: LoadContext): Promise<Model> {
  const text = new TextDecoder().decode(await main.arrayBuffer());
  const files = new GameFiles(ctx);
  const own = main.name.replace(/\.ent$/i, '');
  const model = (at(xmlFirst(text, 'GRAPHICS'), 'ModelFile') ?? '').trim() || own;
  const overrides = new Map<string, string>();
  for (const s of xmlAll(text, 'SUBMESH')) { const nm = at(s, 'Name'), mf = at(s, 'MaterialFile'); if (nm && mf) overrides.set(nm.toLowerCase(), mf); }
  const dae = await files.text(/\.\w+$/.test(model) ? model : model + '.dae');
  if (!dae) throw new Error(`${main.name}: не найдена модель ${model}.dae — откройте «Папку игры…»`);
  const meshes = await withMaterials(files, parseCollada(dae.text, { skip: isHelper }).meshes, '', overrides);
  if (!meshes.length) throw new Error(`${main.name}: в ${model}.dae нет статической геометрии`);
  const vis = meshes.filter((m) => !m.defaultHidden);
  return { meshes, skeleton: null, motions: [], bounds: boundsOf(vis.length ? vis : meshes), defaultZUp: false, cameraYaw: 0, info: [`HPL1 ent · ${main.name} → ${fileBase(dae.path)}`] };
}
