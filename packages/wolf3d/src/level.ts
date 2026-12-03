// A Wolfenstein 3D / Spear of Destiny level in 3D, as the raycaster draws it (WL_DRAW.C, WL_GAME.C, WL_ACT1.C):
// - plane 0: 1…63 walls (page (t−1)·2 on north/south faces, (t−1)·2+1 on east/west faces), 90…101 doors (even:
//   "vertical", along north–south), 106 ambush and ≥ 107 floor areas; faces next to a door use the door frame pages
//   DOORWALL+2 / +3 (DOORWALL = sprite start − 8), doors DOORWALL (+4 elevator, +6 locked, +1 on vertical doors);
// - plane 1: 19…22 player start, 23…74 static objects (sprite SPR_STAT_0 + n), 98 pushwall marker, actors by skill
//   (108…/144…/180… guards, officers, SS, dogs; 216…/234…/252… mutants; bosses and ghosts);
// - floor colour 0x19 and the per-level ceiling colour (vgaCeiling) from the palette.
// One tile = 1 unit, walls 1 high; X east, Z south, Y up. Sprites stand as two crossed quads (the game turns them to
// the camera); the textures read left to right for a viewer, as HitVertWall / HitHorizWall pick the columns.
import type { DecodedImage, Mesh, Model } from '@gmvjs/core/types';
import { spriteImage, wallImage, type Vswap, type WolfMap } from './data';

export type WolfGame = 'wolf3d' | 'sod';

// sprite numbers of the SPR_ enum (WL_DEF.H) — Spear of Destiny inserts 4 static objects and drops some sprites
const SPR = {
  wolf3d: { STAT_0: 2, STATS: 48, GRD_S: 50, GRD_W: 58, GRD_DEAD: 95, OFC_S: 238, OFC_W: 246, SS_S: 138, SS_W: 146, DOG_W: 99, MUT_S: 187, MUT_W: 195 },
  sod: { STAT_0: 2, STATS: 52, GRD_S: 54, GRD_W: 62, GRD_DEAD: 99, OFC_S: 242, OFC_W: 250, SS_S: 142, SS_W: 150, DOG_W: 103, MUT_S: 191, MUT_W: 199 },
} as const;
const BOSSES: Record<WolfGame, Record<number, [string, number]>> = {
  wolf3d: { 214: ['Ганс Гроссе', 296], 197: ['Гретель Гроссе', 385], 215: ['Отто Гифтмахер', 360], 179: ['Генерал Фетгезихт', 396], 196: ['Доктор Шаббс', 307], 160: ['Фальшивый Гитлер', 321], 178: ['Гитлер в доспехах', 334], 224: ['Призрак (Blinky)', 288], 225: ['Призрак (Clyde)', 292], 226: ['Призрак (Pinky)', 290], 227: ['Призрак (Inky)', 294] },
  sod: { 106: ['Спектр', 377], 107: ['Ангел смерти', 385], 125: ['Транс Гроссе', 326], 142: ['Убермутант', 349], 143: ['Вильгельм', 337], 161: ['Рыцарь смерти', 362] },
};
// ceiling colour indices per map (vgaCeiling, low byte)
const CEILING: Record<WolfGame, number[]> = {
  wolf3d: [0x1d, 0x1d, 0x1d, 0x1d, 0x1d, 0x1d, 0x1d, 0x1d, 0x1d, 0xbf, 0x4e, 0x4e, 0x4e, 0x1d, 0x8d, 0x4e, 0x1d, 0x2d, 0x1d, 0x8d,
    0x1d, 0x1d, 0x1d, 0x1d, 0x1d, 0x2d, 0xdd, 0x1d, 0x1d, 0x98, 0x1d, 0x9d, 0x2d, 0xdd, 0xdd, 0x9d, 0x2d, 0x4d, 0x1d, 0xdd,
    0x7d, 0x1d, 0x2d, 0x2d, 0xdd, 0xd7, 0x1d, 0x1d, 0x1d, 0x2d, 0x1d, 0x1d, 0x1d, 0x1d, 0xdd, 0xdd, 0x7d, 0xdd, 0xdd, 0xdd],
  sod: [0x6f, 0x4f, 0x1d, 0xde, 0xdf, 0x2e, 0x7f, 0x9e, 0xae, 0x7f, 0x1d, 0xde, 0xdf, 0xde, 0xdf, 0xde, 0xe1, 0xdc, 0x2e, 0x1d, 0xdc],
};
const FLOOR = 0x19;

