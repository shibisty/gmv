// Far Cry 2 levels (Dunia). A world is worlds/<world>: a grid of 64×64 m sectors (large worlds: 80×80 sectors, 25 maps of 16×16),
// generated/<world>.game.xml is the description (grid, maps, terrain layers), generated/entitylibrary.fcb holds object archetypes.
// Sector files have no names in the archive (they cannot be found by hash), so they are recognized by content among the world files
// (the .dat range before <world>.sectorsdep.fcb, see fat.ts):
//   sector terrain: "R\x10\x00\xE9", u32 7, u32 size, …, u32 sector number (0x14; x = number % width, y = number / width),
//     f32 min/max heights (0x1C, 0x20), 4 bytes of terrain layer numbers (0x24, from the Layers list in game.xml),
//     f32 sector water level (0x3C; 0 = no water; the water material is a .mlm path at 0x44),
//     from 0x250, 65×65 vertices of 4 bytes (rows along Y, 1 m step): u16 height·128, u8 lighting, u8 layer mask
//     (bit k of the low nibble = the layer of slot k at the vertex; 255 = empty slot): the lowest used slot is the base, higher slots
//     are overlaid with per-vertex opacity (the transition between layers spans one cell);
//   sector objects: .fcb with a WorldSector root (Id, X, Y): mission layers → Entity (hidPos, hidAngles in degrees;
//     the model is value 0xBF9B3A5C of the CGraphicComponent component or its object; hidMeshName lists visible kit parts;
//     archetype objects (0x346AAB33 = "OA_Buildings.Buildings.ShantyShelter01") take the model from entitylibrary.fcb by hidName).
import { boundsOf } from '@gmvjs/core/geometry';
import { LevelBuilder, markerMesh } from '@gmvjs/core/levelbuilder';
import { compose } from '@gmvjs/core/math';
import type { LoadContext } from '@gmvjs/core/plugin';
import type { Archive, Mesh, Model, VFile } from '@gmvjs/core/types';
import { duniaApi, LEVEL_MARK, type DuniaArchiveApi, type DuniaWorld, type FatRef, type LevelSpec } from './fat';
import { fcbFind, fcbHash, fcbString, fcbVec3, parseFcb, type FcbObject } from './fcb';
import { xmlElements } from './rml';
import { isRealTree, parseRealTree, realTreeMeshes, type RealTree } from './realtree';
import { bakeBindPose, kitHiddenParts, parseXbg, parseXbm, xbgMeshes, type Xbg, type XbmMaterial } from './xbg';

