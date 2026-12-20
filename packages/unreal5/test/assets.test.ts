import { describe, expect, it } from 'vitest';
import { unversionedHeader, writeZenPackage, ZenWriter } from '@gmvjs/test-utils/zen';
import { parseZenPackage } from '../src/zen';
import { Reader } from '../src/props';
import { decodeTexture, morton2, readTexture2D, type BulkReader } from '../src/texture';
import { readStaticMesh } from '../src/staticmesh';
import { pickBaseColor, pickNormal, staticMeshModel, textureParams } from '../src/model';

const NAMES = ['/Game/T', 'None', 'PF_B8G8R8A8', 'PF_DXT1', 'T'];
const INLINE = 0x48, SEPARATE = 0x10501;

/** An export whose properties are empty: header 0x100, then `native`. */
function pkgWith(native: ZenWriter, bulk: Array<{ offset: number; size: number; flags?: number }>) {
  const data = unversionedHeader([]).bytes(native.b).out;
  const u = writeZenPackage({ name: '/Game/T', names: NAMES.slice(1), exports: [{ name: 'T', classIndex: 0x4000000000000001n, data }], bulk });
  const pkg = parseZenPackage(u);
  const e = pkg.exports[0]!;
  const r = new Reader(pkg.bytes, e.offset, e.offset + e.size, pkg.names);
  r.u16(); // the empty property header
  return { pkg, r };
}
const fname = (w: ZenWriter, n: string) => w.u32(NAMES.indexOf(n)).u32(0);

function textureHead(w: ZenWriter, fmt: string): () => void {
  w.u32(0).u16(5).u16(5).u32(1).u32(1);
  fname(w, fmt);
  const at = w.length;
  w.u64(0);
  return () => { const v = w.length - at; for (let i = 0; i < 4; i++) w.b[at + i] = (v >>> (8 * i)) & 255; fname(w, 'None'); };
}
const platformHead = (w: ZenWriter, width: number, height: number, fmt: string) => { w.u8(0); for (let i = 0; i < 15; i++) w.u8(0); w.i32(width).i32(height).u32(1).fstring(fmt).i32(0); };

describe('Текстуры UE5', () => {
  it('обычные мипы: встроенные данные и .ubulk', async () => {
    const w = new ZenWriter();
    const end = textureHead(w, 'PF_B8G8R8A8');
    platformHead(w, 2, 1, 'PF_B8G8R8A8');
    w.i32(2);
    w.i32(0).i32(2).i32(1).i32(1);                                        // mip 0 in .ubulk (entry 0)
    w.i32(1).bytes([30, 20, 10, 255]).i32(1).i32(1).i32(1);               // mip 1 inline (entry 1)
    w.u32(0);                                                             // not virtual
    end();
    const { pkg, r } = pkgWith(w, [{ offset: 4, size: 8, flags: SEPARATE }, { offset: 0, size: 4, flags: INLINE }]);
    const t = readTexture2D(r, pkg)!;
    expect(r.p).toBe(r.end);
    expect([t.width, t.height, t.format, t.mips.length]).toEqual([2, 1, 'PF_B8G8R8A8', 2]);
    const ubulk = Uint8Array.of(9, 9, 9, 9, 3, 2, 1, 255, 6, 5, 4, 255);
    const read: BulkReader = async (f, o, n) => { expect(f).toBe('ubulk'); return ubulk.subarray(o, o + n); };
    expect(await decodeTexture(t, read)).toEqual({ width: 2, height: 1, rgba: Uint8Array.of(1, 2, 3, 255, 4, 5, 6, 255) });
    expect(await decodeTexture(t, read, 1)).toEqual({ width: 1, height: 1, rgba: Uint8Array.of(10, 20, 30, 255) });
  });

  it('виртуальная текстура: тайлы с границей, порядок Мортона', async () => {
    // 16×16 DXT1, tiles 8 px + border 4 px (16 px physical = 4×4 blocks), 2×2 tiles; each tile one solid color
    const colors = [0xf800, 0x07e0, 0x001f, 0xffff]; // by tile (x, y) row-major
    const tileBytes = 4 * 4 * 8;
    const chunk = new ZenWriter().u32(0); // codec payload
    const order = [0, 1, 2, 3].sort((a, b) => morton2(a % 2, a >> 1) - morton2(b % 2, b >> 1));
    for (const t of order) for (let b = 0; b < 16; b++) chunk.u16(colors[t]!).u16(colors[t]!).u32(0);
    const w = new ZenWriter();
    const end = textureHead(w, 'PF_DXT1');
    platformHead(w, 16, 16, 'PF_DXT1');
    w.i32(0).u32(1);                                    // no mips, virtual
    w.u32(1).u32(1).u32(1).u32(1).u32(8).u32(4);        // cooked, layers, blocks, tile, border
    w.i32(1).u32(tileBytes).u32(1).u32(16).u32(16);     // per-layer offsets, mips, size
    w.i32(1).u32(0).i32(1).u32(4);                      // chunk per mip, base offset per mip
    w.i32(1).u32(2).u32(2).u32(4).i32(1).u32(0).i32(1).u32(0); // tile offset data
    w.i32(0).i32(0).i32(0);                             // legacy arrays
    w.fstring('PF_DXT1').f32(0).f32(0).f32(0).f32(1);
    w.i32(1);
    for (let i = 0; i < 20; i++) w.u8(0);
    w.u32(chunk.length).u32(4).u8(4).u32(4).i32(0);
    end();
    const { pkg, r } = pkgWith(w, [{ offset: 0, size: chunk.length, flags: SEPARATE }]);
    const t = readTexture2D(r, pkg)!;
    expect(t.vt?.layers).toEqual(['PF_DXT1']);
    const img = await decodeTexture(t, async (_f, o, n) => chunk.out.subarray(o, o + n));
    const px = (x: number, y: number) => [...img.rgba!.subarray((y * 16 + x) * 4, (y * 16 + x) * 4 + 3)];
    expect([img.width, img.height]).toEqual([16, 16]);
    expect([px(1, 1), px(12, 2), px(3, 13), px(14, 14)]).toEqual([[255, 0, 0], [0, 255, 0], [0, 0, 255], [255, 255, 255]]);
  });
});

