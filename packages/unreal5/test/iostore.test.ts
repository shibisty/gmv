import { describe, expect, it } from 'vitest';
import { registerDecompressors } from '@gmvjs/core/plugin';
import { writeIoStore } from '@gmvjs/test-utils/iostore';
import { blake3 } from '../src/blake3';
import { IoStoreReader, isUtoc, parseUtoc } from '../src/iostore';

const hex = (u: Uint8Array) => Buffer.from(u).toString('hex');
const pattern = (n: number) => Uint8Array.from({ length: n }, (_, i) => i % 251);

describe('BLAKE3', () => {
  // official test vectors (input: bytes 0..250 repeated)
  const V: Array<[number, string]> = [
    [0, 'af1349b9f5f9a1a6a0404dea36dcc9499bcb25c9adc112b7cc9a93cae41f3262'],
    [1, '2d3adedff11b61f14c886e35afa036736dcd87a74d27b5c1510225d0f592e213'],
    [64, '4eed7141ea4a5cd4b788606bd23f46e212af9cacebacdc7d1f4c6dc7f2511b98'],
    [65, 'de1e5fa0be70df6d2be8fffd0e99ceaa8eb6e8c93a63f2d8d1c30ecb6b263dee'],
    [1024, '42214739f095a406f3fc83deb889744ac00df831c10daa55189b5d121c855af7'],
    [1025, 'd00278ae47eb27b34faecf67b4fe263f82d5412916c1ffd97c8cb7fb814b8444'],
    [2049, '5f4d72f40d7a5f82b15ca2b2e44b1de3c2ef86c426c95c1af0b6879522563030'],
    [3073, '7124b49501012f81cc7f11ca069ec9226cecb8a2c850cfe644e327d22d3e1cd3'],
    [8193, 'bab6c09cb8ce8cf459261398d2e7aef35700bf488116ceb94a36d0f5f1b7bc3b'],
    [31744, '62b6960e1a44bcc1eb1a611a8d6235b6b4b78f32e7abc4fb4c6cdcce94895c47'],
    [102400, 'bc3e3d41a1146b069abffad3c0d44860cf664390afce4d9661f7902e7943e085'],
  ];
  it.each(V)('%i байт', (n, h) => {
    expect(hex(blake3(pattern(n)))).toBe(h);
    expect(hex(blake3(pattern(n), 20))).toBe(h.slice(0, 40));
  });
});

// test "compression": run-length pairs (count, byte), registered as a decompressor by name
const rleCompress = (u: Uint8Array) => {
  const o: number[] = [];
  for (let i = 0; i < u.length;) { let n = 1; while (n < 255 && u[i + n] === u[i]) n++; o.push(n, u[i]!); i += n; }
  return Uint8Array.from(o);
};
const rleDecompress = (u: Uint8Array, size: number) => {
  const o = new Uint8Array(size); let p = 0;
  for (let i = 0; i < u.length; i += 2) { o.fill(u[i + 1]!, p, p + u[i]!); p += u[i]!; }
  return o;
};

function open(chunks: Parameters<typeof writeIoStore>[0], opts: Parameters<typeof writeIoStore>[1] = {}) {
  const { utoc, ucas } = writeIoStore(chunks, { hash: (u) => blake3(u, 20), ...opts });
  const toc = parseUtoc(utoc);
  return { toc, r: new IoStoreReader(toc, [async (o, n) => ucas.slice(o, o + n)]) };
}

describe('IoStore', () => {
  const zeros = new Uint8Array(150000).fill(7);
  const chunks = [
    { path: 'Maps/Test.umap', type: 1, data: pattern(3000) },
    { path: 'Meshes/SM_Box.uasset', type: 1, data: pattern(70000) },
    { path: 'Meshes/SM_Box.ubulk', type: 2, data: zeros },
    { path: '', type: 6, data: pattern(10) },
    { path: 'Meshes/Sub/T_A.uasset', type: 1, data: new Uint8Array(0) },
  ];

  it('заголовок, чанки и пути из индекса каталогов', () => {
    const { toc } = open(chunks);
    expect(isUtoc(writeIoStore(chunks).utoc)).toBe(true);
    expect(toc.version).toBe(8);
    expect(toc.mountPoint).toBe('../../../Game/Content/');
    expect(toc.chunks.map((c) => c.path)).toEqual([
      'Game/Content/Maps/Test.umap', 'Game/Content/Meshes/SM_Box.uasset', 'Game/Content/Meshes/SM_Box.ubulk', '', 'Game/Content/Meshes/Sub/T_A.uasset',
    ]);
    expect(toc.chunks.map((c) => c.type)).toEqual([1, 1, 2, 6, 1]);
    expect(toc.hashes).toHaveLength(5);
  });

  it('чтение несжатых чанков через несколько блоков, проверка хеша', async () => {
    const { r } = open(chunks);
    for (let i = 0; i < chunks.length; i++) expect(await r.read(i, true)).toEqual(chunks[i]!.data);
    expect(r.index(r.toc.chunks[2]!.id)).toBe(2);
  });

  it('сжатые блоки идут через зарегистрированный распаковщик', async () => {
    registerDecompressors({ testrle: rleDecompress });
    const { r, toc } = open(chunks, { method: { name: 'TestRle', compress: rleCompress } });
    expect(toc.methods).toEqual(['None', 'TestRle']);
    expect(toc.blocks.some((b) => b.method === 1)).toBe(true);
    expect(await r.read(2, true)).toEqual(zeros);
    expect(await r.read(1, true)).toEqual(chunks[1]!.data);
  });

  it('без распаковщика Oodle — понятная ошибка; неверный хеш и шифрование — ошибки', async () => {
    const z = open([{ path: 'a', type: 1, data: zeros }], { method: { name: 'Oodle', compress: rleCompress } });
    await expect(z.r.read(0)).rejects.toThrow(/нет распаковщика Oodle/);
    const { utoc, ucas } = writeIoStore([{ path: 'a', type: 1, data: pattern(100) }], { hash: () => new Uint8Array(20).fill(1) });
    const r = new IoStoreReader(parseUtoc(utoc), [async (o, n) => ucas.slice(o, o + n)]);
    expect(await r.read(0)).toEqual(pattern(100));
    await expect(r.read(0, true)).rejects.toThrow(/хеш/);
    expect(() => parseUtoc(writeIoStore([{ path: 'a', type: 1, data: pattern(1) }], { encrypted: true }).utoc)).toThrow(/зашифрован/);
  });
});
