import { describe, expect, it } from 'vitest';
import type { BlobFile } from '@gmvjs/core/types';
import { writeIoStore } from '@gmvjs/test-utils/iostore';
import { packageNames, unversionedHeader, writeScriptObjects, writeZenPackage, ZenWriter, type ZenTestPackage } from '@gmvjs/test-utils/zen';
import { unreal5Engine } from '../src/index';
import { openIoStore, packageNameOf } from '../src/archive';
import { NULL_INDEX } from '../src/zen';
import type { Schema } from '../src/schema';

const S = 0x4000000000000000n;
const CLS = { Texture2D: S | 10n, MaterialInstanceConstant: S | 11n, StaticMesh: S | 12n };
const global = writeScriptObjects([
  ['/Script/Engine', S | 1n, NULL_INDEX],
  ...Object.entries(CLS).map(([n, i]) => [n, i, S | 1n] as [string, bigint, bigint]),
]);
const schema: Schema = {
  enums: new Map(),
  structs: new Map(Object.entries({
    Object: { name: 'Object', super: null, props: [] },
    Texture2D: { name: 'Texture2D', super: 'Object', props: [] },
    MaterialInstanceConstant: { name: 'MaterialInstanceConstant', super: 'Object', props: [
      { name: 'Parent', dim: 1, type: { t: 'Object' } },
      { name: 'TextureParameterValues', dim: 1, type: { t: 'Array', inner: { t: 'Struct', struct: 'TextureParameterValue' } } },
    ] },
    TextureParameterValue: { name: 'TextureParameterValue', super: null, props: [
      { name: 'ParameterInfo', dim: 1, type: { t: 'Struct', struct: 'MaterialParameterInfo' } },
      { name: 'ParameterValue', dim: 1, type: { t: 'Object' } },
    ] },
    MaterialParameterInfo: { name: 'MaterialParameterInfo', super: null, props: [{ name: 'Name', dim: 1, type: { t: 'Name' } }] },
    StaticMesh: { name: 'StaticMesh', super: 'Object', props: [{ name: 'StaticMaterials', dim: 1, type: { t: 'Array', inner: { t: 'Struct', struct: 'StaticMaterial' } } }] },
    StaticMaterial: { name: 'StaticMaterial', super: null, props: [{ name: 'MaterialInterface', dim: 1, type: { t: 'Object' } }, { name: 'MaterialSlotName', dim: 1, type: { t: 'Name' } }] },
  }).map(([k, v]) => [k, v as Schema['structs'] extends Map<string, infer V> ? V : never])),
};

/** A package with one export; `body(w, name)` writes the export data (name(n) = FName index). */
function pkg(p: Omit<ZenTestPackage, 'exports'> & { export: string; cls: bigint }, body: (w: ZenWriter, name: (n: string) => number) => void): Uint8Array {
  const draft: ZenTestPackage = { ...p, exports: [{ name: p.export, classIndex: p.cls, data: new Uint8Array() }] };
  const names = packageNames(draft);
  const w = new ZenWriter();
  body(w, (n) => { const i = names.indexOf(n); if (i < 0) throw new Error(n); return i; });
  return writeZenPackage({ ...draft, exports: [{ name: p.export, classIndex: p.cls, data: w.out }] });
}

