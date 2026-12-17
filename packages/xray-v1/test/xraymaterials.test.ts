import { describe, expect, it } from 'vitest';
import type { LoadContext } from '@gmvjs/core/plugin';
import type { Mesh, Model } from '@gmvjs/core/types';
import { Bin } from '@gmvjs/test-utils/bin';
import { makeDdsArgb } from '@gmvjs/test-utils/fixtures';
import { applyDetails, parseAssociations, parseShadersXr, shrink, thmDetail } from '../src/materials';

const chunk = (b: Bin, id: number, body: Bin | Uint8Array) => { const u = body instanceof Bin ? body.toU8() : body; b.u32(id).u32(u.length).bytes(u); };

/** A blender as shaders.xr keeps it: class (8 bytes), name (128), then properties: a label, a few bytes of its own, the value. */
function blender(name: string, detail: string, layers: string[] = []): Bin {
  const b = new Bin().ascii('BmmD    ');
  const n = new Uint8Array(128);
  n.set(Array.from(name, (c) => c.charCodeAt(0)));
  b.bytes(n).zeros(16);
  b.cstr('Detail map').u32(7).cstr('Name').u32(3).cstr(detail);
  ['R2-R', 'R2-G', 'R2-B', 'R2-A'].forEach((l, i) => { if (layers[i]) b.cstr(l).u32(7).cstr(layers[i]!); });
  return b;
}
function shadersXr(): Uint8Array {
  const list = new Bin();
  chunk(list, 0, blender('levels\\escape_grass', 'detail\\detail_grnd_grass', ['detail\\d_grass', 'detail\\d_asphalt', 'detail\\d_earth', 'detail\\d_yantar']));
  chunk(list, 1, blender('levels\\old_ground', 'detail\\d_earth'));
  // not a terrain blender: no "Detail map"
  chunk(list, 2, new Bin().ascii('BLmp    ').bytes(new Uint8Array(140)));
  const f = new Bin();
  chunk(f, 1, new Bin().u32(0));
  chunk(f, 2, list);
  return f.toU8();
}
const mesh = (texture: string, shader: string): Mesh => ({
  name: texture, texture, shader, vertexCount: 3, pos: new Float32Array(9), nor: new Float32Array(9), uv: new Float32Array(6),
  bone: new Float32Array(12), weight: new Float32Array(12), indices: new Uint32Array([0, 1, 2]), skinned: false,
});

