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
