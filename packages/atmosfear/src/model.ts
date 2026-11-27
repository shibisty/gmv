// CMF models (characters with skeleton and CHA animations, props) and CSF levels (sectors of Areas/<level>/Sectors,
// entities placed by type from Scripts/description/entities.cfg and characters.cfg).
import { boundsOf, skinnedBounds } from '@gmvjs/core/geometry';
import { LevelBuilder } from '@gmvjs/core/levelbuilder';
import type { LoadContext } from '@gmvjs/core/plugin';
import type { Archive, ArchiveEntry, Mesh, Model, NodeMotion, VFile } from '@gmvjs/core/types';
import { chaMotion, readCha, skeletonOf } from './anim';
import { gameScripts } from './cfg';
import { ChunkReader, readChunks } from './chunks';
import { readAtmos, type AtmosFile } from './geometry';
import { buildMeshes } from './mesh';

const lower = (p: string) => p.replace(/\\/g, '/').toLowerCase();

/** The folder archive holding a file (by its path), and the entry. */
function locate(archives: readonly Archive[], path: string): [Archive, ArchiveEntry] | null {
  for (const a of archives) { const e = a.lookup(lower(path)); if (e) return [a, e]; }
  return null;
}

/** Animations for a model: Tracks/<same folder as under Models>/**.cha, plus the character's ani_* files. */
function animationsFor(main: VFile, ctx: LoadContext, bones: AtmosFile['bones']): NodeMotion[] {
  const p = lower(main.path ?? main.name);
  const m = /^(.*?)(?:^|\/)models\/(.*)\/[^/]+$/.exec(p);
  if (!m) return [];
  const root = m[1] ? m[1] + '/' : '', tracks = `${root}tracks/${m[2]}/`;
  const out: NodeMotion[] = [];
  for (const a of ctx.archives)
    for (const e of a.entries) {
      if (!e.path.startsWith(tracks) || !e.path.endsWith('.cha')) continue;
      const label = e.path.slice(tracks.length).replace(/\.cha$/, '');
      out.push({
        kind: 'node', name: label, tps: 25, chan: new Map(), duration: 0, source: 'model',
        load: async () => ({ ...chaMotion(readCha(await a.read(e)), bones, label), source: 'model' }),
      } as NodeMotion);
    }
  return out.sort((x, y) => x.name.localeCompare(y.name));
}

export async function loadCmf(main: VFile, ctx: LoadContext): Promise<Model> {
  const u8 = new Uint8Array(await main.arrayBuffer());
  const file = readAtmos(u8);
  if (!file.blocks.length) throw new Error(`${main.name}: в модели нет геометрии`);
  const { shaders } = await gameScripts(ctx.archives);
  const skin = file.bones.length > 0 && file.blocks.some((b) => b.bone0 || b.single) ? file.bones.length : 0;
  const meshes = buildMeshes(file, { shaders, skin, colors: false, label: file.blocks.length > 1 ? undefined : main.name.replace(/\.cmf$/i, '') });
  const info = [`AtmosFear · ${main.name}`, `сеток: ${meshes.length}, треугольников: ${meshes.reduce((s, m) => s + m.indices.length / 3, 0)}`];
  if (!shaders.size) info.push('материалы: откройте «Папку игры…» (Data/Scripts/description/Materials) — без неё текстуры ищутся по именам');
  const vis = meshes.filter((m) => !m.defaultHidden);
  if (!skin) return { meshes, skeleton: null, motions: [], bounds: boundsOf(vis.length ? vis : meshes), defaultZUp: false, cameraYaw: 0, info };
  const skeleton = skeletonOf(file.bones);
  const motions = animationsFor(main, ctx, file.bones);
  info.push(`костей: ${file.bones.length}${motions.length ? `, анимаций: ${motions.length} (Tracks, читаются при выборе)` : ''}`);
  return {
    meshes, skeleton, motions, bounds: skinnedBounds(skeleton, vis.length ? vis : meshes), defaultZUp: false, cameraYaw: 0, info,
    loadMotions: async (f: VFile) => [chaMotion(readCha(new Uint8Array(await f.arrayBuffer())), file.bones, f.name.replace(/\.cha$/i, ''))],
  };
}

/** Entities of a sector: 0x1301 type names (32 bytes), 0x1302 positions, 0x1303 3×3 rotations (rows). */
function sectorEntities(u8: Uint8Array): Array<{ type: string; pos: number[]; rot: number[] }> {
  const r = new ChunkReader(u8), out: Array<{ type: string; pos: number[]; rot: number[] }> = [];
  let names: string[] = [], pos: Float32Array | null = null;
  for (const c of readChunks(u8, 8)) {
    if (c.id === 0x1301) names = r.fixed(c, 32);
    else if (c.id === 0x1302) pos = r.f32s(c);
    else if (c.id === 0x1303 && pos) {
      const m = r.f32s(c);
      names.forEach((type, i) => out.push({ type, pos: Array.from(pos!.subarray(i * 3, i * 3 + 3)), rot: Array.from(m.subarray(i * 9, i * 9 + 9)) }));
      names = []; pos = null;
    }
  }
  return out;
}

/** Hidden entity types (spawn points, helpers). */
const HELPER = /^(player|camera|dummy|trigger|light|sound|point|target|path|waypoint|marker|spawn)/i;