const SECTOR = 64, GRID = 65, TER_MAGIC = 0xe9001052;
/** Map object triangle budget (above it, the heaviest models get distant LODs). */
const TRI_BUDGET = 4_000_000;
/** A small world (multiplayer maps): the terrain block has fewer files, objects are looked up across the whole world. */
const SMALL_WORLD = 12_000;
/** Collections: LOD level and triangle budget (above it, uniform thinning). */
const COLLECTION_LOD = 1, COLLECTION_BUDGET = 3_000_000;
/** Deterministic random stream (mulberry32): thinning is the same on every open. */
function rngOf(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const H = {
  Entity: fcbHash('Entity'), WorldSector: fcbHash('WorldSector'), hidName: fcbHash('hidName'), hidPos: fcbHash('hidPos'), hidAngles: fcbHash('hidAngles'),
  hidMeshName: fcbHash('hidMeshName'), X: fcbHash('X'), Y: fcbHash('Y'), model: 0xbf9b3a5c, archetype: 0x346aab33, layer: 0x494c09f2, layerName: 0xc56f9204,
};

/** axis (Avatar ProjAxis): the texture is projected along X (0, cliffs facing X), Y (1) or from above (2, the default). */
export interface TerrainLayer { name: string; texture: string; normal: string; tiling: number; axis?: number }

/** Terrain layers and the world grid from game.xml. */
export function worldDescriptor(u: Uint8Array): { layers: TerrainLayer[]; countX: number; countY: number } {
  const layers: TerrainLayer[] = [];
  // world width in sectors = sectors per map × maps (GridMapSectors × GridWorldMaps)
  let sx = 0, sy = 0, mx = 1, my = 1, inLayers = -1;
  for (const el of xmlElements(u)) {
    if (el.name === 'GridMapSectors' && !sx) { sx = +el.attrs.CountX! || 0; sy = +el.attrs.CountY! || 0; }
    if (el.name === 'GridWorldMaps') { mx = +el.attrs.CountX! || 1; my = +el.attrs.CountY! || 1; }
    if (el.name === 'Layers') { inLayers = el.depth; continue; }
    if (inLayers >= 0 && el.depth <= inLayers) inLayers = -1;
    if (inLayers >= 0 && el.depth === inLayers + 1 && el.name === 'Layer') {
      layers.push({ name: (el.attrs.Name ?? '').trim(), texture: el.attrs.Texture ?? '', normal: el.attrs.NormalMap ?? '', tiling: +el.attrs.Tiling! || 20, ...(el.attrs.ProjAxis !== undefined && +el.attrs.ProjAxis !== 2 ? { axis: +el.attrs.ProjAxis } : {}) });
    }
  }
  return { layers, countX: sx * mx, countY: sy * my };
}

export interface TerrainSector { id: number; min: number; max: number; layers: number[]; height: Float32Array; mask: Uint8Array; water: number }

/** Sector terrain (see the file header). */
export function parseTerrainSector(u: Uint8Array): TerrainSector {
  const dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
  // version 7: Far Cry 2; version 9: Avatar (sdat/sd<N>.csdat) — after the layer numbers 0x74 more bytes (map name, …), the rest is shifted
  const shift = u.length >= 8 && dv.getUint32(4, true) === 9 ? 0x74 : 0, base = 0x250 + shift;
  if (u.length < base + GRID * GRID * 4 || dv.getUint32(0, true) !== TER_MAGIC) throw new Error('Не ландшафт сектора Dunia');
  const height = new Float32Array(GRID * GRID), mask = new Uint8Array(GRID * GRID);
  for (let i = 0; i < GRID * GRID; i++) { height[i] = dv.getUint16(base + i * 4, true) / 128; mask[i] = u[base + i * 4 + 3]!; }
  const water = dv.getFloat32(0x3c + shift, true);
  return { id: dv.getUint32(0x14, true), min: dv.getFloat32(0x1c, true), max: dv.getFloat32(0x20, true), layers: [u[0x24]!, u[0x25]!, u[0x26]!, u[0x27]!], height, mask, water: Number.isFinite(water) && water > 0 ? water : 0 };
}

/**
 * Vertex layer: the highest set bit of the mask's low nibble whose slot is used (the top painted layer);
 * an empty slot is 255; with no bits (sector edge), the first used slot.
 */
export function vertexLayer(mask: number, slots: readonly number[]): number {
  for (let k = 3; k >= 0; k--) if (mask & (1 << k) && slots[k] !== 255) return slots[k]!;
  for (const s of slots) if (s !== 255) return s;
  return -1;
}

/**
 * Object angles (degrees) -> quaternion [w, x, y, z]: R = Rz(z)·Ry(y)·Rx(x) (X first, then Y, then Z, the yaw).
 * Verified on objects on slopes: the object's "up" axis matches the ground normal (see the level test).
 */
export function anglesQuat(a: readonly number[]): number[] {
  const h = (d: number) => (d * Math.PI) / 360;
  const qx = [Math.cos(h(a[0]!)), Math.sin(h(a[0]!)), 0, 0], qy = [Math.cos(h(a[1]!)), 0, Math.sin(h(a[1]!)), 0], qz = [Math.cos(h(a[2]!)), 0, 0, Math.sin(h(a[2]!))];
  return qmul(qmul(qz, qy), qx);
}
const qmul = (a: number[], b: number[]) => [
  a[0]! * b[0]! - a[1]! * b[1]! - a[2]! * b[2]! - a[3]! * b[3]!,
  a[0]! * b[1]! + a[1]! * b[0]! + a[2]! * b[3]! - a[3]! * b[2]!,
  a[0]! * b[2]! - a[1]! * b[3]! + a[2]! * b[0]! + a[3]! * b[1]!,
  a[0]! * b[3]! + a[1]! * b[2]! - a[2]! * b[1]! + a[3]! * b[0]!,
];

/** Level object: model, visible parts (empty = all), pose. */
export interface LevelEntity { name: string; model: string; parts: string[]; pos: number[]; angles: number[]; layer: string; archetype?: string }

const modelOf = (e: FcbObject): string | undefined => {
  const walk = (o: FcbObject, d: number): string | undefined => {
    const v = fcbString(o.values.get(H.model));
    if (v) return v;
    if (d > 6) return undefined;
    for (const c of o.children) { if (c.type === H.Entity) continue; const r = walk(c, d + 1); if (r) return r; }
    return undefined;
  };
  return walk(e, 0);
};
const meshNamesOf = (e: FcbObject): string[] => {
  for (const o of fcbFind(e, fcbHash('object'))) { const s = fcbString(o.values.get(H.hidMeshName)); if (s && s.includes(';')) return s.split(';').filter(Boolean); }
  return [];
};

/** entitylibrary.fcb archetypes: hidName -> model and parts. */
export function entityLibrary(root: FcbObject): Map<string, { model: string; parts: string[] }> {
  const out = new Map<string, { model: string; parts: string[] }>();
  for (const e of fcbFind(root, H.Entity)) {
    const n = fcbString(e.values.get(H.hidName)), m = modelOf(e);
    if (n && m && !out.has(n)) out.set(n, { model: m, parts: meshNamesOf(e) });
  }
  return out;
}

/** Sector objects (WorldSector) with models; archetypes from the library. */
export interface LevelMarker { kind: 'particle' | 'light'; name: string; pos: number[] }
const PARTICLES = fcbHash('CNewParticlesComponent'), LIGHT = fcbHash('CDynamicLightComponent'), PARTICLE_NAME = 0x1943b130;

export function sectorEntities(root: FcbObject, lib: Map<string, { model: string; parts: string[] }>): { list: LevelEntity[]; noModel: number; unknownArchetype: Set<string>; markers: LevelMarker[] } {
  const list: LevelEntity[] = [], unknownArchetype = new Set<string>(), markers: LevelMarker[] = [];
  let noModel = 0;
  const visit = (o: FcbObject, layer: string) => {
    if (o.type === H.layer) layer = fcbString(o.values.get(H.layerName)) ?? layer;
    if (o.type === H.Entity) {
      const pos = fcbVec3(o.values.get(H.hidPos));
      const arch = fcbString(o.values.get(H.archetype));
      let model = modelOf(o), parts = meshNamesOf(o);
      if (!model && arch) { const L = lib.get(arch); if (L) { model = L.model; if (!parts.length) parts = L.parts; } else unknownArchetype.add(arch); }
      if (pos && model) list.push({ name: fcbString(o.values.get(H.hidName)) ?? arch ?? 'entity', model, parts, pos, angles: fcbVec3(o.values.get(H.hidAngles)) ?? [0, 0, 0], layer, ...(arch ? { archetype: arch } : {}) });
      else if (pos) {
        noModel++;
        // no model: particle markers (effect name) and dynamic lights
        const name = fcbString(o.values.get(H.hidName)) ?? 'entity';
        const pc = fcbFind(o, PARTICLES)[0];
        if (pc) markers.push({ kind: 'particle', name: fcbString(pc.values.get(PARTICLE_NAME)) ?? name, pos });
        else if (fcbFind(o, LIGHT).length) markers.push({ kind: 'light', name, pos });
      }
    }
    for (const c of o.children) visit(c, layer);
  };
  visit(root, 'main');
  return { list, noModel, unknownArchetype, markers };
}

/**
 * Sector collections (CCollectionComponent of CSectorEntity: rocks, debris, vegetation placed with the editor brush):
 * 0x114CFEE7 is a set (frame 0x17E7C62E–0x2BEAF977), its data 0xA18C8484: 0x89C8C095 = model path hashes (like the names
 * in .fat), 0x58AD43E2 = group count per model, 0x798C33D5 = groups (u8 instance count, then the first index),
 * 0xB0484974 = group centers and radii; instances: 0xD28100C0 = u16 x, u16 y (decimetres), 0x8E2752CA = f32 z,
 * 0x98C678BD = u32 (low 16 bits: rotation about Z, full circle = 65536; high bits not decoded), 0x9D1CAE67 = colors.
 * Every array is a u32 count followed by the elements.
 */
export function sectorCollections(root: FcbObject): Array<{ hash: number; pos: number[]; yaw: number }> {
  const out: Array<{ hash: number; pos: number[]; yaw: number }> = [];
  for (const set of fcbFind(root, 0x114cfee7)) {
    const d = set.children.find((c) => c.type === 0xa18c8484);
    if (!d) continue;
    const arr = (k: number) => { const v = d.values.get(k); if (!v || v.length < 4) return null; const dv = new DataView(v.buffer, v.byteOffset, v.byteLength); const n = dv.getUint32(0, true); return n * 4 + 4 <= v.length ? { dv, n } : null; };
    const models = arr(0x89c8c095), counts = arr(0x58ad43e2), groups = arr(0x798c33d5), xy = arr(0xd28100c0), zs = arr(0x8e2752ca), rot = arr(0x98c678bd);
    if (!models || !counts || !groups || !xy || !zs || counts.n !== models.n) continue;
    let g = 0;
    for (let m = 0; m < models.n; m++) {
      const hash = models.dv.getUint32(4 + m * 4, true), ng = counts.dv.getUint32(4 + m * 4, true);
      for (let k = 0; k < ng && g < groups.n; k++, g++) {
        const gv = groups.dv.getUint32(4 + g * 4, true), cnt = gv & 0xff, first = gv >>> 8;
        for (let i = first; i < first + cnt && i < xy.n && i < zs.n; i++) {
          const x = xy.dv.getUint16(4 + i * 4, true) / 10, y = xy.dv.getUint16(6 + i * 4, true) / 10, z = zs.dv.getFloat32(4 + i * 4, true);
          const yaw = rot && i < rot.n ? ((rot.dv.getUint32(4 + i * 4, true) & 0xffff) / 65536) * 360 : 0;
          out.push({ hash, pos: [x, y, z], yaw });
        }
      }
    }
  }
  return out;
}

/** Read many records in parallel (n at a time). */
async function mapLimit<T, R>(items: T[], n: number, f: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let k = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (k < items.length) { const i = k++; out[i] = await f(items[i]!); } }));
  return out;
}

