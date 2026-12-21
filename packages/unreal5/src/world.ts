// Streamed World Partition world (S.T.A.L.K.E.R. 2): the whole landscape as chunks per landscape component with a
// level of detail by distance from the camera (cascades: grid step 1…32 quads, a skirt against cracks), and the
// content cells of the streaming grids loaded around the camera, those in its view cone first, dropped behind it.
import type { DecodedImage, Mesh, ModelStream, StreamSink, StreamView } from '@gmvjs/core/types';
import { landscapeAxis, landscapeGrid, landscapeHeights, resampleHeights, terrainChunk, type LandscapeGrid } from './landscape';
import { gridOf, lightComponents, loadMap, mul, MIRROR_Y, type MapSource, type Mat, type TerrainColor } from './map';
import type { ObjRef } from './props';
import type { ZenPackage } from './zen';

/** What the world needs from the game (UeGame). */
export interface WorldSource extends MapSource {
  /** Package names (lower case) of the archives matching a pattern. */
  packageNames(re: RegExp): string[];
  package(name: string): Promise<{ pkg: ZenPackage; bulk: unknown } | null>;
  /** Register the bulk reader of a parsed package (textures that are its exports). */
  adopt(p: { pkg: ZenPackage; bulk: unknown }): void;
  exists(name: string): boolean;
  terrainColor(): Promise<TerrainColor | null>;
  /** Drop cached meshes and textures when they grow too big. */
  trimCaches(): void;
}

export interface StreamGrid { name: string; origin: number[]; cellSize: number }

interface TerrainComp {
  key: string;
  pkg: string;
  index: number;
  grid: LandscapeGrid;
  /** Component space → model space (mirrored Y). */
  M: Mat;
  /** Section base in quads (colour map). */
  bx: number; by: number;
  /** Centre and half size in model units (XY), height range. */
  cx: number; cy: number; half: number; zMin: number; zMax: number;
  /** Heights every COARSE quads (and the last edge), kept for the whole session. */
  coarse: Float32Array;
  /** Grid step currently shown (0: none). */
  step: number;
}

interface CellState {
  name: string; grid: string; box: [number, number, number, number];
  state: 'queued' | 'loading' | 'shown' | 'empty' | 'failed';
  tris: number; at: number;
  /** Mesh LOD shown (or being loaded). */
  lod: number;
}

const COARSE = 4;
const UNITS = 100;
/** Grid step by distance in metres. */
const LODS: Array<[number, number]> = [[350, 1], [800, 2], [1700, 4], [3600, 8], [7000, 16]];
const FAR_STEP = 32;
/** Content grids and their load radius in metres (foliage: trees and bushes only). */
const CONTENT: Array<[RegExp, number]> = [[/^Architecture$/i, 220], [/^MainGrid$/i, 160], [/^Props$/i, 120], [/^TreesEnv$/i, 260], [/^BakedFoliageGridNonDistantTrees$/i, 200]];
/** Mesh LOD of a content cell by its distance in metres (cells come back finer when the camera gets close). */
const CELL_LODS: Array<[number, number]> = [[60, 0], [130, 1], [Infinity, 2]];
/** Triangles of loaded content kept on the GPU before the farthest cells are dropped. */
const CONTENT_TRIS = 10_000_000;

export class StalkerWorld implements ModelStream {
  readonly unitsPerMeter = UNITS;
  readonly home: { eye: number[]; target: number[] };
  private sink: StreamSink | null = null;
  private view: StreamView | null = null;
  private running = false;
  private disposed = false;
  private readonly comps = new Map<string, TerrainComp>();
  private terrainQueue: string[] = [];
  private terrainTotal = 0;
  private colour: TerrainColor | null = null;
  private farMap: DecodedImage | null = null;
  private readonly full = new Map<string, Float32Array>();
  private readonly cells = new Map<string, CellState>();
  private lastStatus = '';