describe('X-Ray: детальные текстуры', () => {
  it('shaders.xr: блендеры террейна — одна деталь и четыре слоя R2', () => {
    const m = parseShadersXr(shadersXr());
    expect([...m.keys()]).toEqual(['levels\\escape_grass', 'levels\\old_ground']);
    expect(m.get('levels\\escape_grass')).toEqual({ detail: 'detail\\detail_grnd_grass', layers: ['detail\\d_grass', 'detail\\d_asphalt', 'detail\\d_earth', 'detail\\d_yantar'] });
    expect(m.get('levels\\old_ground')).toEqual({ detail: 'detail\\d_earth', layers: [] });
  });

  it('textures.ltx [association] и .thm (0x815): деталь и масштаб', () => {
    const a = parseAssociations('[specification]\nx = y\n[association]\nterrain\\terrain_escape = detail\\detail_grnd_grass, 144.000000, usage[diffuse_or_bump] ; c\nbrick\\brick_1 = detail\\det_brick, 7\nwall\\w = detail\\w_bump, 5, usage[bump]\n[other]\nz = q, 1');
    expect([...a]).toEqual([['terrain\\terrain_escape', ['detail\\detail_grnd_grass', 144]], ['brick\\brick_1', ['detail\\det_brick', 7]]]);
    const t = new Bin();
    chunk(t, 0x815, new Bin().cstr('detail\\detail_wood').f32(25));
    expect(thmDetail(t.toU8())).toEqual(['detail\\detail_wood', 25]);
    expect(thmDetail(new Bin().u32(0x810).u32(0).toU8())).toBeNull();
  });

  it('уменьшение вдвое усредняет 2×2', () => {
    const rgba = new Uint8Array(4 * 4 * 4).map((_, i) => (i % 4 === 0 ? ((i >> 2) % 2) * 200 : 100));
    const s = shrink({ width: 4, height: 4, rgba }, 2);
    expect([s.width, s.height]).toEqual([2, 2]);
    expect(Array.from(s.rgba!.subarray(0, 4))).toEqual([100, 100, 100, 100]);
  });

  it('уровень: террейн берёт четыре слоя по маске, материал — деталь из textures.ltx; не найденное перечислено', async () => {
    const files: Record<string, Uint8Array> = {
      'gamedata/shaders.xr': shadersXr(),
      'gamedata/textures/textures.ltx': new TextEncoder().encode('[association]\nterrain\\terrain_escape = detail\\d_grass, 144\nbrick\\brick_1 = detail\\det_brick, 7\nwood\\w = detail\\nothing, 3\n'),
      'gamedata/textures/terrain/terrain_escape_mask.dds': new Uint8Array(makeDdsArgb(8, 8, 0xff00ff00)),
      'gamedata/textures/detail/det_brick.dds': new Uint8Array(makeDdsArgb(64, 64, 0xff808080)),
    };
    for (const n of ['d_grass', 'd_asphalt', 'd_earth']) files[`gamedata/textures/detail/${n}.dds`] = new Uint8Array(makeDdsArgb(16, 16, 0xff406080));
    files['gamedata/textures/detail/d_yantar.dds'] = new Uint8Array(makeDdsArgb(32, 32, 0xff406080)); // another size: brought to 16
    const asked: string[] = [];
    const ctx = { readPath: async (p: string) => { asked.push(p); return files[p] ?? null; } } as unknown as LoadContext;
    const model: Model = {
      meshes: [mesh('terrain\\terrain_escape', 'levels\\escape_grass'), mesh('brick\\brick_1', 'default'), mesh('wood\\w', 'default'), mesh('metal\\m', 'default')],
      skeleton: null, motions: [], bounds: { min: [0, 0, 0], max: [1, 1, 1] }, info: [],
    };
    const info = await applyDetails(model, 'gamedata/levels/l01_escape/level', ctx);
    const [ter, brick, wood, metal] = model.meshes;
    expect(ter!.detail!.images.map((x) => x.width)).toEqual([16, 16, 16, 16]);
    expect(ter!.detail!.mask?.width).toBe(8);
    expect([ter!.detail!.scale, ter!.detail!.multiply]).toEqual([144, 2]);
    expect(ter!.detail!.names).toEqual(['detail\\d_grass', 'detail\\d_asphalt', 'detail\\d_earth', 'detail\\d_yantar']);
    expect(brick!.detail).toMatchObject({ scale: 7, names: ['detail\\det_brick'] });
    expect(brick!.detail!.mask).toBeUndefined();
    expect(wood!.detail).toBeUndefined();
    expect(metal!.detail).toBeUndefined();
    expect(info.join('\n')).toMatch(/по маске — мешей 1; с одной деталью — мешей 1/);
    expect(info.join('\n')).toMatch(/не найдены: detail\\nothing/);
    // the game root comes from the level's path; a .thm is asked for a texture without an association
    expect(asked).toContain('gamedata/textures/metal/m.thm');
    // the mask of a terrain without its file: the terrain falls back to its one detail map
    delete files['gamedata/textures/terrain/terrain_escape_mask.dds'];
    const m2: Model = { ...model, meshes: [mesh('terrain\\terrain_escape', 'levels\\escape_grass')] };
    const info2 = await applyDetails(m2, 'gamedata/levels/l01_escape/level', ctx);
    expect(m2.meshes[0]!.detail).toBeUndefined();
    expect(info2.join('\n')).toMatch(/не найдены: detail\\detail_grnd_grass/);
  });
});