/** Terrain grid step (m): a power of two so that the vertex count stays within the budget. */
export const terrainStep = (w: number, h: number, budget = 520_000) => {
  let s = 1;
  while ((Math.floor((w * SECTOR) / s) + 1) * (Math.floor((h * SECTOR) / s) + 1) > budget && s < SECTOR) s *= 2;
  return s;
};

/** Terrain meshes of an area: one mesh per layer (a triangle goes by the layer of its corner), UVs tile the layer (Tiling repeats per sector; side-projected layers use the height). */
export function terrainMeshes(spec: { x0: number; y0: number; w: number; h: number }, sectors: Map<number, TerrainSector>, widthInSectors: number, layers: TerrainLayer[], step: number): Mesh[] {
  const NX = (spec.w * SECTOR) / step + 1, NY = (spec.h * SECTOR) / step + 1, n = NX * NY;
  // per vertex: height, base layer and the sector's slot 1..3 layers with a mask bit (-1 = no layer)
  const hgt = new Float32Array(n).fill(NaN), base = new Int16Array(n).fill(-1), over = [1, 2, 3].map(() => new Int16Array(n).fill(-1));
  for (let gy = 0; gy < NY; gy++) {
    for (let gx = 0; gx < NX; gx++) {
      const mx = gx * step, my = gy * step; // metres from the area corner
      let sx = Math.floor(mx / SECTOR), sy = Math.floor(my / SECTOR);
      if (sx >= spec.w) sx = spec.w - 1;
      if (sy >= spec.h) sy = spec.h - 1;
      const s = sectors.get((spec.y0 + sy) * widthInSectors + spec.x0 + sx);
      if (!s) continue;
      const lx = mx - sx * SECTOR, ly = my - sy * SECTOR, k = ly * GRID + lx, g = gy * NX + gx, m = s.mask[k]!;
      hgt[g] = s.height[k]!;
      // base is the lowest used slot; above it, slots 1..3 where the mask bit is set (overlaid with per-vertex opacity)
      const b0 = s.layers.findIndex((l) => l !== 255);
      base[g] = b0 >= 0 ? s.layers[b0]! : -1;
      for (let j = 1; j <= 3; j++) if (j > b0 && m & (1 << j) && s.layers[j] !== 255) over[j - 1]![g] = s.layers[j]!;
    }
  }
  // normals from neighbours
  const nor = new Float32Array(n * 3);
  const at = (x: number, y: number, d: number) => { const v = hgt[Math.min(NY - 1, Math.max(0, y)) * NX + Math.min(NX - 1, Math.max(0, x))]!; return Number.isNaN(v) ? d : v; };
  for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) {
    const c = hgt[y * NX + x]!; if (Number.isNaN(c)) continue;
    const dx = (at(x + 1, y, c) - at(x - 1, y, c)) / (2 * step), dy = (at(x, y + 1, c) - at(x, y - 1, c)) / (2 * step), l = Math.hypot(dx, dy, 1);
    nor[(y * NX + x) * 3] = -dx / l; nor[(y * NX + x) * 3 + 1] = -dy / l; nor[(y * NX + x) * 3 + 2] = 1 / l;
  }
  const meshes: Mesh[] = [], local = new Int32Array(n);
  const ox = spec.x0 * SECTOR, oy = spec.y0 * SECTOR;
  const valid = (g: number) => !Number.isNaN(hgt[g]!) && !Number.isNaN(hgt[g + 1]!) && !Number.isNaN(hgt[g + NX]!) && !Number.isNaN(hgt[g + NX + 1]!);
  /** Mesh of layer L over the cells take(g); alpha is vertex opacity (the layer over the base). */
  const emit = (L: number, name: string, take: (g: number) => boolean, alpha?: (g: number) => number) => {
    local.fill(-1);
    const P: number[] = [], U: number[] = [], N: number[] = [], A: number[] = [], I: number[] = [];
    const layer = layers[L], rep = (layer?.tiling ?? 20) / SECTOR;
    const vi = (x: number, y: number) => {
      const g = y * NX + x;
      let v = local[g]!;
      if (v < 0) {
        v = local[g] = P.length / 3;
        const wx = ox + x * step, wy = oy + y * step, z = hgt[g]!;
        // side projections (Avatar cliff layers): along X the texture lies on the Y–Z plane, along Y on X–Z
        P.push(wx, wy, z); N.push(nor[g * 3]!, nor[g * 3 + 1]!, nor[g * 3 + 2]!);
        if (layer?.axis === 0) U.push(wy * rep, -z * rep); else if (layer?.axis === 1) U.push(wx * rep, -z * rep); else U.push(wx * rep, wy * rep);
        if (alpha) A.push(alpha(g));
      }
      return v;
    };
    for (let y = 0; y + 1 < NY; y++) for (let x = 0; x + 1 < NX; x++) {
      const g = y * NX + x;
      if (!take(g) || !valid(g)) continue;
      const a = vi(x, y), b = vi(x + 1, y), c = vi(x, y + 1), d = vi(x + 1, y + 1);
      I.push(a, b, d, a, d, c);
    }
    if (!I.length) return;
    const nv = P.length / 3;
    meshes.push({
      name, texture: layer?.texture ?? '', normalMap: layer?.normal || undefined,
      vertexCount: nv, pos: Float32Array.from(P), nor: Float32Array.from(N), uv: Float32Array.from(U), bone: new Float32Array(0), weight: new Float32Array(0),
      indices: nv > 65535 ? Uint32Array.from(I) : Uint16Array.from(I), skinned: false, ...(layer ? {} : { color: [0.45, 0.42, 0.36] }), ...(alpha ? { vertexAlpha: Float32Array.from(A) } : {}),
    });
  };
  const label = (L: number) => layers[L]?.name || (L < 0 ? 'без слоя' : `слой ${L}`);
  // base: a cell goes by the base layer of its corner
  for (const L of [...new Set(base)].sort((a, b) => a - b)) emit(L, `Ландшафт · ${label(L)}`, (g) => base[g] === L);
  // slots 1..3 in order (higher ones later): cells where any corner has this layer; corner opacity says whether the layer is there
  over.forEach((o, j) => {
    for (const L of [...new Set(o)].filter((l) => l >= 0).sort((a, b) => a - b)) {
      emit(L, `Ландшафт · ${label(L)} (наложение ${j + 1})`, (g) => o[g] === L || o[g + 1] === L || o[g + NX] === L || o[g + NX + 1] === L, (g) => (o[g] === L ? 1 : 0));
    }
  });
  return meshes;
}

