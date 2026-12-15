// X-Ray 2.0 levels (S.T.A.L.K.E.R. 2 prototype, 2011): the editor projects resources/sources/projects/<…>/project.xprj.
// project.xprj is a Lua table (config.ts): objects = { [guid] = { tool_name, lib_name, position, rotation (angles, as bones:
//   create_rotation), scale, … } }:
//   solid_visual — a static model exported/models/<lib_name>.model;
//   composite — a group from sources/library/composite/composite.library: objects = { [name] = create_property_table({ __super_tables =
//     { "modules['library/composite/composite.library'].library[\"<guid>\"].objects[\"<name>\"]" }, position, rotation (world) }) },
//     lib_name / tool_name / scale come from the library entry;
//   terrain — nodes = { { key = int2( x, z ), ext_file = true } }: cells terrain/<x>_<z>.terr next to the project;
//   speedtree, light, decal, wire_set, scripting… — markers only (SpeedTree .srt is not read).
// .terr (xray/editor/world/sources/terrain_object_serialize.cpp): chunk [u32 103 = terrain_data_compressed1, u32 size] + zlib:
//   u32 grid side + 1 (65), f32 physical size (64 m), u32 texture count, texture names (null-terminated), 4 × f32×3 matrix (unused),
//   then side² × terrain_data (render/facade/common_types.h, 22 bytes): f32 height, f32×2 uv shift, u8 tex_id×3, u8 alpha×3, u32 color.
//   A vertex of cell (kx, kz), column c and row r stands at (kx·64 + c, h, kz·64 − r) (cell seams match exactly).
//   Textures are blended by the alphas; tiling = 8 per cell (sm_4_0/terrain_*.ps: tc_tiles = 8). Here each triangle takes the texture
//   with the largest summed alpha of its vertices.
import { normPath } from '@gmvjs/core/binary';
import { inflateZlib } from '@gmvjs/core/codecs/zlib';
import { boundsOf, computeNormals } from '@gmvjs/core/geometry';
import { LevelBuilder, markerMesh } from '@gmvjs/core/levelbuilder';
import type { LoadContext } from '@gmvjs/core/plugin';
import type { Archive, Mesh, Model, VFile } from '@gmvjs/core/types';
import { isCall, parseLuaConfig, tbl, vec, type LuaTable, type LuaValue } from './config';
import { buildModel, frameMatrix, MaterialResolver, type SourceReader } from './model';

const dec = new TextDecoder('latin1');

export interface TerrainCell { side: number; size: number; textures: string[]; height: Float32Array; tex: Uint8Array; alpha: Uint8Array }

export async function parseTerrainCell(file: Uint8Array): Promise<TerrainCell> {
  const fdv = new DataView(file.buffer, file.byteOffset, file.byteLength);
  let body: Uint8Array | null = null;
  for (let p = 0; p + 8 <= file.length;) {
    const t = fdv.getUint32(p, true), s = fdv.getUint32(p + 4, true), b = p + 8;
    if (b + s > file.length) throw new Error('.terr: чанк выходит за конец файла');
    if (t === 103) body = await inflateZlib(file.subarray(b, b + s));
    else if (t === 102) body = file.subarray(b, b + s);
    if (body) break;
    p = b + s;
  }
  if (!body) throw new Error('.terr: нет данных террейна (чанк 103/102)');
  const dv = new DataView(body.buffer, body.byteOffset, body.byteLength);
  const side = dv.getUint32(0, true), size = dv.getFloat32(4, true), nt = dv.getUint32(8, true);
  if (side < 2 || side > 1025 || nt > 255) throw new Error('.terr: неверный заголовок');
  let p = 12;
  const textures: string[] = [];
  for (let i = 0; i < nt; i++) { let s = ''; while (p < body.length && body[p]) s += String.fromCharCode(body[p++]!); p++; textures.push(normPath(s)); }
  p += 48;
  const n = side * side;
  if (p + n * 22 > body.length) throw new Error('.terr: вершины обрезаны');
  const height = new Float32Array(n), tex = new Uint8Array(n * 3), alpha = new Uint8Array(n * 3);
  for (let i = 0; i < n; i++, p += 22) {
    height[i] = dv.getFloat32(p, true);
    for (let k = 0; k < 3; k++) { tex[i * 3 + k] = body[p + 12 + k]!; alpha[i * 3 + k] = body[p + 15 + k]!; }
  }
  return { side, size, textures, height, tex, alpha };
}

