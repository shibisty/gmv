import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { oodleDecompress, OodleError } from '../src/index';

const pattern = (n: number) => Uint8Array.from({ length: n }, (_, i) => (i * 7) % 253);

describe('Oodle: служебные пути потока', () => {
  it('несжатый блок', () => {
    const data = pattern(1000);
    expect(oodleDecompress(Uint8Array.from([0x4c, 0x06, ...data]), 1000)).toEqual(data);
  });
  it('квант-заливка и сохранённый квант', () => {
    expect(oodleDecompress(Uint8Array.from([0x0c, 0x06, 0x07, 0xff, 0xff, 0x55]), 5000)).toEqual(new Uint8Array(5000).fill(0x55));
    const data = pattern(300), n = data.length - 1;
    expect(oodleDecompress(Uint8Array.from([0x0c, 0x06, n >> 16, (n >> 8) & 255, n & 255, ...data]), 300)).toEqual(data);
    // with checksums: 3 more header bytes
    expect(oodleDecompress(Uint8Array.from([0x0c, 0x86, n >> 16, (n >> 8) & 255, n & 255, 1, 2, 3, ...data]), 300)).toEqual(data);
  });
  it('два блока по 256 КБ', () => {
    const a = pattern(0x40000);
    const out = oodleDecompress(Uint8Array.from([0x4c, 0x06, ...a, 0x0c, 0x06, 0x07, 0xff, 0xff, 0x11]), 0x40000 + 100);
    expect(out.subarray(0, 0x40000)).toEqual(a);
    expect(out.subarray(0x40000)).toEqual(new Uint8Array(100).fill(0x11));
  });
  it('квант больше блока — ошибка', () => {
    const n = 99;
    expect(() => oodleDecompress(Uint8Array.from([0x0c, 0x06, 0, 0, n, ...pattern(n + 1)]), 40)).toThrow(/размер кванта/);
  });
  it('другие кодеки и битые данные — OodleError', () => {
    expect(() => oodleDecompress(Uint8Array.from([0x0c, 0x0a, 0, 0, 0]), 10)).toThrow(/Mermaid/);
    expect(() => oodleDecompress(Uint8Array.from([0x0c, 0x0c, 0, 0, 0]), 10)).toThrow(/Leviathan/);
    expect(() => oodleDecompress(Uint8Array.from([0x00, 0x06]), 10)).toThrow(OodleError);
    expect(() => oodleDecompress(Uint8Array.from([0x4c, 0x06, 1, 2]), 10)).toThrow(/обрываются/);
    expect(() => oodleDecompress(Uint8Array.from([0x0c, 0x06, 0, 0, 4, 0x80, 0, 0, 1, 2]), 10)).toThrow(/повреждённые/);
  });
});

// Kraken streams are checked on the ooz test set (Silesia corpus compressed with Kraken; not in the repository):
// OOZ_TESTDATA=/path/to/ooz/testdata npx vitest run packages/codecs
const dir = process.env.OOZ_TESTDATA;
describe.skipIf(!dir || !existsSync(dir))('Oodle Kraken: тестовый набор ooz', () => {
  const files = dir && existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.kraken')) : [];
  it.each(files)('%s', (f) => {
    const b = readFileSync(`${dir}/${f}`);
    const big = b.readBigUInt64LE(0), hs = big >= 0x10000000000n ? 4 : 8;
    const size = hs === 8 ? Number(big) : b.readUInt32LE(0);
    const out = oodleDecompress(new Uint8Array(b.buffer, b.byteOffset + hs, b.length - hs), size);
    expect(createHash('md5').update(out).digest('hex')).toBe(MD5[f]);
  });
});

// md5 of the Silesia files (tar members of mozilla/samba/xml pass their header checksums)
const MD5: Record<string, string> = {
  'dickens.kraken': '88334708559f6db57d79096bc0aca07e', 'mozilla.kraken': 'c7789a2097f1ff944b0c737430a339b3',
  'mr.kraken': '38e623e3093b7bf2003ca4b1bbc19927', 'nci.kraken': '31f85bc8706f3c921104e7c169e2e2e1',
  'ooffice.kraken': '573c4ae915e36631d8f2dcffb9b9b66d', 'osdb.kraken': 'e734b0c48e6a982adfb5802da3032ecd',
  'reymont.kraken': 'd8f54d78105079775f32d76dc55fc671', 'samba.kraken': '154eaea7ea70e89f6339ff0abf4112ca',
  'sao.kraken': '79e95a22e18cd82b7e42bf91b380d30b', 'webster.kraken': '474931ad907ac27bf962c75ded46c069',
  'x-ray.kraken': '9baec32ad14ec3eff487d254382cb91c', 'xml.kraken': '9b09c0c80104adb8aae910b7d7db003e',
};