/** Water: for each sector with a water level, grid cells where the ground is below it, as a plane at that level; translucent. */
export function waterMesh(spec: { x0: number; y0: number; w: number; h: number }, sectors: Map<number, TerrainSector>, widthInSectors: number, step: number): Mesh | null {
  const P: number[] = [], I: number[] = [];
  const cells = SECTOR / step;
  for (let sy = 0; sy < spec.h; sy++) for (let sx = 0; sx < spec.w; sx++) {
    const s = sectors.get((spec.y0 + sy) * widthInSectors + spec.x0 + sx);
    if (!s || !s.water || s.min >= s.water) continue;
    const ox = (spec.x0 + sx) * SECTOR, oy = (spec.y0 + sy) * SECTOR, L = s.water;
    for (let cy = 0; cy < cells; cy++) for (let cx = 0; cx < cells; cx++) {
      let lo = Infinity;
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) lo = Math.min(lo, s.height[(cy + dy) * step * GRID + (cx + dx) * step]!);
      if (lo >= L) continue;
      const v = P.length / 3, x = ox + cx * step, y = oy + cy * step;
      P.push(x, y, L, x + step, y, L, x, y + step, L, x + step, y + step, L);
      I.push(v, v + 1, v + 3, v, v + 3, v + 2);
    }
  }
  if (!I.length) return null;
  const nv = P.length / 3, nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2);
  for (let i = 0; i < nv; i++) { nor[i * 3 + 2] = 1; uv[i * 2] = P[i * 3]! / 8; uv[i * 2 + 1] = P[i * 3 + 1]! / 8; }
  return { name: 'Вода', texture: '', color: [0.16, 0.3, 0.36], vertexCount: nv, pos: Float32Array.from(P), nor, uv, bone: new Float32Array(0), weight: new Float32Array(0),
    indices: nv > 65535 ? Uint32Array.from(I) : Uint16Array.from(I), skinned: false, vertexAlpha: new Float32Array(nv).fill(0.7) };
}

const isTerrainSize = (s: number) => s >= 23536 && s <= 26000 && (s - 23536) % 12 === 0;

/** World index: world files, terrain by sector number, object files (WorldSector) by X, Y. Built once per archive. */
interface WorldIndex { files: FatRef[]; terrain: Map<number, FatRef>; terrainEnd: number; objects?: Promise<Map<number, FatRef[]>>; full?: boolean }
interface TerrainGroup { start: number; terrain: Map<number, FatRef>; end: number }
const indexCache = new WeakMap<DuniaArchiveApi, Map<string, Promise<WorldIndex>>>();
const groupCache = new WeakMap<DuniaArchiveApi, Map<unknown, Promise<TerrainGroup[]>>>();

/** Terrain among records: the sector number is at the start of the file (partial decompression). */
async function terrainOf(api: DuniaArchiveApi, files: FatRef[]): Promise<Array<{ ref: FatRef; id: number }>> {
  const refs = files.filter((r) => isTerrainSize(r.fe.size));
  const heads = await mapLimit(refs, 16, async (r) => { try { return await api.readRef(r, 0x18); } catch { return null; } });
  const out: Array<{ ref: FatRef; id: number }> = [];
  heads.forEach((h, i) => {
    if (!h || h.length < 0x18) return;
    const dv = new DataView(h.buffer, h.byteOffset, h.byteLength);
    if (dv.getUint32(0, true) === TER_MAGIC && dv.getUint32(4, true) === 7) out.push({ ref: refs[i]!, id: dv.getUint32(0x14, true) });
  });
  return out;
}

