// Unreal Engine 3 (UT3, version 512): package summary and tables, FName-tagged properties, a Texture2D with an
// inline G8 mip.
import { describe, expect, it } from 'vitest';
import { Reader3, UPackage3, objectBody, type Export3 } from '../src/ue3pkg';
import { parseCustomChar, parseUStruct } from '../src/ue3char';
import { decodeTexture3 } from '../src/ue3tex';
import { unpackPosition3 } from '../src/ue3skel';
import { untileXenon, xenonBlockXY } from '../src/xenon';
import { vec3 } from '../src/ue3xf';

class W {
  b: number[] = [];
  constructor(public be = false) {}
  u8(v: number) { this.b.push(v & 255); return this; }
  u16(v: number) { return this.be ? this.u8(v >> 8).u8(v) : this.u8(v).u8(v >> 8); }
  i32(v: number) { for (let i = 0; i < 4; i++) this.u8(v >>> (8 * (this.be ? 3 - i : i))); return this; }
  f32(v: number) { const d = new DataView(new ArrayBuffer(4)); d.setFloat32(0, v, !this.be); for (let i = 0; i < 4; i++) this.u8(d.getUint8(i)); return this; }
  str(s: string) { this.i32(s.length + 1); for (const c of s) this.u8(c.charCodeAt(0)); return this.u8(0); }
  bytes(a: ArrayLike<number>) { for (let i = 0; i < a.length; i++) this.u8(a[i]!); return this; }
}

function makePackage(opt: { ver?: number; be?: boolean } = {}): Uint8Array {
  const ver = opt.ver ?? 512, be = !!opt.be;
  const names = ['None', 'Core', 'Engine', 'Package', 'Class', 'Texture2D', 'T_Test', 'SizeX', 'SizeY', 'Format', 'IntProperty', 'ByteProperty', 'PF_G8', 'EPixelFormat'];
  const ni = (s: string) => names.indexOf(s);
  const fname = (w: W, s: string) => w.i32(ni(s)).i32(0);
  // object body: NetIndex, properties, SourceArt (unused bulk), 1 mip (inline 2×2 G8)
  const body = new W(be).i32(-1);
  for (const [k, v] of [['SizeX', 2], ['SizeY', 2]] as const) { fname(body, k); fname(body, 'IntProperty'); body.i32(4).i32(0).i32(v); }
  fname(body, 'Format'); fname(body, 'ByteProperty'); body.i32(8).i32(0);
  if (ver >= 633) fname(body, 'EPixelFormat'); // enum name in the tag
  fname(body, 'PF_G8');
  fname(body, 'None');
  body.i32(0x20).i32(0).i32(0).i32(0);
  if (be) {
    // Xbox 360: the 2×2 mip is stored tiled, padded to a 4 KB page
    const t = new Uint8Array(4096);
    for (let i = 0; i < 4096; i++) { const [x, y] = xenonBlockXY(i, 32, 1); if (x < 2 && y < 2) t[i] = [10, 20, 30, 40][y * 2 + x]!; }
    body.i32(1).i32(0).i32(4096).i32(4096).i32(0).bytes(t).i32(2).i32(2);
  } else body.i32(1).i32(0).i32(4).i32(4).i32(0).bytes([10, 20, 30, 40]).i32(2).i32(2);
  const w = new W(be);
  w.i32(0x9e2a83c1).i32(ver).i32(0).str('None').i32(0);
  const fixups: Record<string, number> = {};
  const slot = (k: string) => { fixups[k] = w.b.length; w.i32(0); };
  w.i32(names.length); slot('no'); w.i32(1); slot('eo'); w.i32(1); slot('io'); w.i32(0);
  if (ver >= 623) w.i32(0).i32(0).i32(0);
  if (ver >= 584) w.i32(0);
  for (let i = 0; i < 16; i++) w.u8(0);
  w.i32(1).i32(1).i32(names.length).i32(0);
  w.i32(3487).i32(57).i32(0).i32(0);
  const set = (k: string, v: number) => { const p = fixups[k]!; for (let i = 0; i < 4; i++) w.b[p + i] = (v >>> (8 * (be ? 3 - i : i))) & 255; };
  set('no', w.b.length);
  for (const n of names) { w.str(n); w.i32(0).i32(0); }
  set('io', w.b.length);
  fname(w, 'Core'); fname(w, 'Class'); w.i32(0); fname(w, 'Texture2D');
  const bodyOff = w.b.length; w.bytes(body.b);
  set('eo', w.b.length);
  w.i32(-1).i32(0).i32(0); fname(w, 'T_Test'); w.i32(0).i32(0).i32(0).i32(body.b.length).i32(bodyOff);
  if (ver < 543) w.i32(0);
  w.i32(0).i32(0); for (let i = 0; i < 16; i++) w.u8(0);
  w.i32(0); // package flags (475+)
  return Uint8Array.from(w.b);
}

