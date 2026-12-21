import { describe, expect, it } from 'vitest';
import { nameBatch, packageNames, unversionedHeader, writeScriptObjects, writeZenPackage, ZenWriter } from '@gmvjs/test-utils/zen';
import { parseZenPackage, readNameBatch, resolveImport, ScriptObjects, NULL_INDEX } from '../src/zen';
import { PropsReader, Reader, type Props } from '../src/props';
import type { Schema } from '../src/schema';

const SCRIPT = 0x4000000000000000n;
const so = new ScriptObjects(writeScriptObjects([
  ['/Script/Engine', SCRIPT | 1n, NULL_INDEX],
  ['Texture2D', SCRIPT | 2n, SCRIPT | 1n],
  ['TestMesh', SCRIPT | 3n, SCRIPT | 1n],
]));

describe('Пакеты zen', () => {
  it('таблица имён: Latin-1 и UTF-16', () => {
    const names = ['None', 'Привет', 'Mesh', 'Ä'];
    expect(readNameBatch(nameBatch(names), 0).names).toEqual(names);
    expect(readNameBatch(nameBatch([]), 0)).toEqual({ names: [], end: 4 });
  });

  it('глобальные объекты скриптов', () => {
    expect(so.name(SCRIPT | 2n)).toBe('Texture2D');
    expect(so.path(SCRIPT | 2n)).toBe('/Script/Engine.Texture2D');
  });

  it('заголовок, экспорты, импорты, карта bulk-данных', () => {
    const a = Uint8Array.of(1, 2, 3), b = Uint8Array.of(4, 5, 6, 7, 8);
    const u = writeZenPackage({
      name: '/Game/Test/T_A', names: ['None'],
      imports: [SCRIPT | 2n, (0n << 32n) | 1n | 0x8000000000000000n, NULL_INDEX, (1n << 32n) | 0n | 0x8000000000000000n],
      importedPackages: ['/Game/Test/M_Other', '/Game/Test/SM_Wall'], importedNumbers: [0, 2], importedHashes: [111n, 222n],
      exports: [{ name: 'T_A', classIndex: SCRIPT | 2n, data: a }, { name: 'Sub', classIndex: SCRIPT | 3n, data: b }],
      bulk: [{ offset: 0, size: 100 }, { offset: 100, size: 50 }],
    });
    const p = parseZenPackage(u);
    expect(p.name).toBe('/Game/Test/T_A');
    expect(p.exports.map((e) => [e.name, so.name(e.classIndex), [...u.subarray(e.offset, e.offset + e.size)]])).toEqual([
      ['T_A', 'Texture2D', [1, 2, 3]], ['Sub', 'TestMesh', [4, 5, 6, 7, 8]],
    ]);
    expect(p.bulk.map((x) => [x.offset, x.size])).toEqual([[0, 100], [100, 50]]);
    expect(resolveImport(p, 0, so)).toEqual({ script: '/Script/Engine.Texture2D' });
    expect(resolveImport(p, 1, so)).toEqual({ package: '/Game/Test/M_Other', hash: 222n });
    expect(resolveImport(p, 2, so)).toBeNull();
    // FName number of an imported package name: SM_Wall + 2 → SM_Wall_1
    expect(resolveImport(p, 3, so)).toEqual({ package: '/Game/Test/SM_Wall_1', hash: 111n });
    expect(() => parseZenPackage(u.subarray(0, 20))).toThrow(/короткий/);
  });
});

