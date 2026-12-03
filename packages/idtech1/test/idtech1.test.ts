import { describe, expect, it } from 'vitest';
import { deflateSync } from 'node:zlib';
import { composeTexture, parseMap, readPicture, readPnames, readTextures, textureHash } from '../src/data';
import { decodePng } from '../src/png';
import { buildLevel } from '../src/level';
import { Resources } from '../src/res';
import { classify, openWad, packMap, unpackMap, wadChain, wadInfo, type WadInfo } from '../src/wad';

const le16 = (...v: number[]) => v.flatMap((x) => [x & 255, (x >> 8) & 255]);
const le32 = (...v: number[]) => v.flatMap((x) => [x & 255, (x >> 8) & 255, (x >> 16) & 255, (x >>> 24) & 255]);
const nm = (s: string) => [...s.padEnd(8, '\0')].map((c) => c.charCodeAt(0));

/** A WAD from named lumps. */
function wad(type: 'IWAD' | 'PWAD', lumps: Array<[string, number[]]>): Uint8Array {
  const data: number[] = [], dir: number[] = [];
  for (const [n, d] of lumps) { dir.push(...le32(12 + data.length, d.length), ...nm(n)); data.push(...d); }
  return new Uint8Array([...[...type].map((c) => c.charCodeAt(0)), ...le32(lumps.length, 12 + data.length), ...data, ...dir]);
}

/** A picture w×h filled with colour c (one post per column). */
function picture(w: number, h: number, c: number, left = 0, top = 0): number[] {
  const head = le16(w, h, left, top), cols: number[] = [], offs: number[] = [];
  for (let x = 0; x < w; x++) { offs.push(8 + w * 4 + cols.length); cols.push(0, h, 0, ...new Array(h).fill(c), 0, 0xff); }
  return [...head, ...le32(...offs), ...cols];
}

/** A 128×128 square room: one sector (floor 0, ceiling 96), four one-sided walls, one subsector, no nodes; an imp in the middle. */
function room(): Array<[string, number[]]> {
  const verts = le16(0, 0, 0, 128, 128, 128, 128, 0);
  // clockwise in map coordinates, so the front (right) side faces the inside
  const lines = [[0, 1], [1, 2], [2, 3], [3, 0]].flatMap(([a, b], i) => le16(a!, b!, 0, 0, 0, i, 0xffff));
  const sides = [0, 1, 2, 3].flatMap(() => [...le16(0, 0), ...nm('-'), ...nm('-'), ...nm('WALL'), ...le16(0)]);
  const sectors = [...le16(0, 96), ...nm('FLOOR'), ...nm('CEIL'), ...le16(160, 0, 0)];
  const segs = [[0, 1], [1, 2], [2, 3], [3, 0]].flatMap(([a, b], i) => le16(a!, b!, 0, i, 0, 0));
  const things = [...le16(64, 64, 90, 3001, 7), ...le16(32, 32, 0, 1, 7)];
  return [['MAP01', []], ['THINGS', things], ['LINEDEFS', lines], ['SIDEDEFS', sides], ['VERTEXES', verts], ['SEGS', segs], ['SSECTORS', le16(4, 0)], ['NODES', []], ['SECTORS', sectors]];
}

const file = (name: string, data: Uint8Array, dir = 'game') => { const f = new File([data as Uint8Array<ArrayBuffer>], name); Object.defineProperty(f, 'webkitRelativePath', { value: `${dir}/${name}` }); return f; };

