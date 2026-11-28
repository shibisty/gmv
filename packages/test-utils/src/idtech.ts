// Synthetic id Tech files: Quake / Quake II / Quake III BSP with one textured quad, MDC, .proc + .map.
import { Bin } from './bin';

const lumpFile = (head: (b: Bin) => void, nLumps: number, lumps: Array<Uint8Array | undefined>): Uint8Array => {
  const b = new Bin();
  head(b);
  const dir = b.pos;
  b.zeros(nLumps * 8);
  const out: Array<[number, number]> = [];
  for (let i = 0; i < nLumps; i++) {
    const d = lumps[i];
    while (b.pos & 3) b.u8(0);
    out.push(d && d.length ? [b.pos, d.length] : [0, 0]);
    if (d) b.bytes(d);
  }
  const u8 = b.toU8(), dv = new DataView(u8.buffer);
  out.forEach(([o, l], i) => { dv.setInt32(dir + i * 8, o, true); dv.setInt32(dir + i * 8 + 4, l, true); });
  return u8;
};
const bytes = (f: (b: Bin) => void) => { const b = new Bin(); f(b); return b.toU8(); };
const ents = (text: string) => new TextEncoder().encode(text + '\0');

/** A 768-byte palette: index i → (i, 255 - i, 128). */
export function makePalette(): Uint8Array {
  const p = new Uint8Array(768);
  for (let i = 0; i < 256; i++) { p[i * 3] = i; p[i * 3 + 1] = 255 - i; p[i * 3 + 2] = 128; }
  return p;
}

/** The quad (0,0,0)–(16,16,0), normal +Z, texture axes s = x, t = y. */
const QUAD = [[0, 0, 0], [16, 0, 0], [16, 16, 0], [0, 16, 0]];

/** Quake BSP (29 or BSP2) with one face of texture "wall" (16×16, indices 0..255), a 2×2 lightmap and entities. */
export function makeQ1Bsp(opts: { bsp2?: boolean; entities?: string; light?: number[] } = {}): Uint8Array {
  const bsp2 = !!opts.bsp2;
  const L: Array<Uint8Array | undefined> = [];
  L[0] = ents(opts.entities ?? '{\n"classname" "worldspawn"\n"message" "test"\n}\n');
  L[1] = bytes((b) => b.f32s(0, 0, 1, 0).i32(2));
  L[2] = bytes((b) => { b.i32(1).i32(8).fixed('wall', 16).u32(16).u32(16).u32(40).u32(40 + 256).u32(40 + 320).u32(40 + 336); for (let i = 0; i < 256; i++) b.u8(i); b.zeros(64 + 16 + 4); });
  L[3] = bytes((b) => { for (const v of QUAD) b.f32s(...v); });
  L[6] = bytes((b) => b.f32s(1, 0, 0, 0, 0, 1, 0, 0).i32(0).i32(0));
  L[7] = bytes((b) => (bsp2 ? b.i32(0).i32(0).i32(0).i32(4).i32(0) : b.u16(0).u16(0).i32(0).u16(4).u16(0)).u8(0).u8(255).u8(255).u8(255).i32(0));
  L[8] = Uint8Array.from(opts.light ?? [64, 128, 192, 255]);
  L[12] = bytes((b) => { for (const [x, y] of [[0, 0], [0, 1], [1, 2], [2, 3], [3, 0]]) bsp2 ? b.u32(x!).u32(y!) : b.u16(x!).u16(y!); });
  L[13] = bytes((b) => b.i32(1).i32(2).i32(3).i32(4));
  L[14] = bytes((b) => b.f32s(0, 0, 0, 16, 16, 0, 0, 0, 0).i32(0).i32(0).i32(0).i32(0).i32(0).i32(0).i32(1));
  return lumpFile((b) => (bsp2 ? b.ascii('BSP2') : b.i32(29)), 15, L);
}

