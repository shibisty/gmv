// IoStore containers of Unreal Engine 5 (.utoc table + .ucas data, version 8 = UE 5.3+; older versions 3…7 as well):
// chunk ids, offsets in the uncompressed stream, compression blocks (Oodle and others), directory index with file
// names, per-chunk hashes (BLAKE3-160). Encrypted containers (AES key) are not supported. Compressed blocks go through
// decompressors registered by name (the unreal5 engine registers Oodle from @gmvjs/codecs).
import { decompressor } from '@gmvjs/core/plugin';
import { blake3 } from './blake3';

export class IoStoreError extends Error {}
const fail = (what: string): never => { throw new IoStoreError(`IoStore: ${what}`); };

const MAGIC = '-==--==--==--==-';
/** EIoChunkType (UE 5). */
export const ChunkType = {
  ExportBundleData: 1, BulkData: 2, OptionalBulkData: 3, MemoryMappedBulkData: 4, ScriptObjects: 5,
  ContainerHeader: 6, ExternalFile: 7, ShaderCodeLibrary: 8, ShaderCode: 9, PackageStoreEntry: 10,
} as const;
const FLAG_COMPRESSED = 1, FLAG_ENCRYPTED = 2, FLAG_INDEXED = 8;

export interface IoChunk {
  /** 12-byte FIoChunkId: 8-byte id (package id for packages), u16 index, padding, type. */
  id: Uint8Array;
  type: number;
  /** Offset and size in the container's uncompressed stream. */
  offset: number;
  size: number;
  /** File name from the directory index ('' when none). */
  path: string;
}

export interface IoBlock { offset: number; compressed: number; size: number; method: number }

export interface Utoc {
  version: number;
  flags: number;
  blockSize: number;
  partitionSize: number;
  partitionCount: number;
  containerId: bigint;
  chunks: IoChunk[];
  blocks: IoBlock[];
  /** Compression method names; index 0 is "none". */
  methods: string[];
  /** 20-byte chunk hashes (null for versions without them). */
  hashes: Uint8Array[] | null;
  mountPoint: string;
}

const u8 = (b: Uint8Array, p: number): number => b[p]!;
const u32 = (b: Uint8Array, p: number) => (b[p]! | (b[p + 1]! << 8) | (b[p + 2]! << 16) | (b[p + 3]! << 24)) >>> 0;
const u40be = (b: Uint8Array, p: number) => b[p]! * 2 ** 32 + ((b[p + 1]! << 24) >>> 0) + (b[p + 2]! << 16) + (b[p + 3]! << 8) + b[p + 4]!;
const u40le = (b: Uint8Array, p: number) => u32(b, p) + b[p + 4]! * 2 ** 32;
const u24 = (b: Uint8Array, p: number) => b[p]! | (b[p + 1]! << 8) | (b[p + 2]! << 16);

/** FString: i32 length (negative = UTF-16), with a terminating zero. */
function fstring(b: Uint8Array, p: number): [string, number] {
  const n = u32(b, p) | 0;
  p += 4;
  if (n === 0) return ['', p];
  if (n > 0) return [new TextDecoder('latin1').decode(b.subarray(p, p + n - 1)), p + n];
  const m = -n;
  let s = '';
  for (let i = 0; i < m - 1; i++) s += String.fromCharCode(b[p + i * 2]! | (b[p + i * 2 + 1]! << 8));
  return [s, p + m * 2];
}

export const isUtoc = (head: Uint8Array): boolean => head.length >= 16 && String.fromCharCode(...head.subarray(0, 16)) === MAGIC;

