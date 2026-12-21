import { describe, expect, it } from 'vitest';
import { landscapeGrid, landscapeMesh } from '../src/landscape';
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