import { deflateSync } from 'node:zlib';

/** A package compressed as a whole (Xbox 360 Core.xxx): one chunk header, the block sizes, the blocks (here zlib). */
function wholeCompressed(pkg: Uint8Array, be: boolean): Uint8Array {
  const block = 0x20000, parts: Uint8Array[] = [];
  for (let o = 0; o < pkg.length; o += block) parts.push(new Uint8Array(deflateSync(pkg.subarray(o, o + block))));
  const w = new W(be).i32(0x9e2a83c1).i32(block).i32(parts.reduce((a, p) => a + p.length, 0)).i32(pkg.length);
  parts.forEach((p, i) => w.i32(p.length).i32(Math.min(block, pkg.length - i * block)));
  for (const p of parts) w.bytes(p);
  return Uint8Array.from(w.b);
}

describe('Unreal Engine 3 packages', () => {
  it('Xbox 360: big-endian package v756 (cross-level guid tables, thumbnail table), also compressed as a whole', async () => {
    for (const data of [makePackage({ ver: 756, be: true }), wholeCompressed(makePackage({ ver: 756, be: true }), true)]) {
      const p = await UPackage3.fromBytes(data, 'Test.xxx');
      expect([p.ver, p.le]).toEqual([756, false]);
      expect(p.exports.map((e) => [e.name, e.className])).toEqual([['T_Test', 'Texture2D']]);
      const e = p.exports[0]!, props = objectBody(await p.reader(e), e);
      expect(props.get('SizeX')?.value).toBe(2);
      expect(props.get('Format')?.value).toBe('PF_G8');
      const t = await decodeTexture3(p, e);
      expect(Array.from(t.rgba.filter((_, i) => i % 4 === 0))).toEqual([10, 20, 30, 40]);
    }
  });

  it('Xbox 360 tiling: every stored block lands on its own texel; 16-bit words swapped', () => {
    for (const bpp of [1, 4, 8, 16]) {
      const seen = new Set<number>();
      for (let i = 0; i < 64 * 64; i++) { const [x, y] = xenonBlockXY(i, 64, bpp); expect(x < 64 && y < 64).toBe(true); seen.add(y * 64 + x); }
      expect(seen.size).toBe(64 * 64);
    }
    // a DXT1 block (8 bytes) of a 1×1-block surface: words byte-swapped back to little-endian
    const src = new Uint8Array(32 * 32 * 8);
    const [x0, y0] = [0, 0]; let at = -1;
    for (let i = 0; i < 1024; i++) { const [x, y] = xenonBlockXY(i, 32, 8); if (x === x0 && y === y0) at = i; }
    src.set([0x12, 0x34, 0x56, 0x78, 0x9a, 0xbc, 0xde, 0xf0], at * 8);
    expect(Array.from(untileXenon(src, 1, 1, 8, 2))).toEqual([0x34, 0x12, 0x78, 0x56, 0xbc, 0x9a, 0xf0, 0xde]);
  });

  it('Xbox 360 packed skin positions: X:11 Y:11 Z:10 from the high bits, scaled around the origin', () => {
    const v = ((1023 << 21) | ((-1023 & 0x7ff) << 10) | (511 & 0x3ff)) >>> 0;
    expect(unpackPosition3(v, false, [2, 3, 4], [10, 20, 30])).toEqual([12, 17, 34]);
    const pc = ((511 << 22) | ((-1023 & 0x7ff) << 11) | 1023) >>> 0;
    expect(unpackPosition3(pc, true, [2, 3, 4], [10, 20, 30])).toEqual([12, 17, 34]);
  });

  it('reads tables and properties', async () => {
    const p = await UPackage3.fromBytes(makePackage(), 'Test.upk');
    expect(p.ver).toBe(512);
    expect(p.exports.map((e) => [e.name, e.className])).toEqual([['T_Test', 'Texture2D']]);
    const e = p.exports[0]!, props = objectBody(await p.reader(e), e);
    expect(props.get('SizeX')?.value).toBe(2);
    expect(props.get('Format')?.value).toBe('PF_G8');
  });

  it('decodes an inline mip', async () => {
    const p = await UPackage3.fromBytes(makePackage(), 'Test.upk');
    const t = await decodeTexture3(p, p.exports[0]!);
    expect([t.width, t.height]).toEqual([2, 2]);
    expect(Array.from(t.rgba.subarray(0, 8))).toEqual([10, 10, 10, 255, 20, 20, 20, 255]);
  });

  it('component header: TemplateOwnerClass, TemplateName for class-default subobjects, then NetIndex', () => {
    const names = ['None', 'Scale', 'FloatProperty'];
    const pkg = { ver: 512, names, objName: (ref: number) => (ref === 1 ? 'Default__InterpActor' : 'PersistentLevel') } as unknown as UPackage3;
    const body = (template: boolean) => {
      const w = new W().i32(-77);
      if (template) w.i32(1).i32(0);
      w.i32(-1).i32(1).i32(0).i32(2).i32(0).i32(4).i32(0).f32(2.5).i32(0).i32(0);
      return new Uint8Array(w.b);
    };
    const exp = (outer: number): Export3 => ({ classIndex: -1, superIndex: 0, outer, name: 'StaticMeshComponent0', archetype: 0, flags: 0, flagsHi: 0, size: 0, offset: 0, className: 'StaticMeshComponent' });
    expect(objectBody(new Reader3(body(false), pkg), exp(2)).get('Scale')?.value).toBe(2.5);
    expect(objectBody(new Reader3(body(true), pkg), exp(1)).get('Scale')?.value).toBe(2.5);
  });

  it('Xbox 360 actor state frame (RF_HasStack): Node, StateNode, ProbeMask u64, LatentAction u16, Offset; Location in big-endian', () => {
    const names = ['None', 'Location', 'StructProperty', 'Vector'];
    const pkg = { ver: 756, le: false, names, objName: () => 'PersistentLevel', objClass: () => 'Level' } as unknown as UPackage3;
    const w = new W(true).i32(-92).i32(-92).i32(0x10000008).i32(0x00410000).u16(0).i32(-1).i32(846);
    w.i32(1).i32(0).i32(2).i32(0).i32(12).i32(0).i32(3).i32(0).f32(1).f32(-2).f32(3.5).i32(0).i32(0);
    const exp: Export3 = { classIndex: -1, superIndex: 0, outer: 1, name: 'StaticMeshActor_1', archetype: 0, flags: 0, flagsHi: 0x02070001, size: 0, offset: 0, className: 'StaticMeshActor' };
    const props = objectBody(new Reader3(new Uint8Array(w.b), pkg), exp);
    expect(vec3(props, 'Location', [0, 0, 0])).toEqual([1, -2, 3.5]);
  });

  it('DefaultCustomChar.ini: parts by family and slot, X shoulder pads split into L and R, NONE skipped', () => {
    expect(parseUStruct('(A="x,y",B=(C=1,D=true),E=Z)')).toEqual({ A: 'x,y', B: { C: '1', D: 'true' }, E: 'Z' });
    const ini = [
      '[UTGame.UTCustomChar_Data]',
      'Parts=(Part=PART_Head,ObjectName="CH_Fam.Mesh.SK_Head02",PartID="B",FamilyID="FAM")',
      'Parts=(Part=PART_Torso,ObjectName="CH_Fam.Mesh.SK_Torso01",PartID="A",FamilyID="FAM")',
      'Parts=(Part=PART_ShoPad,ObjectName="CH_Fam.Mesh.SK_XShoPad01",PartID="A",FamilyID="FAM")',
      'Parts=(Part=PART_Helmet,ObjectName="",PartID="NONE",FamilyID="FAM")',
      'Characters=(CharName="Bob",Description="<Strings:X.Y>",Faction="Team",CharData=(FamilyID="FAM",HeadID="B",HelmetID="NONE",TorsoID="A",ShoPadID="A",bHasLeftShoPad=false,bHasRightShoPad=true),AIData=(Accuracy=0.5))',
    ].join('\r\n');
    const [c] = parseCustomChar(ini);
    expect(c).toEqual({ name: 'Bob', faction: 'Team', family: 'FAM', parts: [
      { part: 'Torso', path: 'CH_Fam.Mesh.SK_Torso01' }, { part: 'Head', path: 'CH_Fam.Mesh.SK_Head02' }, { part: 'RShoPad', path: 'CH_Fam.Mesh.SK_RShoPad01' },
    ] });
  });
});