const texture = pkg({ name: '/Game/T_A', names: ['None', 'PF_B8G8R8A8'], export: 'T_A', cls: CLS.Texture2D, bulk: [{ offset: 0, size: 4, flags: 0x48 }] }, (w, n) => {
  w.bytes(unversionedHeader([]).b).u32(0).u16(5).u16(5).u32(1).u32(1).u32(n('PF_B8G8R8A8')).u32(0);
  const at = w.length; w.u64(0);
  w.u8(0); for (let i = 0; i < 15; i++) w.u8(0);
  w.i32(1).i32(1).u32(1).fstring('PF_B8G8R8A8').i32(0).i32(1).i32(0).bytes([0, 128, 255, 255]).i32(1).i32(1).i32(1).u32(0);
  const v = w.length - at; for (let i = 0; i < 4; i++) w.b[at + i] = (v >>> (8 * i)) & 255;
  w.u32(n('None')).u32(0);
});
const PKG_IMPORT = 0x8000000000000000n;
const material = pkg({ name: '/Game/M_A', names: ['D .'], export: 'M_A', cls: CLS.MaterialInstanceConstant, imports: [PKG_IMPORT | 0n], importedPackages: ['/Game/T_A'], importedHashes: [0x1000n] }, (w, n) => {
  w.bytes(unversionedHeader([1]).b).i32(1);
  w.bytes(unversionedHeader([0, 1]).b).bytes(unversionedHeader([0]).b).u32(n('D .')).u32(0).i32(-1);
  w.u32(0);
});
const mesh = pkg({ name: '/Game/SM_A', names: ['Rock'], export: 'SM_A', cls: CLS.StaticMesh, imports: [PKG_IMPORT | 0n], importedPackages: ['/Game/M_A'], importedHashes: [0x1000n] }, (w, n) => {
  w.bytes(unversionedHeader([0]).b).i32(1).bytes(unversionedHeader([0, 1]).b).i32(-1).u32(n('Rock')).u32(0);
  w.u32(0).u16(0).u32(1).i32(0).i32(0); for (let i = 0; i < 16; i++) w.u8(0);
  w.i32(0).i32(1).u16(0).i32(1).i32(0).i32(0).i32(1).i32(0).i32(2); for (let i = 0; i < 5; i++) w.u32(1);
  w.f32(0).u32(0).u32(1);
  w.u16(0).i32(12).i32(3).i32(12).i32(3); for (const v of [0, 0, 0, 100, 0, 0, 0, 50, 0]) w.f32(v);
  w.u16(0).i32(1).i32(3).u32(1).u32(0).i32(8).i32(3); for (let i = 0; i < 3; i++) w.bytes([0, 0, 0, 0, 0, 0, 127, 0]);
  w.i32(8).i32(3); for (const v of [0, 0, 1, 0, 0, 1]) w.f32(v);
  w.u16(0).i32(4).i32(0).u32(0).i32(1).i32(6).bytes([0, 0, 1, 0, 2, 0]).u32(0);
});

const file = (u: Uint8Array, name: string): BlobFile => new File([u.slice().buffer as ArrayBuffer], name);
async function openGame() {
  const g = writeIoStore([{ path: '', type: 5, data: global }], { mountPoint: '../../../' });
  const c = writeIoStore([
    { path: 'T_A.uasset', type: 1, data: texture }, { path: 'M_A.uasset', type: 1, data: material }, { path: 'SM_A.uasset', type: 1, data: mesh },
  ], { mountPoint: '../../../Game/Content/' });
  const gf = [file(g.utoc, 'global.utoc'), file(g.ucas, 'global.ucas')], cf = [file(c.utoc, 'pakchunk0-Windows.utoc'), file(c.ucas, 'pakchunk0-Windows.ucas')];
  return [await openIoStore(gf[0]!, gf), await openIoStore(cf[0]!, cf)];
}
const fmt = unreal5Engine.formats!.find((f) => f.id === 'unreal5-uasset')!;
const ctxOf = (archives: Awaited<ReturnType<typeof openGame>>) => ({ files: [], archives, sibling: async () => null, readPath: async () => null });

