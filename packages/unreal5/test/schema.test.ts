import { describe, expect, it } from 'vitest';
import { deflateSync } from 'node:zlib';
import { writeUeExe, type TestExe } from '@gmvjs/test-utils/uexe';
import { schemaFromExe } from '../src/schema-exe';
import { decodeSchema, encodeSchema, loadSchema } from '../src/schema-pack';
import { enumName, schemaProps, typeString, type Schema } from '../src/schema';

// at least 20 tables of each kind: the extractor recognizes the construct functions by their callers
const filler = (k: string) => Array.from({ length: 20 }, (_, i) => `${k}Filler${i}`);
const spec: TestExe = {
  enums: [
    { name: 'ETextureGroup', values: [['World', 0], ['Character', 1], ['Custom', 7], ['MAX', 8]] },
    ...filler('E').map((name) => ({ name, values: [['A', 0]] as Array<[string, number]> })),
  ],
  structs: [
    { name: 'Vector', props: [{ name: 'X', gen: 0x0b }, { name: 'Y', gen: 0x0b }, { name: 'Z', gen: 0x0b }] },
    { name: 'StaticMaterial', props: [{ name: 'MaterialInterface', gen: 0x12 }, { name: 'MaterialSlotName', gen: 0x14 }] },
    { name: 'BoxSphereBounds', super: 'Vector', props: [{ name: 'SphereRadius', gen: 0x0b }] },
    ...filler('S').map((name) => ({ name, props: [] })),
  ],
  classes: [
    { name: 'Object', props: [] },
    { name: 'StreamableRenderAsset', super: 'Object', props: [{ name: 'NeverStream', gen: 0x0c }] },
    {
      name: 'StaticMesh', super: 'StreamableRenderAsset', props: [
        { name: 'StaticMaterials', gen: 0x16, inner: { name: '', gen: 0x19, struct: 'StaticMaterial' } },
        { name: 'LODGroup', gen: 0x00, enum: 'ETextureGroup' },
        { name: 'Mode', gen: 0x1e, enum: 'ETextureGroup' },
        { name: 'Offsets', gen: 0x0a, dim: 4 },
        { name: 'Tags', gen: 0x17, key: { name: '', gen: 0x14 }, value: { name: '', gen: 0x16, inner: { name: '', gen: 0x03 } } },
        { name: 'Maybe', gen: 0x21, inner: { name: '', gen: 0x15 } },
        { name: 'Bounds', gen: 0x19, struct: 'BoxSphereBounds' },
      ],
    },
    { name: 'SomeInterface', props: [], iface: true },
    ...filler('C').map((name) => ({ name, super: 'Object', props: [] })),
  ],
};

const show = (s: Schema, n: string) => s.structs.get(n)!.props.map((p) => `${p.name}${p.dim > 1 ? `[${p.dim}]` : ''}:${typeString(p.type)}`);

describe('Схема из exe', () => {
  const s = schemaFromExe(writeUeExe(spec));

  it('классы, структуры, родители, типы свойств', () => {
    expect(show(s, 'StaticMesh')).toEqual([
      'StaticMaterials:Array<Struct<StaticMaterial>>', 'LODGroup:Enum<Byte,ETextureGroup>', 'Mode:Enum<Byte,ETextureGroup>',
      'Offsets[4]:Float', 'Tags:Map<Name,Array<Int>>', 'Maybe:Optional<Str>', 'Bounds:Struct<BoxSphereBounds>',
    ]);
    expect(s.structs.get('StaticMesh')!.super).toBe('StreamableRenderAsset');
    expect(s.structs.get('BoxSphereBounds')!.super).toBe('Vector');
    expect(s.structs.get('Object')!.super).toBeNull();
    expect(s.structs.get('SomeInterface')!.super).toBe('Interface');
    expect(s.structs.get('Class')!.super).toBe('Struct'); // built-in CoreUObject classes
    expect(schemaProps(s, 'StaticMesh').map((p) => p.name)).toEqual(['NeverStream', 'StaticMaterials', 'LODGroup', 'Mode', 'Offsets', 'Offsets', 'Offsets', 'Offsets', 'Tags', 'Maybe', 'Bounds']);
  });

  it('enum: имена и значения', () => {
    const e = s.enums.get('ETextureGroup')!;
    expect(e.names).toEqual(['World', 'Character', 'Custom', 'MAX']);
    expect(enumName(e, 7)).toBe('Custom');
    expect(enumName(e, 5)).toBeNull();
  });

  it('упаковка схемы: туда и обратно, zlib', async () => {
    const raw = encodeSchema(s);
    const back = decodeSchema(raw);
    expect(show(back, 'StaticMesh')).toEqual(show(s, 'StaticMesh'));
    expect(back.enums.get('ETextureGroup')).toEqual(s.enums.get('ETextureGroup'));
    expect([...back.structs.keys()]).toEqual([...s.structs.keys()]);
    const z = await loadSchema(new Uint8Array(deflateSync(raw)));
    expect(z.structs.get('BoxSphereBounds')).toEqual(s.structs.get('BoxSphereBounds'));
  });

  it('не exe / нет таблиц — ошибка', () => {
    expect(() => schemaFromExe(new Uint8Array(100))).toThrow(/не исполняемый/);
    expect(() => schemaFromExe(writeUeExe({ enums: [], structs: [], classes: [] }))).toThrow(/таблицы рефлексии/);
  });
});