  constructor(private readonly src: WorldSource, private readonly dir: string, private readonly grids: StreamGrid[], private readonly landQuads = 8128) {
    const c = (landQuads * UNITS) / 2;
    this.home = { eye: [c, -c, 25000], target: [c + 10000, -c - 10000, 20000] };
    this.terrainQueue = src.packageNames(/\/_generated_\/terrain_l\d+_x-?\d+y-?\d+\.umap$/i);
    this.terrainTotal = this.terrainQueue.length;
  }

  /** Model bounds of the world (the landscape square). */
  get bounds(): { min: number[]; max: number[] } { const s = this.landQuads * UNITS; return { min: [0, -s, -5000], max: [s, 0, 15000] }; }

  start(sink: StreamSink): void { this.sink = sink; this.kick(); }
  update(view: StreamView): void { this.view = view; this.kick(); }
  dispose(): void { this.disposed = true; this.sink = null; }
  /** Still working through its queue. */
  get busy(): boolean { return this.running; }

  /** Loaded terrain components / all, content cells shown (for tests and the status line). */
  stats(): { terrain: number; terrainCells: number; terrainTotal: number; cells: number; queued: number; tris: number } {
    let cells = 0, queued = 0, tris = 0;
    for (const c of this.cells.values()) { if (c.tris) { cells++; tris += c.tris; } if (c.state === 'queued') queued++; }
    return { terrain: this.comps.size, terrainCells: this.terrainTotal - this.terrainQueue.length, terrainTotal: this.terrainTotal, cells, queued, tris };
  }

  private kick(): void {
    if (this.running || this.disposed || !this.sink) return;
    this.running = true;
    void this.pump().finally(() => { this.running = false; });
  }

