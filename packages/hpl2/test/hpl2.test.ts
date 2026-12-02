import { describe, expect, it } from 'vitest';
import { makeAnm, makeMsh, type HplSub } from '@gmvjs/test-utils/hpl';
import type { Archive, ArchiveEntry } from '@gmvjs/core/types';
import type { LoadContext } from '@gmvjs/core/plugin';
import { readMsh } from '../src/msh';
import { loadMsh } from '../src/model';
import { hplMatrix, loadMap, planeMesh } from '../src/map';
import { loadEnt } from '../src/ent';
import { parseMat } from '../src/mat';
import { attrsOf } from '../src/xml';

const enc = (s: string) => new TextEncoder().encode(s);
function folder(files: Record<string, Uint8Array>): { ctx: LoadContext; file: (p: string) => never } {
  const entries: ArchiveEntry[] = Object.keys(files).map((path) => ({ path, size: files[path]!.length }));
  const arch = {
    name: 'game', kind: 'folder', version: 0, entries, index: new Map(), byKey: new Map(),
    lookup: (p: string) => entries.find((e) => e.path === p) ?? null,
    read: async (e: ArchiveEntry) => files[e.path]!,
    fileOf: (e: ArchiveEntry) => ({ name: e.path.split('/').pop()!, path: e.path, arrayBuffer: async () => files[e.path]!.slice().buffer }),
  } as unknown as Archive;
  const ctx: LoadContext = { files: [], archives: [arch], sibling: async () => null, readPath: async (p) => files[p] ?? null };
  const file = (p: string) => ({ name: p.split('/').pop()!, path: p, arrayBuffer: async () => files[p]!.slice().buffer }) as never;
  return { ctx, file };
}
const quad = (material: string, extra: Partial<HplSub> = {}): HplSub => ({
  name: 'body', material, pos: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]], nor: [[0, 0, 1], [0, 0, 1], [0, 0, 1], [0, 0, 1]],
  uv: [[0, 1], [1, 1], [1, 0], [0, 0]], idx: [0, 1, 2, 0, 2, 3], ...extra,
});
const MAT = `<Material><Main Type="SolidDiffuse" /><TextureUnits><Diffuse File="crate.dds" /><NMap File="crate_nrm.dds" /></TextureUnits></Material>`;
const r3 = (v: ArrayLike<number>) => Array.from(v).map((x) => Math.round(x * 1000) / 1000 + 0);

describe('HPL materials and XML', () => {
  it('parses .mat: textures relative to the .mat folder, blend modes hidden', () => {
    expect(parseMat(MAT, 'entities/crate/crate.mat')).toMatchObject({ diffuse: 'entities/crate/crate.dds', normal: 'entities/crate/crate_nrm.dds', hide: false, alpha: false });
    expect(parseMat('<Material><Main Type="Decal" BlendMode="Mul" /></Material>').hide).toBe(true);
    expect(parseMat('<Material><Main Type="Modulative" UseAlpha="True" /></Material>')).toMatchObject({ hide: true, alpha: true });
    expect(attrsOf(' A="1" b = "x y"')).toEqual({ A: '1', b: 'x y' });
  });
});

