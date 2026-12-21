import { describe, expect, it } from 'vitest';
import { landscapeAxis, landscapeGrid, landscapeMesh, resampleHeights, terrainChunk } from '../src/landscape';
import { bendParts, sliceFrame, splineParams } from '../src/spline';
import type { Mesh } from '@gmvjs/core/types';

// heightmap 4×4 texels: 2×2 subsections of 1 quad (2 texels each, the shared edge repeated)
function heightmap(h: (x: number, y: number) => number) {
  const rgba = new Uint8Array(4 * 4 * 4);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
    const v = 32768 + h(x, y) * 128, i = (y * 4 + x) * 4;
    rgba[i] = v >> 8; rgba[i + 1] = v & 255; rgba[i + 2] = 128; rgba[i + 3] = 128;
  }
  return { width: 4, height: 4, rgba };
}

describe('ландшафт UE', () => {
  const g = landscapeGrid({ ComponentSizeQuads: 2, SubsectionSizeQuads: 1, NumSubsections: 2, HeightmapScaleBias: [0.25, 0.25, 0, 0] });

  it('сетка компонента: высоты из R/G, подсекции с повтором краевых текселей', () => {
    // texel column → component vertex: 0→0, 1→1 (end of subsection 0), 2→1 (start of subsection 1, same vertex), 3→2
    const m = landscapeMesh(g, heightmap((x, y) => x * 10 + y));
    expect(m.vertexCount).toBe(9);
    expect(Array.from({ length: 9 }, (_, k) => [m.pos[k * 3], m.pos[k * 3 + 1], m.pos[k * 3 + 2]])).toEqual([
      [0, 0, 0], [1, 0, 20], [2, 0, 30], [0, 1, 2], [1, 1, 22], [2, 1, 32], [0, 2, 3], [1, 2, 23], [2, 2, 33],
    ]);
    expect(m.indices.length).toBe(4 * 6);
    expect(m.nor[2]! > 0).toBe(true);
  });

  it('обрезка по квадам и uv по обрезке', () => {
    const m = landscapeMesh(g, heightmap(() => 0), 1, [1, 0, 2, 2]);
    expect(m.vertexCount).toBe(6);
    expect([m.pos[0], m.uv[0], m.uv[2], m.uv[5], m.uv[11]]).toEqual([1, 0, 1, 0.5, 1]);
  });
});

describe('SplineMeshComponent', () => {
  it('концы сегмента и ось по умолчанию', () => {
    const s = splineParams({ SplineParams: { StartPos: [0, 0, 0], StartTangent: [0, 300, 0], EndPos: [0, 300, 0], EndTangent: [0, 300, 0] } });
    expect(sliceFrame(s, 0).pos).toEqual([0, 0, 0]);
    expect(sliceFrame(s, 1).pos.map((v) => Math.round(v))).toEqual([0, 300, 0]);
    // direction +Y, up Z: cross-section X axis = up × dir = -X
    const f = sliceFrame(s, 0.5);
    expect(f.dir.map((v) => Math.round(v))).toEqual([0, 1, 0]);
    expect(f.x.map((v) => Math.round(v) + 0)).toEqual([-1, 0, 0]);
    expect(f.y.map((v) => Math.round(v) + 0)).toEqual([0, 0, 1]);
  });

  it('прямой сплайн по X не меняет меш', () => {
    const pos = Float32Array.of(0, 1, 2, 100, -3, 4, 50, 0, 0);
    const mesh = { name: 'm', texture: '', vertexCount: 3, pos, nor: Float32Array.of(0, 0, 1, 0, 0, 1, 0, 0, 1), uv: new Float32Array(6), bone: new Float32Array(0), weight: new Float32Array(0), indices: Uint32Array.of(0, 1, 2), skinned: false } as Mesh;
    const [b] = bendParts([mesh], splineParams({}));
    expect(Array.from(b!.pos).map((v) => Math.round(v * 1000) / 1000)).toEqual([0, 1, 2, 100, -3, 4, 50, 0, 0]);
    expect(Array.from(b!.nor).map((v) => Math.round(v))).toEqual([0, 0, 1, 0, 0, 1, 0, 0, 1]);
  });
});

describe('часть текстуры', () => {
  it('обычная текстура: декодируется и обрезается', async () => {
    const { decodeTextureRegion } = await import('../src/texture');
    const px = new Uint8Array(4 * 4 * 4).map((_, i) => (i % 4 === 0 ? i / 4 : 255));   // B channel = texel number
    const t = { width: 4, height: 4, format: 'PF_B8G8R8A8', slices: 1, vt: null, mips: [{ width: 4, height: 4, data: { inline: px } }] };
    const img = await decodeTextureRegion(t, async () => new Uint8Array(), [0.5, 0.25, 1, 0.75], 2);
    expect([img.width, img.height]).toEqual([2, 2]);
    // RGBA after the swap: blue (texel number) ends in channel 2
    expect([img.rgba![2], img.rgba![6], img.rgba![10], img.rgba![14]]).toEqual([6, 7, 10, 11]);
  });
});