// a schema in the shape of the real one: own properties first, then the parent's
const schema: Schema = {
  enums: new Map([['ETest', { names: ['A', 'B', 'C'], values: [0, 1, 5] }]]),
  structs: new Map([
    ['Object', { name: 'Object', super: null, props: [] }],
    ['Base', { name: 'Base', super: 'Object', props: [{ name: 'BaseInt', dim: 1, type: { t: 'Int' } }, { name: 'BaseFlag', dim: 1, type: { t: 'Bool' } }] }],
    ['Inner', { name: 'Inner', super: null, props: [{ name: 'X', dim: 1, type: { t: 'Float' } }, { name: 'Tag', dim: 1, type: { t: 'Name' } }] }],
    ['Thing', {
      name: 'Thing', super: 'Base', props: [
        { name: 'Count', dim: 1, type: { t: 'Int' } },                                                    // 0
        { name: 'Title', dim: 1, type: { t: 'Str' } },                                                    // 1
        { name: 'Kind', dim: 1, type: { t: 'Enum', inner: { t: 'Byte' }, enum: 'ETest' } },               // 2
        { name: 'Pos', dim: 1, type: { t: 'Struct', struct: 'Vector' } },                                 // 3
        { name: 'Items', dim: 1, type: { t: 'Array', inner: { t: 'Struct', struct: 'Inner' } } },         // 4
        { name: 'Pair', dim: 2, type: { t: 'Int' } },                                                     // 5, 6
        { name: 'Lookup', dim: 1, type: { t: 'Map', key: { t: 'Name' }, value: { t: 'Object' } } },        // 7
        { name: 'Asset', dim: 1, type: { t: 'SoftObject' } },                                             // 8
        { name: 'On', dim: 1, type: { t: 'Bool' } },                                                      // 9
        { name: 'Color', dim: 1, type: { t: 'Struct', struct: 'Color' } },                                // 10
        { name: 'Maybe', dim: 1, type: { t: 'Optional', inner: { t: 'Int' } } },                          // 11
      ],
    }],
  ]),
};

describe('Свойства без версий', () => {
  const names = ['None', 'Alpha', 'Beta', '/Game/A', 'A_Asset'];
  const pr = new PropsReader(schema);
  const read = (w: ZenWriter, cls = 'Thing'): Props => { const u = w.out; const r = new Reader(u, 0, u.length, names); const p = pr.read(r, cls); expect(r.p).toBe(u.length); return p; };

  it('все виды значений; порядок: свои свойства, потом родителя', () => {
    // indices: Count 0, Title 1, Kind 2, Pos 3, Items 4, Pair[1] 6, Lookup 7, Asset 8, On 9 (zero), Color 10, Maybe 11, BaseInt 12
    const w = unversionedHeader([0, 1, 2, 3, 4, 6, 7, 8, 9, 10, 11, 12], new Set([9]));
    w.i32(42).fstring('Привет').u8(5).f64(1).f64(2).f64(3);
    w.i32(2);
    const item = (x: number, tag: number) => { const h = unversionedHeader([0, 1]); h.f32(x).u32(tag).u32(0); w.bytes(h.b); };
    item(1.5, 1); item(2.5, 2);
    w.i32(7);                                   // Pair[1]
    w.i32(0).i32(1).u32(1).u32(0).i32(-3);      // Lookup: 0 removed, 1 pair Alpha -> import 2
    w.u32(3).u32(0).u32(4).u32(0).fstring('');  // Asset
    w.bytes([30, 20, 10, 255]);                 // Color (BGRA)
    w.u32(1).i32(9);                            // Maybe
    w.i32(-1);                                  // BaseInt (parent)
    const p = read(w);
    expect(p).toEqual({
      Count: 42, Title: 'Привет', Kind: 'C', Pos: [1, 2, 3],
      Items: [{ X: 1.5, Tag: 'Alpha' }, { X: 2.5, Tag: 'Beta' }],
      Pair: [null, 7], Lookup: new Map([['Alpha', { ref: -3 }]]), Asset: { soft: '/Game/A.A_Asset' },
      On: false, Color: [10, 20, 30, 255], Maybe: 9, BaseInt: -1,
    });
  });

  it('пустой заголовок, нулевые значения, ошибки', () => {
    expect(read(unversionedHeader([]))).toEqual({});
    expect(read(unversionedHeader([0, 2, 13], new Set([0, 2, 13])))).toEqual({ Count: 0, Kind: 'A', BaseFlag: false });
    const bad = unversionedHeader([40]);
    expect(() => read(bad)).toThrow(/вне класса/);
    const short = unversionedHeader([0]);
    expect(() => read(short)).toThrow(/выход за конец/);
    expect(() => pr.read(new Reader(new Uint8Array(4), 0, 4, names), 'Nope')).toThrow(/нет класса/);
  });

  it('имена и записи пакета для теста согласованы', () => {
    expect(packageNames({ name: 'P', names: ['None'], exports: [{ name: 'E', classIndex: 0n, data: new Uint8Array() }] })).toEqual(['P', 'None', 'E']);
  });
});
