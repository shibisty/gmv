import { describe, expect, it } from 'vitest';
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { file, vfile } from '@gmvjs/test-utils/bin';
import { makeBsp30, makeSprite, makeWad3, miptex, type BspQuad } from '@gmvjs/test-utils/goldsrc';
import { goldsrcEngine } from '../src/index';
import { readSprite } from '../src/spr';
import { decodeMiptex, readWad } from '../src/wad';

const floor = (x: number, y: number, z: number, tex: number, model = 0): BspQuad => ({
  v: [[x, y, z], [x + 16, y, z], [x + 16, y + 16, z], [x, y + 16, z]], normal: [0, 0, 1], tex, model,
});
const ENTS = (wad: string, extra = '') => `{\n"classname" "worldspawn"\n"wad" "\\\\sierra\\\\half-life\\\\cstrike\\\\${wad}"\n"skyname" "des"\n}\n${extra}`;

/** Map in a "game folder": cstrike/maps/<name>.bsp + cstrike/<wad>. */
async function open(bsp: ArrayBuffer, wad?: ArrayBuffer, wadName = 'test.wad', more: File[] = []) {
  const s = new ViewerSession(createRegistry([goldsrcEngine]), 'cs16');
  const files = [file(bsp, 'de_test.bsp', 'Half-Life/cstrike/maps/de_test.bsp'), file('game "Counter-Strike"', 'liblist.gam', 'Half-Life/cstrike/liblist.gam')];
  if (wad) files.push(file(wad, wadName, 'Half-Life/cstrike/' + wadName));
  files.push(...more);
  const a = s.addFolder(files);
  await s.openFolderArchives(a);
  const m = await s.loadModel([a.fileOf(a.lookup('half-life/cstrike/maps/de_test.bsp')!)]);
  return { s, m: m!, err: s.lastFailure?.error };
}

describe('GoldSrc: WAD3 и miptex', () => {
  it('miptex: палитра после 4 уровней, «{» — индекс 255 прозрачный', () => {
    const t = decodeMiptex(miptex('wall', 16, 8, 10), 0)!;
    expect([t.width, t.height]).toEqual([16, 8]);
    expect([...t.image!.rgba!.subarray(0, 4)]).toEqual([10, 245, 7, 255]);
    const fence = decodeMiptex(miptex('{fence', 8, 8, 255), 0)!;
    expect(fence.image!.rgba![3]).toBe(0);
    expect(decodeMiptex(miptex('inwad', 16, 16, 0, false), 0)!.image).toBeNull();
  });
  it('WAD3: текстуры по имени без учёта регистра', () => {
    const w = readWad(makeWad3([miptex('SandWall', 16, 16, 3)], ['SandWall']))!;
    expect(w.names).toEqual(['sandwall']);
    expect(w.get('SANDWALL')!.width).toBe(16);
    expect(w.get('nope')).toBeNull();
    expect(readWad(new Uint8Array(16))).toBeNull();
  });
});

