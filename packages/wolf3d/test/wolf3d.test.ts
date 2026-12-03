import { describe, expect, it } from 'vitest';
import { carmackExpand, readMaps, readVswap, rlewExpand, spriteImage, wallImage } from '../src/data';
import { exePalette, unLzexe } from '../src/exe';
import { actorOf, buildLevel } from '../src/level';
import { openGameMaps, packMap, unpackMap } from '../src/archive';

const le16 = (...v: number[]) => v.flatMap((x) => [x & 255, (x >> 8) & 255]);
const le32 = (...v: number[]) => v.flatMap((x) => [x & 255, (x >> 8) & 255, (x >> 16) & 255, (x >>> 24) & 255]);

/** A plane as the game stores it: RLEW (without runs) wrapped in Carmack (only literal words). */
function plane(words: number[]): number[] {
  const rlew = [words.length * 2, ...words];
  return [...le16(rlew.length * 2), ...le16(...rlew)];
}

/** MAPHEAD + GAMEMAPS with one W×H map. */
function mapFiles(walls: number[], objects: number[], w: number, h: number, name = 'Test Map') {
  const p0 = plane(walls), p1 = plane(objects), p2 = plane(new Array(w * h).fill(0));
  const hdr = 8, o0 = hdr, o1 = o0 + p0.length, o2 = o1 + p1.length, oh = o2 + p2.length;
  const nm = [...name].map((c) => c.charCodeAt(0)).concat(new Array(16 - name.length).fill(0));
  const gamemaps = new Uint8Array([...'TED5v1.0'].map((c) => c.charCodeAt(0)).concat(p0, p1, p2, le32(o0, o1, o2), le16(p0.length, p1.length, p2.length, w, h), nm));
  const maphead = new Uint8Array([...le16(0xabcd), ...le32(oh), ...le32(...new Array(99).fill(0))]);
  return { maphead, gamemaps };
}

/** VSWAP: n wall pages (solid colour i+1), 8 door pages, `count` copies of a sprite (a 2-pixel post in column 10, rows 3–4). */
function vswap(walls: number, count = 1) {
  const pages: number[][] = [];
  for (let i = 0; i < walls + 8; i++) pages.push(new Array(4096).fill(i + 1));
  // sprite: left 10, right 10, dataofs → posts at 6: (end 2·5, source = pixels at 14 − start row 3, start 2·3), 0; pixels
  const sprite = [...le16(10, 10, 6), ...le16(10, 14 - 3, 6), ...le16(0), 7, 7];
  for (let i = 0; i < count; i++) pages.push(sprite);
  const n = pages.length, head = 6 + n * 6, offs: number[] = [];
  let o = head;
  for (const p of pages) { offs.push(o); o += p.length; }
  return new Uint8Array([...le16(n, walls + 8, n), ...le32(...offs), ...le16(...pages.map((p) => p.length)), ...pages.flat()]);
}