/** .dat terrain blocks in order: a new block starts when a sector number repeats (worlds are written in sequence). */
function terrainGroups(api: DuniaArchiveApi, dat: FatRef['dat']): Promise<TerrainGroup[]> {
  let m = groupCache.get(api);
  if (!m) { m = new Map(); groupCache.set(api, m); }
  let p = m.get(dat);
  if (!p) {
    p = (async () => {
      const groups: TerrainGroup[] = [];
      let cur: TerrainGroup | null = null;
      for (const t of await terrainOf(api, api.datRefs(dat))) {
        if (!cur || cur.terrain.has(t.id)) { cur = { start: t.ref.fe.off, terrain: new Map(), end: 0 }; groups.push(cur); }
        cur.terrain.set(t.id, t.ref);
        cur.end = t.ref.fe.off;
      }
      return groups;
    })();
    m.set(dat, p);
  }
  return p;
}

/**
 * World index. Normally a world's files are the .dat range between the previous world's .sectorsdep.fcb and its own (worlds.dat). If
 * that range has no terrain or sector numbers repeat (dlc1.dat: first the sectors of all worlds, then their named files), the k-th .dat terrain block belongs to the k-th world
 * in .sectorsdep.fcb order, and the world's files run from the start of its block to the start of the next.
 */
export function worldIndex(api: DuniaArchiveApi, world: DuniaWorld): Promise<WorldIndex> {
  let m = indexCache.get(api);
  if (!m) { m = new Map(); indexCache.set(api, m); }
  let p = m.get(world.name);
  if (!p) {
    p = (async () => {
      let files = world.files();
      const own = await terrainOf(api, files);
      let terrain = new Map(own.map((t) => [t.id, t.ref]));
      if (!terrain.size || terrain.size < own.length) { // no terrain, or several worlds in the range
        const groups = await terrainGroups(api, world.dat);
        const worlds = api.duniaWorlds().filter((w) => w.dat === world.dat).sort((x, y) => x.end - y.end);
        const k = worlds.findIndex((w) => w.name === world.name);
        if (groups.length === worlds.length && k >= 0) {
          const g = groups[k]!, next = groups[k + 1]?.start ?? Infinity;
          terrain = g.terrain;
          files = api.datRefs(world.dat).filter((r) => r.fe.off >= g.start && r.fe.off < next);
        }
      }
      let terrainEnd = 0;
      for (const r of terrain.values()) terrainEnd = Math.max(terrainEnd, r.fe.off);
      return { files, terrain, terrainEnd };
    })();
    m.set(world.name, p);
  }
  return p;
}

/**
 * World object files: .fcb with a WorldSector root. In large worlds they follow the terrain block (mission layer objects; next to
 * the terrain are only vegetation collection sectors), in small worlds they are mixed with the terrain. X, Y are the root's first
 * values, read from the start of the file.
 */
export function worldObjects(api: DuniaArchiveApi, world: DuniaWorld, idx: WorldIndex): Promise<Map<number, FatRef[]>> {
  idx.objects ??= (async () => {
    // in .dat order; the object block ends before the world resources (models, textures, sound): after 2 empty
    // batches in a row reading stops. In small worlds (multiplayer maps) objects are mixed with the terrain:
    // the whole world is scanned there; in large ones, first the part after the terrain.
    const out = new Map<number, FatRef[]>();
    const scan = async (cand: FatRef[]) => {
      const CHUNK = 2048;
      let empty = 0, found = 0;
      for (let i = 0; i < cand.length && empty < 2; i += CHUNK) {
        const part = cand.slice(i, i + CHUNK);
        const heads = await mapLimit(part, 32, async (r) => { try { return await api.readRef(r, 64); } catch { return null; } });
        let here = 0;
        heads.forEach((h, k) => {
          const xy = h && worldSectorXY(h);
          if (!xy) return;
          const key = xy[1] * 65536 + xy[0];
          let l = out.get(key);
          if (!l) { l = []; out.set(key, l); }
          l.push(part[k]!);
          here++;
        });
        found += here;
        empty = here || !found ? 0 : empty + 1;
      }
      return found;
    };
    const files = idx.files.filter((r) => r.fe.size >= 64);
    const before = files.filter((r) => r.fe.off <= idx.terrainEnd && !isTerrainSize(r.fe.size)), after = files.filter((r) => r.fe.off > idx.terrainEnd);
    if (before.length < SMALL_WORLD) { await scan([...before, ...after]); idx.full = true; }
    else if (!(await scan(after))) { await scan(before); idx.full = true; }
    return out;
  })();
  return idx.objects;
}

/** X, Y from the start of an .fcb with a WorldSector root (otherwise null). */
export function worldSectorXY(h: Uint8Array): [number, number] | null {
  if (h.length < 24) return null;
  const dv = new DataView(h.buffer, h.byteOffset, h.byteLength);
  if (dv.getUint32(0, true) !== 0x4643626e) return null;
  let p = 16;
  if (h[p]! >= 0xfe) p += 4;
  p++;
  if (dv.getUint32(p, true) !== H.WorldSector) return null;
  p += 4;
  let n = h[p++]!;
  if (n >= 0xfe) return null;
  let x = -1, y = -1;
  for (; n > 0 && p + 5 <= h.length; n--) {
    const k = dv.getUint32(p, true), sz = h[p + 4]!;
    p += 5;
    if (sz >= 0xfe || p + sz > h.length) break;
    if (sz === 4 && k === H.X) x = dv.getUint32(p, true);
    if (sz === 4 && k === H.Y) y = dv.getUint32(p, true);
    p += sz;
  }
  return x >= 0 && y >= 0 ? [x, y] : null;
}