export function parseUtoc(b: Uint8Array): Utoc {
  if (!isUtoc(b)) fail('не .utoc');
  const version = u8(b, 16), hdrSize = u32(b, 20), ec = u32(b, 24), cbec = u32(b, 28), cbes = u32(b, 32);
  const mnc = u32(b, 36), mnl = u32(b, 40), blockSize = u32(b, 44), dis = u32(b, 48);
  const partitionCount = version >= 4 ? Math.max(1, u32(b, 52)) : 1;
  const containerId = new DataView(b.buffer, b.byteOffset).getBigUint64(56, true);
  const flags = u8(b, 80);
  const seeds = version >= 5 ? u32(b, 84) : 0;
  const partitionSize = version >= 4 ? Number(new DataView(b.buffer, b.byteOffset).getBigUint64(88, true)) : Infinity;
  const noHash = version >= 6 ? u32(b, 96) : 0;
  if (cbes !== 12) fail(`размер блока ${cbes}`);
  if (flags & FLAG_ENCRYPTED) fail('контейнер зашифрован (нужен AES-ключ игры)');
  let p = hdrSize;
  const ids: Uint8Array[] = [];
  for (let i = 0; i < ec; i++, p += 12) ids.push(b.subarray(p, p + 12));
  const chunks: IoChunk[] = [];
  for (let i = 0; i < ec; i++, p += 10) {
    const id = ids[i]!;
    chunks.push({ id, type: id[11]!, offset: u40be(b, p), size: u40be(b, p + 5), path: '' });
  }
  p += seeds * 4 + noHash * 4; // perfect hash seeds and chunks without a perfect hash
  const blocks: IoBlock[] = [];
  for (let i = 0; i < cbec; i++, p += 12) blocks.push({ offset: u40le(b, p), compressed: u24(b, p + 5), size: u24(b, p + 8), method: u8(b, p + 11) });
  const methods = ['None'];
  for (let i = 0; i < mnc; i++, p += mnl) {
    const raw = b.subarray(p, p + mnl);
    const z = raw.indexOf(0);
    methods.push(new TextDecoder().decode(z < 0 ? raw : raw.subarray(0, z)));
  }
  let mountPoint = '';
  if (flags & FLAG_INDEXED && dis > 0) mountPoint = readDirectoryIndex(b.subarray(p, p + dis), chunks);
  p += dis;
  // chunk metas: FIoChunkHash (32 bytes before v8, 20 since) + flags (u8, 3 bytes of padding since v8)
  let hashes: Uint8Array[] | null = null;
  const metaSize = ec > 0 ? (b.length - p) / ec : 0;
  if (metaSize === 24 || metaSize === 33) {
    hashes = [];
    for (let i = 0; i < ec; i++, p += metaSize) hashes.push(b.subarray(p, p + 20));
  }
  return { version, flags, blockSize, partitionSize, partitionCount, containerId, chunks, blocks, methods, hashes, mountPoint };
}

/** FIoDirectoryIndexResource: mount point, directory tree, files (user data = chunk index), string table. */
function readDirectoryIndex(b: Uint8Array, chunks: IoChunk[]): string {
  let p = 0;
  const [mount, p1] = fstring(b, p);
  p = p1;
  const nd = u32(b, p); p += 4;
  const dirs = new Uint32Array(nd * 4);
  for (let i = 0; i < nd * 4; i++, p += 4) dirs[i] = u32(b, p);
  const nf = u32(b, p); p += 4;
  const files = new Uint32Array(nf * 3);
  for (let i = 0; i < nf * 3; i++, p += 4) files[i] = u32(b, p);
  const ns = u32(b, p); p += 4;
  const names: string[] = [];
  for (let i = 0; i < ns; i++) { const [s, q] = fstring(b, p); names.push(s); p = q; }
  const NONE = 0xffffffff;
  const root = mount.replace(/^(\.\.\/)+/, '');
  const walk = (d: number, prefix: string): void => {
    for (; d !== NONE; d = dirs[d * 4 + 2]!) {
      const nameIdx = dirs[d * 4]!;
      const path = nameIdx === NONE ? prefix : prefix + names[nameIdx]! + '/';
      for (let f = dirs[d * 4 + 3]!; f !== NONE; f = files[f * 3 + 1]!) {
        const c = chunks[files[f * 3 + 2]!];
        if (c) c.path = path + names[files[f * 3]!]!;
      }
      const child = dirs[d * 4 + 1]!;
      if (child !== NONE) walk(child, path);
    }
  };
  if (nd > 0) walk(0, root);
  return mount;
}

