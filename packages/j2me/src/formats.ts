// Standard model formats some Java ME games ship in their jars and read with their own code: 3D Studio `.3ds`
// (OmniGSoft: S.R. Canada, Nine Hole Golf) and Quake II `.md2` (Momor Prods: Sentry). Geometry and texture
// coordinates; the texture is found by name in the jar.

export interface RawMesh { name: string; pos: Float32Array; uv: Float32Array | null; indices: number[]; texture: string }

/**
 * 3DS chunks (u16 id, u32 length with the header): 4D4D main → 3D3D editor → 4000 object (name) → 4100 trimesh →
 * 4110 vertices (float3), 4140 texture coordinates (float2), 4120 faces (u16 ×3 + flags) → 4130 material per face;
 * AFFF material: A000 name, A200 texture map → A300 file name. Z-up as written.
 */
export function read3ds(u8: Uint8Array): RawMesh[] {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (u8.length < 6 || dv.getUint16(0, true) !== 0x4d4d) throw new Error('3DS: нет главного блока 4D4D');
  const out: RawMesh[] = [], matTex = new Map<string, string>();
  const cstr = (p: number, end: number) => { let s = ''; while (p < end && u8[p]) s += String.fromCharCode(u8[p++]!); return { s, next: p + 1 }; };
  const walk = (p: number, end: number, visit: (id: number, p: number, end: number) => void) => {
    while (p + 6 <= end) {
      const id = dv.getUint16(p, true), len = dv.getUint32(p + 2, true);
      if (len < 6 || p + len > end) break;
      visit(id, p + 6, p + len);
      p += len;
    }
  };
  walk(6, u8.length, (id, p, end) => {
    if (id !== 0x3d3d) return;
    walk(p, end, (id2, p2, end2) => {
      if (id2 === 0xafff) {
        let name = '', tex = '';
        walk(p2, end2, (id3, p3, end3) => {
          if (id3 === 0xa000) name = cstr(p3, end3).s;
          if (id3 === 0xa200) walk(p3, end3, (id4, p4, end4) => { if (id4 === 0xa300) tex = cstr(p4, end4).s; });
        });
        if (name && tex) matTex.set(name, tex);
      }
      if (id2 !== 0x4000) return;
      const { s: name, next } = cstr(p2, end2);
      walk(next, end2, (id3, p3, end3) => {
        if (id3 !== 0x4100) return;
        let pos: Float32Array | null = null, uv: Float32Array | null = null;
        const indices: number[] = [];
        let material = '';
        walk(p3, end3, (id4, p4, end4) => {
          if (id4 === 0x4110) { const n = dv.getUint16(p4, true); pos = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) pos[i] = dv.getFloat32(p4 + 2 + i * 4, true); }
          if (id4 === 0x4140) { const n = dv.getUint16(p4, true); uv = new Float32Array(n * 2); for (let i = 0; i < n; i++) { uv[i * 2] = dv.getFloat32(p4 + 2 + i * 8, true); uv[i * 2 + 1] = 1 - dv.getFloat32(p4 + 6 + i * 8, true); } }
          if (id4 === 0x4120) {
            const n = dv.getUint16(p4, true);
            for (let i = 0; i < n; i++) { const o = p4 + 2 + i * 8; indices.push(dv.getUint16(o, true), dv.getUint16(o + 2, true), dv.getUint16(o + 4, true)); }
            walk(p4 + 2 + n * 8, end4, (id5, p5, end5) => { if (id5 === 0x4130 && !material) material = cstr(p5, end5).s; });
          }
        });
        const vp = pos as Float32Array | null;
        if (vp && indices.length && indices.every((i) => i < vp.length / 3)) out.push({ name, pos: vp, uv, indices, texture: material });
      });
    });
  });
  for (const m of out) m.texture = matTex.get(m.texture) ?? '';
  return out;
}

/** Quake II MD2 (`IDP2`, version 8): the first frame, texture coordinates by skin size, triangles; the first skin. */
export function readMd2(u8: Uint8Array, name = 'md2'): RawMesh {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (u8.length < 68 || dv.getUint32(0, true) !== 0x32504449) throw new Error('MD2: нет сигнатуры IDP2');
  const h = (i: number) => dv.getInt32(4 + i * 4, true);
  const [, sw, shh, fsize, nskins, nverts, nst, ntris, , , ofsSkins, ofsSt, ofsTris, ofsFrames] = Array.from({ length: 16 }, (_, i) => h(i));
  if (ofsFrames! + fsize! > u8.length || ofsTris! + ntris! * 12 > u8.length) throw new Error('MD2: файл обрезан');
  const sx = dv.getFloat32(ofsFrames!, true), sy = dv.getFloat32(ofsFrames! + 4, true), sz = dv.getFloat32(ofsFrames! + 8, true);
  const tx = dv.getFloat32(ofsFrames! + 12, true), ty = dv.getFloat32(ofsFrames! + 16, true), tz = dv.getFloat32(ofsFrames! + 20, true);
  // vertices are unwelded per corner: (vertex, st) pairs
  const pos: number[] = [], uv: number[] = [], indices: number[] = [];
  for (let t = 0; t < ntris!; t++) {
    for (const k of [0, 2, 1]) {
      const vi = dv.getUint16(ofsTris! + t * 12 + k * 2, true), si = dv.getUint16(ofsTris! + t * 12 + 6 + k * 2, true);
      if (vi >= nverts! || si >= nst!) continue;
      const v = ofsFrames! + 40 + vi * 4;
      // Quake axes (Z up) → Y up
      pos.push(u8[v]! * sx + tx, u8[v + 2]! * sz + tz, -(u8[v + 1]! * sy + ty));
      uv.push(dv.getInt16(ofsSt! + si * 4, true) / sw!, dv.getInt16(ofsSt! + si * 4 + 2, true) / shh!);
      indices.push(indices.length);
    }
  }
  let skin = '';
  if (nskins! > 0) for (let i = ofsSkins!; i < ofsSkins! + 64 && u8[i]; i++) skin += String.fromCharCode(u8[i]!);
  return { name, pos: new Float32Array(pos), uv: new Float32Array(uv), indices, texture: skin };
}
