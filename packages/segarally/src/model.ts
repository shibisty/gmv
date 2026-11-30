// Sega Rally Championship (PC): a .MDL with its .TEX as a model. Textured polygons map the whole texture onto the
// quad (Saturn distorted sprites: corners A, B, C, D ↔ texture corners), flipped by the attribute's direction bits.
// Tracks (desert, forest, lake, mount and their split-screen versions) are drawn as they are placed; the blocks of
// other modules (cars, wheels, menu objects) are laid out side by side.
import { boundsOf, computeNormals } from '@gmvjs/core/geometry';
import type { DecodedImage, Mesh, Model, VFile } from '@gmvjs/core/types';
import { parseMdl, type SrBlock } from './mdl';
import { parsePe } from './pe';
import { decodeTexture, readTexModule, readTexTable, tableSpan, type SrTexEntry, type SrTexMem } from './tex';

/** Units per metre: cars are about 4 400 units long. Track points are stored 16 times coarser (a road quad: 143 → 2.3 m). */
export const UNITS = 1000;
export const TRACK_SCALE = 16;
const TRACK = /^(desert|forest|lake|mount)(2p)?$/i;

/** Direction bits of the polygon attribute (H / V flip of the texture). */
export const FLIP_H = 0x10, FLIP_V = 0x20;

interface Group { key: string; pos: number[]; uv: number[]; idx: number[]; image?: DecodedImage; color?: number[]; label: string }

export async function loadSrMdl(main: VFile): Promise<Model> {
  const name = main.name.replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '');
  const pe = parsePe(new Uint8Array(await main.arrayBuffer())), blocks = parseMdl(pe);
  if (!blocks.length) throw new Error(`${main.name}: нет объектов`);
  const info = [`Sega Rally Championship: ${main.name} — объектов ${blocks.length}, полигонов ${blocks.reduce((a, b) => a + b.polys.length, 0)}`];
  // textures: the .TEX of the same name next to the model
  const a = main.archive, texPath = (main.path ?? main.name).replace(/\.mdl$/i, '.tex');
  let mem: { packed: SrTexMem | null; pairs: SrTexMem[] } | null = null;
  const te = a?.lookup(texPath);
  if (te && a) { try { mem = readTexModule(parsePe(await a.read(te))); } catch (e) { info.push(`Текстуры ${texPath}: ${(e as Error).message}`); } }
  else info.push(`Текстуры не найдены (${texPath})`);
  // texture tables in address order ↔ raw pairs of the .TEX in order (matched by size)
  const tables = [...new Set(blocks.map((b) => b.texTable).filter((t) => t > 0))].sort((x, y) => x - y);
  const tableMem = new Map<number, { entries: SrTexEntry[]; mem: SrTexMem | null; texBase: number; lutBase: number }>();
  const freePairs = [...(mem?.pairs ?? [])];
  for (const t of tables) {
    const entries = readTexTable(pe.image, t), span = tableSpan(entries);
    let m: SrTexMem | null = mem?.packed ?? null;
    if (!m && freePairs.length) {
      const k = freePairs.findIndex((p) => p.tex.length >= span.texBytes && p.lut.length >= span.lutBytes && p.tex.length - span.texBytes < 64);
      m = freePairs.splice(k >= 0 ? k : 0, 1)[0] ?? null;
    }
    tableMem.set(t, { entries, mem: m, texBase: span.texBase, lutBase: span.lutBase });
  }
  const images = new Map<string, DecodedImage | null>();
  const imageOf = (t: number, i: number): DecodedImage | null => {
    const k = `${t}:${i}`;
    if (!images.has(k)) {
      const tm = tableMem.get(t), e = tm?.entries[i];
      const img = e && tm?.mem ? decodeTexture(e, tm.mem, tm.texBase, tm.lutBase) : null;
      images.set(k, img ? ({ ...img, name: `${name}#${i}` } as DecodedImage) : null);
    }
    return images.get(k)!;
  };
  const track = TRACK.test(name), groups = new Map<string, Group>();
  let x0 = 0, missing = 0;
  blocks.forEach((b, bi) => {
    let dx = 0;
    if (!track) {
      // side by side along X, 0.5 m apart
      let mn = Infinity, mx = -Infinity;
      for (let i = 0; i < b.points.length; i += 3) { mn = Math.min(mn, b.points[i]!); mx = Math.max(mx, b.points[i]!); }
      dx = x0 - mn; x0 += mx - mn + 500;
    }
    addBlock(b, bi, dx, track, groups, imageOf, () => missing++);
  });
  const meshes: Mesh[] = [];
  for (const g of groups.values()) {
    const n = g.pos.length / 3, pos = Float32Array.from(g.pos);
    meshes.push({
      name: g.label, texture: g.image?.name ?? '', shader: '', vertexCount: n, pos, nor: computeNormals(pos, g.idx), uv: Float32Array.from(g.uv),
      bone: new Float32Array(0), weight: new Float32Array(0), indices: n > 65535 ? Uint32Array.from(g.idx) : Uint16Array.from(g.idx), skinned: false,
      ...(g.image ? { image: g.image, alphaTest: true } : { color: g.color ?? [0.6, 0.6, 0.6] }),
    } as Mesh);
  }
  if (missing) info.push(`Полигонов без текстуры (нет таблицы или данных): ${missing}`);
  return { meshes, skeleton: null, motions: [], bounds: boundsOf(meshes), flipZ: false, defaultZUp: false, cameraYaw: 0, info };
}

function addBlock(b: SrBlock, bi: number, dx: number, track: boolean, groups: Map<string, Group>, imageOf: (t: number, i: number) => DecodedImage | null, miss: () => void): void {
  const sc = track ? TRACK_SCALE / UNITS : 1 / UNITS;
  for (const p of b.polys) {
    const textured = (p.attr & 0x40) !== 0 && b.texTable > 0;
    let key: string, image: DecodedImage | null = null, color: number[] | undefined;
    if (textured) {
      const i = p.col / 8 - 1;
      image = imageOf(b.texTable, i);
      if (!image) miss();
      key = image ? `t${b.texTable}:${i}` : 'missing';
    } else {
      const c = p.col;
      color = [(c & 31) / 31, ((c >> 5) & 31) / 31, ((c >> 10) & 31) / 31];
      key = `c${c & 0x7fff}`;
    }
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { key, pos: [], uv: [], idx: [], ...(image ? { image } : {}), ...(color ? { color } : {}), label: image ? image.name ?? key : track ? `цвет ${key.slice(1)}` : `блок ${bi} · цвет` }));
    const base = g.pos.length / 3, fh = (p.attr & FLIP_H) !== 0, fv = (p.attr & FLIP_V) !== 0;
    const corners = p.idx.length === 4 ? [[0, 0], [1, 0], [1, 1], [0, 1]] : [[0, 0], [1, 0], [1, 1]];
    p.idx.forEach((v, k) => {
      g!.pos.push((b.points[v * 3]! + dx) * sc, b.points[v * 3 + 1]! * sc, b.points[v * 3 + 2]! * sc);
      const [u, w] = corners[k]!;
      g!.uv.push(fh ? 1 - u! : u!, fv ? 1 - w! : w!);
    });
    g.idx.push(base, base + 1, base + 2);
    if (p.idx.length === 4) g.idx.push(base, base + 2, base + 3);
  }
}