/** Reads ranges of a .ucas partition. */
export type RangeReader = (offset: number, size: number) => Promise<Uint8Array>;

export class IoStoreReader {
  readonly toc: Utoc;
  private readonly parts: RangeReader[];
  /** Chunk lookup by its 12-byte id (hex). */
  private byId: Map<string, number> | null = null;

  constructor(toc: Utoc, partitions: RangeReader[]) {
    this.toc = toc;
    this.parts = partitions;
  }

  index(id: Uint8Array): number {
    if (!this.byId) {
      this.byId = new Map();
      this.toc.chunks.forEach((c, i) => this.byId!.set(hex(c.id), i));
    }
    return this.byId.get(hex(id)) ?? -1;
  }

  /** Chunk bytes; `verify` checks them against the hash from the .utoc. */
  async read(index: number, verify = false): Promise<Uint8Array> {
    const c = this.toc.chunks[index] ?? fail(`нет чанка ${index}`);
    const data = await this.readRange(index, 0, c.size);
    if (verify && this.toc.hashes && !equal(blake3(data, 20), this.toc.hashes[index]!)) fail(`хеш чанка ${index} не совпал`);
    return data;
  }

  /** `size` bytes of a chunk from `from`: only the compression blocks covering the range are read. */
  async readRange(index: number, from: number, size: number): Promise<Uint8Array> {
    const { toc } = this;
    const c = toc.chunks[index] ?? fail(`нет чанка ${index}`);
    if (from < 0 || size < 0 || from + size > c.size) fail(`диапазон ${from}+${size} вне чанка ${index} (${c.size})`);
    if (size === 0) return new Uint8Array(0);
    const start = c.offset + from;
    const first = Math.floor(start / toc.blockSize), last = Math.floor((start + size - 1) / toc.blockSize);
    const out = new Uint8Array((last - first + 1) * toc.blockSize);
    let o = 0;
    const partOf = (i: number) => (Number.isFinite(toc.partitionSize) ? Math.floor(toc.blocks[i]!.offset / toc.partitionSize) : 0);
    // neighbouring blocks are read at once
    for (let i = first; i <= last;) {
      const part = partOf(i);
      let j = i;
      while (j < last && partOf(j + 1) === part && toc.blocks[j + 1]!.offset === toc.blocks[j]!.offset + align16(toc.blocks[j]!.compressed)) j++;
      const bStart = toc.blocks[i]!.offset, bEnd = toc.blocks[j]!.offset + align16(toc.blocks[j]!.compressed);
      const reader = this.parts[part] ?? fail(`нет части контейнера ${part}`);
      const raw = await reader(bStart - part * (Number.isFinite(toc.partitionSize) ? toc.partitionSize : 0), bEnd - bStart);
      for (let k = i; k <= j; k++) {
        const blk = toc.blocks[k]!;
        const src = raw.subarray(blk.offset - bStart, blk.offset - bStart + blk.compressed);
        if (blk.method === 0) out.set(src.subarray(0, blk.size), o);
        else {
          const name = toc.methods[blk.method] ?? '?';
          const f = decompressor(name) ?? fail(`нет распаковщика ${name} (зарегистрируйте движок unreal5 или @gmvjs/codecs/oodle)`);
          out.set(f(src, blk.size), o);
        }
        o += blk.size;
      }
      i = j + 1;
    }
    const skip = start - first * toc.blockSize;
    return out.subarray(skip, skip + size);
  }
}

const align16 = (n: number) => (n + 15) & ~15;
const equal = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);
export const hex = (u: Uint8Array): string => Array.from(u, (x) => x.toString(16).padStart(2, '0')).join('');