/** Concatenate meshes of one material and visibility (sectors give hundreds of small pieces). */
function mergeByMaterial(list: Mesh[]): Mesh[] {
  const groups = new Map<string, Mesh[]>();
  for (const m of list) { const k = `${m.material}|${m.texture}|${m.defaultHidden ? 1 : 0}`; let g = groups.get(k); if (!g) { g = []; groups.set(k, g); } g.push(m); }
  const out: Mesh[] = [];
  for (const g of groups.values()) {
    if (g.length === 1) { out.push(g[0]!); continue; }
    const nV = g.reduce((s, m) => s + m.vertexCount, 0), nI = g.reduce((s, m) => s + m.indices.length, 0);
    const pos = new Float32Array(nV * 3), nor = new Float32Array(nV * 3), uv = new Float32Array(nV * 2), idx = nV > 65535 ? new Uint32Array(nI) : new Uint16Array(nI);
    const shade = g.every((m) => m.vertexShade) ? new Uint8Array(nV * 4) : null;
    let v0 = 0, i0 = 0;
    for (const m of g) {
      pos.set(m.pos, v0 * 3); nor.set(m.nor, v0 * 3); uv.set(m.uv, v0 * 2); shade?.set(m.vertexShade!, v0 * 4);
      for (let i = 0; i < m.indices.length; i++) idx[i0 + i] = m.indices[i]! + v0;
      v0 += m.vertexCount; i0 += m.indices.length;
    }
    const { vertexShade: _vs, ...f } = g[0]!;
    void _vs;
    out.push({ ...f, name: f.material ?? f.name, vertexCount: nV, pos, nor, uv, indices: idx, ...(shade ? { vertexShade: shade } : {}) });
  }
  return out;
}

export async function loadCsf(main: VFile, ctx: LoadContext): Promise<Model> {
  const scripts = await gameScripts(ctx.archives);
  // the whole level: every .csf of the same Sectors folder (level.csf, outsideship.csf…)
  const mp = lower(main.path ?? main.name), dir = mp.includes('/') ? mp.slice(0, mp.lastIndexOf('/') + 1) : '';
  const files: Array<{ name: string; u8: Uint8Array }> = [{ name: main.name, u8: new Uint8Array(await main.arrayBuffer()) }];
  const here = dir ? locate(ctx.archives, mp) : null;
  if (here) for (const e of here[0].entries) if (e.path !== here[1].path && e.path.startsWith(dir) && e.path.endsWith('.csf') && !e.path.slice(dir.length).includes('/')) files.push({ name: e.path.slice(dir.length), u8: await here[0].read(e) });
  const meshes: Mesh[] = [];
  const info: string[] = [`AtmosFear · ${dir.replace(/\/sectors\/$/, '').split('/').pop() || main.name}`];
  let entities = 0, placed = 0;
  const missing = new Set<string>();
  const B = new LevelBuilder();
  const protos = new Map<string, { pi: number; parts: Mesh[] } | null>();
  const sectors: Mesh[] = [];
  for (const f of files) {
    const file = readAtmos(f.u8);
    sectors.push(...buildMeshes(file, { shaders: scripts.shaders, colors: true, label: f.name.replace(/\.csf$/i, '') }));
    for (const ent of sectorEntities(f.u8)) {
      entities++;
      if (HELPER.test(ent.type)) continue;
      const model = scripts.models.get(ent.type.toLowerCase());
      if (!model) { missing.add(ent.type); continue; }
      let pr = protos.get(model);
      if (pr === undefined) {
        const u8 = await ctx.readPath(`${scripts.dataRoot}models/${model}`) ?? await ctx.readPath(`models/${model}`);
        const parts = u8 ? buildMeshes(readAtmos(u8), { shaders: scripts.shaders, label: model.split('/').pop()!.replace(/\.cmf$/, '') }).filter((m) => !m.defaultHidden) : [];
        pr = parts.length ? { pi: B.proto(model, parts, 'entity', (q) => `${model.split('/').pop()} · ${q.material ?? q.texture}`), parts } : null;
        protos.set(model, pr);
      }
      if (!pr) { missing.add(model); continue; }
      const r = ent.rot;
      // rows of the 3×3 rotation act on row vectors: v' = v·R + t
      B.place(pr.pi, pr.parts, [r[0]!, r[1]!, r[2]!, 0, r[3]!, r[4]!, r[5]!, 0, r[6]!, r[7]!, r[8]!, 0, ent.pos[0]!, ent.pos[1]!, ent.pos[2]!, 1], ent.type, 'entity');
      placed++;
    }
  }
  meshes.push(...mergeByMaterial(sectors), ...B.build());
  if (!meshes.length) throw new Error(`${main.name}: в секторах нет геометрии`);
  info.push(`файлов секторов: ${files.length}, сеток: ${meshes.length}, треугольников: ${meshes.reduce((s, m) => s + m.indices.length / 3, 0)}`);
  info.push(`объектов: ${entities}, с моделями: ${placed}${missing.size ? `, без модели: ${missing.size} (${[...missing].slice(0, 3).join(', ')}${missing.size > 3 ? '…' : ''})` : ''}`);
  if (!scripts.shaders.size) info.push('материалы и объекты: откройте «Папку игры…» — нужны Data/Scripts/description и Data/Models');
  const vis = meshes.filter((m) => !m.defaultHidden);
  return { meshes, instances: B.scene, skeleton: null, motions: [], bounds: boundsOf(vis.length ? vis : meshes), defaultZUp: false, cameraYaw: 0, info };
}
