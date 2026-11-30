import { describe, expect, it } from 'vitest';
import { GsMemory, gsAddr, readTexture, PSMCT16, PSMCT32, PSMT4, PSMT8 } from '../src/gs';
import { decodeBatch, packetBatches, stripTriangles } from '../src/vif';
import { mulRows, placeFixed } from '../src/unit';

describe('Black (PS2)', () => {
  it('GS address functions: block and column layouts of PSMCT32, PSMCT16, PSMT8, PSMT4', () => {
    // PSMCT32: second word of the first row is word 1, the first word of row 1 is word 2; the block to the right is block 1
    expect([gsAddr(PSMCT32, 0, 1, 1, 0), gsAddr(PSMCT32, 0, 1, 0, 1), gsAddr(PSMCT32, 0, 1, 8, 0), gsAddr(PSMCT32, 0, 1, 0, 8)]).toEqual([4, 8, 256, 512]);
    // PSMCT16: pixel 8 of a row sits in the upper half of word 0; the block below is block 1
    expect([gsAddr(PSMCT16, 0, 1, 8, 0), gsAddr(PSMCT16, 0, 1, 1, 0), gsAddr(PSMCT16, 0, 1, 0, 8)]).toEqual([2, 4, 256]);
    // PSMT8: rows 2-3 of a column are shifted by half a column, bytes 1/3
    expect([gsAddr(PSMT8, 0, 2, 1, 0), gsAddr(PSMT8, 0, 2, 0, 2), gsAddr(PSMT8, 0, 2, 4, 2), gsAddr(PSMT8, 0, 2, 0, 10)]).toEqual([4, 33, 1, 161]);
    // PSMT4 (nibble addresses): the same in nibbles, columns of 128
    expect([gsAddr(PSMT4, 0, 2, 1, 0), gsAddr(PSMT4, 0, 2, 0, 2), gsAddr(PSMT4, 0, 2, 31, 0), gsAddr(PSMT4, 0, 2, 0, 10)]).toEqual([8, 65, 110, 321]);
  });

  it('upload as PSMCT32, sample as PSMT8 with a 256-colour CLUT (entries 8-15 and 16-23 swap)', () => {
    const gs = new GsMemory();
    // 16×16 8-bit texture uploaded through the GIF as a 8×8 PSMCT32 rectangle: write directly via the address functions
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) gs.write(PSMT8, 0, 1, x, y, (y * 16 + x) & 255);
    for (let i = 0; i < 256; i++) gs.write(PSMCT32, 32, 1, i % 16, Math.floor(i / 16), (0x80 << 24) | i);
    const rgba = readTexture(gs, { tbp: 0, tbw: 1, psm: PSMT8, w: 16, h: 16, cbp: 32, cpsm: PSMCT32 });
    // index 8 → CLUT entry stored at position 16; alpha 0x80 → 255
    expect(Array.from(rgba.subarray(8 * 4, 8 * 4 + 4))).toEqual([16, 0, 0, 255]);
    expect(rgba[16 * 4]).toBe(8);
    expect(rgba[3 * 4]).toBe(3);
  });

  it('GIF: A+D registers then an IMAGE transfer land through BITBLTBUF/TRXPOS/TRXREG', () => {
    const q: number[] = [];
    const qw = (a: number, b: number, c: number, d: number) => q.push(a, b, c, d);
    qw(3, 0x10000000, 0xe, 0); // GIFtag: NLOOP 3, PACKED, NREG 1, A+D
    qw(0, 0x00010000 | 5, 0x50, 0); // BITBLTBUF: DBP 5, DBW 1, PSMCT32
    qw(0, 0, 0x51, 0); // TRXPOS 0,0
    qw(2, 1, 0x52, 0); // TRXREG 2×1
    qw(1, 0x08000000, 0, 0); // IMAGE, NLOOP 1
    qw(0x11223344, 0x55667788, 0, 0);
    const data = new Uint8Array(Uint32Array.from(q).buffer), gs = new GsMemory();
    gs.runGif(data, 0, data.length);
    expect(gs.uploads).toEqual([{ dbp: 5, dbw: 1, dpsm: 0, dx: 0, dy: 0, w: 2, h: 1 }]);
    expect([gs.read(PSMCT32, 5, 1, 0, 0), gs.read(PSMCT32, 5, 1, 1, 0)]).toEqual([0x11223344, 0x55667788]);
  });

  it('VIF batch: V4-16 positions (÷128, ADC in W), V2-16 UV (÷4096), V4-8 colours; strips skip ADC vertices', () => {
    const w: number[] = [];
    // DMA ret tag (qwc filled below), then VIF: STMOD, STCYCL 1/3, UNPACK V4-16 ×4 @0, V2-16 ×4 @1, V4-8 ×4 @2, ITOP 4
    const body: number[] = [];
    const u32 = (x: number) => { body.push(x & 255, (x >>> 8) & 255, (x >>> 16) & 255, (x >>> 24) & 255); };
    const s16 = (x: number) => { body.push(x & 255, (x >> 8) & 255); };
    u32(0x05000000); u32(0x01000103); u32(0x6d048000);
    [[0, 0, 0, 0], [128, 0, 0, 0], [0, 256, 0, 0], [128, 256, 0, -32768]].forEach((p) => p.forEach(s16));
    u32(0x65048001); [[0, 0], [4096, 0], [0, 4096], [4096, 4096]].forEach((p) => p.forEach(s16));
    u32(0x6e048002); for (let i = 0; i < 4; i++) body.push(64, 64, 64, 128);
    u32(0x04000004);
    while ((body.length + 8) % 16) u32(0);
    const qwc = (body.length + 8) / 16 - 1;
    w.push(qwc & 255, (qwc >> 8) & 255, 0, 0x60, 0, 0, 0, 0, ...body);
    const d = Uint8Array.from(w), [b] = packetBatches(d, 0);
    const v = decodeBatch(d, b!)!;
    expect([v.count, v.fixed, Array.from(v.pos.subarray(3, 9)), Array.from(v.skip)]).toEqual([4, true, [1, 0, 0, 0, 2, 0], [0, 0, 0, 1]]);
    expect(Array.from(v.uv.subarray(2, 6))).toEqual([1, 0, 0, 1]);
    expect(Array.from(v.color!.subarray(0, 4))).toEqual([64, 64, 64, 128]);
    expect(stripTriangles(Uint8Array.from([0, 0, 0, 0, 1, 1, 0]), 7)).toEqual([0, 1, 2, 2, 1, 3, 4, 5, 6]);
  });

  it('world batches: 16-bit positions shifted by the 128 m cell that fits the part box', () => {
    const v = { pos: Float32Array.from([-60, 1, 10, -20, 2, 12]), fixed: true, skip: new Uint8Array(2), uv: new Float32Array(4), uv2: null, color: null, count: 2 };
    placeFixed(v, { min: [60, 0, 0], max: [110, 5, 20], packets: [] });
    expect(Array.from(v.pos)).toEqual([68, 1, 10, 108, 2, 12]);
  });

  it('node matrices: row vectors, child · parent', () => {
    const parent = [1, 0, 0, 0, 1, 0, 0, 0, 1, 10, 0, 0], child = [0, 0, -1, 0, 1, 0, 1, 0, 0, 0, 2, 0];
    expect(mulRows(child, parent)).toEqual([0, 0, -1, 0, 1, 0, 1, 0, 0, 10, 2, 0]);
  });
});