export async function loadDuniaLevel(text: string, main: VFile, ctx: LoadContext): Promise<Model> {
  const spec = JSON.parse(text.slice(LEVEL_MARK.length)) as LevelSpec;
  const arc = main.archive ?? ctx.archives.find((a) => duniaApi(a)) ?? null;
  const api = duniaApi(arc);
  const world = api?.duniaWorld(spec.world);
  if (!arc || !api || !world) throw new Error('Уровень Dunia открывается из архивов игры (папка Data_Win32)');
  const desc = worldDescriptor(await api.readRef(world.gameXml));
  const width = desc.countX || spec.x0 + spec.w;
  const avatar = spec.game === 'avatar' && !!api.refByPath && !!spec.map;
  // Avatar: sector files have names — levels/<map>/generated/sdat/sd<N>.csdat (terrain), worldsectors/… (objects)
  const sectorFile = (kind: string, x: number, y: number) => {
    const n = y * width + x, g = `${spec.map}/generated`; // numbered across the world (the second map of a world starts at 256)
    return api.refByPath!(kind === 'terrain' ? `${g}/sdat/sd${n}.csdat` : `${g}/worldsectors/${kind}${n}.data.fcb`);
  };
  const idx: WorldIndex = avatar ? { files: [], terrain: new Map(), terrainEnd: 0, full: true } : await worldIndex(api, world);
  const sectors = new Map<number, TerrainSector>();
  const want: FatRef[] = [], wantId: number[] = [];
  for (let y = spec.y0; y < spec.y0 + spec.h; y++) for (let x = spec.x0; x < spec.x0 + spec.w; x++) { const r = avatar ? sectorFile('terrain', x, y) : idx.terrain.get(y * width + x); if (r) { want.push(r); wantId.push(y * width + x); } }
  // Avatar files are named by position, so the world sector number comes from the name (the header holds the map's own)
  await mapLimit(want.map((r, i) => [r, wantId[i]!] as const), 8, async ([r, id]) => { try { const s = parseTerrainSector(await api.readRef(r)); if (avatar) s.id = id; sectors.set(s.id, s); } catch { /* damaged */ } });
  const step = terrainStep(spec.w, spec.h);
  const terrain = terrainMeshes(spec, sectors, width, desc.layers, step);
  const water = waterMesh(spec, sectors, width, step);
  if (water) terrain.push(water);

  const B = new LevelBuilder();
  const info = [`${avatar ? 'Avatar: The Game' : 'Far Cry 2'} (Dunia): ${spec.world} · ${spec.name} — сектора ${spec.x0}…${spec.x0 + spec.w - 1} × ${spec.y0}…${spec.y0 + spec.h - 1} (${spec.w * 64}×${spec.h * 64} м)`,
    `Ландшафт: секторов ${sectors.size} из ${spec.w * spec.h}, сетка ${step} м, слоёв ${terrain.length}`];
  let shown = 0;
  if (avatar && !spec.terrainOnly) {
    // objects of the map: the mission layers, near landmarks (large rocks, nests) and far ones (floating mountains)
    const refs: FatRef[] = [];
    for (let y = spec.y0; y < spec.y0 + spec.h; y++) for (let x = spec.x0; x < spec.x0 + spec.w; x++)
      for (const k of ['worldsector', 'landmarknear', 'landmarkfar_']) { const r = sectorFile(k, x, y); if (r) refs.push(r); }
    // world-wide objects outside the sectors: <world>.mapsdata.fcb (map objects) and <world>.omnis.fcb
    for (const k of ['mapsdata', 'omnis']) { const r = api.refByPath!(`worlds/${world.name}/generated/${world.name}.${k}.fcb`); if (r) refs.push(r); }
    shown = await placeEntities(arc, api, world.name, refs, B, (s) => info.push(s));
  } else if (!spec.terrainOnly) {
    const objs = await worldObjects(api, world, idx);
    const refs: FatRef[] = [];
    const inReg = (x: number, y: number) => x >= spec.x0 && x < spec.x0 + spec.w && y >= spec.y0 && y < spec.y0 + spec.h;
    for (let y = spec.y0; y < spec.y0 + spec.h; y++) for (let x = spec.x0; x < spec.x0 + spec.w; x++) refs.push(...(objs.get(y * 65536 + x) ?? []));
    if (!idx.full && want.length) {
      // large world: collection sectors sit in the terrain block next to their terrain (Morton order by map)
      const lo = Math.min(...want.map((r) => r.fe.off)), hi = Math.max(...want.map((r) => r.fe.off));
      const cand = idx.files.filter((r) => r.fe.off > lo - 65536 && r.fe.off < hi + 65536 && r.fe.size >= 64 && !isTerrainSize(r.fe.size));
      const heads = await mapLimit(cand, 32, async (r) => { try { return await api.readRef(r, 64); } catch { return null; } });
      heads.forEach((h, i) => { const xy = h && worldSectorXY(h); if (xy && inReg(xy[0], xy[1]) && !refs.includes(cand[i]!)) refs.push(cand[i]!); });
    }
    shown = await placeEntities(arc, api, world.name, refs, B, (s) => info.push(s));
  } else info.push('Весь мир — только ландшафт; объекты — на картах worlds/…/maps/*.fc2level');
  const meshes = [...B.build(), ...terrain];
  if (!meshes.length) throw new Error('В области уровня нет секторов');
  if (!shown && !spec.terrainOnly) info.push('Объекты не найдены');
  info.push(water ? `Вода: по уровню сектора (${[...new Set([...sectors.values()].map((x) => x.water).filter(Boolean))].slice(0, 5).join(', ')} м), полупрозрачная плоскость там, где земля ниже` : 'Воды в области нет');
  info.push(avatar ? 'Не показаны: небо; деревья RealTree (.rtx) — только метки' : 'Не показаны: небо; деревья RealTree — приближённо');
  return { meshes, instances: B.scene, skeleton: null, motions: [], bounds: boundsOf(meshes), info, defaultZUp: true };
}

