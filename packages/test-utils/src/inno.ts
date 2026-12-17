// A minimal Inno Setup 5.5.7 (Unicode) installer writer for tests, from synthetic files: a loader stub with the offset table,
// setup-0 (version string + two stored header blocks) and the data — in the .exe or in slices setup-1.bin, setup-2.bin….
// Chunks: zlib (stored deflate blocks) holding several files, or stored; .exe files go through the x86 call filter (5309).
// Only what the reader needs is filled in; other header fields are zeros.

const CRC = new Uint32Array(256);
for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c >>> 0; }
const crc32 = (u: Uint8Array): number => { let c = 0xffffffff; for (const b of u) c = CRC[(c ^ b) & 0xff]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

class W {
  b: number[] = [];
  u8(v: number) { this.b.push(v & 255); return this; }
  u16(v: number) { return this.u8(v).u8(v >> 8); }
  u32(v: number) { return this.u16(v & 0xffff).u16(Math.floor(v / 65536)); }
  u64(v: number) { return this.u32(v % 2 ** 32).u32(Math.floor(v / 2 ** 32)); }
  zeros(n: number) { for (let i = 0; i < n; i++) this.u8(0); return this; }
  bytes(u: ArrayLike<number>) { for (let i = 0; i < u.length; i++) this.b.push(u[i]!); return this; }
  str(s: string) { const u = new Uint8Array(s.length * 2); for (let i = 0; i < s.length; i++) { u[2 * i] = s.charCodeAt(i) & 255; u[2 * i + 1] = s.charCodeAt(i) >> 8; } return this.u32(u.length).bytes(u); }
  get out() { return Uint8Array.from(this.b); }
}

/** A stored header block: CRC + size + "not compressed", then 4 KB pieces each with its CRC. */
function block(data: Uint8Array): Uint8Array {
  const body = new W();
  for (let p = 0; p < data.length || p === 0; p += 4096) { const piece = data.subarray(p, p + 4096); body.u32(crc32(piece)).bytes(piece); if (!data.length) break; }
  const h = new W().u32(body.b.length).u8(0).out;
  return new W().u32(crc32(h)).bytes(h).bytes(body.b).out;
}

/** zlib stream of stored deflate blocks. */
function zlibStored(u: Uint8Array): Uint8Array {
  const w = new W().u8(0x78).u8(0x01);
  for (let p = 0; p < u.length || p === 0; p += 65535) {
    const n = Math.min(65535, u.length - p);
    w.u8(p + n >= u.length ? 1 : 0).u16(n).u16(~n & 0xffff).bytes(u.subarray(p, p + n));
    if (!u.length) break;
  }
  let a = 1, b = 0;
  for (const x of u) { a = (a + x) % 65521; b = (b + a) % 65521; }
  const ad = ((b << 16) | a) >>> 0;
  return w.u8(ad >>> 24).u8(ad >>> 16).u8(ad >>> 8).u8(ad).out;
}

/** The inverse of Inno's call filter (version 3, "5309"). */
function filterCalls(src: Uint8Array): Uint8Array {
  const u = src.slice();
  for (let i = 0; i < u.length;) {
    const b = u[i++]!;
    if (b !== 0xe8 && b !== 0xe9) continue;
    if (0x10000 - ((i - 1) % 0x10000) < 5) continue;
    if (i + 4 > u.length) break;
    if (u[i + 3] === 0x00 || u[i + 3] === 0xff) {
      const addr = (i + 4) & 0xffffff, rel = u[i]! | (u[i + 1]! << 8) | (u[i + 2]! << 16);
      const v = (rel + addr) & 0xffffff;
      u[i] = v & 255; u[i + 1] = (v >> 8) & 255; u[i + 2] = (v >> 16) & 255;
      if (rel & 0x800000) u[i + 3] = ~u[i + 3]! & 255;
    }
    i += 4;
  }
  return u;
}

export interface InnoSample { exe: Uint8Array; slices: Record<string, Uint8Array> }

/**
 * An installer of `files` (destination paths such as `{app}\\data\\pak0.pak`). Files go into two chunks: .exe files into a
 * stored chunk with the call filter, the rest into one zlib chunk. With `sliceSize` the data goes to setup-1.bin, setup-2.bin…
 * of at most that many bytes each (a chunk may span slices); otherwise it is embedded in the .exe.
 */
export async function makeInnoSetup(files: Record<string, Uint8Array>, opts: { sliceSize?: number; name?: string } = {}): Promise<InnoSample> {
  const names = Object.keys(files);
  const exes = names.filter((n) => /\.exe$/i.test(n)), rest = names.filter((n) => !/\.exe$/i.test(n));
  interface Loc { chunk: number; offset: number; size: number; sha1: Uint8Array; filter: boolean; compressed: boolean }
  const locs = new Map<string, Loc>();
  const chunks: { raw: Uint8Array; compressed: boolean }[] = [];
  const addChunk = async (list: string[], compressed: boolean, filter: boolean) => {
    if (!list.length) return;
    const parts: Uint8Array[] = [];
    let off = 0;
    for (const n of list) {
      const data = files[n]!;
      const sha1 = new Uint8Array(await crypto.subtle.digest('SHA-1', data as Uint8Array<ArrayBuffer>));
      locs.set(n, { chunk: chunks.length, offset: off, size: data.length, sha1, filter, compressed });
      const stored = filter ? filterCalls(data) : data;
      parts.push(stored); off += stored.length;
    }
    const all = new Uint8Array(off);
    let o = 0;
    for (const p of parts) { all.set(p, o); o += p.length; }
    chunks.push({ raw: compressed ? zlibStored(all) : all, compressed });
  };
  await addChunk(rest, true, false);
  await addChunk(exes, false, true);
  // data stream: chunks one after another, each "zlb\x1a" + data
  const stream: number[] = [], chunkPos: number[] = [];
  for (const c of chunks) { chunkPos.push(stream.length); stream.push(0x7a, 0x6c, 0x62, 0x1a, ...c.raw); }
  const slices: Record<string, Uint8Array> = {};
  // positions of chunks: (slice, offset in the slice file) or offsets from the data start in the .exe
  const where = (pos: number): [number, number] => {
    if (!opts.sliceSize) return [0, pos];
    const per = opts.sliceSize - 12;
    return [Math.floor(pos / per), 12 + (pos % per)];
  };
  const base = opts.name ?? 'setup';
  if (opts.sliceSize) {
    const per = opts.sliceSize - 12;
    for (let s = 0, p = 0; p < stream.length; s++, p += per) {
      const part = stream.slice(p, p + per);
      slices[`${base}-${s + 1}.bin`] = new W().bytes([0x69, 0x64, 0x73, 0x6b, 0x61, 0x33, 0x32, 0x1a]).u32(12 + part.length).bytes(part).out;
    }
  }
  // header block
  const h = new W();
  const strs = ['Test Game', 'Test Game 1.0', 'TestGame', '', '', '', '', '', '', '1.0', '{pf}\\Test Game', 'Test Game', base];
  for (const s of strs) h.str(s);
  for (let i = 0; i < 32 - strs.length; i++) h.str('');
  h.u32(1).u32(0).u32(0).u32(0).u32(0).u32(0).u32(0).u32(names.length).u32(names.length).u32(0).u32(0).u32(0).u32(0).u32(0).u32(0).u32(0);
  h.zeros(20).u32(0).u32(0).u8(0).zeros(20).zeros(8).u64(0).u32(1);
  h.u8(0).u8(0).u8(0).u8(0).u8(0).u8(1).u8(0).u8(0).u8(0).u8(0).u64(0);
  h.zeros(6); // 47 option flags
  // one language
  for (let i = 0; i < 10; i++) h.str(i === 0 ? 'english' : '');
  h.u32(0x409).u32(8).u32(12).u32(12).u32(8).u8(0);
  // files
  names.forEach((n, i) => {
    h.str('').str(n).str('').str('');
    for (let k = 0; k < 6; k++) h.str('');
    h.zeros(20).u32(i).u32(0x20).u64(0).u16(0xffff).zeros(4).u8(0);
  });
  h.str('').str('').str(''); // wizard image, small image, decompressor DLL (zlib)
  // data entries
  const d = new W();
  for (const n of names) {
    const l = locs.get(n)!, [slice, off] = where(chunkPos[l.chunk]!);
    const lastSlice = where(chunkPos[l.chunk]! + 4 + chunks[l.chunk]!.raw.length - 1)[0];
    d.u32(slice).u32(lastSlice).u32(off).u64(l.offset).u64(l.size).u64(chunks[l.chunk]!.raw.length).bytes(l.sha1).zeros(8).zeros(8);
    d.u8((l.filter ? 1 << 4 : 0) | (l.compressed ? 1 << 7 : 0)).u8(0); // CallInstructionOptimized bit 4, ChunkCompressed bit 7
  }
  const id = new Uint8Array(64);
  const idText = 'Inno Setup Setup Data (5.5.7) (u)';
  for (let i = 0; i < idText.length; i++) id[i] = idText.charCodeAt(i);
  const setup0 = new W().bytes(id).bytes(block(h.out)).bytes(block(d.out)).out;
  // loader: "MZ" stub, offset table, setup-0, embedded data
  const stub = new W().u8(0x4d).u8(0x5a).zeros(0x3e);
  const tableAt = stub.b.length, tableSize = 12 + 4 * 7 + 4;
  const headerOffset = tableAt + tableSize, dataOffset = opts.sliceSize ? 0 : headerOffset + setup0.length;
  const total = headerOffset + setup0.length + (opts.sliceSize ? 0 : stream.length);
  const t = new W().bytes([0x72, 0x44, 0x6c, 0x50, 0x74, 0x53, 0xcd, 0xe6, 0xd7, 0x7b, 0x0b, 0x2a]).u32(1).u32(total).u32(0).u32(0).u32(0).u32(headerOffset).u32(dataOffset);
  t.u32(crc32(t.out));
  const exe = new W().bytes(stub.b).bytes(t.b).bytes(setup0);
  if (!opts.sliceSize) exe.bytes(stream);
  return { exe: exe.out, slices };
}