/** Quake II BSP (IBSP 38) with one face of texture "base/wall" (flags), RGB lightmap 2×2. */
export function makeQ2Bsp(opts: { flags?: number; entities?: string } = {}): Uint8Array {
  const L: Array<Uint8Array | undefined> = [];
  L[0] = ents(opts.entities ?? '{\n"classname" "worldspawn"\n}\n');
  L[1] = bytes((b) => b.f32s(0, 0, 1, 0).i32(2));
  L[2] = bytes((b) => { for (const v of QUAD) b.f32s(...v); });
  L[5] = bytes((b) => b.f32s(1, 0, 0, 0, 0, 1, 0, 0).i32(opts.flags ?? 0).i32(0).fixed('base/wall', 32).i32(-1));
  L[6] = bytes((b) => b.u16(0).u16(0).i32(0).u16(4).u16(0).u8(0).u8(255).u8(255).u8(255).i32(0));
  L[7] = Uint8Array.from([10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120]);
  L[11] = bytes((b) => { for (const [x, y] of [[0, 0], [0, 1], [1, 2], [2, 3], [3, 0]]) b.u16(x!).u16(y!); });
  L[12] = bytes((b) => b.i32(1).i32(2).i32(3).i32(4));
  L[13] = bytes((b) => b.f32s(0, 0, 0, 16, 16, 0, 0, 0, 0).i32(0).i32(0).i32(1));
  return lumpFile((b) => b.ascii('IBSP').i32(38), 19, L);
}

/** Quake II .wal: 16×16, all indices = `index`. */
export function makeWal(name: string, index = 7): Uint8Array {
  return bytes((b) => { b.fixed(name, 32).u32(16).u32(16).u32(100).u32(356).u32(420).u32(436).fixed('', 32).i32(0).i32(0).i32(0); b.bytes(new Uint8Array(256 + 64 + 16 + 4).fill(index)); });
}
/** Minimal 8-bit PCX whose last 769 bytes are 0x0C + palette (what the BSP loader reads). */
export function makeColormapPcx(): Uint8Array {
  return bytes((b) => { b.u8(10).u8(5).u8(1).u8(8).zeros(124); b.u8(0); b.u8(12).bytes(makePalette()); });
}

/** Quake III BSP (46 / 47): a planar quad (lightmap 0) and a 3×3 patch, shaders as given. */
export function makeQ3Bsp(opts: { version?: number; shaders?: string[]; entities?: string } = {}): Uint8Array {
  const shaders = opts.shaders ?? ['textures/base/wall', 'textures/base/curve'];
  const L: Array<Uint8Array | undefined> = [];
  L[0] = ents(opts.entities ?? '{\n"classname" "worldspawn"\n}\n');
  L[1] = bytes((b) => { for (const s of shaders) b.fixed(s, 64).i32(0).i32(1); });
  L[7] = bytes((b) => b.f32s(0, 0, 0, 16, 16, 16).i32(0).i32(2).i32(0).i32(0));
  const verts: number[][] = [];
  for (const [x, y, z] of QUAD) verts.push([x!, y!, z!, x! / 16, y! / 16, x! / 16, y! / 16, 0, 0, 1]);
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) verts.push([i * 8, j * 8, i === 1 && j === 1 ? 8 : 0, i / 2, j / 2, 0, 0, 0, 0, 1]);
  L[10] = bytes((b) => { for (const v of verts) b.f32s(...v).u8(255).u8(255).u8(255).u8(255); });
  L[11] = bytes((b) => { for (const i of [0, 1, 2, 0, 2, 3]) b.i32(i); });
  L[13] = bytes((b) => {
    // shader, fog, type, firstVert, numVerts, firstIndex, numIndexes, lmNum, lmX, lmY, lmW, lmH, origin[3], vecs[9], patchW, patchH
    b.i32(0).i32(-1).i32(1).i32(0).i32(4).i32(0).i32(6).i32(0).zeros(4 * 16).i32(0).i32(0);
    b.i32(1).i32(-1).i32(2).i32(4).i32(9).i32(0).i32(0).i32(-1).zeros(4 * 16).i32(3).i32(3);
  });
  L[14] = new Uint8Array(128 * 128 * 3).fill(100);
  return lumpFile((b) => b.ascii('IBSP').i32(opts.version ?? 46), 17, L);
}