describe('HPL2 .msh', () => {
  it('reads a static mesh with its .mat (diffuse + normal map); collision submeshes hidden', async () => {
    const msh = makeMsh([quad('crate.mat'), quad('', { name: 'col', collide: true })]);
    expect(readMsh(msh).submeshes.map((s) => s.vertexCount)).toEqual([4, 4]);
    const { ctx, file } = folder({ 'entities/crate/crate.msh': msh, 'entities/crate/crate.mat': enc(MAT) });
    const m = await loadMsh(file('entities/crate/crate.msh'), ctx);
    expect(m.meshes).toHaveLength(2);
    expect(m.meshes[0]).toMatchObject({ texture: 'entities/crate/crate.dds', normalMap: 'entities/crate/crate_nrm.dds', skinned: false, vertexCount: 4 });
    expect(Array.from(m.meshes[0]!.uv.slice(0, 4))).toEqual([0, 1, 1, 1]);
    expect(m.meshes[1]!.defaultHidden).toBe(true);
    expect(m.skeleton).toBeNull();
  });

  it('skins to the bone hierarchy and applies .anm keys on top of the bind pose (rot = bind·q, pos = bind + t)', async () => {
    const bones = [{ name: 'root', parent: -1, t: [0, 0, 0] as [number, number, number] }, { name: 'arm', parent: 0, t: [10, 0, 0] as [number, number, number] }];
    const sub = quad('', { pos: [[0, 0, 0], [10, 0, 0], [10, 1, 0], [0, 1, 0]], pairs: [[0, 0, 1], [1, 1, 0.5], [1, 0, 0.5], [2, 1, 1], [3, 0, 1]] });
    const s = Math.SQRT1_2;
    const anm = makeAnm({ name: 'wave.dae_anim', length: 1, tracks: [{ name: 'root', keys: [{ time: 0, t: [0, 0, 0], q: [0, 0, 0, 1] }, { time: 1, t: [0, 2, 0], q: [0, s, 0, s] }] }] });
    const { ctx, file } = folder({ 'enemy/grunt/grunt.msh': makeMsh([sub], bones), 'enemy/grunt/animations/wave.anm': anm });
    const m = await loadMsh(file('enemy/grunt/grunt.msh'), ctx);
    expect(m.skeleton!.n).toBe(2);
    const w = m.meshes[0]!;
    expect(w.skinned).toBe(true);
    expect(Array.from(w.bone.slice(4, 6))).toEqual([1, 0]);
    expect(Array.from(w.weight.slice(4, 6))).toEqual([0.5, 0.5]);
    expect(m.motions.map((x) => x.name)).toEqual(['wave']);
    const mo = await m.motions[0]!.load!();
    if (mo.kind !== 'node') throw new Error('kind');
    expect(mo.duration).toBe(1);
    m.skeleton!.pose(mo, 30, false);
    // root lifted by 2 and turned 90° about Y: the arm at +10 X goes to −10 Z
    expect(r3(m.skeleton!.worldV[1]!.slice(12, 15))).toEqual([0, 2, -10]);
  });
});