describe('Doom WAD', () => {
  it('pictures (tall-patch deltas), PNAMES, TEXTURE1 and composition', () => {
    const pic = readPicture(new Uint8Array(picture(2, 3, 5, 1, 3)))!;
    expect([pic.width, pic.height, pic.left, pic.top, pic.pixels[5]]).toEqual([2, 3, 1, 3, 5]);
    const pn = readPnames(new Uint8Array([...le32(2), ...nm('P1'), ...nm('P2')]));
    expect(pn).toEqual(['P1', 'P2']);
    const tex = [...nm('WALL'), ...le32(0), ...le16(4, 4), ...le32(0), ...le16(2), ...le16(0, 0, 0, 1, 0), ...le16(2, 2, 1, 1, 0)];
    const defs = readTextures(new Uint8Array([...le32(1), ...le32(8), ...tex]), pn);
    expect(defs[0]).toMatchObject({ name: 'WALL', width: 4, height: 4, patches: [{ x: 0, y: 0, patch: 'P1' }, { x: 2, y: 2, patch: 'P2' }] });
    const c = composeTexture(defs[0]!, (n) => (n === 'P1' ? readPicture(new Uint8Array(picture(2, 2, 1))) : n === 'P2' ? readPicture(new Uint8Array(picture(3, 3, 2))) : null));
    expect(Array.from(c.pixels)).toEqual([1, 1, -1, -1, 1, 1, -1, -1, -1, -1, 2, 2, -1, -1, 2, 2]);
  });

  it('namespaces, maps and the virtual level file', async () => {
    const lumps = classify([{ name: 'PLAYPAL', off: 0, size: 768 }, { name: 'F_START', off: 0, size: 0 }, { name: 'FLOOR', off: 0, size: 4096 }, { name: 'F_END', off: 0, size: 0 },
      { name: 'E1M1', off: 0, size: 0 }, { name: 'THINGS', off: 0, size: 10 }, { name: 'LINEDEFS', off: 0, size: 14 }, { name: 'SS_START', off: 0, size: 0 }, { name: 'TROOA1', off: 0, size: 8 }, { name: 'SS_END', off: 0, size: 0 }]);
    expect(lumps.maps.map((m) => [m.name, m.lumps.map((l) => l.name)])).toEqual([['E1M1', ['THINGS', 'LINEDEFS']]]);
    expect([...lumps.ns.flats.keys()]).toEqual(['FLOOR']);
    expect([...lumps.ns.sprites.keys()]).toEqual(['TROOA1']);
    expect([...lumps.ns.lumps.keys()]).toEqual(['PLAYPAL']);
    const p = unpackMap(packMap('MAP07', [{ name: 'THINGS', data: new Uint8Array([1, 2]) }]));
    expect([p.name, Array.from(p.lumps.get('THINGS')!)]).toEqual(['MAP07', [1, 2]]);
  });

  it('a level: walls, floor, ceiling, light and the imp from its own IWAD', async () => {
    const pal = new Array(768).fill(0).map((_, i) => (i % 3 === 0 ? i / 3 : 0));
    const iwad = wad('IWAD', [['PLAYPAL', pal], ['PNAMES', [...le32(1), ...nm('P1')]],
      ['TEXTURE1', [...le32(1), ...le32(8), ...nm('WALL'), ...le32(0), ...le16(64, 128), ...le32(0), ...le16(1), ...le16(0, 0, 0, 1, 0)]],
      ['P_START', []], ['P1', picture(64, 128, 3)], ['P_END', []], ['F_START', []], ['FLOOR', new Array(4096).fill(4)], ['CEIL', new Array(4096).fill(6)], ['F_END', []],
      ['S_START', []], ['TROOA2A8', picture(4, 4, 9)], ['TROOA1', picture(40, 56, 7, 20, 52)], ['S_END', []], ...room()]);
    const a = await openWad(file('DOOM2.WAD', iwad));
    expect(a.entries.map((e) => e.path)).toContain('maps/map01.doommap');
    const own = wadInfo(a)!;
    const { name, lumps } = unpackMap(await a.read(a.lookup('maps/map01.doommap')!));
    const res = new Resources([own]);
    await res.init();
    const m = await buildLevel(await parseMap(name, lumps), res, 'DOOM2.WAD');
    const names = m.meshes.map((x) => x.name);
    expect(names).toEqual(['WALL', 'пол FLOOR', 'потолок CEIL', 'имп']);
    const wall = m.meshes[0]!;
    expect(wall.indices.length).toBe(4 * 6);
    expect(wall.image!.rgba![0]).toBe(3); // palette entry 3: red = 3
    expect(Math.max(...Array.from(wall.uv).filter((_, i) => i % 2))).toBeCloseTo(96 / 128); // top-pegged: 96 of 128 rows
    expect(m.meshes[2]!.defaultHidden).toBe(true);
    expect(new Set(wall.vertexShade!.filter((_, i) => i % 4 === 0))).toEqual(new Set([144, 176].map((l) => Math.round(128 * Math.min(1, 0.12 + l / 255))))); // 160 ∓ 16: walls along x / y
    const imp = m.meshes[3]!;
    expect(imp.alphaTest).toBe(true);
    expect(Math.min(...Array.from(imp.pos).filter((_, i) => i % 3 === 1))).toBe(52 - 56); // top offset 52 above the floor
    expect(m.info.join(' ')).toContain('имп 1');
  });

  it('PWAD levels take resources from their own WAD, their resource WADs, then the IWAD of their kind', async () => {
    const mk = async (name: string, type: 'IWAD' | 'PWAD', mapName: string | null, dir = 'game') =>
      wadInfo(await openWad(file(name, wad(type, mapName ? [[mapName, []], ['THINGS', le16(0, 0, 0, 1, 0)]] : [['PLAYPAL', []]]), dir)))!;
    const doom = await mk('DOOM.WAD', 'IWAD', 'E1M1', 'other'), doom2 = await mk('DOOM2.WAD', 'IWAD', 'MAP01'), tnt = await mk('TNT.WAD', 'IWAD', 'MAP01');
    const id1 = await mk('id1.wad', 'PWAD', 'MAP01'), res = await mk('id1-res.wad', 'PWAD', null), extras = await mk('extras.wad', 'PWAD', null);
    const sigil = await mk('sigil.wad', 'PWAD', 'E5M1');
    const all: WadInfo[] = [tnt, doom2, doom, id1, res, extras, sigil];
    expect(wadChain(id1, all, 'MAP01').map((w) => w.name)).toEqual(['id1.wad', 'id1-res.wad', 'doom2.wad', 'extras.wad']);
    expect(wadChain(sigil, all, 'E5M1').map((w) => w.name)).toEqual(['sigil.wad', 'doom.wad', 'id1-res.wad', 'extras.wad']);
    expect(wadChain(tnt, all, 'MAP01').map((w) => w.name)).toEqual(['tnt.wad']);
  });
});

