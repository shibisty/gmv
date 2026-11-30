import { describe, expect, it } from 'vitest';
import { bpeDecode } from '../src/bpe';
import { parseMdl, parsePolys } from '../src/mdl';
import { decodeTexture, readTexTable, tableSpan } from '../src/tex';
import type { PeImage } from '../src/pe';

describe('Sega Rally Championship (PC)', () => {
  it('byte pair encoding: pair table with skipped codes, nested pairs expand left to right', () => {
    // skip codes 0..0x7f (they stand for themselves), 0x80 = "ab", 0x81 = 0x80 + "c", skip the rest; 4 packed bytes
    const src = Uint8Array.from([255, 0x61, 0x62, 0, 0x80, 0x63, 253, 0, 4, 0x81, 0x80, 0x78, 0x81]);
    expect(new TextDecoder().decode(bpeDecode(src, 0, src.length))).toBe('abcabxabc');
  });

  it('polygons: bit 0 — triangle, vertex references ×16; a reference past the points stops the parse', () => {
    const w = new DataView(new ArrayBuffer(22));
    [0x1094, 0x8421, 0, 16, 32, 48, 0x1095, 0x7fff, 16, 32, 48].forEach((v, i) => w.setUint16(i * 2, v, true));
    const p = parsePolys(new Uint8Array(w.buffer), 0, 2, 4)!;
    expect(p.map((x) => x.idx)).toEqual([[0, 1, 2, 3], [1, 2, 3]]);
    expect(parsePolys(new Uint8Array(w.buffer), 0, 2, 3)).toBeNull();
  });

  it('object block found through the relocations: counts, points, polygons, texture table; VDP1 table and a 4-bit texture', () => {
    const img = new Uint8Array(0x200), dv = new DataView(img.buffer), base = 0x400000;
    dv.setUint16(0x10, 4, true); dv.setUint16(0x12, 1, true); // counts
    dv.setUint32(0x14, base + 0x40, true); dv.setUint32(0x18, base + 0x60, true); dv.setUint32(0x1c, base + 0x80, true); dv.setInt32(0x20, -1, true);
    [0, 0, 0, 100, 0, 0, 100, 0, 100, 0, 0, 100].forEach((v, i) => dv.setInt16(0x40 + i * 2, v, true));
    [0x1054, 8, 0, 16, 32, 48].forEach((v, i) => dv.setUint16(0x60 + i * 2, v, true));
    dv.setUint32(0x80, 1, true); dv.setUint16(0x88, 0x1488, true); dv.setUint16(0x8a, 0, true); dv.setUint16(0x8c, 0, true); dv.setUint16(0x8e, (1 << 8) | 2, true);
    const pe: PeImage = { image: img, base, relocs: new Set([0x14, 0x18, 0x1c]), sections: [{ name: '.data', va: 0, size: 0x200 }] };
    const [b] = parseMdl(pe);
    expect([b!.points.length / 3, b!.polys[0]!.idx, b!.texTable, b!.normals]).toEqual([4, [0, 1, 2, 3], 0x80, null]);
    const t = readTexTable(img, 0x80);
    expect(t).toEqual([{ pmod: 0x1488, colr: 0, srca: 0, w: 8, h: 2 }]);
    expect(tableSpan(t)).toEqual({ texBase: 0, texBytes: 8, lutBase: 0, lutBytes: 32 });
    // Saturn layout: big-endian palette, left pixel in the high nibble; index 0 transparent
    const lut = new Uint8Array(32); lut[2] = 0x80; lut[3] = 0x1f; // colour 1 = red
    const tex = new Uint8Array(8); tex[0] = 0x10;
    const sat = decodeTexture(t[0]!, { tex, lut, saturn: true }, 0, 0)!;
    expect(Array.from(sat.rgba.subarray(0, 8))).toEqual([255, 0, 0, 255, 0, 0, 0, 0]);
    // PC layout: little-endian palette, left pixel in the low nibble
    const lutPc = new Uint8Array(32); lutPc[2] = 0x1f; lutPc[3] = 0x80;
    const pc = decodeTexture(t[0]!, { tex: Uint8Array.from([0x01, 0, 0, 0, 0, 0, 0, 0]), lut: lutPc, saturn: false }, 0, 0)!;
    expect(Array.from(pc.rgba.subarray(0, 8))).toEqual([255, 0, 0, 255, 0, 0, 0, 0]);
  });
});
