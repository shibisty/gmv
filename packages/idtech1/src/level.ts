// A Doom level in 3D, as the renderer draws it (r_segs.c, r_plane.c, r_things.c):
// - walls per sidedef: a one-sided line has the middle texture from floor to ceiling; a two-sided one has the upper
//   texture where the other sector's ceiling is lower and the lower texture where its floor is higher (none between two
//   sky ceilings), plus the masked middle texture (alpha test) not tiled vertically. Pegging: ML_DONTPEGTOP (8) hangs the
//   upper texture from the ceiling, ML_DONTPEGBOTTOM (16) puts the one-sided middle on the floor and the lower texture
//   in line with the ceiling; offsets are added (texture x: sidedef offset + distance along the line);
// - floors and ceilings: the convex polygon of every subsector, cut out of the map bounds by the partition lines of the
//   BSP nodes down to it and then by its own segs; world-aligned 64×64 flats; F_SKY ceilings are left open;
// - sector light as vertex shade (walls along x darker, along y lighter, as the fake contrast of R_StoreWallRange);
// - things as two crossed quads of the front sprite (rotation 1 or 0), hanging things from the ceiling.
// Units are map units; X east, Y up, Z south (map y north = −Z). Ceilings are hidden by default.
import type { DecodedImage, Mesh, Model } from '@gmvjs/core/types';
import type { DoomMap } from './data';
import type { Resources } from './res';
import { THINGS } from './things';
import { THINGS64 } from './things64';

const MONSTERS: Record<number, string> = {
  3004: 'зомби', 9: 'сержант', 65: 'пулемётчик', 84: 'эсэсовец', 3001: 'имп', 3002: 'демон', 58: 'спектр', 3006: 'потерянная душа',
  3005: 'какодемон', 69: 'рыцарь ада', 3003: 'барон ада', 68: 'арахнотрон', 71: 'элементаль боли', 66: 'ревенант', 67: 'манкубус',
  64: 'архвиль', 7: 'паук-предводитель', 16: 'кибердемон', 72: 'Коммандер Кин', 88: 'Икона греха',
};
const MONSTERS64: Record<number, string> = {
  3004: 'зомби', 9: 'сержант', 3001: 'имп', 3007: 'ночной имп', 3002: 'демон', 58: 'спектр', 3005: 'какодемон', 3003: 'барон ада',
  69: 'рыцарь ада', 3006: 'потерянная душа', 68: 'арахнотрон', 71: 'элементаль боли', 67: 'манкубус', 16: 'кибердемон', 3013: 'Мать демонов',
  3008: 'морпех-бот', 3009: 'морпех-бот', 3010: 'морпех-бот', 3014: 'кибердемон (заставка)',
};
const ML_DONTPEGTOP = 8, ML_DONTPEGBOTTOM = 16, MTF_MULTI = 16;
// Doom 64 line flags (doomdata.h of Doom 64 EX)
const ML_DRAWMIDTEXTURE = 0x200, ML_SWITCHX02 = 0x2000, ML_SWITCHX04 = 0x4000, ML_BLENDFULLTOP = 0x200000, ML_BLENDFULLBOTTOM = 0x400000, ML_BLENDING = 0x800000;
const isSky = (pic: string) => pic.startsWith('F_SKY');

class Batch {
  pos: number[] = []; uv: number[] = []; nor: number[] = []; shade: number[] = []; idx: number[] = [];
  /** A polygon with its vertices in front-facing (counter-clockwise) order, fan-triangulated. */
  /** shade: one grey value (128 = unchanged), or an RGB shade per vertex. */
  poly(p: number[][], uv: number[][], n: number[], shade: number | number[][]) {
    const b = this.pos.length / 3;
    for (let i = 0; i < p.length; i++) {
      this.pos.push(...p[i]!); this.uv.push(...uv[i]!); this.nor.push(...n);
      const c = typeof shade === 'number' ? [shade, shade, shade] : shade[i]!;
      this.shade.push(c[0]!, c[1]!, c[2]!, 255);
    }
    for (let i = 1; i + 1 < p.length; i++) this.idx.push(b, b + i, b + i + 1);
  }
}