describe('GoldSrc BSP v30', () => {
  const textures = [miptex('floor', 16, 16, 20), miptex('{grate', 16, 16, 255), miptex('crate', 16, 16, 0, false), miptex('sky', 16, 16, 1), miptex('aaatrigger', 16, 16, 1)];
  const quads: BspQuad[] = [
    floor(0, 0, 0, 0), floor(16, 0, 0, 1), floor(32, 0, 0, 2), floor(48, 0, 64, 3),
    floor(0, 32, 0, 0, 1), // func_wall, renderamt 0: hidden
    floor(16, 32, 0, 0, 2), // func_illusionary, rendermode 2, renderamt 128: translucent
    floor(32, 32, 0, 4, 3), // trigger_multiple: not drawn
  ];
  const ents = ENTS('test.wad', [
    '{\n"classname" "func_wall"\n"model" "*1"\n"rendermode" "2"\n"renderamt" "0"\n}',
    '{\n"classname" "func_illusionary"\n"model" "*2"\n"rendermode" "2"\n"renderamt" "128"\n}',
    '{\n"classname" "trigger_multiple"\n"model" "*3"\n}',
  ].join('\n'));

  it('определяется по версии 30 и предлагается в пресете Counter-Strike 1.6', async () => {
    const reg = createRegistry([goldsrcEngine]);
    const d = await reg.detect(vfile(makeBsp30({ textures, quads, entities: ents }), 'de_test.bsp'), []);
    expect(d!.format.id).toBe('goldsrc-bsp');
    expect(await reg.detect(vfile(new Uint8Array([29, 0, 0, 0, ...new Array(200).fill(0)]), 'e1m1.bsp'), [])).toBeNull();
    expect(reg.presetForFormat('goldsrc-bsp', 'de_test.bsp')).toBeTruthy();
    expect(reg.games.map((g) => g.id)).toEqual(['cs16', 'goldsrc']);
  });

  it('геометрия по текстурам, WAD из worldspawn, служебные текстуры и триггеры пропущены', async () => {
    const { m, err } = await open(makeBsp30({ textures, quads, entities: ents }), makeWad3([miptex('crate', 16, 16, 9)], ['crate']));
    expect(err).toBeUndefined();
    const names = m.meshes.map((x) => x.texture);
    expect(names).toContain('floor');
    expect(names).toContain('{grate');
    expect(names).toContain('crate');
    expect(names).not.toContain('sky');
    expect(names).not.toContain('aaatrigger');
    // crate from the WAD
    const crate = m.meshes.find((x) => x.texture === 'crate')!;
    expect(crate.image!.rgba![0]).toBe(9);
    expect(m.meshes.find((x) => x.texture === '{grate')!.alphaTest).toBe(true);
    expect(m.info.join('\n')).toMatch(/из WAD 1 \(test\.wad\)/);
    // Z up, as in the game; the counter-clockwise front: the normal of the triangle looks up
    const f = m.meshes.find((x) => x.texture === 'floor' && !x.vertexAlpha && !x.defaultHidden)!;
    const p = (i: number) => [f.pos[f.indices[i]! * 3]!, f.pos[f.indices[i]! * 3 + 1]!, f.pos[f.indices[i]! * 3 + 2]!];
    const [a, b, c] = [p(0), p(1), p(2)], nz = (b[0]! - a[0]!) * (c[1]! - a[1]!) - (b[1]! - a[1]!) * (c[0]! - a[0]!);
    expect(nz).toBeGreaterThan(0);
    expect(m.defaultZUp).toBe(true);
  });

  it('браш-сущности: renderamt 0 скрыт, полупрозрачный — vertexAlpha', async () => {
    const { m } = await open(makeBsp30({ textures, quads, entities: ents }));
    const floors = m.meshes.filter((x) => x.texture === 'floor');
    expect(floors).toHaveLength(3);
    expect(floors.filter((x) => x.defaultHidden)).toHaveLength(1);
    const tr = floors.find((x) => x.vertexAlpha && !x.defaultHidden)!;
    expect(tr.vertexAlpha![0]).toBeCloseTo(128 / 255, 2);
  });

  it('карта освещения: атлас RGB, uv2 внутри своего блока', async () => {
    const { m } = await open(makeBsp30({ textures, quads, entities: ents, light: 255 }));
    const lm = m.lightmap!;
    expect(lm.rgb).toBe(true);
    expect(lm.width).toBe(1024);
    // full light 255 -> 127/128 (the shader doubles it)
    expect(Math.max(...lm.data)).toBeGreaterThanOrEqual(127);
    const f = m.meshes.find((x) => x.texture === 'floor')!;
    for (let i = 0; i < f.uv2!.length; i += 2) { expect(f.uv2![i]).toBeGreaterThan(0); expect(f.uv2![i]).toBeLessThan(1); }
  });

  it('без WAD — текстура не найдена, карта открывается; Blue Shift: лампы entities и planes переставлены', async () => {
    const { m } = await open(makeBsp30({ textures, quads, entities: ents }));
    expect(m.info.join('\n')).toMatch(/Не найдены WAD: test\.wad/);
    expect(m.meshes.find((x) => x.texture === 'crate')!.image).toBeUndefined();
    const bs = await open(makeBsp30({ textures, quads, entities: ents, blueShift: true }));
    expect(bs.err).toBeUndefined();
    expect(bs.m.meshes.some((x) => x.texture === 'floor')).toBe(true);
  });

  it('спрайты: трава — крест из двух плоскостей с альфа-тестом, свечения пропущены', async () => {
    const sp = readSprite(makeSprite(8, 16, 3))!;
    expect([sp.width, sp.height, sp.texFormat]).toEqual([8, 16, 3]);
    expect(sp.image.rgba![3]).toBe(0); // the last palette color is transparent
    expect(readSprite(makeSprite(8, 16, 1))!.image.rgba![3]).toBe(255);
    const e = ents + '\n{\n"classname" "env_sprite"\n"model" "sprites/grass.spr"\n"rendermode" "2"\n"origin" "100 0 8"\n"scale" "2"\n}\n{\n"classname" "env_glow"\n"model" "sprites/glow.spr"\n"rendermode" "3"\n}';
    const { m } = await open(makeBsp30({ textures, quads, entities: e }), undefined, 'test.wad', [file(makeSprite(8, 16, 1), 'grass.spr', 'Half-Life/cstrike/sprites/grass.spr')]);
    const g = m.meshes.find((x) => x.texture === 'sprites/grass.spr')!;
    expect(g.alphaTest).toBe(true);
    expect(g.vertexCount).toBe(8);
    // scale 2: 16 px wide around the origin x = 100
    const xs = [...g.pos].filter((_, i) => i % 3 === 0);
    expect(Math.min(...xs)).toBeCloseTo(92);
    expect(Math.max(...xs)).toBeCloseTo(108);
    expect(m.info.join('\n')).toMatch(/Спрайты \(\.spr\): 1 .*свечений и вспышек пропущено 1/);
  });
});