interface Actor { name: string; sprite: number; skill: number }

/** Actor of a plane-1 tile (ScanInfoPlane), or null. */
export function actorOf(tile: number, game: WolfGame): Actor | null {
  const s = SPR[game];
  const boss = BOSSES[game][tile];
  if (boss) return { name: boss[0], sprite: boss[1], skill: 0 };
  if (tile === 124) return { name: 'мёртвый охранник', sprite: s.GRD_DEAD, skill: 0 };
  // guards, officers, SS, dogs: base 108…141, +36 medium, +72 hard
  if (tile >= 108 && tile < 216) {
    const skill = tile >= 180 ? 2 : tile >= 144 ? 1 : 0, t = tile - skill * 36;
    const kinds: Array<[number, string, number]> = [[108, 'охранник', s.GRD_S], [112, 'охранник (патруль)', s.GRD_W], [116, 'офицер', s.OFC_S], [120, 'офицер (патруль)', s.OFC_W],
      [126, 'эсэсовец', s.SS_S], [130, 'эсэсовец (патруль)', s.SS_W], [134, 'собака', s.DOG_W], [138, 'собака (патруль)', s.DOG_W]];
    const k = kinds.find(([b]) => t >= b && t < b + 4);
    return k ? { name: k[1], sprite: k[2], skill } : null;
  }
  // mutants: base 216…223, +18 medium, +36 hard
  if (tile >= 216 && tile < 260) {
    const skill = tile >= 252 ? 2 : tile >= 234 ? 1 : 0, t = tile - skill * 18;
    if (t >= 216 && t < 220) return { name: 'мутант', sprite: s.MUT_S, skill };
    if (t >= 220 && t < 224) return { name: 'мутант (патруль)', sprite: s.MUT_W, skill };
  }
  return null;
}

const isWall = (t: number) => t >= 1 && t < 90;
const isDoor = (t: number) => t >= 90 && t <= 101;

function solid(rgb: number[]): DecodedImage { return { width: 1, height: 1, rgba: Uint8Array.from([rgb[0]!, rgb[1]!, rgb[2]!, 255]) }; }

class Batch {
  pos: number[] = []; uv: number[] = []; nor: number[] = []; idx: number[] = [];
  /** Quad: corners left-top, right-top, right-bottom, left-bottom as seen from the front. */
  quad(c: number[][], n: number[], u0 = 0, u1 = 1, twoSided = false) {
    const add = (order: number[], nn: number[]) => {
      const b = this.pos.length / 3;
      for (const i of order) { this.pos.push(...c[i]!); this.nor.push(...nn); }
      const uvs = [[u0, 0], [u1, 0], [u1, 1], [u0, 1]];
      for (const i of order) this.uv.push(...uvs[i]!);
      this.idx.push(b, b + 3, b + 2, b, b + 2, b + 1);
    };
    add([0, 1, 2, 3], n);
    if (twoSided) add([1, 0, 3, 2], n.map((v) => -v));
  }
}

function meshOf(name: string, b: Batch, image: DecodedImage, extra: Partial<Mesh> = {}): Mesh {
  const n = b.pos.length / 3;
  return { name, texture: `wolf3d:${name}`, image, vertexCount: n, pos: Float32Array.from(b.pos), nor: Float32Array.from(b.nor), uv: Float32Array.from(b.uv),
    bone: new Float32Array(n * 4), weight: new Float32Array(n * 4).map((_, i) => (i % 4 ? 0 : 1)), indices: n > 65535 ? Uint32Array.from(b.idx) : Uint16Array.from(b.idx), skinned: false, ...extra };
}