/** Terrain meshes: one per texture over all cells (positions already in level coordinates). */
export function terrainMeshes(cells: Array<{ x: number; z: number; cell: TerrainCell }>): Mesh[] {
  const acc = new Map<string, { pos: number[]; uv: number[]; idx: number[] }>();
  for (const { x: kx, z: kz, cell } of cells) {
    const { side, size } = cell, step = size / (side - 1);
    const name = (i: number, k: number) => cell.textures[cell.tex[i * 3 + k]!] ?? '';
    for (let r = 0; r + 1 < side; r++) for (let c = 0; c + 1 < side; c++) {
      const a = r * side + c, b = a + 1, d = a + side, e = d + 1;
      for (const tri of [[a, d, b], [b, d, e]]) {
        const w = new Map<string, number>();
        for (const v of tri) for (let k = 0; k < 3; k++) { const t = name(v, k); if (t) w.set(t, (w.get(t) ?? 0) + cell.alpha[v * 3 + k]!); }
        let best = '', bw = -1;
        for (const [t, x] of w) if (x > bw) { best = t; bw = x; }
        let g = acc.get(best);
        if (!g) { g = { pos: [], uv: [], idx: [] }; acc.set(best, g); }
        for (const v of tri) {
          const vc = v % side, vr = Math.floor(v / side), X = kx * size + vc * step, Z = kz * size - vr * step;
          g.idx.push(g.pos.length / 3);
          g.pos.push(X, cell.height[v]!, Z);
          g.uv.push(X / 8, -Z / 8);
        }
      }
    }
  }
  const out: Mesh[] = [];
  for (const [t, g] of [...acc].sort((p, q) => p[0].localeCompare(q[0]))) {
    // shared vertices per mesh: weld by position (smooth normals across triangles)
    const key = new Map<string, number>(), pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let i = 0; i < g.idx.length; i++) {
      const k = `${g.pos[i * 3]},${g.pos[i * 3 + 2]}`;
      let v = key.get(k);
      if (v === undefined) { v = pos.length / 3; key.set(k, v); pos.push(g.pos[i * 3]!, g.pos[i * 3 + 1]!, g.pos[i * 3 + 2]!); uv.push(g.uv[i * 2]!, g.uv[i * 2 + 1]!); }
      idx.push(v);
    }
    const P = Float32Array.from(pos), I = pos.length / 3 > 65535 ? Uint32Array.from(idx) : Uint16Array.from(idx), n = P.length / 3;
    const weight = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) weight[i * 4] = 1;
    out.push({ name: `Террейн · ${t.split('/').pop() || '—'}`, texture: t ? `textures/${t}` : '', vertexCount: n, pos: P, nor: computeNormals(P, I), uv: Float32Array.from(uv), bone: new Float32Array(n * 4), weight, indices: I, skinned: false });
  }
  return out;
}

const v3 = (v: LuaValue | undefined, d: number) => { const a = vec(v); return a && a.length >= 3 ? a.slice(0, 3) : [d, d, d]; };
const str = (v: LuaValue | undefined) => (typeof v === 'string' ? v : '');

export interface LevelObject { tool: string; lib: string; name: string; pos: number[]; rot: number[]; scale: number[] }

/** Objects of a project with composites expanded through the library (res reads sources/…). */
export async function levelObjects(root: LuaTable, res: MaterialResolver): Promise<{ objects: LevelObject[]; terrain: Array<{ x: number; z: number }> }> {
  const objects: LevelObject[] = [], terrain: Array<{ x: number; z: number }> = [];
  const add = async (t: LuaValue, depth: number, key = ''): Promise<void> => {
    const g = (k: string) => res.get(t, k);
    const tool = str(await g('tool_name'));
    if (tool === 'terrain') {
      for (const nd of Object.values(tbl(await g('nodes')) ?? {})) {
        const key = tbl(nd)?.key;
        if (isCall(key) && key.call === 'int2') terrain.push({ x: Number(key.args[0]), z: Number(key.args[1]) });
      }
      return;
    }
    if (tool === 'composite' && depth < 8) {
      for (const [k, c] of Object.entries(tbl(await g('objects')) ?? {})) await add(c, depth + 1, k);
      return;
    }
    objects.push({ tool, lib: normPath(str(await g('lib_name'))), name: str(await g('name')) || key, pos: v3(await g('position'), 0), rot: v3(await g('rotation'), 0), scale: v3(await g('scale'), 1) });
  };
  for (const o of Object.values(tbl(root.objects) ?? {})) await add(o, 0);
  return { objects, terrain };
}

export interface Xr2LevelOptions { read: SourceReader; path: string }

