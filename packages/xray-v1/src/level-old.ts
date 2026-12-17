// Compiled levels of the early X-Ray builds (a single "level" file, no level.geom), as xrLevel.h / FStaticRender_Loader.cpp /
// xr_creator.cpp of the X-Ray 1.0 sources describe them. The header (chunk 1) is u32 XRLC version + a 124-byte name.
//   versions 4–5 (2001 demos, builds 1097/1098): 2 TEXTURES, 3 SHADERS (u32 n + strings), 4 VISUALS, 5 VBUFFERS, 6 CFORM;
//   version 8 (builds 1096, 1114, 1154): 2 STRINGS (textures and shaders in one list), 3 VISUALS, 4 VBUFFERS, 5 CFORM;
//   version 9 (builds 1230 – 1472): as 8 plus 11 IBUFFERS (u32 n, per buffer u32 count + u16), visuals take indices by
//     19 ICONTAINER; 1472 stores vertices as 12 VBUFFERS_DX9 (D3DVERTEXELEMENT9 declarations);
//   versions 10–11 (1475 – 1569): 2 STRINGS, 3 VISUALS, 9 IBUFFERS, 10 VBUFFERS_DX9; collision in level.cform;
//   version 12 (1580 – 1865, 4-byte header): 2 SHADERS ("shader/texture,lightmap"; a visual names one by shader_id in its
//     header), 3 VISUALS, 9 IB, 10 VB. MU models and trees carry a placement matrix (22 TREEDEF2).
// A chunk whose id has the high bit set is LZHUF-packed (u32 unpacked size first).
// VBUFFERS: u32 n, then per buffer u32 FVF, u32 count, vertices. VISUALS: sub-chunks 0, 1, … — OGF v2/v3 visuals:
// 3 TEXTURE_L (u32 texture, u32 shader — indices into the lists), 10 VCONTAINER (11 in OGF v2) (u32 buffer, u32 first, u32 count),
// 8 INDICES (u32 n, u16 relative to the first vertex) or 7 VERTICES of their own. Hierarchies (type 1) only group visuals.
import { boundsOf } from '@gmvjs/core/geometry';
import type { LoadContext } from '@gmvjs/core/plugin';
import type { Mesh, Model, VFile } from '@gmvjs/core/types';
import { lzhufDecompress } from './lzhuf';
import { fvfLayout } from './ogf-old';

interface Chunk { id: number; data: Uint8Array }
function chunks(u8: Uint8Array, unpack = true): Chunk[] {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), out: Chunk[] = [];
  for (let p = 0; p + 8 <= u8.length;) {
    const raw = dv.getUint32(p, true), size = dv.getUint32(p + 4, true);
    if (p + 8 + size > u8.length) break;
    const data = u8.subarray(p + 8, p + 8 + size), packed = (raw & 0x80000000) !== 0;
    out.push({ id: raw & 0x7fffffff, data: packed && unpack ? lzhufDecompress(data) : data });
    p += 8 + size;
  }
  return out;
}
const dvOf = (u: Uint8Array) => new DataView(u.buffer, u.byteOffset, u.byteLength);
function strings(u: Uint8Array): string[] {
  const n = dvOf(u).getUint32(0, true), out: string[] = [];
  let p = 4;
  for (let i = 0; i < n && p < u.length; i++) { let s = ''; while (p < u.length && u[p]) s += String.fromCharCode(u[p++]!); p++; out.push(s); }
  return out;
}

/** Early level layout by the XRLC version in its header; null for versions this reader does not know. */
export interface OldLevelLayout {
  /** String lists: textures and shaders (the same chunk from version 8 on); 0 — none. */
  textures: number; shaders: number; visuals: number;
  /** FVF vertex buffers (up to version 9), DX9-declaration buffers (from 1472), index buffers; 0 — none. */
  vbuffers: number; vbDx9: number; ibuffers: number;
  /** Collision chunk inside "level"; 0 — a separate level.cform file (from version 10). */
  cform: number;
  /** Version 12: the shader list holds "shader/texture,lightmap", visuals name it by shader_id in their header. */
  combined: boolean;
}
export function oldLevelLayout(ver: number): OldLevelLayout | null {
  const L = (o: Partial<OldLevelLayout>): OldLevelLayout => ({ textures: 2, shaders: 2, visuals: 3, vbuffers: 0, vbDx9: 0, ibuffers: 0, cform: 0, combined: false, ...o });
  if (ver === 4 || ver === 5) return L({ shaders: 3, visuals: 4, vbuffers: 5, cform: 6 });
  if (ver === 8) return L({ vbuffers: 4, cform: 5 });
  if (ver === 9) return L({ vbuffers: 4, cform: 5, ibuffers: 11, vbDx9: 12 }); // 1472: VBUFFERS_DX9 instead of VBUFFERS
  if (ver === 10 || ver === 11) return L({ ibuffers: 9, vbDx9: 10 });
  if (ver === 12) return L({ textures: 0, ibuffers: 9, vbDx9: 10, combined: true });
  return null;
}

