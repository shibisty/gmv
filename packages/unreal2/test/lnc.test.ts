import { describe, expect, it } from 'vitest';
import { linearBlob, linearLogName, scanLinear } from '../src/lnc';

const X = 0x58;
const tok = (v: number) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255, X];
const utf16 = (s: string) => [...s].flatMap((c) => [c.charCodeAt(0), 0]);

describe('Splinter Cell: Double Agent linear streams', () => {
  it('log + stream: a file record, a sized piece [start, end) and an unsized memory block rebuild the file', async () => {
    // the log: file record, a piece (start 2, end 7), then a memory block (no start / end), then more values
    const head = [...tok(0x13d5), ...utf16('..\\Maps\\a.unr'), 0, 0, 0, 0];
    const hdr = [1, 0x43, 1, 0, 0];
    const h: number[] = [...head, ...tok(2), ...tok(7)];
    const ref1 = h.length; h.push(...tok(0)); // patched below: the position in the stream
    h.push(...tok(10), ...tok(4));
    const ref2 = h.length; h.push(...tok(0));
    h.push(...tok(3), ...tok(4));
    // the stream: the same with the data in place of the references
    const u: number[] = [...hdr];
    const pos1 = hdr.length + ref1;
    u.push(...h.slice(0, ref1), ...[72, 69, 76, 76, 79]);
    const pos2 = pos1 + 5 + (ref2 - ref1 - 5);
    u.push(...h.slice(ref1 + 5, ref2), ...[9, 9, 9, 9, 9, 9, 9], ...h.slice(ref2 + 5));
    h.splice(ref1, 4, ...tok(pos1).slice(0, 4));
    h.splice(ref2, 4, ...tok(pos2).slice(0, 4));
    const stream = new Blob([Uint8Array.from(u)]);
    const files = await scanLinear(Uint8Array.from(h), stream);
    expect(files.map((f) => [f.path, f.size, f.chunks])).toEqual([['Maps/a.unr', 7, [{ off: 2, src: pos1, len: 5 }]]]);
    const b = new Uint8Array(await linearBlob(stream, files[0]!).arrayBuffer());
    expect(Array.from(b)).toEqual([0, 0, 72, 69, 76, 76, 79]);
  });

  it('log names next to the streams', () => {
    expect([linearLogName('02_Jail_01.ulnc'), linearLogName('X_Texture.tlnc'), linearLogName('Common.lin')]).toEqual(['02_Jail_01.hlnc', 'X_Texture.hlnc', 'Common.hln']);
  });
});