describe('S.T.A.L.K.E.R. 2: открытие пакетов из контейнеров', () => {
  it('имена пакетов по путям', () => {
    expect(packageNameOf('Stalker2/Content/_Stalker_2/SM_A.uasset')).toBe('/Game/_Stalker_2/SM_A');
    expect(packageNameOf('Engine/Content/EngineMaterials/T.ubulk')).toBe('/Engine/EngineMaterials/T');
    expect(packageNameOf('Engine/Plugins/FX/Niagara/Content/X.uasset')).toBe('/Niagara/X');
    expect(packageNameOf('Stalker2/Config/a.ini')).toBeNull();
  });

  it('архив: файлы и поиск по имени пакета', async () => {
    const [g, c] = await openGame();
    expect(g!.entries).toEqual([]);
    expect(c!.entries.map((e) => e.path)).toEqual(['game/content/t_a.uasset', 'game/content/m_a.uasset', 'game/content/sm_a.uasset']);
    expect(c!.lookup('/Game/M_A.M_A')?.path).toBe('game/content/m_a.uasset');
    expect(c!.lookup('/game/sm_a')?.path).toBe('game/content/sm_a.uasset');
    expect(c!.lookup('/Game/Nope')).toBeNull();
  });

  it('StaticMesh с текстурой материала из другого пакета', async () => {
    const archives = await openGame();
    const c = archives[1]!;
    const main = c.fileOf(c.lookup('/Game/SM_A')!);
    const { loadUasset } = await import('../src/load');
    const m = await loadUasset(main, ctxOf(archives), async () => schema);
    expect(m.meshes.map((x) => [x.name, x.texture, x.indices.length])).toEqual([['Rock', '/Game/T_A', 3]]);
    expect([...m.meshes[0]!.image!.rgba!]).toEqual([255, 128, 0, 255]);
    expect(m.info).toContain('Материал M_A: D .: T_A');
  });

  it('Texture2D — плоское изображение; ошибки без контейнеров', async () => {
    const archives = await openGame();
    const c = archives[1]!;
    const { loadUasset } = await import('../src/load');
    const m = await loadUasset(c.fileOf(c.lookup('/Game/T_A')!), ctxOf(archives), async () => schema);
    expect([m.view2d, m.meshes[0]!.image!.width, m.info[0]]).toEqual([true, 1, 'Texture2D 1×1: PF_B8G8R8A8, мипов 1']);
    await expect(loadUasset(c.fileOf(c.lookup('/Game/T_A')!), ctxOf([c]), async () => schema)).rejects.toThrow(/global\.utoc/);
    await expect(fmt.load({ name: 'x.uasset', arrayBuffer: async () => new ArrayBuffer(8) }, ctxOf([]))).rejects.toThrow(/папку игры/);
  });
});

