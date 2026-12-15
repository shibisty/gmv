import { describe, expect, it } from 'vitest';
import { Bin, file } from '@gmvjs/test-utils/bin';
import { lzhufCompress, lzoLiterals } from '@gmvjs/test-utils/xray';
import { memFolder } from '@gmvjs/test-utils/folder';
import { createRegistry } from '@gmvjs/core';
import { openXrp } from '../src/xrp';
import { parseOldOgf, fvfLayout } from '../src/ogf-old';
import { oldLevelModel, oldLevelCForm, pickTexture } from '../src/level-old';
import { parseCForm, parseDetails } from '../src/details';
import { loadOgf } from '../src/load';
import { BUILDS_GROUP, xrayV1Engine } from '../src/index';
import b2001 from '../src/games/build-2001';
import b2002 from '../src/games/build-2002';

const enc = (s: string) => new TextEncoder().encode(s);
const chunk = (id: number, body: Uint8Array) => { const b = new Bin(); b.u32(id >>> 0); b.u32(body.length); b.bytes(body); return b.toU8(); };
const cat = (...a: Uint8Array[]) => { const o = new Uint8Array(a.reduce((s, x) => s + x.length, 0)); let p = 0; for (const x of a) { o.set(x, p); p += x.length; } return o; };
const z = (s: string) => enc(s + '\0');

/** A triangle OGF v3 visual: FVF XYZ|NORMAL|TEX1 (32 bytes), indices, a texture. */
function ogf3(type = 0, extra: Uint8Array[] = [], ver = 3, tex = 'wpn\\wpn_ak74'): Uint8Array {
  const v = new Bin(); v.u32(0x112); v.u32(3);
  for (const [x, y] of [[0, 0], [1, 0], [0, 1]]) { v.f32(x!); v.f32(y!); v.f32(0); v.f32(0); v.f32(0); v.f32(1); v.f32(x!); v.f32(y!); }
  const i = new Bin(); i.u32(3); i.u16(0); i.u16(1); i.u16(2);
  return cat(chunk(1, Uint8Array.from([ver, type, 0, 0])), chunk(2, cat(z(tex), z('models\\model'))), chunk(7, v.toU8()), chunk(8, i.toU8()), ...extra);
}