describe('Doom 64 (remaster)', () => {
  const chunk = (type: string, data: number[]) => { const b = [...type].map((c) => c.charCodeAt(0)); return [...be32(data.length), ...b, ...data, 0, 0, 0, 0]; };
  const be32 = (...v: number[]) => v.flatMap((x) => [(x >>> 24) & 255, (x >> 16) & 255, (x >> 8) & 255, x & 255]);
  /** An indexed 4-bit PNG (filter 0 rows) with a 16-colour palette, index 0 transparent, and grAb offsets. */
  const png = (w: number, h: number, index: number, grab?: [number, number]) => {
    const rows: number[] = [];
    for (let y = 0; y < h; y++) { rows.push(0); for (let x = 0; x < Math.ceil(w / 2); x++) rows.push((index << 4) | index); }
    const pal = new Array(48).fill(0).map((_, i) => (i % 3 === 0 ? (i / 3) * 16 : 0));
    return [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...chunk('IHDR', [...be32(w, h), 4, 3, 0, 0, 0]), ...chunk('PLTE', pal), ...chunk('tRNS', [0]),
      ...(grab ? chunk('grAb', be32(...grab)) : []), ...chunk('IDAT', Array.from(deflateSync(Uint8Array.from(rows)))), ...chunk('IEND', [])];
  };

  it('the texture name hash of Doom 64 EX', () => {
    expect([textureHash('C1'), textureHash('SPACEBE'), textureHash('wall')]).toEqual([19904, 7988, 49639]);
  });

  it('indexed PNG lumps with grAb offsets', async () => {
    const p = (await decodePng(new Uint8Array(png(3, 2, 5, [1, 2]))))!;
    expect([p.width, p.height, p.left, p.top, Array.from(p.indices!)]).toEqual([3, 2, 1, 2, [5, 5, 5, 5, 5, 5]]);
    expect(Array.from(p.image.rgba!.slice(0, 4))).toEqual([80, 0, 0, 255]);
  });

  it('a level inside MAP01: hashed textures, LEAFS floors, coloured light, a nightmare imp through PALTROO1', async () => {
    const W = textureHash('WALL'), F = textureHash('FLOOR');
    const verts = le32(...[0, 0, 0, 128, 128, 128, 128, 0].map((v) => v * 65536));
    const lines = [[0, 1], [1, 2], [2, 3], [3, 0]].flatMap(([a, b], i) => [...le16(a!, b!), ...le32(0x800000), ...le16(0, 0, i, 0xffff)]);
    const sides = [0, 1, 2, 3].flatMap(() => le16(0, 0, 0, 0, W, 0));
    // colours: floor grey 200, ceiling grey 100, things LIGHTS[0], upper LIGHTS[1], lower grey 0
    const sectors = [...le16(0, 96, F, F), ...le16(200, 100, 256, 257, 0), ...le16(0, 0, 0)];
    const lights = [255, 0, 0, 255, ...le16(0), 0, 0, 255, 255, ...le16(0)];
    const leafs = [...le16(4), ...le16(0, 0, 1, 1, 2, 2, 3, 3)];
    const things = le16(64, 64, 8, 90, 3007, 7, 0);
    const map = wad('IWAD', [['THINGS', things], ['LINEDEFS', lines], ['SIDEDEFS', sides], ['VERTEXES', verts], ['SEGS', [[0, 1], [1, 2], [2, 3], [3, 0]].flatMap(([a, b], i) => le16(a!, b!, 0, i, 0, 0))],
      ['SSECTORS', le16(4, 0)], ['NODES', []], ['SECTORS', sectors], ['LEAFS', leafs], ['LIGHTS', lights]]);
    const paltroo1 = new Array(768).fill(0).map((_, i) => (i % 3 === 2 ? 200 : 0));
    const d64 = wad('IWAD', [['S_START', []], ['TROOA1', png(4, 8, 2, [2, 8])], ['S_END', []], ['PALTROO1', paltroo1],
      ['T_START', []], ['?', png(2, 2, 1)], ['BLANK', png(2, 2, 1)], ['WALL', png(64, 64, 3)], ['FLOOR', png(64, 64, 4)], ['T_END', []], ['MAP01', Array.from(map)]]);
    const a = await openWad(file('DOOM64.WAD', d64));
    const own = wadInfo(a)!;
    expect(own.textureNames).toEqual(['?', 'BLANK', 'WALL', 'FLOOR']);
    const { name, lumps } = unpackMap(await a.read(a.lookup('maps/map01.doommap')!));
    const res = new Resources([own]);
    await res.init();
    const m = await buildLevel(await parseMap(name, lumps, own.textureNames), res, 'DOOM64.WAD');
    expect(m.meshes.map((x) => x.name)).toEqual(['WALL', 'пол FLOOR', 'потолок FLOOR', 'ночной имп']);
    const wall = m.meshes[0]!, shade = (i: number) => Array.from(wall.vertexShade!.slice(i * 4, i * 4 + 3));
    expect(shade(0)).toEqual([0, 0, 158]); // the top of the wall: the upper colour LIGHTS[1] = blue (×0.62)
    expect(shade(1)).toEqual([0, 0, 0]); // the bottom: the lower colour, grey 0
    expect(Array.from(m.meshes[1]!.vertexShade!.slice(0, 3))).toEqual([124, 124, 124]);
    const imp = m.meshes[3]!;
    expect(Array.from(imp.image!.rgba!.slice(0, 3))).toEqual([0, 0, 200]); // PALTROO1
    expect(Math.min(...Array.from(imp.pos).filter((_, i) => i % 3 === 1))).toBe(8); // thing z 8 above the floor
  });
});