describe('HPL2 levels', () => {
  it('builds the Euler XYZ transform as T·Rz·Ry·Rx·S', () => {
    const M = hplMatrix([5, 0, 0], [0, Math.PI / 2, 0], [2, 2, 2]);
    const p = [1, 0, 0];
    expect(r3([0, 1, 2].map((r) => M[r]! * p[0]! + M[4 + r]! * p[1]! + M[8 + r]! * p[2]! + M[12 + r]!))).toEqual([5, 0, -2]);
  });

  it('makes planes like cMeshCreator::CreatePlane (relative to the min corner, normal +Y)', () => {
    const tag = '<Plane StartCorner="0 0 0" EndCorner="2 0 3" Corner1UV="0 0" Corner2UV="0 1" Corner3UV="1 1" Corner4UV="1 0" />';
    const m = planeMesh({ tag: 'Plane', attrs: attrsOf(tag.slice(6)), body: '' }, 'p', 't')!;
    expect(r3(m.pos)).toEqual([0, 0, 3, 0, 0, 0, 2, 0, 0, 2, 0, 3]);
    expect(Array.from(m.indices)).toEqual([0, 1, 2, 2, 3, 0]);
  });

  it('places static objects (.msh next to the .dae), entities (.ent → mesh), planes and decals', async () => {
    const map = `<Level><MapData><MapContents>
      <FileIndex_StaticObjects NumOfFiles="1"><File Id="0" Path="static_objects/wall/wall.dae" /></FileIndex_StaticObjects>
      <FileIndex_Entities NumOfFiles="1"><File Id="0" Path="entities/crate/crate.ent" /></FileIndex_Entities>
      <FileIndex_Decals NumOfFiles="1"><File Id="0" Path="decals/dirt.mat" /></FileIndex_Decals>
      <StaticObjects>
        <StaticObject FileIndex="0" Name="wall_1" Rotation="0 1.5707963 0" Scale="2 2 2" WorldPos="5 0 0" />
        <StaticObject FileIndex="0" Name="wall_2" Rotation="0 0 0" Scale="1 1 1" WorldPos="0 0 0" />
      </StaticObjects>
      <Primitives><Plane Material="floor/floor.mat" Name="Plane_1" StartCorner="0 0 0" EndCorner="1 0 1" Corner1UV="0 0" Corner2UV="0 1" Corner3UV="1 1" Corner4UV="1 0" Rotation="0 0 0" Scale="1 1 1" WorldPos="0 -1 0" /></Primitives>
      <Entities><Entity FileIndex="0" Name="crate_1" Rotation="0 0 0" Scale="1 1 1" WorldPos="0 0 7"><UserVariables /></Entity></Entities>
      <Decals><Decal MaterialIndex="0" Name="dirt_1" WorldPos="0 0 0"><DecalMesh NumInds="3" NumVerts="3">
        <Positions Array="0 0 0 1 1 0 0 1 0 0 1 1" /><Normals Array="0 1 0 0 1 0 0 1 0" /><TexCoords Array="0 0 0 1 0 0 0 1 0" /><Indices Array="0 1 2" />
      </DecalMesh></Decal></Decals>
    </MapContents></MapData></Level>`;
    const ent = `<Entity><ModelData><Mesh Filename="entities/crate/crate.dae"><SubMesh ID="0" Name="body" /></Mesh></ModelData></Entity>`;
    const { ctx, file } = folder({
      'maps/test.map': enc(map),
      'static_objects/wall/wall.msh': makeMsh([quad('wall.mat')]),
      'static_objects/wall/wall.mat': enc('<Material><Main Type="SolidDiffuse"/><TextureUnits><Diffuse File="wall.dds"/></TextureUnits></Material>'),
      'entities/crate/crate.ent': enc(ent),
      'entities/crate/crate.msh': makeMsh([quad('crate.mat')]),
      'entities/crate/crate.mat': enc(MAT),
      'floor/floor.mat': enc('<Material><Main Type="SolidDiffuse"/><TextureUnits><Diffuse File="floor.dds"/></TextureUnits></Material>'),
      'decals/dirt.mat': enc('<Material><Main Type="Decal" BlendMode="Alpha"/><TextureUnits><Diffuse File="dirt.dds"/></TextureUnits></Material>'),
    });
    const m = await loadMap(file('maps/test.map'), ctx);
    expect(m.info.join('\n')).toContain('размещено: 3, плоскостей: 1, декалей: 1');
    const wall = m.meshes.find((x) => x.texture === 'static_objects/wall/wall.dds')!;
    expect(wall.vertexCount).toBe(8);
    // wall_1: vertex (1,0,0) → scaled 2, turned 90° about Y, moved +5 X
    expect(r3(wall.pos.slice(3, 6))).toEqual([5, 0, -2]);
    const crate = m.meshes.find((x) => x.texture === 'entities/crate/crate.dds')!;
    expect(r3(crate.pos.slice(0, 3))).toEqual([0, 0, 7]);
    const plane = m.meshes.find((x) => x.texture === 'floor/floor.dds')!;
    expect(r3(plane.pos.slice(0, 6))).toEqual([0, -1, 1, 0, -1, 0]);
    const decal = m.meshes.find((x) => x.texture === 'decals/dirt.dds')!;
    expect(decal).toMatchObject({ vertexCount: 3, alphaTest: true });
    expect(m.instances!.placements).toHaveLength(3);
  });

  it('opens an .ent through its .msh (with skeleton/animations when present)', async () => {
    const ent = `<Entity><ModelData><Mesh Filename="entities/crate/crate.dae" /></ModelData></Entity>`;
    const { ctx, file } = folder({ 'entities/crate/crate.ent': enc(ent), 'entities/crate/crate.msh': makeMsh([quad('crate.mat')]), 'entities/crate/crate.mat': enc(MAT) });
    const m = await loadEnt(file('entities/crate/crate.ent'), ctx);
    expect(m.meshes[0]!.texture).toBe('entities/crate/crate.dds');
    expect(m.info[0]).toContain('crate.msh');
  });

  it('an empty AMFP .msh stub shows the model of the entity next to it', async () => {
    const ent = `<Entity><ModelData><Mesh Filename="static_objects/cages/cage.dae" /></ModelData></Entity>`;
    const { ctx, file } = folder({
      'entities/cages/cage.ent': enc(ent), 'entities/cages/cage.msh': makeMsh([]),
      'static_objects/cages/cage.msh': makeMsh([quad('cage.mat')]), 'static_objects/cages/cage.mat': enc(MAT),
    });
    const m = await loadMsh(file('entities/cages/cage.msh'), ctx);
    expect(m.meshes).toHaveLength(1);
    expect(m.info[0]).toContain('пустая заглушка');
    // the game folder keeps its root name in paths; the real mesh has the stub's name: no loop, the real one wins
    const { ctx: c3, file: f3 } = folder({
      'amfp/entities/cages/cage.ent': enc(ent), 'amfp/entities/cages/cage.msh': makeMsh([]),
      'amfp/static_objects/cages/cage.msh': makeMsh([quad('cage.mat')]), 'amfp/static_objects/cages/cage.mat': enc(MAT),
    });
    const m3 = await loadMsh(f3('amfp/entities/cages/cage.msh'), c3);
    expect(m3.meshes[0]!.texture).toBe('amfp/static_objects/cages/crate.dds');
    const { ctx: c2, file: f2 } = folder({ 'x/lonely.msh': makeMsh([]) });
    await expect(loadMsh(f2('x/lonely.msh'), c2)).rejects.toThrow(/пустая модель/);
  });
});