async function placeEntities(arc: Archive, api: DuniaArchiveApi, worldName: string, sectorRefs: FatRef[], B: LevelBuilder, note: (s: string) => void): Promise<number> {
  // the world's archetype library
  let lib = new Map<string, { model: string; parts: string[] }>();
  const le = arc.lookup(`worlds/${worldName}/generated/entitylibrary.fcb`);
  if (le) { try { lib = entityLibrary(parseFcb(await arc.read(le))); } catch { note('entitylibrary.fcb не прочитана'); } }
  const ents: LevelEntity[] = [], unknown = new Set<string>();
  let noModel = 0, sectorsWithObjects = 0, collected = 0;
  const markers: LevelMarker[] = [];
  await mapLimit(sectorRefs, 8, async (r) => {
    let root: FcbObject;
    try { root = parseFcb(await api.readRef(r)); } catch { return; }
    const s = sectorEntities(root, lib);
    if (s.list.length) sectorsWithObjects++;
    ents.push(...s.list); noModel += s.noModel; markers.push(...s.markers);
    for (const c of sectorCollections(root)) {
      const name = api.nameOfHash(c.hash);
      ents.push({ name: name?.split('\\').pop()?.replace(/\.xbg$/i, '') ?? `#${c.hash.toString(16)}`, model: `#${c.hash.toString(16).padStart(8, '0')}`, parts: [], pos: c.pos, angles: [0, 0, c.yaw], layer: 'collections' });
      collected++;
    }
    for (const a of s.unknownArchetype) unknown.add(a);
  });
  ents.sort((a, b) => a.name.localeCompare(b.name) || a.pos[0]! - b.pos[0]! || a.pos[1]! - b.pos[1]! || a.pos[2]! - b.pos[2]!);
  // models: near LOD; if together they exceed the triangle budget, the "heaviest" ones (count × triangles) get the distant LOD
  // collections (grass, bushes, rocks: hundreds of thousands of instances per map) separately: LOD1 and thinning to their own budget
  const counts = new Map<string, number>(), colCounts = new Map<string, number>();
  for (const e of ents) { const m = e.layer === 'collections' ? colCounts : counts; m.set(e.model.toLowerCase(), (m.get(e.model.toLowerCase()) ?? 0) + 1); }
  const parsedModels = new Map<string, { u: Uint8Array; x: Xbg } | null>();
  // model by path or by hash (#xxxxxxxx: collections); non-.xbg ones (RealTree trees, .rtr) are skipped
  const realtrees = new Set<string>(), rtMeshes = new Map<string, Mesh[]>();
  // RealTree: an approximate mesh (branches as tubes, foliage as cards) with bark and foliage materials from .xbm
  const realTreeOf = async (t: RealTree): Promise<Mesh[]> => {
    const mats = await Promise.all(t.materials.map(async (m) => {
      const e = arc.lookup(m.replace(/\.mlm$/i, '.xbm'));
      try { return e ? { path: m, x: parseXbm(await arc.read(e)) } : null; } catch { return null; }
    }));
    const slot = (x: XbmMaterial | undefined, ...keys: string[]) => { for (const k of keys) if (x?.textures[k]) return x.textures[k]; return undefined; };
    const pick = (trunk: boolean) => {
      const m = mats.find((q) => q && /trunk|bark/i.test(q.x.shader + q.x.name) === trunk) ?? mats[trunk ? 0 : 1] ?? null;
      return { material: m?.path, texture: slot(m?.x, 'DiffuseTexture1', 'DiffuseTexture') ?? '', normal: slot(m?.x, 'NormalTexture1', 'NormalTexture') };
    };
    return realTreeMeshes(t, pick(true), pick(false));
  };
  const displayName = (k: string) => (k.startsWith('#') ? api.nameOfHash(parseInt(k.slice(1), 16)) ?? k : k);
  const readModel = async (k: string) => {
    if (k.startsWith('#')) { const r = api.refByHash(parseInt(k.slice(1), 16)); return r ? api.readRef(r) : null; }
    const e = arc.lookup(k);
    return e ? arc.read(e) : null;
  };
  await mapLimit([...new Set([...counts.keys(), ...colCounts.keys()])], 8, async (k) => {
    try {
      const u = await readModel(k);
      if (!u) { parsedModels.set(k, null); return; }
      if (String.fromCharCode(u[0]!, u[1]!, u[2]!, u[3]!) !== 'HSEM') {
        parsedModels.set(k, null);
        if (isRealTree(u)) { realtrees.add(k); try { rtMeshes.set(k, await realTreeOf(parseRealTree(u))); } catch { /* not decoded */ } }
        return;
      }
      parsedModels.set(k, { u, x: parseXbg(u) });
    } catch { parsedModels.set(k, null); }
  });
  const lodOf = new Map<string, number>();
  const trisOf = (k: string, l: number) => {
    const rt = rtMeshes.get(k);
    if (rt) return rt.reduce((n, m) => n + m.indices.length / 3, 0);
    const p = parsedModels.get(k), L = p?.x.lods[Math.min(l, (p?.x.lods.length ?? 1) - 1)];
    if (!p || !L) return 0;
    // as in xbgMeshes: without parts hidden by default (damage states, night headlights)
    let n = 0;
    L.prims.forEach((pr, i) => { const name = p.x.parts[pr.part]?.name ?? ''; if (!/STATE0*[2-9]$|_N_/i.test(name.replace(/_LOD\d+$/i, ''))) n += ((L.prims[i + 1]?.firstIndex ?? L.icount) - pr.firstIndex) / 3; });
    return n;
  };
  let total = 0;
  for (const [k, n] of counts) total += n * trisOf(k, 0);
  const lodNote = total;
  if (total > TRI_BUDGET) {
    const order = [...counts].sort((a, b) => b[1] * trisOf(b[0], 0) - a[1] * trisOf(a[0], 0));
    for (const [k, n] of order) {
      if (total <= TRI_BUDGET) break;
      const p = parsedModels.get(k);
      if (!p || p.x.lods.length < 2) continue;
      const far = Math.min(2, p.x.lods.length - 1);
      total -= n * (trisOf(k, 0) - trisOf(k, far));
      lodOf.set(k, far);
    }
  }
  const colLod = (k: string) => Math.min(COLLECTION_LOD, (parsedModels.get(k)?.x.lods.length ?? 1) - 1);
  // the budget is split equally between collection models: rare ones (rocks, bushes) stay whole, bulk ones (grass) are thinned
  const colKeepOf = new Map<string, number>();
  let colTotal = 0;
  {
    const rows = [...colCounts].map(([k, n]) => ({ k, t: n * trisOf(k, colLod(k)) })).filter((r) => r.t > 0).sort((a, b) => a.t - b.t);
    let left = COLLECTION_BUDGET;
    rows.forEach((r, i) => { colTotal += r.t; const keep = Math.min(1, left / (rows.length - i) / r.t); colKeepOf.set(r.k, keep); left -= keep * r.t; });
  }
  const matCache = new Map<string, Promise<XbmMaterial | null>>();
  const protos = new Map<string, Promise<{ pi: number; parts: Mesh[] } | null>>();
  const missing = new Set<string>();
  let skinned = 0;
  const protoOf = (model: string, parts: string[], lod: number) => {
    const mk = model.toLowerCase(), key = `${mk}|${lod}|${parts.join(';')}`;
    let pr = protos.get(key);
    if (!pr) {
      pr = (async () => {
        const rt = rtMeshes.get(mk);
        if (rt?.length) return { pi: B.proto(displayName(model), rt, 'static', (m) => m.name), parts: rt };
        const p = parsedModels.get(mk);
        if (!p) { if (!realtrees.has(mk)) missing.add(model); return null; }
        try {
          const r = await xbgMeshes(p.u, arc, matCache, lod, p.x);
          // with a skeleton (people, animals): in the bind pose; a kit without a part list gets one variant per slot
          const all = r.skinned ? bakeBindPose(r.x, r.meshes) : r.meshes;
          if (r.skinned) skinned++;
          const want = new Set(parts.map((q) => q.toUpperCase()));
          const kit = want.size ? new Set<string>() : kitHiddenParts(all.map((m) => m.name.split(' · ')[0]!));
          const list = all.filter((m) => { const part = m.name.split(' · ')[0]!; return !m.defaultHidden && !kit.has(part) && (!want.size || want.has(part.toUpperCase())); });
          if (!list.length) return null;
          const label = (m: Mesh) => m.material?.split('\\').pop() || m.texture.split('\\').pop() || '?';
          return { pi: B.proto(displayName(model), list, 'static', label), parts: list };
        } catch { missing.add(model); return null; }
      })();
      protos.set(key, pr);
    }
    return pr;
  };
  let placed = 0, placedCol = 0, treeInst = 0;
  const treeMarks: Array<{ name: string; pos: number[] }> = [];
  const pick = rngOf(0x5eed);
  let thinned = 0;
  for (const e of ents) {
    const col = e.layer === 'collections', mk = e.model.toLowerCase();
    if (col && (colKeepOf.get(mk) ?? 1) < 1 && pick() >= colKeepOf.get(mk)!) { thinned++; continue; }
    const pr = await protoOf(e.model, e.parts, col ? colLod(mk) : lodOf.get(mk) ?? 0);
    if (!pr) { if (realtrees.has(e.model.toLowerCase())) { treeInst++; treeMarks.push({ name: e.name, pos: e.pos }); } continue; }
    const M = new Float64Array(16);
    compose(e.pos, anglesQuat(e.angles), [1, 1, 1], M);
    const path = displayName(e.model);
    const folder = path.startsWith('#') ? 'collections' : path.replace(/\\/g, '/').split('/').slice(0, -1).join('/') || 'graphics';
    B.place(pr.pi, pr.parts, M, e.name, e.layer === 'collections' ? `collections/${folder}` : folder);
    placed++;
    if (e.layer === 'collections') placedCol++;
  }
  // markers (hidden; enabled in the mesh list): particles, lights, RealTree trees (their mesh is built by the engine, here only the placement)
  const mark = (list: Array<{ name: string; pos: number[] }>, label: string, color: number[], size: number, layer: string) => {
    if (!list.length) return;
    const m = markerMesh(label, size, color), pi = B.proto(label, [m], 'marker', () => label, true);
    for (const x of list) { const M = new Float64Array(16); compose(x.pos, [1, 0, 0, 0], [1, 1, 1], M); B.place(pi, [m], M, x.name, layer); }
  };
  mark(markers.filter((x) => x.kind === 'particle'), 'Метки · частицы', [0.3, 0.8, 1], 0.3, 'particle');
  mark(markers.filter((x) => x.kind === 'light'), 'Метки · свет', [1, 0.85, 0.3], 0.3, 'light');
  mark(treeMarks, 'Метки · деревья RealTree (не разобраны)', [0.25, 0.75, 0.2], 1.5, 'realtree');
  note(`Объекты: ${placed} из ${ents.length} с моделью (секторов с объектами ${sectorsWithObjects}, файлов секторов ${sectorRefs.length}; моделей ${[...protos.keys()].length}, треугольников ${B.tris})`);
  if (lodOf.size) note(`Дальний LOD у ${lodOf.size} моделей (ближние LOD всех объектов — ${Math.round(lodNote / 1e6 * 10) / 10} млн треугольников, бюджет ${TRI_BUDGET / 1e6} млн)`);
  if (collected) note(`Коллекции (трава, кусты, камни, мусор — кисть редактора), LOD${COLLECTION_LOD}: ${placedCol} из ${collected}${thinned ? ` (массовые модели прорежены: всего ${Math.round(colTotal / 1e5) / 10} млн треугольников, бюджет ${COLLECTION_BUDGET / 1e6} млн)` : ''}${realtrees.size ? `; деревья и кусты RealTree (.rtr): моделей ${realtrees.size}${rtMeshes.size ? ', приближённо — ветви трубками по узлам, листва карточками у концов ветвей (сетку игра строит сама)' : ''}${treeInst ? `, не разобрано ${treeInst} экземпляров (метки)` : ''}` : ''}`);
  if (noModel) note(`Без модели (логика, точки, звук, частицы, свет): ${noModel}`);
  if (markers.length || treeMarks.length) note(`Метки (скрыты, включаются в списке мешей): частицы ${markers.filter((x) => x.kind === 'particle').length}, свет ${markers.filter((x) => x.kind === 'light').length}, деревья RealTree ${treeMarks.length}`);
  if (skinned) note(`Модели со скелетом (люди, животные) — в bind-позе: ${skinned}`);
  if (missing.size) note(`Модели не найдены: ${missing.size} (${[...missing].slice(0, 3).join(', ')}${missing.size > 3 ? '…' : ''})`);
  if (unknown.size) note(`Архетипы не найдены в entitylibrary.fcb: ${unknown.size} (${[...unknown].slice(0, 2).join(', ')})`);
  return placed;
}