/** A vertex buffer: offsets and D3DDECLTYPE of the position (2 FLOAT3), normal (2 FLOAT3, 4 D3DCOLOR) and first UV
 *  (1 FLOAT2, 6 SHORT2 ×1024 with the fraction in the tangent/binormal alpha, 7 SHORT4 ×2048 — 32768 / max_tile 16). */
interface VB { count: number; stride: number; nor: number; norType: number; uv: number; uvType: number; tan: number; bin: number; data: DataView }
const fvfVB = (fvf: number, count: number, data: DataView): VB | null => {
  const L = fvfLayout(fvf);
  return L ? { count, stride: L.stride, nor: L.nor, norType: 2, uv: L.uv, uvType: 1, tan: -1, bin: -1, data } : null;
};

/** VBUFFERS_DX9: u32 n; per buffer a D3DVERTEXELEMENT9 declaration up to D3DDECL_END, u32 count, vertices. */
function parseVBuffersDx9(u: Uint8Array): VB[] {
  const d = dvOf(u), n = d.getUint32(0, true), out: VB[] = [];
  const SIZE: Record<number, number> = { 0: 4, 1: 8, 2: 12, 3: 16, 4: 4, 5: 4, 6: 4, 7: 8, 8: 4, 9: 8, 10: 4, 11: 8, 12: 4, 13: 8, 15: 4, 16: 8 };
  let p = 4;
  for (let k = 0; k < n && p < u.length; k++) {
    let stride = 0, nor = -1, norType = 4, uv = -1, uvType = 1, tan = -1, bin = -1;
    for (;;) {
      const stream = d.getUint16(p, true), off = d.getUint16(p + 2, true), type = d.getUint8(p + 4), usage = d.getUint8(p + 6), ui = d.getUint8(p + 7);
      p += 8;
      if (stream === 0xff) break;
      stride = Math.max(stride, off + (SIZE[type] ?? 4));
      if (usage === 3) { nor = off; norType = type; } else if (usage === 6) tan = off; else if (usage === 7) bin = off;
      else if (usage === 5 && ui === 0) { uv = off; uvType = type; }
    }
    const count = d.getUint32(p, true);
    p += 4;
    out.push({ count, stride, nor, norType, uv, uvType, tan, bin, data: new DataView(u.buffer, u.byteOffset + p, stride * count) });
    p += stride * count;
  }
  return out;
}

function readVertex(vb: VB, i: number, pos: number[], nor: number[], uv: number[]) {
  const d = vb.data, o = i * vb.stride;
  pos.push(d.getFloat32(o, true), d.getFloat32(o + 4, true), d.getFloat32(o + 8, true));
  if (vb.nor < 0) nor.push(0, 1, 0);
  else if (vb.norType === 2) nor.push(d.getFloat32(o + vb.nor, true), d.getFloat32(o + vb.nor + 4, true), d.getFloat32(o + vb.nor + 8, true));
  else { // D3DCOLOR: color_rgba(x, y, z) — x in the third byte
    const x = (d.getUint8(o + vb.nor + 2) / 255) * 2 - 1, y = (d.getUint8(o + vb.nor + 1) / 255) * 2 - 1, z = (d.getUint8(o + vb.nor) / 255) * 2 - 1, l = Math.hypot(x, y, z) || 1;
    nor.push(x / l, y / l, z / l);
  }
  if (vb.uv < 0) uv.push(0, 0);
  else if (vb.uvType === 1) uv.push(d.getFloat32(o + vb.uv, true), d.getFloat32(o + vb.uv + 4, true));
  else if (vb.uvType === 7) uv.push(d.getInt16(o + vb.uv, true) / 2048, d.getInt16(o + vb.uv + 2, true) / 2048);
  else {
    const du = vb.tan >= 0 ? d.getUint8(o + vb.tan + 3) / 255 : 0, dv = vb.bin >= 0 ? d.getUint8(o + vb.bin + 3) / 255 : 0;
    uv.push((d.getInt16(o + vb.uv, true) + du) / 1024, (d.getInt16(o + vb.uv + 2, true) + dv) / 1024);
  }
}
/** IBUFFERS (XRLC 9): u32 n, then per buffer u32 count + u16 indices. */
function parseIBuffers(u: Uint8Array): Uint16Array[] {
  const d = dvOf(u), n = d.getUint32(0, true), out: Uint16Array[] = [];
  let p = 4;
  for (let i = 0; i < n && p + 4 <= u.length; i++) {
    const c = d.getUint32(p, true), a = new Uint16Array(Math.min(c, (u.length - p - 4) >> 1));
    for (let k = 0; k < a.length; k++) a[k] = d.getUint16(p + 4 + k * 2, true);
    out.push(a); p += 4 + c * 2;
  }
  return out;
}