  /** One job at a time, the most urgent first; yields between jobs so frames keep coming. */
  private async pump(): Promise<void> {
    this.colour ??= await this.src.terrainColor().catch(() => null);
    if (this.colour && !this.farMap) this.farMap = await this.colour.region([0, 0, 1, 1], 2048).catch(() => null);
    for (;;) {
      if (this.disposed) return;
      const job = this.nextJob();
      if (!job) { this.status(); return; }
      try { await job(); } catch { /* a failed piece stays as it is */ }
      this.status();
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  private eye(): number[] | null { return this.view ? this.view.eye : null; }

  /** Distance (model units) from the eye to a box in XY (and height). */
  private dist(cx: number, cy: number, half: number, z = 0): number {
    const e = this.eye();
    if (!e) return Infinity;
    const dx = Math.max(0, Math.abs(e[0]! - cx) - half), dy = Math.max(0, Math.abs(e[1]! - cy) - half);
    return Math.hypot(dx, dy, e[2]! - z);
  }

  /** In front of the camera (inside a widened view cone) — or close enough to matter anyway. */
  private ahead(cx: number, cy: number, half: number): boolean {
    const v = this.view;
    if (!v) return true;
    const dx = cx - v.eye[0]!, dy = cy - v.eye[1]!, l = Math.hypot(dx, dy);
    if (l < half * 1.5) return true;
    const hl = Math.hypot(v.dir[0]!, v.dir[1]!) || 1, cos = (dx * v.dir[0]! + dy * v.dir[1]!) / (l * hl);
    const halfFov = Math.atan(Math.tan(v.fovY / 2) * Math.max(1, v.aspect));
    return cos > Math.cos(Math.min(Math.PI, halfFov + 0.35 + Math.atan(half / l)));
  }

  private wantStep(c: TerrainComp): number {
    if (!this.view?.fly) return FAR_STEP;
    const d = this.dist(c.cx, c.cy, c.half, (c.zMin + c.zMax) / 2) / UNITS;
    for (const [m, s] of LODS) if (d < m) return s;
    return FAR_STEP;
  }

  private nextJob(): (() => Promise<void>) | null {
    // 1. terrain cells not read yet, nearest first (all of them: the whole landscape is shown)
    // 2. terrain components whose level of detail changed, nearest first
    // 3. content cells around the camera
    let best: { pri: number; job: () => Promise<void> } | null = null;
    const offer = (pri: number, job: () => Promise<void>) => { if (!best || pri < best.pri) best = { pri, job }; };
    if (this.terrainQueue.length) {
      let bi = 0, bd = Infinity;
      this.terrainQueue.forEach((n, i) => { const d = this.cellDist(n); if (d < bd) { bd = d; bi = i; } });
      const name = this.terrainQueue[bi]!;
      offer(bd / UNITS < 800 ? 0 : 2e6 + bd, () => { this.terrainQueue.splice(bi, 1); return this.readTerrainCell(name); });
    }
    for (const c of this.comps.values()) {
      const want = this.wantStep(c);
      if (want === c.step) continue;
      const d = this.dist(c.cx, c.cy, c.half) / UNITS;
      // coarser is cheap and urgent only near; a missing chunk first
      const pri = c.step === 0 ? 1e6 + d : want < c.step ? d * (this.ahead(c.cx, c.cy, c.half) ? 1 : 4) : 1.5e6 + d;
      offer(pri, () => this.buildTerrain(c, want));
    }
    if (this.view?.fly) {
      this.planCells();
      // over the triangle budget only finer versions of shown cells (they replace what they had) are loaded
      const full = this.contentTris() >= CONTENT_TRIS;
      for (const c of this.cells.values()) {
        if (c.state !== 'queued' || (full && !c.tris)) continue;
        const cx = (c.box[0] + c.box[2]) / 2, cy = -(c.box[1] + c.box[3]) / 2, half = (c.box[2] - c.box[0]) / 2;
        const d = this.dist(cx, cy, half) / UNITS, pri = 5e5 + d * (this.ahead(cx, cy, half) ? 1 : 3);
        offer(pri, () => this.loadCell(c));
      }
    }
    return (best as { job: () => Promise<void> } | null)?.job ?? null;
  }

  // ---------- terrain ----------

  /** Distance to a terrain cell by its name (grid Terrain, cell size 50800 × 2^level). */
  private cellDist(name: string): number {
    const m = /_l(\d+)_x(-?\d+)y(-?\d+)/i.exec(name);
    const g = this.grids.find((x) => /^terrain$/i.test(x.name));
    if (!m || !g) return Infinity;
    const size = g.cellSize * 2 ** Number(m[1]), x0 = g.origin[0]! + Number(m[2]) * size, y0 = g.origin[1]! + Number(m[3]) * size;
    return this.dist(x0 + size / 2, -(y0 + size / 2), size / 2);
  }

  private async readTerrainCell(name: string): Promise<void> {
    const p = await this.src.package(name);
    if (!p) return;
    this.src.adopt(p);
    for (const c of lightComponents(this.src, p.pkg, /^LandscapeComponent$/)) {
      const hm = await this.src.textureRef(p.pkg, c.props.HeightmapTexture as ObjRef, 4096).catch(() => null);
      if (!hm?.rgba) continue;
      const g = landscapeGrid(c.props), bx = Number(c.props.SectionBaseX ?? 0), by = Number(c.props.SectionBaseY ?? 0), key = `${bx},${by}`;
      if (this.comps.has(key)) continue;
      const full = landscapeHeights(g, hm), coarse = resampleHeights(full, landscapeAxis(g.size, 1), landscapeAxis(g.size, COARSE));
      const M = mul(c.M, MIRROR_Y), s = Math.hypot(M[0]!, M[1]!, M[2]!), z0 = M[14]!, zs = Math.hypot(M[8]!, M[9]!, M[10]!);
      let lo = Infinity, hi = -Infinity;
      for (const v of coarse) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
      const half = (g.size * s) / 2;
      this.comps.set(key, {
        key, pkg: name, index: c.index, grid: g, M, bx, by, cx: M[12]! + (g.size / 2) * (M[0]! + M[4]!), cy: M[13]! + (g.size / 2) * (M[1]! + M[5]!), half,
        zMin: z0 + lo * zs, zMax: z0 + hi * zs, coarse, step: 0,
      });
      this.full.set(key, full);
    }
    this.trimFull();
  }

  /** Full-resolution heights are kept only for components near the camera. */
  private trimFull(): void {
    if (this.full.size <= 48) return;
    const far = [...this.full.keys()].map((k) => ({ k, d: this.comps.get(k) ? this.dist(this.comps.get(k)!.cx, this.comps.get(k)!.cy, 0) : Infinity })).sort((a, b) => b.d - a.d);
    for (const { k } of far.slice(0, this.full.size - 48)) this.full.delete(k);
  }

  /** Heights of a component at a grid step, with the sample positions. */
  private async heights(c: TerrainComp, step: number): Promise<{ h: Float32Array; xs: number[] }> {
    const size = c.grid.size, xs = landscapeAxis(size, step), coarseXs = landscapeAxis(size, COARSE);
    if (step >= COARSE && step % COARSE === 0) return { h: step === COARSE ? c.coarse : resampleHeights(c.coarse, coarseXs, xs), xs };
    let full = this.full.get(c.key);
    if (!full) {
      const p = await this.src.package(c.pkg);
      const lc = p && (this.src.adopt(p), lightComponents(this.src, p.pkg, /^LandscapeComponent$/).find((x) => x.index === c.index));
      const hm = p && lc ? await this.src.textureRef(p.pkg, lc.props.HeightmapTexture as ObjRef, 4096).catch(() => null) : null;
      if (!hm?.rgba) return { h: c.coarse, xs: coarseXs };
      full = landscapeHeights(c.grid, hm);
      this.full.set(c.key, full);
      this.trimFull();
    }
    return { h: step === 1 ? full : resampleHeights(full, landscapeAxis(size, 1), xs), xs };
  }

  private async buildTerrain(c: TerrainComp, step: number): Promise<void> {
    const { h, xs } = await this.heights(c, step), size = c.grid.size, q = this.landQuads;
    // near: the component's own part of the colour map (≈1 m per pixel); farther: one picture of the whole map
    const own = step <= 2 && this.colour ? await this.colour.region([c.bx / q, c.by / q, (c.bx + size) / q, (c.by + size) / q], step === 1 ? 256 : 128).catch(() => null) : null;
    const image = own ?? this.farMap;
    const uv: (x: number, y: number) => [number, number] = own ? (x, y) => [x / size, y / size] : (x, y) => [(c.bx + x) / q, (c.by + y) / q];
    const mesh = terrainChunk(`Ландшафт ${c.key}`, h, xs, c.M, Math.max(200, step * 150), uv);
    if (image) { mesh.image = image; mesh.texture = own ? `terrain@${c.key}` : 'terrain-map'; delete mesh.color; }
    c.step = step;
    this.sink?.add(`terrain:${c.key}`, [mesh]);
  }

  // ---------- content cells ----------

  /** Cells of the content grids within their radius (all levels), new ones queued, far ones dropped. */
  private planCells(): void {
    const e = this.eye();
    if (!e) return;
    const ex = e[0]!, ey = -e[1]!;   // UE axes
    const want = new Set<string>();
    for (const g of this.grids) {
      const rule = CONTENT.find(([re]) => re.test(g.name));
      if (!rule) continue;
      const R = rule[1] * UNITS;
      for (let level = 0; level < 10; level++) {
        const size = g.cellSize * 2 ** level, ix = (v: number, k: number) => Math.floor((v - g.origin[k]!) / size);
        for (let y = ix(ey - R, 1); y <= ix(ey + R, 1); y++) for (let x = ix(ex - R, 0); x <= ix(ex + R, 0); x++) {
          const x0 = g.origin[0]! + x * size, y0 = g.origin[1]! + y * size;
          const dx = Math.max(0, x0 - ex, ex - (x0 + size)), dy = Math.max(0, y0 - ey, ey - (y0 + size));
          if (Math.hypot(dx, dy) > R) continue;
          const name = `${this.dir}${g.name}_L${level}_X${x}Y${y}`;
          if (!this.src.exists(name)) continue;
          want.add(name);
          const lod = this.cellLod([x0, y0, x0 + size, y0 + size]), had = this.cells.get(name);
          if (!had) this.cells.set(name, { name, grid: g.name, box: [x0, y0, x0 + size, y0 + size], state: 'queued', tris: 0, at: 0, lod });
          else if (had.state === 'shown' && lod < had.lod) { had.state = 'queued'; had.lod = lod; }   // closer: finer meshes
        }
      }
    }
    // drop cells well outside their radius, and the farthest ones over the triangle budget
    for (const c of this.cells.values()) {
      if (want.has(c.name) || c.state === 'loading') continue;
      const cx = (c.box[0] + c.box[2]) / 2, cy = (c.box[1] + c.box[3]) / 2, half = (c.box[2] - c.box[0]) / 2;
      const rule = CONTENT.find(([re]) => re.test(c.grid));
      if (Math.hypot(Math.max(0, Math.abs(ex - cx) - half), Math.max(0, Math.abs(ey - cy) - half)) > (rule?.[1] ?? 300) * UNITS * 1.35) this.drop(c);
    }
  }

  /** Triangles of the content on the GPU. */
  private contentTris(): number {
    let n = 0;
    for (const c of this.cells.values()) n += c.tris;
    return n;
  }

  /** Mesh LOD for a cell box (UE axes) at the current eye. */
  private cellLod(box: [number, number, number, number]): number {
    const cx = (box[0] + box[2]) / 2, cy = -(box[1] + box[3]) / 2, d = this.dist(cx, cy, (box[2] - box[0]) / 2) / UNITS;
    return CELL_LODS.find(([m]) => d < m)![1];
  }

  private drop(c: CellState): void {
    this.sink?.remove(`cell:${c.name}`);
    this.cells.delete(c.name);
  }

  private async loadCell(c: CellState): Promise<void> {
    const shownBefore = c.tris > 0;
    c.state = 'loading';
    c.lod = this.cellLod(c.box);
    const p = await this.src.package(c.name);
    if (!p || !this.cells.has(c.name)) { c.state = 'failed'; return; }
    this.src.adopt(p);
    const m = await loadMap(this.src, p.pkg, { allowEmpty: true, foliage: ['TreeBakedFoliage', 'BushBakedFoliage'], foliageBudget: c.lod ? 600_000 : 1_500_000, meshLod: c.lod }).catch(() => null);
    if (!this.cells.has(c.name)) return;   // dropped meanwhile
    if (!m || !m.meshes.length) { c.state = m ? 'empty' : 'failed'; c.tris = 0; if (shownBefore) this.sink?.remove(`cell:${c.name}`); return; }
    for (const mesh of m.meshes) mesh.name = `${gridOf(c.name) || c.grid}: ${mesh.name}`;
    c.tris = m.meshes.reduce((n: number, x: Mesh) => n + x.indices.length / 3, 0);   // replaces the coarser version
    c.state = 'shown';
    c.at = Date.now();
    this.sink?.add(`cell:${c.name}`, m.meshes);
    this.src.trimCaches();
  }

  private status(): void {
    const s = this.stats();
    const text = s.terrainCells < s.terrainTotal
      ? `Ландшафт: ${s.terrainCells}/${s.terrainTotal} ячеек; содержимое: ${s.cells} ячеек${s.queued ? `, в очереди ${s.queued}` : ''}`
      : `Содержимое: ${s.cells} ячеек, ${(s.tris / 1e6).toFixed(1)} млн треугольников${s.queued ? `, в очереди ${s.queued}` : ''}`;
    if (text !== this.lastStatus) { this.lastStatus = text; this.sink?.status?.(text); }
  }
}