export async function buildLevel(u: Uint8Array, opt: Xr2LevelOptions): Promise<Model> {
  const p = normPath(opt.path), i = p.lastIndexOf('sources/projects/');
  const root = i >= 0 ? p.slice(0, i) : '', dir = p.split('/').slice(0, -1).join('/');
  const levelName = i >= 0 ? p.slice(i + 'sources/projects/'.length).replace(/\/project\.xprj$|\.xprj$/, '') : p;
  const res = new MaterialResolver((q) => opt.read(`${root}sources/${q}`));
  const { objects, terrain } = await levelObjects(parseLuaConfig(dec.decode(u)), res);
  const B = new LevelBuilder();
  const cache = new Map<string, { pi: number; parts: Mesh[] } | null>(), missing = new Set<string>();
  const counts = new Map<string, number>();
  let placed = 0;
  for (const o of objects) {
    counts.set(o.tool || '?', (counts.get(o.tool || '?') ?? 0) + 1);
    if (o.tool !== 'solid_visual' || !o.lib) continue;
    let pr = cache.get(o.lib);
    if (pr === undefined) {
      pr = null;
      const mp = `${root}exported/models/${o.lib}.model`, mu = await opt.read(mp);
      if (mu) {
        try {
          const m = await buildModel(mu, { read: opt.read, name: o.lib.split('/').pop()!, path: mp });
          pr = { pi: B.proto(o.lib, m.meshes, 'static', (x) => x.texture.split('/').pop() || x.name), parts: m.meshes };
        } catch { /* not read */ }
      }
      if (!pr) missing.add(o.lib);
      cache.set(o.lib, pr);
    }
    if (!pr) continue;
    B.place(pr.pi, pr.parts, frameMatrix(o.pos, o.rot, o.scale), o.name || o.lib.split('/').pop()!, o.lib.split('/').slice(0, -1).join('/') || 'models');
    placed++;
  }
  // terrain
  const cells: Array<{ x: number; z: number; cell: TerrainCell }> = [], terrNotes: string[] = [];
  for (const k of terrain) {
    const tu = await opt.read(`${dir}/terrain/${k.x}_${k.z}.terr`);
    if (!tu) { terrNotes.push(`${k.x}_${k.z}.terr не найден`); continue; }
    try { cells.push({ ...k, cell: await parseTerrainCell(tu) }); } catch (e) { terrNotes.push(`${k.x}_${k.z}: ${(e as Error).message}`); }
  }
  if (cells.length) {
    const tm = terrainMeshes(cells), pi = B.proto('terrain', tm, 'terrain', (x) => x.name);
    B.place(pi, tm, frameMatrix([0, 0, 0], [0, 0, 0]), 'terrain', 'terrain');
  }
  // markers (hidden): trees, lights, the rest
  const marks = (tool: string, label: string, color: number[]) => {
    const list = objects.filter((o) => o.tool === tool);
    if (!list.length) return;
    const m = markerMesh(label, tool === 'speedtree' ? 0.5 : 0.2, color), pi = B.proto(label, [m], 'marker', () => label, true);
    for (const o of list) B.place(pi, [m], frameMatrix(o.pos, [0, 0, 0]), o.name || o.lib || tool, tool);
  };
  marks('speedtree', 'Метки · деревья SpeedTree', [0.3, 0.8, 0.3]);
  marks('light', 'Метки · свет', [1, 0.85, 0.3]);
  const meshes = B.build();
  if (!meshes.length) throw new Error('В уровне нет найденных моделей и террейна');
  const info = [
    `X-Ray 2.0 (S.T.A.L.K.E.R. 2, 2011): уровень ${levelName}`,
    `Объектов: ${objects.length} (${[...counts].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', ')})`,
    `Моделей на сцене: ${placed} (разных ${[...cache.values()].filter(Boolean).length}, треугольников ${B.tris})`,
  ];
  if (cells.length) info.push(`Террейн: ${cells.length} ячеек 64×64 м`);
  if (terrNotes.length) info.push(`Террейн пропущен: ${terrNotes.slice(0, 3).join('; ')}`);
  if (counts.get('speedtree') || counts.get('light')) info.push('Деревья SpeedTree и свет — скрытые метки (включаются в списке мешей)');
  if (missing.size) info.push(`Модели не найдены: ${missing.size} (${[...missing].slice(0, 3).join(', ')}${missing.size > 3 ? '…' : ''})`);
  return { meshes, instances: B.scene, skeleton: null, motions: [], bounds: boundsOf(meshes), info, flipZ: true };
}

export async function loadXr2Level(main: VFile, ctx: LoadContext): Promise<Model> {
  const u = new Uint8Array(await main.arrayBuffer());
  const arcs: Archive[] = [...(main.archive ? [main.archive] : []), ...ctx.archives.filter((a) => a !== main.archive)];
  const read: SourceReader = async (p) => {
    const q = normPath(p);
    for (const a of arcs) { const e = a.lookup(q); if (e) return a.read(e); }
    return ctx.readPath(q);
  };
  return buildLevel(u, { read, path: main.path ?? main.webkitRelativePath ?? main.name });
}