function parseVBuffers(u: Uint8Array): VB[] {
  const d = dvOf(u), n = d.getUint32(0, true), out: VB[] = [];
  let p = 4;
  for (let i = 0; i < n && p + 8 <= u.length; i++) {
    const fvf = d.getUint32(p, true), count = d.getUint32(p + 4, true), L = fvfLayout(fvf);
    if (!L) throw new Error(`буфер ${i}: неизвестный FVF 0x${fvf.toString(16)}`);
    const bytes = count * L.stride;
    out.push(fvfVB(fvf, count, new DataView(u.buffer, u.byteOffset + p + 8, bytes))!);
    p += 8 + bytes;
  }
  return out;
}

/** "LMAP:L#1,STD:Tiles1", "L#4,Mtl_Walls10", "prop\\box,lmap#1" → the base texture (lightmaps "L#n", "lmap#n" are skipped). */
export function pickTexture(list: string): string {
  const parts = list.split(',').map((x) => x.replace(/^[A-Z]+:/, '').replace(/\.(bmp|tga|dds)$/i, '').trim()).filter(Boolean);
  return parts.find((x) => !/^(l|lmap)#\d+$/i.test(x)) ?? parts[0] ?? '';
}

export function oldLevelModel(level: Uint8Array, name: string): Model {
  const top = chunks(level);
  const hd = top.find((c) => c.id === 1);
  if (!hd || hd.data.length < 4) throw new Error('Не уровень X-Ray: нет заголовка');
  const ver = dvOf(hd.data).getUint32(0, true), L = oldLevelLayout(ver);
  if (!L) throw new Error(`Уровень X-Ray версии ${ver}: эта версия пока не поддерживается`);
  const get = (id: number) => top.find((c) => c.id === id)?.data;
  const shC = get(L.shaders), texC = L.textures ? get(L.textures) : shC, visC = get(L.visuals);
  const vbC = L.vbuffers ? get(L.vbuffers) : undefined, dxC = L.vbDx9 ? get(L.vbDx9) : undefined;
  if (!texC || !shC || !visC || (!vbC && !dxC)) throw new Error(`Уровень X-Ray версии ${ver}: нет текстур, шейдеров, визуалов или буферов`);
  const textures = strings(texC), shaders = L.shaders === L.textures || !L.textures ? textures : strings(shC);
  const vbs = dxC ? parseVBuffersDx9(dxC) : parseVBuffers(vbC!);
  const ibC = L.ibuffers ? get(L.ibuffers) : undefined, ibs = ibC ? parseIBuffers(ibC) : [];
  const groups = new Map<string, { texture: string; shader: string; pos: number[]; nor: number[]; uv: number[]; idx: number[] }>();
  const types = new Map<number, number>();
  let used = 0, skipped = 0, visuals = 0;
  for (const vc of chunks(visC)) {
    visuals++;
    const sub = chunks(vc.data), find = (id: number) => sub.find((c) => c.id === id)?.data;
    const h = find(1);
    if (!h) { skipped++; continue; }
    const type = h[1]!, ogfV = h[0]!;
    types.set(type, (types.get(type) ?? 0) + 1);
    // OGF v4 visuals (1893 on) use the chunk ids of the games: 3 VERTICES, 4 INDICES, 7 VCONTAINER, 8 ICONTAINER,
    // 10 CHILDREN_L (hierarchies and LODs), 12 TREEDEF2
    const v4 = ogfV >= 4, C = v4 ? { vert: 3, idx: 4, vcon: 7, icon: 8, kids: 10, tree: 12 } : { vert: 7, idx: 8, vcon: ogfV === 2 ? 11 : 10, icon: 19, kids: 12, tree: 22 };
    // hierarchy (1) and LOD groups (11 in v3, children + a LODDEF billboard): their children are visuals of their own
    if (type === 1 || (type === 11 && find(C.kids)) || (v4 && find(C.kids))) continue;
    // particle systems and effects (9, 13, 14 from 1475) have no level geometry
    if (ver >= 10 && (type === 9 || type === 13 || type === 14)) continue;
    // indices: the visual's own (8 INDICES) or a range of a shared buffer (19 ICONTAINER: buffer, first, count; XRLC 9)
    let idx: Uint16Array | null = null;
    const ic = find(C.idx), icon = find(C.icon);
    if (ic) { const di = dvOf(ic); idx = new Uint16Array(Math.min(di.getUint32(0, true), (ic.length - 4) >> 1)); for (let i = 0; i < idx.length; i++) idx[i] = di.getUint16(4 + i * 2, true); }
    else if (icon && icon.length >= 12) { const d = dvOf(icon), b = ibs[d.getUint32(0, true)], o = d.getUint32(4, true), c = d.getUint32(8, true); if (b && o + c <= b.length) idx = b.subarray(o, o + c); }
    if (!idx) { skipped++; continue; }
    // vertex source: a shared buffer or the visual's own vertices
    let vb: VB | undefined, first = 0, count = 0;
    const vcon = find(C.vcon), own = find(C.vert);
    if (vcon) { const d = dvOf(vcon); vb = vbs[d.getUint32(0, true)]; first = d.getUint32(4, true); count = d.getUint32(8, true); }
    else if (own) {
      const d = dvOf(own), fvf = d.getUint32(0, true), lay = fvfLayout(fvf);
      count = d.getUint32(4, true);
      if (lay && 8 + count * lay.stride <= own.length) vb = fvfVB(fvf, count, new DataView(own.buffer, own.byteOffset + 8, count * lay.stride)) ?? undefined;
    }
    if (!vb || first + count > vb.count) { skipped++; continue; }
    let texture = '', shader = '';
    const tl = find(3), tx = find(2);
    if (L.combined) { // "shader/texture,lightmap" by shader_id of the header (u16 at offset 2 in v3 and v4)
      const sh = shaders[h.length >= 4 ? dvOf(h).getUint16(2, true) : 0] ?? '', k = sh.indexOf('/');
      shader = k < 0 ? sh : sh.slice(0, k); texture = k < 0 ? '' : sh.slice(k + 1);
    } else if (tl && tl.length >= 8) { const d = dvOf(tl); texture = textures[d.getUint32(0, true)] ?? ''; shader = shaders[d.getUint32(4, true)] ?? ''; }
    else if (tx) { const s = new TextDecoder('latin1').decode(tx).split('\0'); texture = s[0] ?? ''; shader = s[1] ?? ''; }
    // MU models and trees (TREEDEF2, 22): a placement matrix (row vectors) in front of the colour data
    const td = ver >= 9 ? find(C.tree) : undefined, X = td && td.length >= 64 ? Array.from({ length: 16 }, (_, k) => dvOf(td).getFloat32(k * 4, true)) : null;
    texture = pickTexture(texture);
    const key = `${shader}|${texture}`;
    let gr = groups.get(key);
    if (!gr) groups.set(key, (gr = { texture, shader, pos: [], nor: [], uv: [], idx: [] }));
    const base = gr.pos.length / 3;
    for (let i = 0; i < count; i++) readVertex(vb, first + i, gr.pos, gr.nor, gr.uv);
    if (X) for (let i = base; i < base + count; i++) {
      const [x, y, z] = [gr.pos[i * 3]!, gr.pos[i * 3 + 1]!, gr.pos[i * 3 + 2]!], [a, b, c] = [gr.nor[i * 3]!, gr.nor[i * 3 + 1]!, gr.nor[i * 3 + 2]!];
      for (let k = 0; k < 3; k++) { gr.pos[i * 3 + k] = x * X[k]! + y * X[4 + k]! + z * X[8 + k]! + X[12 + k]!; gr.nor[i * 3 + k] = a * X[k]! + b * X[4 + k]! + c * X[8 + k]!; }
    }
    if (idx.some((k) => k >= count)) { gr.pos.length = base * 3; gr.nor.length = base * 3; gr.uv.length = base * 2; skipped++; continue; }
    for (const k of idx) gr.idx.push(base + k);
    used++;
  }
  const meshes: Mesh[] = [...groups.values()].map((gr) => {
    const n = gr.pos.length / 3;
    return {
      name: `${gr.texture || '?'} · ${gr.shader}`, texture: gr.texture, shader: gr.shader, vertexCount: n, pos: Float32Array.from(gr.pos), nor: Float32Array.from(gr.nor), uv: Float32Array.from(gr.uv),
      bone: new Float32Array(n * 4), weight: new Float32Array(n * 4).map((_, i) => (i % 4 === 0 ? 1 : 0)), indices: Uint32Array.from(gr.idx), skinned: false,
    };
  }).filter((m) => m.indices.length);
  const tris = meshes.reduce((a, m) => a + m.indices.length / 3, 0);
  const info = [
    `Уровень X-Ray ранних билдов (XRLC версии ${ver}): ${name}`,
    `Визуалов ${visuals}, показано ${used}${skipped ? `, пропущено ${skipped}` : ''}; буферов вершин ${vbs.length}; текстур ${textures.length}`,
    `Мешей (по текстурам) ${meshes.length}, вершин ${meshes.reduce((a, m) => a + m.vertexCount, 0)}, треугольников ${tris}`,
  ];
  return { meshes, skeleton: null, motions: [], bounds: boundsOf(meshes), flipZ: true, info };
}

/** The collision chunk (CFORM) of an early level, for placing grass. */
export function oldLevelCForm(level: Uint8Array): Uint8Array | null {
  const top = chunks(level, false), hd = top.find((c) => c.id === 1);
  const L = hd && hd.data.length >= 4 ? oldLevelLayout(dvOf(hd.data).getUint32(0, true)) : null;
  const c = L?.cform ? top.find((x) => x.id === L.cform) : undefined;
  if (!c) return null;
  const raw = level.subarray(c.data.byteOffset - level.byteOffset - 8, c.data.byteOffset - level.byteOffset);
  return dvOf(raw).getUint32(0, true) & 0x80000000 ? lzhufDecompress(c.data) : c.data;
}

export async function loadOldLevel(main: VFile, ctx?: LoadContext): Promise<Model> {
  const dir = (main.path ?? '').split('/').slice(-2, -1)[0] ?? '';
  const level = new Uint8Array(await main.arrayBuffer());
  const model = oldLevelModel(level, dir || main.name);
  // detail textures (textures.ltx associations; the terrain by its mask where shaders.xr has the R2 layers)
  if (ctx) {
    try { model.info.push(...(await (await import('./materials')).applyDetails(model, main.path ?? '', ctx))); }
    catch (e) { model.info.push(`Детальные текстуры: ${(e as Error).message}`); }
  }
  // grass: level.details (version 2 in these builds) + heights from the level's own CFORM chunk
  const det = await ctx?.sibling('level.details').catch(() => null);
  if (det) {
    try {
      const { parseDetails, parseCForm, buildDetails } = await import('./details');
      const own = await ctx?.sibling('level.cform').catch(() => null);
      const map = parseDetails(new Uint8Array(det)), cf = oldLevelCForm(level) ?? (own ? new Uint8Array(own) : null);
      if (!cf) model.info.push('Трава: нет коллизии (CFORM в уровне или level.cform рядом) — высоты не найти, трава не показана');
      else {
        const r = buildDetails(map, parseCForm(cf));
        model.meshes.push(...r.meshes);
        model.bounds = boundsOf(model.meshes);
        const tris = r.meshes.reduce((a, m) => a + m.indices.length / 3, 0);
        model.info.push(`Трава (level.details v${map.version}): моделей ${map.models.length}, поставлено ${r.items} из ${r.candidates}${r.keep < 1 ? ` (прорежено до ${Math.round(r.keep * 100)} %)` : ''}, треугольников ${tris}`);
      }
    } catch (e) { model.info.push(`Трава: ${(e as Error).message}`); }
  }
  return model;
}
