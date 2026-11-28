import { describe, expect, it } from 'vitest';
import { makeM3G } from '@gmvjs/test-utils/m3g';
import { readM3G, T } from '../src/m3g';
import { decodeImage2D, m3gModel } from '../src/scene';
import { gallery, identify, parseManifest } from '../src/jar';
import { memFolder } from '@gmvjs/test-utils/folder';

describe('M3G', () => {
  for (const compress of [false, true])
    it(`reads objects of ${compress ? 'a zlib' : 'an uncompressed'} section`, async () => {
      const f = await readM3G(makeM3G({ compress }));
      expect(f.version).toBe('1.0');
      expect(f.authoring).toBe('gmv test');
      expect(f.objects.map((o) => o?.type)).toEqual([undefined, T.Header, T.Image2D, T.Texture2D, T.Appearance, T.VertexArray, T.VertexArray, T.VertexBuffer,
        T.TriangleStripArray, T.Mesh, T.KeyframeSequence, T.AnimationController, T.AnimationTrack, T.Group, T.World]);
    });

  it('builds the scene: delta-decoded, scaled and biased positions, strip triangles, texture, node animation', async () => {
    const m = m3gModel(await readM3G(makeM3G({ compress: true })));
    expect(m.meshes).toHaveLength(1);
    const q = m.meshes[0]!;
    expect(Array.from(q.pos)).toEqual([1, 0, 0, 2, 0, 0, 2, 1, 0, 1, 1, 0]);
    expect(Array.from(q.indices)).toEqual([0, 1, 2, 2, 1, 3]);
    expect(Array.from(q.uv)).toEqual([0, 0, 1, 0, 1, 1, 0, 1]);
    expect(Array.from(q.image!.rgba!.slice(0, 8))).toEqual([255, 0, 0, 255, 0, 255, 0, 255]);
    expect(m.motions).toHaveLength(1);
    const sk = m.skeleton!;
    sk.pose(m.motions[0]!, 0.5, false);
    // the group moved halfway up: the mesh node (child) world translation is (0, 5, 0)
    const meshNode = q.bone[0]!;
    expect(Array.from(sk.skinV[meshNode]!.slice(12, 15)).map((v) => Math.round(v * 1000) / 1000)).toEqual([0, 5, 0]);
  });

  it('decodes palette images', () => {
    const img = decodeImage2D({ type: T.Image2D, index: 1, userID: 0, tracks: [], format: 99, width: 2, height: 1, palette: Uint8Array.from([1, 2, 3, 4, 5, 6]), pixels: Uint8Array.from([1, 0]) });
    expect(Array.from(img!.rgba!)).toEqual([4, 5, 6, 255, 1, 2, 3, 255]);
  });
});

describe('Java ME games', () => {
  it('parses manifest attributes with continuation lines', () => {
    const m = parseManifest('MIDlet-Name: Test Game\r\nMIDlet-Description: a very long\r\n  description\r\nMIDlet-1: Game, /icon.png, Main\r\n');
    expect(m.get('MIDlet-Name')).toBe('Test Game');
    expect(m.get('MIDlet-Description')).toBe('a very long description');
  });

  it('identifies the game, its APIs and M3G files; lines models up', async () => {
    const { archive } = memFolder({
      'meta-inf/manifest.mf': 'MIDlet-Name: Test Game\nMIDlet-Vendor: gmv\nMIDlet-Version: 1.2\nMIDlet-1: Test, /icon.png, Main\nMicroEdition-Profile: MIDP-2.0\n',
      'main.class': 'xxjavax/microedition/m3g/Graphics3Dxx com/nokia/mid/ui',
      'models/a.m3g': makeM3G(), 'b': makeM3G(),
    });
    const g = await identify(archive, new Map([['MIDlet-Version', '1.3']]));
    expect(g).toMatchObject({ name: 'Test Game', vendor: 'gmv', version: '1.3', icon: 'icon.png', profile: 'MIDP-2.0' });
    expect(g.apis).toEqual(['M3G (JSR-184)', 'Nokia UI']);
    expect(g.m3g.sort()).toEqual(['b', 'models/a.m3g']);
    const one = m3gModel(await readM3G(makeM3G()));
    const two = gallery([{ label: 'a', model: one }, { label: 'b', model: m3gModel(await readM3G(makeM3G())) }]);
    expect(two.meshes).toHaveLength(2);
    expect(two.motions.map((x) => x.name)).toEqual(['a · анимация 1', 'b · анимация 1']);
    expect(two.bounds.max[0]! - two.bounds.min[0]!).toBeGreaterThan(2);
  });
});
