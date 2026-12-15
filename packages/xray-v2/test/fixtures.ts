// Writer of X-Ray 2.0 vfs snapshots for tests (the same layout the reader expects, see src/vfs.ts).
type Tree = { [name: string]: Uint8Array | string | Tree | { link: string } };

export function makeXr2Vfs(tree: Tree): Uint8Array {
  const fat: number[] = new Array(0x3a8 + 16).fill(0), data: number[] = [];
  const nodes: Array<{ path: string; base: number; kind: 'file' | 'dir' | 'link'; link?: string }> = [];
  const put64 = (o: number, v: number) => { for (let k = 0; k < 8; k++) fat[o + k] = Math.floor(v / 2 ** (8 * k)) & 255; };
  const put32 = (o: number, v: number) => { for (let k = 0; k < 4; k++) fat[o + k] = (v >>> (8 * k)) & 255; };
  const files: Array<{ base: number; bytes: Uint8Array }> = [];
  const enc = new TextEncoder();
  const dir = (t: Tree, prefix: string): number => {
    let first = 0, prev = -1;
    for (const [name, v] of Object.entries(t)) {
      const isDir = !(v instanceof Uint8Array) && typeof v !== 'string' && !('link' in v);
      const isLink = !(v instanceof Uint8Array) && typeof v !== 'string' && 'link' in v;
      const pre = isDir ? 16 : isLink ? 8 : 24;
      while (fat.length % 8) fat.push(0);
      const start = fat.length, base = start + pre;
      fat.push(...new Array(pre + 51).fill(0), ...enc.encode(name), 0);
      const fl = isDir ? 5 : isLink ? 0x204 : 4;
      fat[base + 48] = fl & 255; fat[base + 49] = fl >> 8;
      if (prev >= 0) put64(prev + 24, base); else first = base;
      prev = base;
      const path = prefix + name;
      if (isDir) { const c = dir(v as Tree, path + '/'); put64(base - 16, c); nodes.push({ path, base, kind: 'dir' }); }
      else if (isLink) nodes.push({ path, base, kind: 'link', link: (v as { link: string }).link });
      else { files.push({ base, bytes: typeof v === 'string' ? enc.encode(v) : v as Uint8Array }); nodes.push({ path, base, kind: 'file' }); }
    }
    return first;
  };
  put64(0x3a8, dir(tree, ''));
  for (const n of nodes) if (n.kind === 'link') put64(n.base - 8, nodes.find((x) => x.path === n.link)!.base);
  const head = 24, dataStart = head + fat.length;
  for (const f of files) { put32(f.base - 24, f.bytes.length); put64(f.base - 16, dataStart + data.length); data.push(...f.bytes); }
  const out = new Uint8Array(dataStart + data.length);
  out.set(enc.encode('little-endian'), 0);
  new DataView(out.buffer).setUint32(16, nodes.length + 1, true);
  new DataView(out.buffer).setUint32(20, fat.length, true);
  out.set(fat, head); out.set(data, dataStart);
  return out;
}

/** vertices: static (56 bytes) or with bones (76 bytes). */
export function makeVertices(pos: number[][], uv: number[][], bones?: { m: number[]; w: number[] }[]): Uint8Array {
  const stride = bones ? 76 : 56, out = new Uint8Array(4 + pos.length * stride), dv = new DataView(out.buffer);
  dv.setUint32(0, pos.length, true);
  pos.forEach((p, i) => {
    const o = 4 + i * stride, at = bones ? 8 : 0;
    if (bones) bones[i]!.m.forEach((m, k) => dv.setUint16(o + k * 2, m, true));
    p.forEach((x, k) => dv.setFloat32(o + at + k * 4, x, true));
    dv.setFloat32(o + at + 16, 1, true); // normal +Y
    if (bones) bones[i]!.w.forEach((w, k) => dv.setFloat32(o + 56 + k * 4, w, true));
    dv.setFloat32(o + stride - 8, uv[i]![0]!, true); dv.setFloat32(o + stride - 4, uv[i]![1]!, true);
  });
  return out;
}

export function makeIndices(ix: number[]): Uint8Array {
  const out = new Uint8Array(4 + ix.length * 2), dv = new DataView(out.buffer);
  dv.setUint32(0, ix.length, true);
  ix.forEach((x, i) => dv.setUint16(4 + i * 2, x, true));
  return out;
}

export function makeBindPose(bones: Array<{ name: string; pos: number[]; angles?: number[] }>): Uint8Array {
  const enc = new TextEncoder(), parts: number[] = [bones.length & 255, bones.length >> 8];
  for (const b of bones) {
    parts.push(...enc.encode(b.name), 0);
    const f = new Uint8Array(36), dv = new DataView(f.buffer);
    [...b.pos, ...(b.angles ?? [0, 0, 0]), 1, 1, 1].forEach((x, k) => dv.setFloat32(k * 4, x, true));
    parts.push(...f);
  }
  return new Uint8Array(parts);
}

/** A .terr cell: chunk 103 + zlib (side × side vertices, the given textures, every vertex texture 0 with alpha 255 unless tex says otherwise). */
export function makeTerrainCell(deflate: (u: Uint8Array) => Uint8Array, side: number, textures: string[], height: (c: number, r: number) => number, tex: (c: number, r: number) => number = () => 0): Uint8Array {
  const enc = new TextEncoder(), names = textures.flatMap((t) => [...enc.encode(t), 0]);
  const body = new Uint8Array(12 + names.length + 48 + side * side * 22), dv = new DataView(body.buffer);
  dv.setUint32(0, side, true); dv.setFloat32(4, side - 1, true); dv.setUint32(8, textures.length, true);
  body.set(names, 12);
  let p = 12 + names.length + 48;
  for (let r = 0; r < side; r++) for (let c = 0; c < side; c++, p += 22) {
    dv.setFloat32(p, height(c, r), true);
    body[p + 12] = tex(c, r); body[p + 15] = 255;
  }
  const z = deflate(body), out = new Uint8Array(8 + z.length), odv = new DataView(out.buffer);
  odv.setUint32(0, 103, true); odv.setUint32(4, z.length, true); out.set(z, 8);
  return out;
}