/** RTCW MDC: one triangle, frame 0 = base frame, frame 1 = base + compressed offset (+1 unit in X: byte 147). */
export function makeMdc(): Uint8Array {
  const b = new Bin();
  const nV = 3, nF = 2;
  b.ascii('IDPC').i32(2).fixed('test', 64).i32(0).i32(nF).i32(0).i32(1).i32(0).i32(112).i32(112).i32(112).i32(112).i32(0);
  const s0 = b.pos;
  const oT = 124, oSh = oT + 12, oSt = oSh + 68, oX = oSt + nV * 8, oC = oX + nV * 8, oFB = oC + nV * 4, oFC = oFB + nF * 2, end = oFC + nF * 2;
  b.ascii('IDPC').fixed('tri', 64).i32(0).i32(1).i32(1).i32(1).i32(nV).i32(1).i32(oT).i32(oSh).i32(oSt).i32(oX).i32(oC).i32(oFB).i32(oFC).i32(end);
  b.i32(0).i32(1).i32(2).fixed('models/test/skin', 64).i32(0);
  b.f32s(0, 0, 1, 0, 0, 1);
  for (const [x, y, z] of [[0, 0, 0], [64, 0, 0], [0, 64, 0]]) b.i16(x! * 64).i16(y! * 64).i16(z! * 64).i16(0);
  for (let v = 0; v < nV; v++) b.u32((147) | (127 << 8) | (127 << 16));
  b.i16(0).i16(0).i16(-1).i16(0);
  if (b.pos - s0 !== end) throw new Error('mdc layout');
  return b.toU8();
}

/** Doom 3 / Quake 4 .proc: one area quad and one entity model (a triangle). */
export function makeProc(q4 = false): string {
  const v = (a: number[]) => `( ${a.join(' ')}${q4 ? ' 255 255 255 255' : ''} )`;
  const head = q4 ? 'PROC "4"\n\n12345\n' : 'mapProcFile003\n';
  const sky = q4 ? ' /* sky */ 0' : '';
  return `${head}
model { /* name = */ "_area0" /* numSurfaces = */ 2${sky}
/* surface 0 */ { "textures/base/floor" /* numVerts = */ 4 /* numIndexes = */ 6
${v([0, 0, 0, 0, 0, 0, 0, 1])} ${v([64, 0, 0, 1, 0, 0, 0, 1])} ${v([64, 64, 0, 1, 1, 0, 0, 1])} ${v([0, 64, 0, 0, 1, 0, 0, 1])}
0 1 2 0 2 3
}
/* surface 1 */ { "textures/skies/space" /* numVerts = */ 3 /* numIndexes = */ 3
${v([0, 0, 100, 0, 0, 0, 0, -1])} ${v([10, 0, 100, 0, 0, 0, 0, -1])} ${v([0, 10, 100, 0, 0, 0, 0, -1])}
0 1 2
}
}
model { /* name = */ "func_static_1" /* numSurfaces = */ 1${sky}
/* surface 0 */ { "textures/base/crate" /* numVerts = */ 3 /* numIndexes = */ 3
${v([1, 0, 0, 0, 0, 0, 0, 1])} ${v([0, 1, 0, 1, 0, 0, 0, 1])} ${v([0, 0, 1, 0, 1, 0, 0, 1])}
0 1 2
}
}
interAreaPortals { 1 0 }
nodes { 1 ( 0 0 1 0 ) -1 -1 }
`;
}
export const PROC_MAP = `Version 2
// entity 0
{
"classname" "worldspawn"
// primitive 0
{
 brushDef3
 {
  ( 0 0 1 0 ) ( ( 1 0 0 ) ( 0 1 0 ) ) "textures/base/floor" 0 0 0
 }
}
}
// entity 1
{
"classname" "func_static"
"name" "func_static_1"
"model" "func_static_1"
"origin" "100 0 0"
"rotation" "0 1 0 -1 0 0 0 0 1"
}
`;