describe('Wolfenstein 3D data', () => {
  it('Carmack near/far copies and RLEW runs', () => {
    // A7 near: copy 2 words from 2 back; A8 far: copy 1 word from offset 0; A7 00 xx: literal word A7xx
    const src = new Uint8Array([...le16(0x1111, 0x2222), ...le16(0xa702), 2, ...le16(0xa801, 0), ...le16(0xa700), 0x55]);
    expect(Array.from(carmackExpand(src, 0, src.length, 6))).toEqual([0x1111, 0x2222, 0x1111, 0x2222, 0x1111, 0xa755]);
    expect(Array.from(rlewExpand(Uint16Array.from([0, 7, 0xabcd, 3, 9, 8]), 1, 5, 0xabcd))).toEqual([7, 9, 9, 9, 8]);
  });

  it('palette from an executable by the EGA colours it starts with (6-bit → 8-bit)', () => {
    const pal6 = [0, 0, 0, 0, 0, 42, 0, 42, 0, 0, 42, 42, 42, 0, 0, 42, 0, 42, ...new Array(750).fill(63)];
    const exe = new Uint8Array([0x4d, 0x5a, ...new Array(30).fill(1), ...pal6]);
    const p = exePalette(exe)!;
    expect(Array.from(p.slice(3, 6))).toEqual([0, 0, 170]);
    expect(p[767]).toBe(255);
    expect(unLzexe(exe)).toBeNull(); // not LZ91
  });

  it('walls are columns; sprites are posts', () => {
    const page = new Uint8Array(4096); page[1 * 64 + 2] = 5; // column 1, row 2
    expect(wallImage(page, null).rgba![(2 * 64 + 1) * 4]).toBe(5);
    const v = readVswap(vswap(1));
    const img = spriteImage(v.page(v.spriteStart)!, null);
    expect(img.rgba![(3 * 64 + 10) * 4 + 3]).toBe(255); // rows 3, 4 of column 10
    expect(img.rgba![(4 * 64 + 10) * 4]).toBe(7);
    expect(img.rgba![(5 * 64 + 10) * 4 + 3]).toBe(0);
  });

  it('builds a level: faces toward open cells, door frames, a door, objects', () => {
    // 4×3: walls around, floor at (1,1), door (vertical, 90) at (2,1), a guard (108) at (1,1)
    const walls = [1, 1, 1, 1, 1, 107, 90, 1, 1, 1, 1, 1], objects = [0, 0, 0, 0, 0, 108, 0, 0, 0, 0, 0, 0];
    const { maphead, gamemaps } = mapFiles(walls, objects, 4, 3);
    const [map] = readMaps(maphead, gamemaps);
    expect(map!.name).toBe('Test Map');
    expect(Array.from(map!.walls)).toEqual(walls);
    const m = buildLevel(map!, readVswap(vswap(2, 60)), null, 'wolf3d');
    const names = m.meshes.map((x) => x.name);
    expect(names).toEqual(expect.arrayContaining(['стена 0', 'стена 0 (тёмная)', 'дверь 1', 'дверь 2', 'дверь 3', 'пол', 'потолок', 'охранник']));
    expect(m.meshes.find((x) => x.name === 'потолок')!.defaultHidden).toBe(true);
    // the vertical door page is DOORWALL+1; the wall east of the door is framed with DOORWALL+3
    expect(m.meshes.find((x) => x.name === 'дверь 1')!.pos[0]).toBe(2.5);
    expect(m.info.join(' ')).toContain('охранник 1');
  });

  it('actors by skill', () => {
    expect(actorOf(108, 'wolf3d')).toEqual({ name: 'охранник', sprite: 50, skill: 0 });
    expect(actorOf(144 + 18, 'wolf3d')!.name).toBe('эсэсовец');
    expect(actorOf(252, 'sod')).toEqual({ name: 'мутант', sprite: 191, skill: 2 });
    expect(actorOf(214, 'wolf3d')!.name).toBe('Ганс Гроссе');
    expect(actorOf(214, 'sod')).toBeNull();
  });

  it('GAMEMAPS opens as an archive of levels with the siblings of its own folder', async () => {
    const { maphead, gamemaps } = mapFiles([1, 107, 1, 1], [0, 0, 0, 0], 2, 2, 'Wolf1 Map1');
    const file = (name: string, data: Uint8Array, dir: string) => { const f = new File([data as Uint8Array<ArrayBuffer>], name); Object.defineProperty(f, 'webkitRelativePath', { value: `${dir}/${name}` }); return f; };
    const other = mapFiles([1, 1, 1, 1], [0, 0, 0, 0], 2, 2, 'Other');
    const gm = file('GAMEMAPS.SOD', gamemaps, 'base/m1');
    const a = (await openGameMaps(gm, [file('MAPHEAD.SOD', other.maphead, 'base/m2'), file('MAPHEAD.SOD', maphead, 'base/m1'), file('VSWAP.SOD', vswap(1), 'base/m1')]))!;
    expect(a.entries.map((e) => e.path)).toEqual(['maps/01 wolf1 map1.w3dmap', 'vswap.sod']);
    const { map, game, pal } = unpackMap(await a.read(a.entries[0]!));
    expect([map.name, game, pal]).toEqual(['Wolf1 Map1', 'sod', null]);
    expect(await openGameMaps(file('MAPHEAD.SOD', maphead, 'base'), [])).toBeNull();
    expect(unpackMap(packMap(map, 'wolf3d', new Uint8Array(768).fill(9))).pal![0]).toBe(9);
  });
});
