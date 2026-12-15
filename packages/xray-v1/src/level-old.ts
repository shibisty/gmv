// Compiled levels of the early X-Ray builds (a single "level" file, no level.geom), as xrLevel.h / FStaticRender_Loader.cpp /
// xr_creator.cpp of the X-Ray 1.0 sources describe them. The header (chunk 1) is u32 XRLC version + a 124-byte name.
//   versions 4–5 (2001 demos, builds 1097/1098): 2 TEXTURES, 3 SHADERS (u32 n + strings), 4 VISUALS, 5 VBUFFERS, 6 CFORM;
//   version 8 (builds 1096, 1114, 1154): 2 STRINGS (textures and shaders in one list), 3 VISUALS, 4 VBUFFERS, 5 CFORM;
//   version 9 (builds 1230 – 1465): as 8 plus 11 IBUFFERS (u32 n, per buffer u32 count + u16), visuals take indices by 19 ICONTAINER.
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
export function oldLevelLayout(ver: number): { textures: number; shaders: number; visuals: number; vbuffers: number; cform: number; ibuffers?: number } | null {
  if (ver === 4 || ver === 5) return { textures: 2, shaders: 3, visuals: 4, vbuffers: 5, cform: 6 };
  if (ver === 8) return { textures: 2, shaders: 2, visuals: 3, vbuffers: 4, cform: 5 };
  if (ver === 9) return { textures: 2, shaders: 2, visuals: 3, vbuffers: 4, cform: 5, ibuffers: 11 };
  return null;
}

interface VB { fvf: number; count: number; stride: number; pos: number; nor: number; uv: number; data: DataView }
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
    out.push({ fvf, count, stride: L.stride, pos: 0, nor: L.nor, uv: L.uv, data: new DataView(u.buffer, u.byteOffset + p + 8, bytes) });
    p += 8 + bytes;
  }
  return out;
}

/** "LMAP:L#1,STD:Tiles1", "L#4,Mtl_Walls10" → the base texture (lightmaps "L#n" are skipped). */
export function pickTexture(list: string): string {
  const parts = list.split(',').map((x) => x.replace(/^[A-Z]+:/, '').replace(/\.(bmp|tga|dds)$/i, '').trim()).filter(Boolean);
  return parts.find((x) => !/^L#\d+$/i.test(x)) ?? parts[0] ?? '';
}

export function oldLevelModel(level: Uint8Array, name: string): Model {
  const top = chunks(level);
  const hd = top.find((c) => c.id === 1);
  if (!hd || hd.data.length < 4) throw new Error('Не уровень X-Ray: нет заголовка');
  const ver = dvOf(hd.data).getUint32(0, true), L = oldLevelLayout(ver);
  if (!L) throw new Error(`Уровень X-Ray версии ${ver}: эта версия пока не поддерживается`);
  const get = (id: number) => top.find((c) => c.id === id)?.data;
  const texC = get(L.textures), shC = get(L.shaders), visC = get(L.visuals), vbC = get(L.vbuffers);
  if (!texC || !shC || !visC || !vbC) throw new Error(`Уровень X-Ray версии ${ver}: нет текстур, шейдеров, визуалов или буферов`);
  const textures = strings(texC), shaders = L.shaders === L.textures ? textures : strings(shC), vbs = parseVBuffers(vbC);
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
    // hierarchy (1) and LOD groups (11, XRLC 9: children + a LODDEF billboard): their children are visuals of their own
    if (type === 1 || (type === 11 && find(12))) continue;
    // indices: the visual's own (8 INDICES) or a range of a shared buffer (19 ICONTAINER: buffer, first, count; XRLC 9)
    let idx: Uint16Array | null = null;
    const ic = find(8), icon = find(19);
    if (ic) { const di = dvOf(ic); idx = new Uint16Array(Math.min(di.getUint32(0, true), (ic.length - 4) >> 1)); for (let i = 0; i < idx.length; i++) idx[i] = di.getUint16(4 + i * 2, true); }
    else if (icon && icon.length >= 12) { const d = dvOf(icon), b = ibs[d.getUint32(0, true)], o = d.getUint32(4, true), c = d.getUint32(8, true); if (b && o + c <= b.length) idx = b.subarray(o, o + c); }
    if (!idx) { skipped++; continue; }
    // vertex source: a shared buffer or the visual's own vertices
    let vb: VB | undefined, first = 0, count = 0;
    const vcon = find(ogfV === 2 ? 11 : 10), own = find(7);
    if (vcon) { const d = dvOf(vcon); vb = vbs[d.getUint32(0, true)]; first = d.getUint32(4, true); count = d.getUint32(8, true); }
    else if (own) {
      const d = dvOf(own), fvf = d.getUint32(0, true), lay = fvfLayout(fvf);
      count = d.getUint32(4, true);
      if (lay && 8 + count * lay.stride <= own.length) vb = { fvf, count, stride: lay.stride, pos: 0, nor: lay.nor, uv: lay.uv, data: new DataView(own.buffer, own.byteOffset + 8, count * lay.stride) };
    }
    if (!vb || first + count > vb.count) { skipped++; continue; }
    let texture = '', shader = '';
    const tl = find(3), tx = find(2);
    if (tl && tl.length >= 8) { const d = dvOf(tl); texture = textures[d.getUint32(0, true)] ?? ''; shader = shaders[d.getUint32(4, true)] ?? ''; }
    else if (tx) { const s = new TextDecoder('latin1').decode(tx).split('\0'); texture = s[0] ?? ''; shader = s[1] ?? ''; }
    texture = pickTexture(texture);
    const key = `${shader}|${texture}`;
    let gr = groups.get(key);
    if (!gr) groups.set(key, (gr = { texture, shader, pos: [], nor: [], uv: [], idx: [] }));
    const base = gr.pos.length / 3, d = vb.data;
    for (let i = 0; i < count; i++) {
      const o = (first + i) * vb.stride;
      gr.pos.push(d.getFloat32(o, true), d.getFloat32(o + 4, true), d.getFloat32(o + 8, true));
      if (vb.nor >= 0) gr.nor.push(d.getFloat32(o + vb.nor, true), d.getFloat32(o + vb.nor + 4, true), d.getFloat32(o + vb.nor + 8, true));
      else gr.nor.push(0, 1, 0);
      if (vb.uv >= 0) gr.uv.push(d.getFloat32(o + vb.uv, true), d.getFloat32(o + vb.uv + 4, true));
      else gr.uv.push(0, 0);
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
  const c = L ? top.find((x) => x.id === L.cform) : undefined;
  if (!c) return null;
  const raw = level.subarray(c.data.byteOffset - level.byteOffset - 8, c.data.byteOffset - level.byteOffset);
  return dvOf(raw).getUint32(0, true) & 0x80000000 ? lzhufDecompress(c.data) : c.data;
}

export async function loadOldLevel(main: VFile, ctx?: LoadContext): Promise<Model> {
  const dir = (main.path ?? '').split('/').slice(-2, -1)[0] ?? '';
  const level = new Uint8Array(await main.arrayBuffer());
  const model = oldLevelModel(level, dir || main.name);
  // grass: level.details (version 2 in these builds) + heights from the level's own CFORM chunk
  const det = await ctx?.sibling('level.details').catch(() => null);
  if (det) {
    try {
      const { parseDetails, parseCForm, buildDetails } = await import('./details');
      const map = parseDetails(new Uint8Array(det)), cf = oldLevelCForm(level);
      if (!cf) model.info.push('Трава: в уровне нет CFORM — высоты не найти, трава не показана');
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
