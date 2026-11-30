// Unreal Engine 1: old packages (null-terminated names before version 64), LodMesh with packed frame vertices,
// wedges and animation sequences, UE1 procedural textures.
import { describe, expect, it } from 'vitest';
import { UPackage, readProps } from '../src/ue2pkg';
import { readUe1Mesh } from '../src/ue1mesh';
import { defaultsAt } from '../src/ue1class';
import { makeUe2Package, W } from '@gmvjs/test-utils/ue2';

const pack = (x: number, y: number, z: number) => ((x & 0x7ff) | ((y & 0x7ff) << 11) | ((z & 0x3ff) << 22)) | 0;

/** LodMesh (version 68): 2 frames of 3 vertices, one face, sequence "Wave". */
function lodMesh(ni: (s: string) => number): Uint8Array {
  const w = new W().idx(ni('None'));
  const prim = () => { for (let i = 0; i < 6; i++) w.f32(0); w.u8(1); for (let i = 0; i < 4; i++) w.f32(0); };
  prim();
  const frames = [[[0, 0, 0], [10, 0, 0], [0, 10, 0]], [[0, 0, 0], [10, 0, 0], [0, 10, 5]]];
  w.i32(0).idx(6); for (const f of frames) for (const v of f) w.i32(pack(v[0]!, v[1]!, v[2]!)); // Verts (lazy)
  w.i32(0).idx(0); // Tris (lazy)
  w.idx(1).idx(ni('Wave')).idx(ni('None')).i32(0).i32(2).idx(0).f32(10); // AnimSeqs
  w.i32(0).idx(0); // Connects (lazy)
  prim();
  w.i32(0).idx(0); // VertLinks (lazy)
  w.idx(0); // Textures
  w.idx(0).idx(0); // BoundingBoxes, BoundingSpheres
  w.i32(3).i32(2).i32(0).i32(0); // FrameVerts, AnimFrames, AND/OR flags
  w.f32(1).f32(1).f32(2).f32(0).f32(0).f32(0).i32(0).i32(0).i32(0); // Scale, Origin, RotOrigin
  w.i32(0).i32(0).idx(0); // CurPoly, CurVertex, TextureLOD
  w.idx(0).idx(0); // CollapsePointThus, FaceLevel
  w.idx(1).u16(0).u16(1).u16(2).u16(0); // Faces
  w.idx(0); // CollapseWedgeThus
  w.idx(3).u16(0).u8(0).u8(0).u16(1).u8(255).u8(0).u16(2).u8(0).u8(255); // Wedges
  w.idx(1).i32(0).i32(0); // Materials
  w.idx(0).i32(3).i32(0); // SpecialFaces, ModelVerts, SpecialVerts
  return w.u;
}

describe('Unreal Engine 1', () => {
  it('reads null-terminated names of version 61 packages', () => {
    const u = makeUe2Package(['None', 'Core', 'Package', 'Crypt'], [], [{ cls: 0, name: 'Crypt', body: (ni) => new W().idx(ni('None')).u }], 61, 0);
    const p = UPackage.fromBytes(u, 'Crypt.utx');
    expect(p.ver).toBe(61);
    expect(p.names).toEqual(['None', 'Core', 'Package', 'Crypt']);
  });

  it('reads a LodMesh with frames, wedges and sequences', async () => {
    const names = ['None', 'Core', 'Engine', 'Class', 'LodMesh', 'Wave', 'Cube'];
    const u = makeUe2Package(names, [['Core', 'Class', 0, 'LodMesh']], [{ cls: -1, name: 'Cube', body: lodMesh }], 68, 0);
    const p = UPackage.fromBytes(u, 'Test.u');
    const e = p.exports[0]!, r = await p.reader(e);
    readProps(p, r);
    const m = await readUe1Mesh(p, e, r);
    expect(m.frameVerts).toBe(3);
    expect(m.frames).toBe(2);
    expect(m.seqs).toEqual([{ name: 'Wave', group: 'None', start: 0, frames: 2, rate: 10 }]);
    expect(m.tris).toHaveLength(1);
    expect(m.tris[0]!.uv).toEqual([0, 0, 255, 0, 0, 255]);
    // frame 2, vertex 3: z = 5 · Scale.Z (2)
    expect(m.verts[(3 + 2) * 3 + 2]).toBeCloseTo(10, 5);
  });

  it('class defaults: the earliest tag list that runs to the end of the export, with declared property names only', () => {
    const names = ['None', 'Mesh', 'DrawType', 'Junk'];
    const pkg = { ver: 68, lic: 0, names, name: (i: number) => names[i] ?? `name#${i}` } as unknown as UPackage;
    // bytecode-like bytes (contain the index of "Junk", which is not a property), then Mesh = object 5, DrawType = 2, None
    const u8 = Uint8Array.from([0x24, 0x03, 0x05, 0x00, 0x2a, 0x01, 0x05, 0x05, 0x02, 0x01, 0x02, 0x00]);
    const d = defaultsAt(pkg, u8, new Set(['mesh', 'drawtype']))!;
    expect([...d.keys()]).toEqual(['Mesh', 'DrawType']);
    expect(d.get('Mesh')!.value).toBe(5);
    expect(d.get('DrawType')!.value).toBe(2);
  });
});