export function buildLevel(map: WolfMap, vswap: Vswap, pal: Uint8Array | null, game: WolfGame): Model {
  const { width: W, height: H, walls, objects } = map;
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= W || y >= H ? 0 : walls[y * W + x]!);
  const DOORWALL = vswap.spriteStart - 8;
  const pages = new Map<number, Batch>();
  const page = (p: number) => { let b = pages.get(p); if (!b) pages.set(p, (b = new Batch())); return b; };
  let doors = 0, secrets = 0;
  const floor = new Batch(), ceiling = new Batch();
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const t = at(x, y);
      if (isWall(t)) {
        const light = (t - 1) * 2, dark = light + 1;
        // north face (−Z), viewer looks south: left is east
        const n = at(x, y - 1), s = at(x, y + 1), w = at(x - 1, y), e = at(x + 1, y);
        if (y > 0 && !isWall(n)) page(isDoor(n) ? DOORWALL + 2 : light).quad([[x + 1, 1, y], [x, 1, y], [x, 0, y], [x + 1, 0, y]], [0, 0, -1]);
        if (y < H - 1 && !isWall(s)) page(isDoor(s) ? DOORWALL + 2 : light).quad([[x, 1, y + 1], [x + 1, 1, y + 1], [x + 1, 0, y + 1], [x, 0, y + 1]], [0, 0, 1]);
        if (x > 0 && !isWall(w)) page(isDoor(w) ? DOORWALL + 3 : dark).quad([[x, 1, y], [x, 1, y + 1], [x, 0, y + 1], [x, 0, y]], [-1, 0, 0]);
        if (x < W - 1 && !isWall(e)) page(isDoor(e) ? DOORWALL + 3 : dark).quad([[x + 1, 1, y + 1], [x + 1, 1, y], [x + 1, 0, y], [x + 1, 0, y + 1]], [1, 0, 0]);
        continue;
      }
      if (isDoor(t)) {
        const vertical = t % 2 === 0, lock = (t - 90 - (vertical ? 0 : 1)) / 2;
        const base = lock === 5 ? DOORWALL + 4 : lock >= 1 ? DOORWALL + 6 : DOORWALL;
        if (vertical) page(base + 1).quad([[x + 0.5, 1, y], [x + 0.5, 1, y + 1], [x + 0.5, 0, y + 1], [x + 0.5, 0, y]], [-1, 0, 0], 0, 1, true);
        else page(base).quad([[x, 1, y + 0.5], [x + 1, 1, y + 0.5], [x + 1, 0, y + 0.5], [x, 0, y + 0.5]], [0, 0, 1], 0, 1, true);
        doors++;
      }
      if (!t) continue;
      floor.quad([[x, 0, y], [x + 1, 0, y], [x + 1, 0, y + 1], [x, 0, y + 1]], [0, 1, 0]);
      ceiling.quad([[x, 1, y + 1], [x + 1, 1, y + 1], [x + 1, 1, y], [x, 1, y]], [0, -1, 0]);
    }
  const meshes: Mesh[] = [];
  let missingPages = 0;
  for (const [p, b] of [...pages].sort((a, c) => a[0] - c[0])) {
    const data = p < vswap.spriteStart ? vswap.page(p) : null;
    if (!data) { missingPages++; continue; }
    meshes.push(meshOf(p >= DOORWALL ? `дверь ${p - DOORWALL}` : `стена ${p >> 1}${p & 1 ? ' (тёмная)' : ''}`, b, wallImage(data, pal)));
  }
  const rgb = (c: number) => (pal ? [pal[c * 3]!, pal[c * 3 + 1]!, pal[c * 3 + 2]!] : [c, c, c]);
  if (floor.pos.length) meshes.push(meshOf('пол', floor, solid(rgb(FLOOR))));
  if (ceiling.pos.length) meshes.push(meshOf('потолок', ceiling, solid(rgb(CEILING[game][map.index] ?? 0x1d)), { defaultHidden: true }));
  // objects
  const sprites = new Map<number, { name: string; b: Batch }>();
  const counts = new Map<string, number>(), bySkill = [0, 0, 0];
  let start: number[] | null = null;
  const s = SPR[game];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const o = objects[y * W + x]!;
      if (!o) continue;
      if (o >= 19 && o <= 22) { start = [x + 0.5, y + 0.5]; continue; }
      if (o === 98) { secrets++; continue; }
      let sprite = -1, name = '';
      if (o >= 23 && o <= 74) { if (o - 23 < s.STATS) { sprite = s.STAT_0 + o - 23; name = `предмет ${o - 23}`; } }
      else { const a = actorOf(o, game); if (a) { sprite = a.sprite; name = a.name; bySkill[a.skill]!++; counts.set(a.name, (counts.get(a.name) ?? 0) + 1); } }
      if (sprite < 0) continue;
      let e = sprites.get(sprite);
      if (!e) sprites.set(sprite, (e = { name, b: new Batch() }));
      const cx = x + 0.5, cz = y + 0.5;
      e.b.quad([[cx - 0.5, 1, cz], [cx + 0.5, 1, cz], [cx + 0.5, 0, cz], [cx - 0.5, 0, cz]], [0, 0, 1], 0, 1, true);
      e.b.quad([[cx, 1, cz + 0.5], [cx, 1, cz - 0.5], [cx, 0, cz - 0.5], [cx, 0, cz + 0.5]], [1, 0, 0], 0, 1, true);
    }
  for (const [sp, e] of [...sprites].sort((a, c) => a[0] - c[0])) {
    const data = vswap.page(vswap.spriteStart + sp);
    if (!data) continue;
    meshes.push(meshOf(e.name, e.b, spriteImage(data, pal), { alphaTest: true }));
  }
  const all = meshes.filter((m) => !m.defaultHidden);
  let min = [Infinity, 0, Infinity], max = [-Infinity, 1, -Infinity];
  for (const m of all) for (let i = 0; i < m.pos.length; i += 3) { min = [Math.min(min[0]!, m.pos[i]!), 0, Math.min(min[2]!, m.pos[i + 2]!)]; max = [Math.max(max[0]!, m.pos[i]!), 1, Math.max(max[2]!, m.pos[i + 2]!)]; }
  const label = game === 'sod' ? 'Spear of Destiny' : 'Wolfenstein 3D';
  const info = [
    `${label}: карта ${map.index + 1} «${map.name}», ${W}×${H}`,
    `Стен: ${pages.size - missingPages} текстур, дверей ${doors}${secrets ? `, тайников (толкаемых стен) ${secrets}` : ''}`,
    `Объектов: ${[...sprites.values()].reduce((n, e) => n + e.b.idx.length / 24, 0)}; противники по сложности — лёгкий ${bySkill[0]}, +средний ${bySkill[1]}, +тяжёлый ${bySkill[2]} (показаны все)`,
    ...(counts.size ? [`Противники: ${[...counts].map(([k, v]) => `${k} ${v}`).join(', ')}`] : []),
    ...(start ? [`Старт игрока: клетка ${Math.floor(start[0]!)}, ${Math.floor(start[1]!)}`] : []),
    pal ? 'Палитра: из исполняемого файла игры (распакован LZEXE)' : 'Палитра не найдена (нет WOLF3D.EXE / SPEAR.EXE рядом) — в градациях серого',
    'Потолок скрыт по умолчанию; спрайты стоят крестом (в игре повёрнуты к камере)',
  ];
  return { meshes, skeleton: null, motions: [], bounds: { min, max }, flipZ: false, defaultZUp: false, cameraYaw: 0, info };
}