function meshBuffers(w: ZenWriter) {
  w.u16(0);
  w.i32(12).i32(3).i32(12).i32(3);
  for (const v of [0, 0, 0, 100, 0, 0, 0, 50, 0]) w.f32(v);
  w.u16(0).i32(1).i32(3).u32(1).u32(0);               // 1 UV channel, float UVs, packed tangents
  w.i32(8).i32(3);
  for (let i = 0; i < 3; i++) w.bytes([0, 0, 0, 0, 0, 0, 127, 0]); // TangentX, TangentZ = +Z
  w.i32(8).i32(3);
  for (const v of [0, 0, 1, 0, 0, 1]) w.f32(v);
  w.u16(0).i32(4).i32(0);                             // no colors
  w.u32(0).i32(1).i32(6).bytes([0, 0, 1, 0, 2, 0]).u32(0);
}

describe('StaticMesh UE5', () => {
  const head = (w: ZenWriter, inlined: boolean, extra: boolean) => {
    w.u32(0).u16(0).u32(1).i32(0).i32(0);
    for (let i = 0; i < 16; i++) w.u8(0);
    w.i32(0).i32(1);                                     // sockets, LODs
    w.u16(0).i32(1).i32(0).i32(0).i32(1).i32(0).i32(2);  // strip, 1 section
    for (let i = 0; i < 5; i++) w.u32(1);
    w.f32(0).u32(0).u32(inlined ? 1 : 0);
    if (extra) w.u32(0);
  };
  it('буферы внутри экспорта (с лишним полем Stalker 2) и в bulk-данных', async () => {
    for (const extra of [false, true]) {
      const w = new ZenWriter();
      head(w, true, extra);
      meshBuffers(w);
      const { pkg, r } = pkgWith(w, []);
      const sm = await readStaticMesh(r, pkg, async () => new Uint8Array());
      const L = sm.lods[0]!;
      expect([L.vertexCount, [...L.indices], [...L.pos.subarray(3, 6)], [...L.nor.subarray(0, 3)], [...L.uvs[0]!.subarray(2, 4)]]).toEqual([3, [0, 1, 2], [100, 0, 0], [0, 0, 1], [1, 0]]);
    }
    const buf = new ZenWriter(); meshBuffers(buf);
    const w = new ZenWriter(); head(w, false, false); w.i32(0);
    const { pkg, r } = pkgWith(w, [{ offset: 0, size: buf.length, flags: SEPARATE }]);
    const sm = await readStaticMesh(r, pkg, async (_f, o, n) => buf.out.subarray(o, o + n));
    const m = staticMeshModel(sm.lods[0]!, [{ path: '/Game/M_Rock', slot: 'Rock' }]);
    expect(m.meshes.map((x) => [x.name, x.texture, x.indices.length])).toEqual([['Rock', '/Game/M_Rock', 3]]);
    expect([...m.meshes[0]!.pos.subarray(6, 9)]).toEqual([0, -50, 0]); // Y mirrored
    expect(m.defaultZUp).toBe(true);
  });
});

describe('Параметры материалов', () => {
  it('базовый цвет и нормаль', () => {
    const p = textureParams({ TextureParameterValues: [
      { ParameterInfo: { Name: 'RHA .' }, ParameterValue: { ref: -3 } },
      { ParameterInfo: { Name: 'N .' }, ParameterValue: { ref: -2 } },
      { ParameterInfo: { Name: 'D .' }, ParameterValue: { ref: -1 } },
    ] });
    const withPaths = p.map((x, i) => ({ ...x, path: ['/T_rock_RHA', '/T_rock_N', '/T_rock_D'][i]! }));
    expect(pickBaseColor(withPaths)?.path).toBe('/T_rock_D');
    expect(pickNormal(withPaths)?.path).toBe('/T_rock_N');
    expect(pickBaseColor([{ name: 'Layer', path: '/T_x_BC' }])?.path).toBe('/T_x_BC');
  });
});
