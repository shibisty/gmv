// A minimal IoStore container writer for tests (.utoc version 8 + .ucas, one partition), from synthetic chunks: chunk ids,
// offsets/lengths, compression blocks (stored or a test "compression" method), directory index, chunk metas.

export interface IoTestChunk {
  /** File path inside the mount point ('' = no name in the directory index). */
  path: string;
  type: number;
  data: Uint8Array;
  /** 8-byte id (default: the chunk number). */
  id?: bigint;
}

export interface IoTestOptions {
  blockSize?: number;
  mountPoint?: string;
  /** A compression method: blocks are compressed with it (the reader needs a decompressor of the same name). */
  method?: { name: string; compress(u: Uint8Array): Uint8Array };
  /** Chunk hash (20 bytes); zeros by default. */
  hash?(u: Uint8Array): Uint8Array;
  encrypted?: boolean;
}

class W {
  b: number[] = [];
  u8(v: number) { this.b.push(v & 255); return this; }
  u32(v: number) { for (let i = 0; i < 4; i++) this.b.push((v >>> (8 * i)) & 255); return this; }
  u64(v: number | bigint) { const x = BigInt(v); for (let i = 0n; i < 8n; i++) this.b.push(Number((x >> (8n * i)) & 255n)); return this; }
  be40(v: number) { for (let i = 4; i >= 0; i--) this.b.push(Math.floor(v / 2 ** (8 * i)) & 255); return this; }
  le(v: number, n: number) { for (let i = 0; i < n; i++) this.b.push(Math.floor(v / 2 ** (8 * i)) & 255); return this; }
  bytes(u: ArrayLike<number>) { for (let i = 0; i < u.length; i++) this.b.push(u[i]!); return this; }
  zeros(n: number) { for (let i = 0; i < n; i++) this.b.push(0); return this; }
  fstr(s: string) { if (!s) return this.u32(0); this.u32(s.length + 1); for (const c of s) this.b.push(c.charCodeAt(0)); return this.u8(0); }
  get out() { return Uint8Array.from(this.b); }
}

export function writeIoStore(chunks: IoTestChunk[], o: IoTestOptions = {}): { utoc: Uint8Array; ucas: Uint8Array } {
  const blockSize = o.blockSize ?? 0x10000;
  // uncompressed stream: chunks aligned to the block size, as in the engine
  const offsets: number[] = [];
  let pos = 0;
  for (const c of chunks) { offsets.push(pos); pos += Math.ceil(c.data.length / blockSize) * blockSize || blockSize; }
  // blocks: only the bytes that belong to chunks
  const blocks: Array<{ offset: number; comp: number; size: number; method: number }> = [];
  const cas = new W();
  for (let i = 0; i < chunks.length; i++) {
    const c = chunks[i]!;
    for (let s = 0; s < Math.max(1, Math.ceil(c.data.length / blockSize)); s++) {
      const raw = c.data.subarray(s * blockSize, (s + 1) * blockSize);
      const packed = o.method ? o.method.compress(raw) : raw;
      const useMethod = o.method && packed.length < raw.length;
      const body = useMethod ? packed : raw;
      blocks.push({ offset: cas.b.length, comp: body.length, size: raw.length, method: useMethod ? 1 : 0 });
      cas.bytes(body).zeros(((body.length + 15) & ~15) - body.length);
    }
  }
  // directory index
  type Dir = { name: string; dirs: Map<string, Dir>; files: Array<{ name: string; chunk: number }> };
  const root: Dir = { name: '', dirs: new Map(), files: [] };
  chunks.forEach((c, i) => {
    if (!c.path) return;
    const parts = c.path.split('/');
    let d = root;
    for (const p of parts.slice(0, -1)) { if (!d.dirs.has(p)) d.dirs.set(p, { name: p, dirs: new Map(), files: [] }); d = d.dirs.get(p)!; }
    d.files.push({ name: parts.at(-1)!, chunk: i });
  });
  const strings: string[] = [], strIdx = (s: string) => { let k = strings.indexOf(s); if (k < 0) { k = strings.length; strings.push(s); } return k; };
  const NONE = 0xffffffff;
  const dirRows: number[][] = [], fileRows: number[][] = [];
  const emit = (d: Dir, isRoot: boolean): number => {
    const me = dirRows.length;
    dirRows.push([isRoot ? NONE : strIdx(d.name), NONE, NONE, NONE]);
    let prevFile = -1;
    for (const f of d.files) {
      const k = fileRows.length;
      fileRows.push([strIdx(f.name), NONE, f.chunk]);
      if (prevFile < 0) dirRows[me]![3] = k; else fileRows[prevFile]![1] = k;
      prevFile = k;
    }
    let prevDir = -1;
    for (const sub of d.dirs.values()) {
      const k = emit(sub, false);
      if (prevDir < 0) dirRows[me]![1] = k; else dirRows[prevDir]![2] = k;
      prevDir = k;
    }
    return me;
  };
  emit(root, true);
  const di = new W().fstr(o.mountPoint ?? '../../../Game/Content/');
  di.u32(dirRows.length); for (const r of dirRows) for (const x of r) di.u32(x);
  di.u32(fileRows.length); for (const r of fileRows) for (const x of r) di.u32(x);
  di.u32(strings.length); for (const s of strings) di.fstr(s);
  const dirIndex = di.out;
  // toc
  const t = new W();
  for (const ch of '-==--==--==--==-') t.u8(ch.charCodeAt(0));
  t.u8(8).zeros(3).u32(144).u32(chunks.length).u32(blocks.length).u32(12).u32(o.method ? 1 : 0).u32(32).u32(blockSize).u32(dirIndex.length)
    .u32(1).u64(0x1234n).zeros(16).u8(8 | (o.method ? 1 : 0) | (o.encrypted ? 2 : 0)).zeros(3).u32(0).u64(2 ** 40).u32(0).zeros(44);
  chunks.forEach((c, i) => t.u64(c.id ?? BigInt(i + 1)).u8(0).u8(0).u8(0).u8(c.type));
  chunks.forEach((c, i) => t.be40(offsets[i]!).be40(c.data.length));
  for (const b of blocks) t.le(b.offset, 5).le(b.comp, 3).le(b.size, 3).u8(b.method);
  if (o.method) { const n = new Uint8Array(32); for (let i = 0; i < o.method.name.length; i++) n[i] = o.method.name.charCodeAt(i); t.bytes(n); }
  t.bytes(dirIndex);
  for (const c of chunks) t.bytes(o.hash ? o.hash(c.data).subarray(0, 20) : new Uint8Array(20)).zeros(4);
  return { utoc: t.out, ucas: cas.out };
}