function meshOf(name: string, key: string, b: Batch, image: DecodedImage, extra: Partial<Mesh> = {}): Mesh {
  const n = b.pos.length / 3;
  return { name, texture: `doom:${key}`, image, vertexCount: n, pos: Float32Array.from(b.pos), nor: Float32Array.from(b.nor), uv: Float32Array.from(b.uv),
    bone: new Float32Array(n * 4), weight: new Float32Array(n * 4).map((_, i) => (i % 4 ? 0 : 1)), indices: n > 65535 ? Uint32Array.from(b.idx) : Uint16Array.from(b.idx),
    skinned: false, vertexShade: Uint8Array.from(b.shade), ...extra };
}

/** Sector light 0…255 → vertex shade (128 = unchanged); dark sectors keep some light to stay readable. */
const shadeOf = (light: number) => Math.round(128 * Math.min(1, 0.12 + Math.max(0, Math.min(255, light)) / 255));
/** A Doom 64 light colour → vertex shade (the game multiplies the texture by it; a little brighter to stay readable). */
const shade64 = (c: number[]) => c.map((v) => Math.min(255, Math.round(v * 0.62)));
const lerp3 = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i]! - v) * Math.max(0, Math.min(1, t)));

type P2 = [number, number];
/** Keep the part of a convex polygon where dy·(x − x0) − dx·(y − y0) ≥ 0 (the right side of the directed line). */
function clip(poly: P2[], x0: number, y0: number, dx: number, dy: number, keepRight: boolean): P2[] {
  const out: P2[] = [], s = (p: P2) => (dy * (p[0] - x0) - dx * (p[1] - y0)) * (keepRight ? 1 : -1);
  const len = Math.hypot(dx, dy) || 1, eps = 0.01 * len;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!, b = poly[(i + 1) % poly.length]!, sa = s(a), sb = s(b);
    if (sa >= -eps) out.push(a);
    if ((sa >= -eps) !== (sb >= -eps)) { const t = sa / (sa - sb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  return out;
}

export function buildLevel(map: DoomMap, res: Resources, label: string): Promise<Model> {
  return build(map, res, label);
}

async function build(map: DoomMap, res: Resources, label: string): Promise<Model> {
  const { verts, lines, sides, sectors, segs, subsectors, nodes } = map;
  const vx = (i: number) => verts[i * 2]!, vy = (i: number) => verts[i * 2 + 1]!;
  const batches = new Map<string, { kind: 'wall' | 'mask' | 'floor' | 'ceil'; tex: string; b: Batch }>();
  const batch = (kind: 'wall' | 'mask' | 'floor' | 'ceil', tex: string) => {
    const k = kind + ':' + tex;
    let e = batches.get(k);
    if (!e) batches.set(k, (e = { kind, tex, b: new Batch() }));
    return e.b;
  };
  const texSize = new Map<string, [number, number] | null>();
  const sizeOf = async (name: string) => {
    if (!texSize.has(name)) { const t = await res.texture(name); texSize.set(name, t ? [t.width, t.height] : null); if (t) texCache.set(name, t); }
    return texSize.get(name)!;
  };
  const texCache = new Map<string, Awaited<ReturnType<Resources['texture']>>>();
  const missing = new Set<string>();

  // ---- walls
  const wall = async (tex: string, kind: 'wall' | 'mask', ax: number, ay: number, bx: number, by: number, zlo: number, zhi: number, top: number, u0: number, shade: number | ((z: number, isTop: boolean) => number[])) => {
    if (zhi <= zlo || !tex || tex === '-') return;
    const size = await sizeOf(tex);
    if (!size) { missing.add(tex); return; }
    const [w, h] = size, len = Math.hypot(bx - ax, by - ay), n = [(by - ay) / len, 0, (bx - ax) / len];
    const ua = u0 / w, ub = (u0 + len) / w, vt = (top - zhi) / h, vb = (top - zlo) / h;
    const sh = typeof shade === 'number' ? shade : (() => { const t = shade(zhi, true), b = shade(zlo, false); return [t, b, b, t]; })();
    batch(kind, tex).poly([[ax, zhi, -ay], [ax, zlo, -ay], [bx, zlo, -by], [bx, zhi, -by]], [[ua, vt], [ua, vb], [ub, vb], [ub, vt]], n, sh);
  };
  if (map.doom64) await walls64();
  else for (const l of lines) {
    for (const s of [0, 1]) {
      const si = s ? l.back : l.front;
      const sd = sides[si];
      if (!sd) continue;
      const sec = sectors[sd.sector], oi = s ? l.front : l.back, other = oi >= 0 ? sectors[sides[oi]?.sector ?? -1] : undefined;
      if (!sec) continue;
      const a = s ? l.v2 : l.v1, b = s ? l.v1 : l.v2, ax = vx(a), ay = vy(a), bx = vx(b), by = vy(b);
      const contrast = ay === by ? -16 : ax === bx ? 16 : 0, shade = shadeOf(sec.light + contrast);
      const u0 = sd.xoff;
      if (!other) {
        const h = (await sizeOf(sd.mid))?.[1] ?? 128;
        const top = (l.flags & ML_DONTPEGBOTTOM ? sec.floor + h : sec.ceil) + sd.yoff;
        await wall(sd.mid, 'wall', ax, ay, bx, by, sec.floor, sec.ceil, top, u0, shade);
        continue;
      }
      if (other.ceil < sec.ceil && !(isSky(sec.ceilPic) && isSky(other.ceilPic))) {
        const h = (await sizeOf(sd.top))?.[1] ?? 128;
        const top = (l.flags & ML_DONTPEGTOP ? sec.ceil : other.ceil + h) + sd.yoff;
        await wall(sd.top, 'wall', ax, ay, bx, by, Math.max(other.ceil, sec.floor), sec.ceil, top, u0, shade);
      }
      if (other.floor > sec.floor) {
        const top = (l.flags & ML_DONTPEGBOTTOM ? sec.ceil : other.floor) + sd.yoff;
        await wall(sd.bottom, 'wall', ax, ay, bx, by, sec.floor, Math.min(other.floor, sec.ceil), top, u0, shade);
      }
      if (sd.mid && sd.mid !== '-') {
        const size = await sizeOf(sd.mid);
        if (!size) { missing.add(sd.mid); continue; }
        const lo = Math.max(sec.floor, other.floor), hi = Math.min(sec.ceil, other.ceil);
        const top = (l.flags & ML_DONTPEGBOTTOM ? lo + size[1] : hi) + sd.yoff;
        await wall(sd.mid, 'mask', ax, ay, bx, by, Math.max(lo, top - size[1]), Math.min(hi, top), top, u0, shade);
      }
    }
  }

  // Doom 64 walls (r_bsp.cc of Doom 64 EX): the middle texture of a two-sided line only with ML_DRAWMIDTEXTURE, tiled
  // over the whole opening; vertex colours from the sector's upper / lower wall colours (ML_BLENDING) or its thing colour
  async function walls64() {
    for (const l of lines) {
      for (const s of [0, 1]) {
        const sd = sides[s ? l.back : l.front];
        if (!sd) continue;
        const sec = sectors[sd.sector], oi = s ? l.front : l.back, other = oi >= 0 ? sectors[sides[oi]?.sector ?? -1] : undefined;
        if (!sec?.colors) continue;
        const a = s ? l.v2 : l.v1, b = s ? l.v1 : l.v2, ax = vx(a), ay = vy(a), bx = vx(b), by = vy(b), u0 = sd.xoff;
        const [, , thing, upper, lower] = sec.colors as [number[], number[], number[], number[], number[]];
        const blend = (full: 'top' | 'bottom' | null) => (z: number, isTop: boolean) => {
          if (!(l.flags & ML_BLENDING)) return shade64(thing);
          if (full === 'top' && !isTop) return shade64(lower);
          if (full === 'bottom' && isTop) return shade64(upper);
          return shade64(lerp3(lower, upper, (z - sec.floor) / Math.max(1, sec.ceil - sec.floor)));
        };
        if (!other) {
          const h = (await sizeOf(sd.mid))?.[1] ?? 64;
          const base = l.flags & ML_DONTPEGBOTTOM ? sec.floor + h : l.flags & ML_DONTPEGTOP ? 0 : sec.ceil;
          await wall(sd.mid, 'wall', ax, ay, bx, by, sec.floor, sec.ceil, base + sd.yoff, u0, blend(null));
          continue;
        }
        const btop = isSky(sec.ceilPic) && isSky(other.ceilPic) ? sec.ceil : other.ceil;
        if (sec.ceil > btop) {
          const h = (await sizeOf(sd.top))?.[1] ?? 64;
          const base = l.flags & ML_DONTPEGTOP ? sec.ceil : btop + h;
          await wall(sd.top, 'wall', ax, ay, bx, by, Math.max(btop, sec.floor), sec.ceil, base + sd.yoff, u0, blend(l.flags & ML_BLENDFULLTOP ? null : 'top'));
        }
        if (other.floor > sec.floor) {
          const base = l.flags & ML_DONTPEGBOTTOM ? sec.ceil : other.floor;
          await wall(sd.bottom, 'wall', ax, ay, bx, by, sec.floor, Math.min(other.floor, sec.ceil), base + sd.yoff, u0, blend(l.flags & ML_BLENDFULLBOTTOM ? null : 'bottom'));
        }
        if (sd.mid !== '-' && l.flags & ML_DRAWMIDTEXTURE && !(l.flags & ML_SWITCHX02 && l.flags & ML_SWITCHX04)) {
          const lo = Math.max(sec.floor, other.floor), hi = Math.min(sec.ceil, btop), h = (await sizeOf(sd.mid))?.[1] ?? 64;
          await wall(sd.mid, 'mask', ax, ay, bx, by, lo, hi, (l.flags & ML_DONTPEGBOTTOM ? lo + h : hi) + sd.yoff, u0, blend(null));
        }
      }
    }
  }

  // ---- floors and ceilings: subsector polygons from the BSP
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < verts.length; i += 2) { minX = Math.min(minX, verts[i]!); maxX = Math.max(maxX, verts[i]!); minY = Math.min(minY, verts[i + 1]!); maxY = Math.max(maxY, verts[i + 1]!); }
  const sectorOfSub = (ss: number) => {
    const sub = subsectors[ss], seg = sub ? segs[sub.first] : undefined, l = seg ? lines[seg.line] : undefined;
    const sd = l ? sides[seg!.side ? l.back : l.front] : undefined;
    return sd ? sd.sector : -1;
  };
  let polys = 0;
  const leaf = (ss: number, poly: P2[], cut = true) => {
    const sub = subsectors[ss];
    if (!sub) return;
    for (let k = 0; cut && k < sub.count && poly.length >= 3; k++) {
      const sg = segs[sub.first + k];
      if (!sg) continue;
      poly = clip(poly, vx(sg.v1), vy(sg.v1), vx(sg.v2) - vx(sg.v1), vy(sg.v2) - vy(sg.v1), true);
    }
    const sec = sectors[sectorOfSub(ss)];
    if (!sec || poly.length < 3) return;
    // clipping keeps the right sides, so the polygon runs clockwise in map coordinates: reverse for the floor (seen from above)
    let area = 0;
    for (let i = 0; i < poly.length; i++) { const a = poly[i]!, b = poly[(i + 1) % poly.length]!; area += a[0] * b[1] - b[0] * a[1]; }
    if (Math.abs(area) < 1) return;
    const ccw = area > 0 ? poly : [...poly].reverse();
    const fs = sec.colors ? ccw.map(() => shade64(sec.colors![0]!)) : shadeOf(sec.light), cs = sec.colors ? ccw.map(() => shade64(sec.colors![1]!)) : fs;
    if (!isSky(sec.floorPic) && sec.floorPic !== '-') batch('floor', sec.floorPic).poly(ccw.map((p) => [p[0], sec.floor, -p[1]]), ccw.map((p) => [p[0] / 64, -p[1] / 64]), [0, 1, 0], fs);
    if (!isSky(sec.ceilPic) && sec.ceilPic !== '-') { const cw = [...ccw].reverse(); batch('ceil', sec.ceilPic).poly(cw.map((p) => [p[0], sec.ceil, -p[1]]), cw.map((p) => [p[0] / 64, -p[1] / 64]), [0, -1, 0], cs); }
    polys++;
  };
  const walk = (child: number, poly: P2[], depth: number) => {
    if (poly.length < 3 || depth > 400) return;
    if (child < 0) { leaf(-1 - child, poly); return; }
    const n = nodes[child];
    if (!n) return;
    walk(n.children[0], clip(poly, n.x, n.y, n.dx, n.dy, true), depth + 1);
    walk(n.children[1], clip(poly, n.x, n.y, n.dx, n.dy, false), depth + 1);
  };
  const pad = 64, box: P2[] = [[minX - pad, minY - pad], [minX - pad, maxY + pad], [maxX + pad, maxY + pad], [maxX + pad, minY - pad]];
  if (map.leafs?.length) {
    // Doom 64: LEAFS hold every subsector's polygon
    map.leafs.forEach((vs, i) => { if (vs.length >= 3) leaf(i, vs.map((v) => [vx(v), vy(v)] as P2), false); });
  } else if (nodes.length) walk(nodes.length - 1, box, 0);
  else if (subsectors.length === 1) leaf(0, box);

  // ---- things
  const pointSector = (x: number, y: number) => {
    if (!nodes.length) return sectorOfSub(0);
    let c = nodes.length - 1;
    for (let d = 0; d < 400 && c >= 0; d++) { const n = nodes[c]; if (!n) return -1; c = n.dy * (x - n.x) - n.dx * (y - n.y) > 0 ? n.children[0] : n.children[1]; }
    return c < 0 ? sectorOfSub(-1 - c) : -1;
  };
  const sprites = new Map<string, { b: Batch; name: string }>();
  const monsters = new Map<string, number>(), bySkill = [0, 0, 0];
  let starts = 0, unknown = 0, things = 0, multi = 0;
  const spriteCache = new Map<string, Awaited<ReturnType<Resources['sprite']>>>();
  for (const t of map.things) {
    if (t.type >= 1 && t.type <= 4) { starts++; continue; }
    if (t.type === 11 || t.type === 14 || t.type === 87 || t.type === 89) continue; // deathmatch starts, teleport and boss spawn targets: invisible
    if (t.flags & MTF_MULTI) { multi++; continue; }
    const def = (map.doom64 ? THINGS64 : THINGS)[t.type], mname = (map.doom64 ? MONSTERS64 : MONSTERS)[t.type];
    if (!def) { unknown++; continue; }
    const [frame, ...flags] = def.split(':');
    const pal = Number(flags.find((f) => f.startsWith('p'))?.slice(1) ?? 0);
    if (mname) {
      monsters.set(mname, (monsters.get(mname) ?? 0) + 1);
      for (let k = 0; k < 3; k++) if (t.flags & (1 << k)) bySkill[k]!++;
    }
    const key = frame! + (pal ? `:${pal}` : '');
    if (!spriteCache.has(key)) spriteCache.set(key, await res.sprite(frame!, pal));
    const spr = spriteCache.get(key);
    if (!spr) continue;
    const sec = sectors[pointSector(t.x, t.y)];
    const hang = flags.find((f) => f.startsWith('c'));
    const { width: w, height: h } = spr.image;
    const top = (hang && sec ? sec.ceil - Number(hang.slice(1)) : sec?.floor ?? 0) + (t.z ?? 0) + spr.top, bottom = top - h;
    let e = sprites.get(key);
    if (!e) sprites.set(key, (e = { b: new Batch(), name: mname ?? frame!.toLowerCase() }));
    // the GL renderer of Doom 64 mirrors the offset of a flipped sprite, the software one of Doom does not
    const x = t.x, z = -t.y, x0 = map.doom64 && spr.flip ? spr.left - w : -spr.left, x1 = x0 + w, u0 = spr.flip ? 1 : 0, u1 = 1 - u0;
    const shade: number | number[][] = sec?.colors ? [0, 1, 2, 3].map(() => shade64(sec.colors![2]!)) : shadeOf(sec?.light ?? 160);
    const uv = [[u0, 0], [u0, 1], [u1, 1], [u1, 0]];
    for (const [px, pz, n] of [[[x + x0, x + x1], [z, z], [0, 0, 1]], [[x, x], [z - x0, z - x1], [1, 0, 0]]] as Array<[number[], number[], number[]]>) {
      const quad = [[px[0]!, top, pz[0]!], [px[0]!, bottom, pz[0]!], [px[1]!, bottom, pz[1]!], [px[1]!, top, pz[1]!]];
      e.b.poly(quad, uv, n, shade);
      e.b.poly([quad[3]!, quad[2]!, quad[1]!, quad[0]!], [uv[3]!, uv[2]!, uv[1]!, uv[0]!], n.map((v) => -v), shade);
    }
    things++;
  }

  // ---- meshes
  const meshes: Mesh[] = [];
  let floorMissing = 0;
  const order = { wall: 0, mask: 1, floor: 2, ceil: 3 };
  for (const e of [...batches.values()].sort((a, b) => order[a.kind] - order[b.kind] || a.tex.localeCompare(b.tex))) {
    if (e.kind === 'wall' || e.kind === 'mask') {
      const t = texCache.get(e.tex);
      if (!t) continue;
      meshes.push(meshOf(e.kind === 'mask' ? `${e.tex} (сквозная)` : e.tex, (e.kind === 'mask' ? 'm:' : 'w:') + e.tex, e.b, e.kind === 'mask' ? t.masked : t.image, e.kind === 'mask' ? { alphaTest: true } : {}));
    } else {
      const img = await res.flat(e.tex);
      if (!img) { floorMissing++; missing.add(e.tex); continue; }
      meshes.push(meshOf(`${e.kind === 'floor' ? 'пол' : 'потолок'} ${e.tex}`, `f:${e.tex}`, e.b, img, e.kind === 'ceil' ? { defaultHidden: true } : {}));
    }
  }
  for (const [key, e] of sprites) meshes.push(meshOf(e.name, `s:${key}`, e.b, (spriteCache.get(key))!.image, { alphaTest: true }));

  let zmin = Infinity, zmax = -Infinity;
  for (const s of sectors) { zmin = Math.min(zmin, s.floor); zmax = Math.max(zmax, s.ceil); }
  if (!isFinite(zmin)) { zmin = 0; zmax = 128; }
  const secrets = sectors.filter((s) => s.special === 9).length;
  const info = [
    `${label}: уровень ${map.name}`,
    `Секторов ${sectors.length}, линий ${lines.length}, подсекторов ${subsectors.length} (полигонов пола ${polys})${secrets ? `, секретов ${secrets}` : ''}`,
    `Объектов: ${things}; монстров на сложности «лёгкая» ${bySkill[0]}, «средняя» ${bySkill[1]}, «тяжёлая» ${bySkill[2]} (показаны все)${multi ? `; только для сетевой игры ${multi} не показаны` : ''}${unknown ? `; неизвестных типов ${unknown}` : ''}`,
    ...(monsters.size ? [`Монстры: ${[...monsters].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', ')}`] : []),
    ...(map.extendedNodes ? [map.extendedNodes.read ? `Узлы BSP в расширенном формате ${map.extendedNodes.format}` : `Узлы BSP в формате ${map.extendedNodes.format} не поддерживаются — полы и потолки не построены`] : []),
    `Ресурсы: ${res.chain.map((w) => w.name).join(' → ')}${res.palFound || map.doom64 ? '' : ' (PLAYPAL не найден — в градациях серого)'}`,
    ...(map.doom64 ? ['Doom 64: цветной свет секторов (LIGHTS) вершинными цветами, полы и потолки из LEAFS, текстуры PNG ремастера'] : []),
    ...(missing.size ? [`Не найдены текстуры: ${[...missing].slice(0, 12).join(', ')}${missing.size > 12 ? '…' : ''}`] : []),
    ...(res.missingPatches.size ? [`Не найдены патчи: ${[...res.missingPatches].slice(0, 8).join(', ')}`] : []),
    'Потолки скрыты по умолчанию; небо (F_SKY1) не закрыто; спрайты стоят крестом (в игре повёрнуты к камере)',
  ];
  void floorMissing; void starts;
  return { meshes, skeleton: null, motions: [], bounds: { min: [minX, zmin, -maxY], max: [maxX, zmax, -minY] }, flipZ: false, defaultZUp: false, cameraYaw: 0, info };
}