describe('запечённая растительность S.T.A.L.K.E.R. 2', () => {
  it('подкомпоненты по порядку bulk-записей и распаковка экземпляров', async () => {
    const { foliageMeshes, foliageTransforms, foliageRecordSize } = await import('../src/foliage');
    const sub = (num: number, mode: string, h8: boolean) => ({
      NumTransforms: num,
      Ranges: { MinRotation: [0, -180, 0], MaxRotation: [0, 180, 0], MinScale: [1, 1, 2], MaxScale: [2, 2, 4], MinPosition: [0, 0, 100], MaxPosition: [6350, 6350, 355], ScaleMode: `EScaleMode::${mode}`, bIsHeight8Bit: h8 },
    });
    const meshes = foliageMeshes({
      BakedFoliage: {
        TreeBakedFoliage: { HISMsOrISMs: [{ Mesh: { soft: '/Game/T/SM_tree.SM_tree' }, Subcomponents: [[], [sub(2, 'HorizontalUniform', false)], [], []] }] },
        BushBakedFoliage: { HISMsOrISMs: [{ Mesh: { soft: '/Game/T/SM_bush.SM_bush' }, Subcomponents: [[sub(1, 'Uniform', true)]] }] },
      },
    });
    expect(meshes.map((m) => [m.type, m.mesh, m.subs.map((s) => [s.cell, s.cells, s.bulk, s.scaleMode, s.height8])])).toEqual([
      ['TreeBakedFoliage', '/Game/T/SM_tree', [[1, 4, 0, 1, false]]],
      ['BushBakedFoliage', '/Game/T/SM_bush', [[0, 1, 1, 0, true]]],
    ]);
    const s = meshes[0]!.subs[0]!;
    expect(foliageRecordSize(s)).toBe(11);
    // record: yaw, pitch, roll, scale XY, scale Z, x, y, z (u16)
    const rec = (yaw: number, sxy: number, sz: number, x: number, y: number, z: number) => [yaw, 0, 0, sxy, sz, x & 255, x >> 8, y & 255, y >> 8, z & 255, z >> 8];
    const data = Uint8Array.from([...rec(255, 0, 255, 0, 0, 0), ...rec(0, 255, 0, 65535, 65535, 65535)]);
    const [a, b] = foliageTransforms(s, data, 12700);
    // cell 1 of 2×2: x + 12700; yaw +180, scale (1, 1, 4); z = 100
    expect([a![12], a![13], a![14]].map(Math.round)).toEqual([12700, 0, 100]);
    expect([a![0], a![5], a![10]].map((v) => Math.round(v!))).toEqual([-1, -1, 4]);
    expect([b![12], b![13], b![14]].map(Math.round)).toEqual([12700 + 6350, 6350, 355]);
    expect([b![0], b![10]].map((v) => Math.round(v!))).toEqual([-2, 2]);
  });
});

describe('ячейки World Partition', () => {
  it('сетка по имени ячейки', async () => {
    const { gridOf } = await import('../src/map');
    expect(gridOf('/Game/M/_Generated_/Architecture_L0_X12Y17')).toBe('Architecture');
    expect(gridOf('/Game/M/_Generated_/HLOD_Architecture_HQ_L3_X-1Y-2')).toBe('HLOD_Architecture_HQ');
    expect(gridOf('/Game/M/_Generated_/MainGrid_L0_X-25Y-40_DLAF335570')).toBe('MainGrid');
    expect(gridOf('/Game/Maps/Cell')).toBe('');
  });
});

describe('terrain chunks for streaming', () => {
  it('axis keeps the last edge when the step does not divide the size', () => {
    expect(landscapeAxis(8, 4)).toEqual([0, 4, 8]);
    expect(landscapeAxis(254, 32)).toEqual([0, 32, 64, 96, 128, 160, 192, 224, 254]);
  });
  it('resamples heights at the coarser positions', () => {
    const from = landscapeAxis(4, 1), h = new Float32Array(25).map((_, k) => (k % 5) * 10 + Math.floor(k / 5));
    const to = landscapeAxis(4, 2), r = resampleHeights(h, from, to);
    expect(Array.from(r)).toEqual([0, 20, 40, 2, 22, 42, 4, 24, 44]);
  });
  it('builds a grid with a lowered skirt ring', () => {
    const xs = [0, 1, 2], h = new Float32Array(9).fill(5), M = [100, 0, 0, 0, 0, 100, 0, 0, 0, 0, 100, 0, 1000, 2000, 0, 1];
    const m = terrainChunk('t', h, xs, M, 300, (x, y) => [x / 2, y / 2]);
    expect(m.vertexCount).toBe(9 + 8);
    expect(m.indices.length).toBe(4 * 6 + 8 * 6);
    expect(Array.from(m.pos.slice(0, 3))).toEqual([1000, 2000, 500]);
    expect(m.pos[9 * 3 + 2]).toBeCloseTo(200);   // skirt: 500 − 300
    expect(Array.from(m.uv.slice(16, 18))).toEqual([1, 1]);
    expect(m.nor[2]).toBeCloseTo(1);
    for (const i of m.indices) expect(i).toBeLessThan(m.vertexCount);
  });
  it('flips the winding for a mirrored transform', () => {
    const xs = [0, 1], h = new Float32Array(4);
    const a = terrainChunk('a', h, xs, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], 1, () => [0, 0]);
    const b = terrainChunk('b', h, xs, [1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], 1, () => [0, 0]);
    expect(Array.from(b.indices.slice(0, 3))).toEqual([a.indices[0], a.indices[2], a.indices[1]]);
  });
});
