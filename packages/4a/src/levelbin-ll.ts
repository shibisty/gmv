// level.bin objects of Metro: Last Light and the Redux versions.
// The file is the same 4A binary config as in Metro 2033, but without debug names: "levl", u32 size, then not packed:
// u8 flags (4 in Last Light, 0x24 in Redux: everything wrapped in one more section), chunk 1 = data, chunk 2 = string table.
// Section: u32 name crc32, u32 size, then (Last Light only) a u8 flags byte, then the values one after another, without names
// or types. Top level: startup, entities_params (u16 version: 29 Last Light, 30+ Redux), entities (u32 count, element sections).
// Object: u32 class crc32, u32 static data key crc32, u32 attachment bone (string number), u16 id, u16 parent id,
// att_offset (4×3 floats) — 64 bytes; then fields of the class, and the uobject part:
// name (string number), u8 oflags, u8 sflags, pose (4×3 floats: rotation rows, then the position), visual (string number).
// Some classes have their own fields before the uobject part (health, light parameters…), so its place is found by its shape
// (an orthonormal rotation between two string numbers) and taken as the most common one for the class.
// Layout checked against the 4A level editor schemas (js/ll/levelbin.js, js/redux/levelbin.js); the code is our own.
import type { MetroEntity } from './config';

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
export function crc32str(s: string): number {
  let c = 0xffffffff;
  for (let i = 0; i < s.length; i++) c = CRC[(c ^ s.charCodeAt(i)) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Object classes of Last Light / Redux (by name crc32): for grouping in the scene tree. */
const CLASSES = ('AMEBA AMMO ANIMSCRIPT ANIM_OBJECT ANOMALY AQUA_FEMALE AQUA_MALE_BIG AQUA_MALE_SMALL ARAHIND BIG_MOTHER BIOMASS_LARGE '
  + 'BREAKABLE_ADVANCED BREAKABLE_ICE BROADENED_LIAN BUSH BUSH_ZONE CAM_TRACK CHARGER CLAYMORE_ZONE DARK DARKCHILD DEVICE DREZINA_HAND '
  + 'DREZINA_MOTO DUMMY_NPC EFFECT EFFECTM FILTER FLOWER FORCE_FIELD GASMASK GATEWAY GRIZLY G_LEVEL G_PERSIS HANDS_FOR_DREZINA HARPY HEAP '
  + 'HEAP_ZONE HELSING_ARROW HUD_MNGR HUMAN KID KULEMET LADDER LIAN LIBRARIAN LIGHTER LURKER MEDKIT MONSTER NIGHTVISION NOSACH NOSALIS '
  + 'NOSALIS_FEMALE NPC NPC_FX O_AIPOINT O_ANIM_ENTITY O_BASEZONE O_BRKBL O_DUMMY O_ENTITY O_EXPLOSION O_INTEREST O_PHYSICS O_WATERZONE '
  + 'PARTICLES PATROL_POINT PLAYER PLAYERS_HANDS PLAYERS_KNIFE PLAYER_MAP PLAYER_TIMER PLAYER_TIMER_2033 PROXY RAGDOLL RAT SHIELD SIMPLE '
  + 'SIMPLE_MONSTER SIMPLE_NPC SOFT_ENTITY SOFT_ENTITY_INST STATICPROP STATICPROP_BREAKABLE STATION_STAND STRETCHY_HAND STRETCHY_HANDLEFT '
  + 'STRETCHY_MAN TORCH VISUALSCRIPT VISUALSCRIPT_REF WATCHMAN WEAPON WEAPON_2012 WEAPON_ABZAC WEAPON_AK74 WEAPON_AK74_TEST WEAPON_AKSU '
  + 'WEAPON_AK_74 WEAPON_ASHOT WEAPON_BIGUN WEAPON_C4_DYNAMITE WEAPON_CLAYMORE WEAPON_DAGGER WEAPON_DSHK WEAPON_DUPLET WEAPON_DUPLET_2B '
  + 'WEAPON_DUPLET_3B WEAPON_DUPLET_4B WEAPON_DYNAMITE WEAPON_FAKE WEAPON_FLAME WEAPON_FLAMETHROWER WEAPON_FLAME_DYNAMITE WEAPON_GATLING '
  + 'WEAPON_HELLBREATH WEAPON_HELLBREATH_SHOCK WEAPON_HELSING WEAPON_ITEM WEAPON_ITEM_LASER WEAPON_ITEM_NOOBEGUN WEAPON_ITEM_NOOBETUBE '
  + 'WEAPON_KNIVES WEAPON_LAUNCHER WEAPON_LAUNCHER_TIME WEAPON_MACHETA WEAPON_MAG WEAPON_MEDVED WEAPON_NOOB_LAUNCHER WEAPON_NOOB_SHOTGUN '
  + 'WEAPON_PADONAG WEAPON_PREVED WEAPON_REVOLVER WEAPON_RPK WEAPON_SAIGA WEAPON_SHOTGUN WEAPON_STICKY_DYNAMITE WEAPON_TIHAR WEAPON_TUMAK '
  + 'WEAPON_UBLUDOK WEAPON_UBOYNICHEG WEAPON_VENTIL WEAPON_VSV WEAPON_VYHLOP WEB WEB_ZONE WOMAN WOMAN_STRIP af_demon_prey coroners '
  + 'headquarter o_hlamp s_actor siege_bomb').split(' ');
let classByCrc: Map<number, string> | null = null;
export function metroClassName(crc: number): string {
  classByCrc ??= new Map(CLASSES.map((n) => [crc32str(n), n]));
  return classByCrc.get(crc) ?? `class_${crc.toString(16).padStart(8, '0')}`;
}

const C_STARTUP = crc32str('startup'), C_PARAMS = crc32str('entities_params'), C_ENTITIES = crc32str('entities');

interface Sec { crc: number; start: number; end: number }

/** Objects of a Last Light / Redux level.bin (unpacked), or null if this is not that format (Metro 2033 has debug names). */
export function metroEntitiesNoDebug(u: Uint8Array): { version: number; entities: MetroEntity[] } | null {
  if (u.length < 30) return null;
  const dv = new DataView(u.buffer, u.byteOffset, u.byteLength), flags = u[0]!;
  if (!(flags & 4) || dv.getUint32(1, true) !== 1) return null;
  const size = dv.getUint32(5, true), d0 = 9, d1 = d0 + size;
  if (d1 + 12 > u.length || dv.getUint32(d1, true) !== 2) return null;
  // string table
  const strs: string[] = [], dec = new TextDecoder('windows-1251'), st = d1 + 8, count = dv.getUint32(st, true);
  for (let p = st + 4; strs.length < count && p < u.length;) { let e = p; while (e < u.length && u[e]) e++; strs.push(dec.decode(u.subarray(p, e))); p = e + 1; }
  const secs = (p: number, end: number): Sec[] => {
    const out: Sec[] = [];
    while (p + 8 <= end) {
      const crc = dv.getUint32(p, true), sz = dv.getUint32(p + 4, true);
      if (p + 8 + sz > end) break;
      out.push({ crc, start: p + 8, end: p + 8 + sz });
      p += 8 + sz;
    }
    return out;
  };
  let top = secs(d0, d1);
  // Redux: one more section around everything, and no flags byte in sections
  if (top.length === 1 && top[0]!.crc !== C_ENTITIES) top = secs(top[0]!.start, top[0]!.end);
  const fb = flags & 0x20 ? 0 : 1;
  const params = top.find((s) => s.crc === C_PARAMS), ents = top.find((s) => s.crc === C_ENTITIES);
  if (!params || !ents || params.end - params.start !== 2 + fb) return null;
  if (!top.some((s) => s.crc === C_STARTUP) && top.length > 2) return null;
  const version = dv.getUint16(params.start + fb, true);
  if (version < 28 || version >= 43) return null; // 43+: Arktika.1, 49+: Exodus — not checked
  const str = (p: number): string | null => { const i = dv.getUint32(p, true); return i < strs.length ? strs[i]! : null; };
  // uobject part at o: name, 2 × u8, rotation 3×3 (orthogonal rows of equal length), position, visual
  const fits = (o: number, end: number): boolean => {
    if (o + 58 > end || str(o) === null || str(o + 54) === null) return false;
    const r: number[] = [];
    for (let k = 0; k < 12; k++) { const v = dv.getFloat32(o + 6 + k * 4, true); if (!Number.isFinite(v) || Math.abs(v) > 1e6) return false; r.push(v); }
    const len = [0, 3, 6].map((i) => Math.hypot(r[i]!, r[i + 1]!, r[i + 2]!));
    if (Math.min(...len) < 0.01 || Math.max(...len) > 100) return false;
    for (const [a, b] of [[0, 3], [0, 6], [3, 6]] as const) {
      const dot = r[a]! * r[b]! + r[a + 1]! * r[b + 1]! + r[a + 2]! * r[b + 2]!;
      if (Math.abs(dot) / (len[a / 3]! * len[b / 3]!) > 0.02) return false;
    }
    return true;
  };
  const els = secs(ents.start + fb + 4, ents.end);
  const raw: Array<{ s: Sec; p: number; cls: number; found: number }> = [];
  const votes = new Map<number, Map<number, number>>();
  for (const s of els) {
    const p = s.start + fb;
    if (p + 64 > s.end) continue;
    const cls = dv.getUint32(p, true), base = p + 64;
    let found = -1;
    for (let o = base; o < Math.min(s.end - 57, base + 256); o++) if (fits(o, s.end)) { found = o - base; break; }
    raw.push({ s, p, cls, found });
    if (found >= 0) { const v = votes.get(cls) ?? new Map<number, number>(); v.set(found, (v.get(found) ?? 0) + 1); votes.set(cls, v); }
  }
  const best = new Map([...votes].map(([c, v]) => [c, [...v].sort((a, b) => b[1] - a[1])[0]![0]]));
  const entities: MetroEntity[] = [];
  for (const { s, p, cls, found } of raw) {
    const pref = best.get(cls), off = pref !== undefined && fits(p + 64 + pref, s.end) ? pref : found;
    const id = dv.getUint16(p + 12, true), parent = dv.getUint16(p + 14, true), className = metroClassName(cls);
    // att_offset "matrix_43T": 3 rows of 4 (rotation columns + translation) -> row-vector 4×4
    const a = Array.from({ length: 12 }, (_, k) => dv.getFloat32(p + 16 + k * 4, true)), attBone = str(p + 8) ?? '';
    const att = { attBone, attOffset: [a[0]!, a[4]!, a[8]!, 0, a[1]!, a[5]!, a[9]!, 0, a[2]!, a[6]!, a[10]!, 0, a[3]!, a[7]!, a[11]!, 1] };
    if (off < 0) { entities.push({ name: '', cls: className, staticData: '', id, parent, pose: null, visual: '', fields: [], ...att }); continue; }
    const o = p + 64 + off, m = Array.from({ length: 12 }, (_, k) => dv.getFloat32(o + 6 + k * 4, true));
    entities.push({
      name: str(o) ?? '', cls: className, staticData: '', id, parent,
      pose: [m[0]!, m[1]!, m[2]!, 0, m[3]!, m[4]!, m[5]!, 0, m[6]!, m[7]!, m[8]!, 0, m[9]!, m[10]!, m[11]!, 1],
      visual: str(o + 54) ?? '', fields: [], ...att,
    });
  }
  return { version, entities };
}
