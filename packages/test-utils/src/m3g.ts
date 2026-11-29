// Synthetic M3G (JSR-184) files: a World with a Group (animated translation) holding a textured quad Mesh.
import { deflateSync } from 'node:zlib';
import { Bin } from './bin';

const ID = [0xab, 0x4a, 0x53, 0x52, 0x31, 0x38, 0x34, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a];

const adler32 = (u8: Uint8Array) => { let a = 1, b = 0; for (const x of u8) { a = (a + x) % 65521; b = (b + a) % 65521; } return ((b << 16) | a) >>> 0; };

function section(objects: Uint8Array, compress: boolean): Uint8Array {
  const data = compress ? deflateSync(objects) : objects;
  const b = new Bin();
  b.u8(compress ? 1 : 0).u32(13 + data.length).u32(objects.length).bytes(data);
  const head = b.toU8();
  return new Bin().bytes(head).u32(adler32(head)).toU8();
}
const obj = (type: number, f: (b: Bin) => void) => { const d = new Bin(); f(d); const u = d.toU8(); return new Bin().u8(type).u32(u.length).bytes(u).toU8(); };
/** Object3D: userID, animation tracks, no user parameters. */
const o3d = (b: Bin, id: number, tracks: number[] = []) => { b.u32(id).u32(tracks.length); for (const t of tracks) b.u32(t); b.u32(0); };
/** Transformable with an optional translation; Node fields after it. */
const node = (b: Bin, id: number, tr: number[] | null, tracks: number[] = []) => {
  o3d(b, id, tracks);
  if (tr) b.u8(1).f32s(...tr).f32s(1, 1, 1).f32(0).f32s(0, 0, 1); else b.u8(0);
  b.u8(0); // no general matrix
  b.u8(1).u8(1).u8(255).i32(-1).u8(0); // rendering, picking, alpha, scope, no alignment
};

/**
 * Object indices: 1 header, 2 Image2D, 3 Texture2D, 4 Appearance, 5 positions, 6 texcoords, 7 VertexBuffer,
 * 8 TriangleStripArray, 9 Mesh, 10 KeyframeSequence, 11 AnimationController, 12 AnimationTrack, 13 Group, 14 World.
 */
export function makeM3G(opts: { compress?: boolean } = {}): Uint8Array {
  const head = obj(0, (b) => { b.u8(1).u8(0).u8(0).u32(0).u32(0).bytes(new TextEncoder().encode('gmv test\0')); });
  const objs: Uint8Array[] = [];
  // 2: Image2D RGB 2×2: red, green, blue, white
  objs.push(obj(10, (b) => { o3d(b, 0); b.u8(99).u8(0).u32(2).u32(2).u32(0).u32(12).bytes(Uint8Array.from([255, 0, 0, 0, 255, 0, 0, 0, 255, 255, 255, 255])); }));
  // 3: Texture2D (Transformable without transforms)
  objs.push(obj(17, (b) => { o3d(b, 0); b.u8(0).u8(0).u32(2).u8(0).u8(0).u8(0).u8(228).u8(241).u8(241).u8(208).u8(210); }));
  // 4: Appearance
  objs.push(obj(3, (b) => { o3d(b, 0); b.u8(0).u32(0).u32(0).u32(0).u32(0).u32(1).u32(3); }));
  // 5: positions, int16 ×3, delta-encoded quad (0,0,0) (2,0,0) (2,2,0) (0,2,0)
  objs.push(obj(20, (b) => { o3d(b, 0); b.u8(2).u8(3).u8(1).u16(4); for (const v of [0, 0, 0, 2, 0, 0, 0, 2, 0, -2, 0, 0]) b.i16(v); }));
  // 6: texcoords, int8 ×2
  objs.push(obj(20, (b) => { o3d(b, 0); b.u8(1).u8(2).u8(0).u16(4); for (const v of [0, 0, 1, 0, 1, 1, 0, 1]) b.u8(v); }));
  // 7: VertexBuffer: positions ×0.5 + (1,0,0), texcoords ×1
  objs.push(obj(21, (b) => { o3d(b, 0); b.u8(255).u8(255).u8(255).u8(255).u32(5).f32s(1, 0, 0).f32(0.5).u32(0).u32(0).u32(1).u32(6).f32s(0, 0, 0).f32(1); }));
  // 8: TriangleStripArray: implicit indices from 0, one strip of 4
  objs.push(obj(11, (b) => { o3d(b, 0); b.u8(0).u32(0).u32(1).u32(4); }));
  // 9: Mesh
  objs.push(obj(14, (b) => { node(b, 9, null); b.u32(7).u32(1).u32(8).u32(4); }));
  // 10: KeyframeSequence: linear, loop, float, 1000 ms, translation (0,0,0) → (0,10,0)
  objs.push(obj(19, (b) => { o3d(b, 0); b.u8(176).u8(193).u8(0).u32(1000).u32(0).u32(1).u32(3).u32(2).u32(0).f32s(0, 0, 0).u32(1000).f32s(0, 10, 0); }));
  // 11: AnimationController
  objs.push(obj(1, (b) => { o3d(b, 0); b.f32(1).f32(1).i32(0).i32(0).f32(0).i32(0); }));
  // 12: AnimationTrack: TRANSLATION
  objs.push(obj(2, (b) => { o3d(b, 0); b.u32(10).u32(11).u32(275); }));
  // 13: Group with the mesh, animated
  objs.push(obj(9, (b) => { node(b, 13, [0, 0, 0], [12]); b.u32(1).u32(9); }));
  // 14: World
  objs.push(obj(22, (b) => { node(b, 14, null); b.u32(1).u32(13).u32(0).u32(0); }));
  const all = new Bin();
  for (const o of objs) all.bytes(o);
  const out = new Bin().bytes(Uint8Array.from(ID)).bytes(section(head, false)).bytes(section(all.toU8(), !!opts.compress)).toU8();
  // header TotalFileSize (the checksum of the header section is not checked by the reader)
  new DataView(out.buffer, out.byteOffset).setUint32(29, out.length, true);
  return out;
}