describe('S.T.A.L.K.E.R. 2: ячейка уровня (.umap)', () => {
  const C = { ...CLS, Level: S | 20n, SceneComponent: S | 21n, StaticMeshComponent: S | 22n, InstancedStaticMeshComponent: S | 23n };
  const g2 = writeScriptObjects([['/Script/Engine', S | 1n, NULL_INDEX], ...Object.entries(C).map(([n, i]) => [n, i, S | 1n] as [string, bigint, bigint])]);
  const vec = (t: string) => ({ t: 'Struct', struct: t }) as const;
  const mapSchema: Schema = {
    enums: schema.enums,
    structs: new Map([...schema.structs, ...Object.entries({
      Level: { name: 'Level', super: 'Object', props: [] },
      SceneComponent: { name: 'SceneComponent', super: 'Object', props: [
        { name: 'AttachParent', dim: 1, type: { t: 'Object' } }, { name: 'RelativeLocation', dim: 1, type: vec('Vector') },
        { name: 'RelativeRotation', dim: 1, type: vec('Rotator') }, { name: 'RelativeScale3D', dim: 1, type: vec('Vector') },
      ] },
      StaticMeshComponent: { name: 'StaticMeshComponent', super: 'SceneComponent', props: [{ name: 'StaticMesh', dim: 1, type: { t: 'Object' } }] },
      InstancedStaticMeshComponent: { name: 'InstancedStaticMeshComponent', super: 'StaticMeshComponent', props: [{ name: 'NumCustomDataFloats', dim: 1, type: { t: 'Int' } }] },
    }).map(([k, v]) => [k, v as Schema['structs'] extends Map<string, infer V> ? V : never] as const)]),
  };
  const ex = (name: string, cls: bigint, f: (w: ZenWriter) => void) => { const w = new ZenWriter(); f(w); w.u32(0); return { name, classIndex: cls, data: w.out }; };
  const f64s = (w: ZenWriter, v: number[]) => { for (const x of v) w.f64(x); };
  // a Blueprint whose component template holds the mesh and a transform
  const bp = writeZenPackage({
    name: '/Game/BP_Lamp', imports: [PKG_IMPORT | 0n], importedPackages: ['/Game/SM_A'], importedHashes: [0x1000n],
    exports: [{ ...ex('Mesh_GEN_VARIABLE', C.StaticMeshComponent, (w) => { w.bytes(unversionedHeader([0, 2]).b).i32(-1); f64s(w, [0, 0, 7]); }), publicHash: 0x77n }],
  });
  const umap = writeZenPackage({
    name: '/Game/Maps/Cell', imports: [PKG_IMPORT | 0n], importedPackages: ['/Game/SM_A', '/Game/BP_Lamp'], importedHashes: [0x1000n, 0x77n],
    exports: [
      ex('PersistentLevel', C.Level, (w) => w.bytes(unversionedHeader([]).b)),
      // root at (1000, 0, 0), turned 90° (yaw); a mesh 10 units along its X
      ex('Root', C.SceneComponent, (w) => { w.bytes(unversionedHeader([1, 2]).b); f64s(w, [1000, 0, 0]); f64s(w, [0, 90, 0]); }),
      ex('Mesh', C.StaticMeshComponent, (w) => { w.bytes(unversionedHeader([0, 1, 2]).b).i32(-1).i32(2); f64s(w, [10, 0, 0]); }),
      // two instances: identity rotation (halves), z 0 and 5; one custom float each
      ex('ISM', C.InstancedStaticMeshComponent, (w) => {
        w.bytes(unversionedHeader([0, 1, 3]).b).i32(1).i32(-1); f64s(w, [0, 0, 100]);
        w.u32(0).i32(0).u32(0).u32(1).u32(0).u32(1).u32(1).u8(3).i32(40).i32(2);
        for (const z of [0, 5]) { for (const h of [0x3c00, 0, 0, 0, 0, 0x3c00, 0, 0, 0, 0, 0x3c00, 0]) w.u16(h); w.f32(0).f32(0).f32(z).f32(1); }
        w.i32(4).i32(2).f32(0.5).f32(0.25);
      }),
      // a Blueprint component: nothing saved in the level, all from the archetype
      { ...ex('Mesh', C.StaticMeshComponent, (w) => w.bytes(unversionedHeader([]).b)), template: PKG_IMPORT | (1n << 32n) | 1n },
    ],
  });

  it('компоненты по цепочке AttachParent и упакованные экземпляры', async () => {
    const g = writeIoStore([{ path: '', type: 5, data: g2 }], { mountPoint: '../../../' });
    const c = writeIoStore([
      { path: 'T_A.uasset', type: 1, data: texture }, { path: 'M_A.uasset', type: 1, data: material }, { path: 'SM_A.uasset', type: 1, data: mesh },
      { path: 'Maps/Cell.umap', type: 1, data: umap }, { path: 'BP_Lamp.uasset', type: 1, data: bp },
    ], { mountPoint: '../../../Game/Content/' });
    const gf = [file(g.utoc, 'global.utoc'), file(g.ucas, 'global.ucas')], cf = [file(c.utoc, 'pakchunk0-Windows.utoc'), file(c.ucas, 'pakchunk0-Windows.ucas')];
    const archives = [await openIoStore(gf[0]!, gf), await openIoStore(cf[0]!, cf)];
    const { loadUasset } = await import('../src/load');
    const m = await loadUasset(archives[1]!.fileOf(archives[1]!.lookup('/Game/Maps/Cell')!), ctxOf(archives), async () => mapSchema);
    const poses = m.instances!.placements.map((p) => p.pose.slice(12, 15).map((v) => Math.round(v * 100) / 100));
    expect(poses).toEqual([[1000, -10, 0], [0, 0, 100], [0, 0, 105], [0, 0, 7]]);
    expect(m.defaultZUp).toBe(true);
    expect(m.meshes[0]!.image!.width).toBe(1);
    expect(m.info[1]).toBe('Компонентов с мешами: 3, размещений: 4, разных мешей: 1, треугольников: 4');
  });

  it('разбор упакованных экземпляров: нет разметки — null', async () => {
    const { readPackedInstances } = await import('../src/map');
    const { Reader } = await import('../src/props');
    const u = new Uint8Array(32);
    expect(readPackedInstances(new Reader(u, 0, 32, []), 0)).toBeNull();
  });
});