describe('X-Ray: ранние билды (архивы .xrp/.xp, OGF v2/v3, уровни XRLC 4–8)', () => {
  it('.xrp: таблица сжата LZHUF, файл со флагом 0 сжат LZHUF, со флагом 1 — как есть', async () => {
    const a = enc('meshes-data-0123456789-0123456789'), b = enc('[section]\nkey = value\n');
    const pa = lzhufCompress(a);
    const data = cat(pa, b), dataOff = 8;
    const t = new Bin();
    t.bytes(z('meshes\\x.ogf')); t.u32(0); t.u32(dataOff); t.u32(pa.length);
    t.bytes(z('system.ltx')); t.u32(1); t.u32(dataOff + pa.length); t.u32(b.length);
    const xrp = cat(chunk(0, data), chunk(0x80000001, lzhufCompress(t.toU8())));
    const arc = await openXrp(file(xrp, 'data.xrp'));
    expect(arc.entries.map((e) => e.path)).toEqual(['meshes/x.ogf', 'system.ltx']);
    expect(await arc.read(arc.entries[0]!)).toEqual(a);
    expect(await arc.read(arc.entries[1]!)).toEqual(b);
  });

  it('.xp: записи «смещение, размер, сжатый размер», LZO при несовпадении размеров, папки пропускаются', async () => {
    const a = enc('levels-level-ltx-abcdefgh'), raw = enc('plain!');
    const pa = lzoLiterals(a), data = cat(pa, raw);
    const t = new Bin();
    t.bytes(z('levels\\')); t.u32(0); t.u32(0); t.u32(0);
    t.bytes(z('levels\\l01\\level.ltx')); t.u32(8); t.u32(a.length); t.u32(pa.length);
    t.bytes(z('readme.txt')); t.u32(8 + pa.length); t.u32(raw.length); t.u32(raw.length);
    const xp = cat(chunk(0, data), chunk(1, t.toU8()));
    const arc = await openXrp(file(xp, 'gamedata.xp0'));
    expect(arc.entries.map((e) => e.path)).toEqual(['levels/l01/level.ltx', 'readme.txt']);
    expect(await arc.read(arc.entries[0]!)).toEqual(a);
    expect(await arc.read(arc.entries[1]!)).toEqual(raw);
  });

  it('FVF: раскладка вершины', () => {
    expect(fvfLayout(0x112)).toMatchObject({ stride: 32, nor: 12, uv: 24 });
    expect(fvfLayout(0x42)).toMatchObject({ stride: 16, nor: -1 });
    expect(fvfLayout(0x212)).toMatchObject({ stride: 40, uv: 24 }); // two UV sets (lightmap)
  });

  it('OGF v3: статика и иерархия из частей рядом (имя#0.ogf)', async () => {
    const own = await parseOldOgf(ogf3().slice().buffer, async () => null);
    expect(own).toMatchObject({ version: 3, type: 'NORMAL' });
    expect(own.meshes[0]).toMatchObject({ texture: 'wpn\\wpn_ak74', shader: 'models\\model', vertexCount: 3 });
    const ch = new Bin(); ch.u32(1); ch.bytes(z('x#0.ogf'));
    const root = cat(chunk(1, Uint8Array.from([3, 1, 0, 0])), chunk(5, ch.toU8()));
    const { ctx, file: f } = memFolder({ 'meshes/x.ogf': root, 'meshes/x#0.ogf': ogf3() });
    const m = await loadOgf(f('meshes/x.ogf'), ctx);
    expect(m.meshes).toHaveLength(1);
    expect(m.info[0]).toMatch(/OGF версии 3/);
  });

  it('OGF v2 (демо 2001): меш экспортёра (чанки 100–105) и префиксы текстур «STD:»', async () => {
    const v = new Bin(); v.u32(3);
    for (const [x, y] of [[0, 0], [1, 0], [0, 1]]) { v.f32(x!); v.f32(y!); v.f32(0); v.f32(x!); v.f32(y!); v.u32(0); }
    const n = new Bin(); n.u32(1); n.f32(0); n.f32(0); n.f32(1); n.u32(0);
    const mt = new Bin(); mt.u32(1); mt.u32(0xffffff); mt.f32(255); mt.f32(255); mt.f32(255); mt.bytes(z('Material #825:mahine'));
    const f = new Bin(); f.u32(1); for (const k of [0, 1, 2, 0, 0, 0, 0]) f.u16(k);
    const m = await parseOldOgf(cat(chunk(1, Uint8Array.from([2, 8, 0, 0])), chunk(101, v.toU8()), chunk(102, n.toU8()), chunk(104, mt.toU8()), chunk(105, f.toU8())).slice().buffer, async () => null);
    expect(m.meshes[0]).toMatchObject({ texture: 'mahine', vertexCount: 3 });
    const s = await parseOldOgf(ogf3(0, [], 2, 'STD:goldeggs.bmp').slice().buffer, async () => null);
    expect(s.meshes[0]).toMatchObject({ texture: 'goldeggs', shader: 'models\\model' });
    expect(pickTexture('LMAP:L#1,STD:Tiles1')).toBe('Tiles1');
    expect(pickTexture('L#4,Mtl_Walls10')).toBe('Mtl_Walls10');
  });

  it('уровень XRLC 8: строки, сжатые визуалы и буферы, иерархия пропускается', () => {
    const hdr = new Bin(); hdr.u32(8); hdr.bytes(new Uint8Array(124));
    const st = new Bin(); st.u32(2); st.bytes(z('L#1,prop\\prop_box')); st.bytes(z('def_shaders\\def_vertex'));
    const vb = new Bin(); vb.u32(1); vb.u32(0x112); vb.u32(4);
    for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { vb.f32(x!); vb.f32(0); vb.f32(y!); vb.f32(0); vb.f32(1); vb.f32(0); vb.f32(x!); vb.f32(y!); }
    const tl = new Bin(); tl.u32(0); tl.u32(1);
    const vc = new Bin(); vc.u32(0); vc.u32(1); vc.u32(3);
    const ix = new Bin(); ix.u32(3); ix.u16(0); ix.u16(1); ix.u16(2);
    const vis0 = cat(chunk(1, Uint8Array.from([3, 0, 0, 0])), chunk(3, tl.toU8()), chunk(10, vc.toU8()), chunk(8, ix.toU8()));
    const vis1 = cat(chunk(1, Uint8Array.from([3, 1, 0, 0])), chunk(12, Uint8Array.from([1, 0, 0, 0, 0, 0, 0, 0])));
    const level = cat(chunk(1, hdr.toU8()), chunk(0x80000002, lzhufCompress(st.toU8())), chunk(0x80000003, lzhufCompress(cat(chunk(0, vis0), chunk(1, vis1)))), chunk(0x80000004, lzhufCompress(vb.toU8())));
    const m = oldLevelModel(level, 'test');
    expect(m.meshes).toHaveLength(1);
    expect(m.meshes[0]).toMatchObject({ texture: 'prop\\prop_box', shader: 'def_shaders\\def_vertex', vertexCount: 3 });
    expect(Array.from(m.meshes[0]!.pos.subarray(0, 3))).toEqual([1, 0, 0]);
    expect(m.info[0]).toMatch(/XRLC версии 8/);
    // the format is chosen by its header, also against the OGF sniff (a level header is 128 bytes)
    const reg = createRegistry([xrayV1Engine]);
    const ogfF = reg.formats.find((f) => f.id === 'xray-ogf')!, lvF = reg.formats.find((f) => f.id === 'xray-level-old')!;
    expect(ogfF.sniff!(level.subarray(0, 64), 'level')).toBe(0);
    expect(lvF.sniff!(level.subarray(0, 64), 'level')).toBeGreaterThan(0.9);
  });

  it('уровень XRLC 9: общие буферы индексов (ICONTAINER), LOD-группы пропускаются; CFORM v2 с треугольниками по 32 байта', () => {
    const hdr = new Bin(); hdr.u32(9); hdr.bytes(new Uint8Array(124));
    const st = new Bin(); st.u32(2); st.bytes(z('terrain\\grass')); st.bytes(z('default'));
    const vb = new Bin(); vb.u32(1); vb.u32(0x102); vb.u32(4); // XYZ + TEX1: 20 bytes
    for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { vb.f32(x!); vb.f32(0); vb.f32(y!); vb.f32(x!); vb.f32(y!); }
    const ib = new Bin(); ib.u32(1); ib.u32(6); for (const k of [9, 9, 9, 0, 1, 2]) ib.u16(k);
    const tl = new Bin(); tl.u32(0); tl.u32(1);
    const vc = new Bin(); vc.u32(0); vc.u32(1); vc.u32(3);
    const ic = new Bin(); ic.u32(0); ic.u32(3); ic.u32(3);
    const vis0 = cat(chunk(1, Uint8Array.from([3, 0, 0, 0])), chunk(3, tl.toU8()), chunk(10, vc.toU8()), chunk(19, ic.toU8()));
    const lod = cat(chunk(1, Uint8Array.from([3, 11, 0, 0])), chunk(12, Uint8Array.from([1, 0, 0, 0, 0, 0, 0, 0])), chunk(21, new Uint8Array(8)));
    const cf = new Bin(); cf.u32(2); cf.u32(3); cf.u32(1); for (let i = 0; i < 6; i++) cf.f32(0);
    for (const v of [0, 0, 0, 10, 0, 0, 0, 0, 10]) cf.f32(v);
    cf.u32(0); cf.u32(1); cf.u32(2); for (let i = 0; i < 5; i++) cf.u32(0xffffffff); // RAPID::tri, 32 bytes
    const level = cat(chunk(1, hdr.toU8()), chunk(2, st.toU8()), chunk(3, cat(chunk(0, vis0), chunk(1, lod))), chunk(4, vb.toU8()), chunk(0x80000005, lzhufCompress(cf.toU8())), chunk(11, ib.toU8()));
    const m = oldLevelModel(level, 'v9');
    expect(m.meshes).toHaveLength(1);
    expect(m.meshes[0]).toMatchObject({ texture: 'terrain\\grass', vertexCount: 3 });
    expect(Array.from(m.meshes[0]!.indices)).toEqual([0, 1, 2]);
    expect(m.info[1]).not.toMatch(/пропущено/);
    const c = parseCForm(oldLevelCForm(level)!);
    expect(Array.from(c.tris)).toEqual([0, 1, 2]);
    expect(c.verts[3]).toBe(10);
  });

  it('level.details v2: ячейки по 22 байта переводятся в раскладку v3; нулевой хвост файла не затирает заголовок', () => {
    const h = new Bin(); h.u32(2); h.u32(1); h.i32(0); h.i32(0); h.u32(1); h.u32(1);
    const dm = new Bin(); dm.bytes(z('details\\blend')); dm.bytes(z('det\\grass')); dm.u32(0); dm.f32(1); dm.f32(1); dm.u32(3); dm.u32(3);
    for (const [x, y] of [[0, 0], [1, 0], [0, 1]]) { dm.f32(x!); dm.f32(y!); dm.f32(0); dm.f32(0); dm.f32(0); }
    dm.u16(0); dm.u16(1); dm.u16(2);
    const sl = new Bin(); sl.f32(1.5); sl.f32(3); sl.u8(0); sl.u16(0xffff); for (let k = 0; k < 3; k++) { sl.u8(0xff); sl.u16(0); } sl.u16(0);
    const det = cat(chunk(0, h.toU8()), chunk(1, chunk(0, dm.toU8())), chunk(2, sl.toU8()), new Uint8Array(64));
    const map = parseDetails(det);
    expect(map).toMatchObject({ version: 2, sizeX: 1, sizeZ: 1 });
    expect(map.models[0]!.texture).toBe('det\\grass');
    const a = map.slots.getUint32(0, true), b = map.slots.getUint32(4, true);
    const base = (a & 0xfff) * 0.2 - 200, top = base + ((a >>> 12) & 0xff) * 0.1;
    expect(base).toBeLessThanOrEqual(1.5); expect(base).toBeGreaterThan(1.2);
    expect(top).toBeGreaterThanOrEqual(3);
    expect([(a >>> 20) & 63, (a >>> 26) & 63, b & 63, (b >>> 6) & 63]).toEqual([0, 63, 63, 63]);
    expect(map.slots.getUint16(8, true)).toBe(0xffff);
  });

  it('группа пресетов «Билды S.T.A.L.K.E.R.: Тень Чернобыля» и подпути /build-<эра>', () => {
    const ids = (xrayV1Engine.games ?? []).filter((g) => g.group === BUILDS_GROUP).map((g) => g.id);
    expect(ids).toEqual(['stalker-build-2001', 'stalker-build-2002']);
    expect([b2001.preset.id, b2002.preset.id]).toEqual(ids);
    expect(b2002.engine.formats!.map((f) => f.id).sort()).toEqual(['xray-dm', 'xray-level-old', 'xray-ogf']);
    expect(xrayV1Engine.i18n!.en!.groups![BUILDS_GROUP]).toBe('S.T.A.L.K.E.R.: Shadow of Chernobyl builds');
  });
});
