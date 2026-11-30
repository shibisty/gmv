// Unreal Tournament 3 characters: UTGame/Config/DefaultCustomChar.ini lists the parts of every family
//   Parts=(Part=PART_Head,ObjectName="CH_IronGuard_Male.Mesh.SK_CH_IronG_Male_Head01",PartID="A",FamilyID="IRNM")
// and the characters assembled from them
//   Characters=(CharName="Barktooth",Faction="Ironguard",CharData=(FamilyID="IRNM",HeadID="B",TorsoID="A",ShoPadID="A",
//     bHasLeftShoPad=true,bHasRightShoPad=true,ArmsID="B",ThighsID="A",BootsID="C"),…)
// Shoulder pads are named with X (…_XShoPad01): the left one is L, the right one R. The parts are SkeletalMesh objects
// of the character packages (Characters/CH_*.upk) sharing one skeleton; they are merged into one model.
import { createArchive } from '@gmvjs/core/archives/common';
import type { LoadContext } from '@gmvjs/core/plugin';
import type { Archive, ArchiveEntry, BlobFile, Model, VFile } from '@gmvjs/core/types';
import { objectBody, type UPackage3 } from './ue3pkg';
import { buildSkeletal3, type MatSwap3, type SkelAttach3, type SkelPart3 } from './ue3skel';
import { exportByPath3, objArray3, opened3, resolve3 } from './ue3tex';
import { toViewer, ueMatrix, vec3 } from './ue3xf';

type Val = string | Val[] | { [k: string]: Val };

/** UnrealScript default-property struct text: (Key=Value,Key="Text",Key=(…)). */
export function parseUStruct(s: string): Val {
  let i = 0;
  const ws = () => { while (i < s.length && /\s/.test(s[i]!)) i++; };
  const value = (): Val => {
    ws();
    if (s[i] === '"') { const j = s.indexOf('"', i + 1); const v = s.slice(i + 1, j < 0 ? s.length : j); i = j < 0 ? s.length : j + 1; return v; }
    if (s[i] === '(') {
      i++;
      const obj: Record<string, Val> = {}, arr: Val[] = [];
      let keyed = false;
      for (;;) {
        ws();
        if (i >= s.length) break;
        if (s[i] === ')') { i++; break; }
        if (s[i] === ',') { i++; continue; }
        const m = /^([A-Za-z_][\w]*)\s*=/.exec(s.slice(i, i + 80));
        if (m) { i += m[0].length; obj[m[1]!] = value(); keyed = true; } else arr.push(value());
      }
      return keyed ? obj : arr;
    }
    const j0 = i;
    while (i < s.length && !/[,)]/.test(s[i]!)) i++;
    return s.slice(j0, i).trim();
  };
  return value();
}

export interface CharPart3 { part: string; path: string }
export interface Char3 { name: string; faction: string; family: string; parts: CharPart3[] }

const SLOTS: Array<[string, string]> = [['Head', 'PART_Head'], ['Helmet', 'PART_Helmet'], ['Facemask', 'PART_Facemask'], ['Goggles', 'PART_Goggles'], ['Torso', 'PART_Torso'], ['ShoPad', 'PART_ShoPad'], ['Arms', 'PART_Arms'], ['Thighs', 'PART_Thighs'], ['Boots', 'PART_Boots']];
const LABEL: Record<string, string> = { Head: 'голова', Helmet: 'шлем', Facemask: 'маска', Goggles: 'очки', Torso: 'торс', LShoPad: 'левый наплечник', RShoPad: 'правый наплечник', Arms: 'руки', Thighs: 'бёдра', Boots: 'ботинки' };

export function parseCustomChar(text: string): Char3[] {
  const parts = new Map<string, string>(), chars: Char3[] = [];
  const lines = text.split(/\r?\n/);
  for (const l of lines) {
    const m = /^\s*Parts\s*=\s*(\(.*\))\s*$/.exec(l);
    if (!m) continue;
    const p = parseUStruct(m[1]!) as Record<string, string>;
    if (p.ObjectName && p.PartID && p.FamilyID && p.Part) parts.set(`${p.FamilyID}|${p.Part}|${p.PartID}`.toLowerCase(), p.ObjectName);
  }
  for (const l of lines) {
    const m = /^\s*Characters\s*=\s*(\(.*\))\s*$/.exec(l);
    if (!m) continue;
    const c = parseUStruct(m[1]!) as Record<string, Val>, d = c.CharData as Record<string, string> | undefined;
    if (!d || typeof c.CharName !== 'string') continue;
    const out: CharPart3[] = [];
    for (const [slot, part] of SLOTS) {
      const id = d[`${slot}ID`];
      if (!id || id.toUpperCase() === 'NONE') continue;
      const path = parts.get(`${d.FamilyID}|${part}|${id}`.toLowerCase());
      if (!path) continue;
      if (slot === 'ShoPad') {
        if (String(d.bHasLeftShoPad).toLowerCase() === 'true') out.push({ part: 'LShoPad', path: path.replace(/XShoPad/i, 'LShoPad') });
        if (String(d.bHasRightShoPad).toLowerCase() === 'true') out.push({ part: 'RShoPad', path: path.replace(/XShoPad/i, 'RShoPad') });
      } else out.push({ part: slot, path });
    }
    // the torso goes first: its skeleton is the base
    out.sort((a, b) => (a.part === 'Torso' ? -1 : b.part === 'Torso' ? 1 : 0));
    if (out.length) chars.push({ name: c.CharName, faction: typeof c.Faction === 'string' ? c.Faction : '', family: d.FamilyID ?? '', parts: out });
  }
  return chars;
}

interface CharEntry extends ArchiveEntry { char: Char3 }

/** DefaultCustomChar.ini as a list of characters: Персонажи/<faction>/<name>.ue3char. */
export async function openCharList(file: BlobFile): Promise<Archive> {
  const chars = parseCustomChar(new TextDecoder().decode(new Uint8Array(await file.arrayBuffer())));
  const entries: CharEntry[] = chars.map((c) => ({ path: `персонажи/${(c.faction || c.family).toLowerCase()}/${c.name.toLowerCase()}.ue3char`, size: 0, char: c }));
  return createArchive<CharEntry>({ name: file.name, kind: 'ue3-chars', version: 1, entries, read: async (e) => new TextEncoder().encode(JSON.stringify(e.char)) });
}

/** A part by its object path among the open packages ("CH_IronGuard_Male.Mesh.SK_…"). */
function findPart(path: string): SkelPart3 | null {
  const low = path.toLowerCase(), top = low.split('.')[0]!, rest = low.slice(top.length + 1);
  // the package itself first (it has the full mips), then its _SF copy and the others
  const pk = [opened3.get(top), opened3.get(`${top}_sf`), ...opened3.values()];
  for (const p of pk) {
    if (!p) continue;
    for (let i = 0; i < p.exports.length; i++) {
      const e = p.exports[i]!;
      if (e.className !== 'SkeletalMesh') continue;
      const k = p.objPath(i + 1).toLowerCase();
      if (k === low || k === rest) return { pkg: p, exp: e };
    }
  }
  return null;
}

/** Third-person weapon meshes of the open packages (WP_*.upk: SK_WP_…_3P…). */
function weapons3(): Array<{ id: string; label: string; part: SkelPart3 }> {
  const out: Array<{ id: string; label: string; part: SkelPart3 }> = [], seen = new Set<string>();
  for (const [pname, p] of opened3) {
    p.exports.forEach((e, i) => {
      if (e.className !== 'SkeletalMesh' || !/_3P/i.test(e.name) || /_Cine/i.test(e.name) || e.name.startsWith('Default__') || seen.has(e.name.toLowerCase())) return;
      seen.add(e.name.toLowerCase());
      out.push({ id: `${pname}.${p.objPath(i + 1)}`.toLowerCase(), label: e.name.replace(/^SK_WP_/i, '').replace(/_3P.*$/i, ''), part: { pkg: p, exp: e, label: 'оружие' } });
    });
  }
  return out.sort((a, b) => a.label.localeCompare(b.label));
}

/** A socket of the parts (WeaponPoint is on the arms): bone and its offset in viewer space. */
async function socket3(parts: SkelPart3[], name: string): Promise<{ bone: string; rel: number[] } | null> {
  for (const part of parts) {
    const pkg: UPackage3 = part.pkg, props = objectBody(await pkg.reader(part.exp), part.exp);
    for (const ref of objArray3(pkg, props.get('Sockets'))) {
      const se = pkg.exports[ref - 1];
      if (!se) continue;
      const sp = objectBody(await pkg.reader(se), se);
      if (String(sp.get('SocketName')?.value ?? '').toLowerCase() !== name.toLowerCase()) continue;
      const rel = toViewer(ueMatrix(vec3(sp, 'RelativeLocation', [0, 0, 0]), vec3(sp, 'RelativeRotation', [0, 0, 0]), [1, 1, 1]));
      return { bone: String(sp.get('BoneName')?.value ?? ''), rel };
    }
  }
  return null;
}

/**
 * Team skins: every material instance of a part has red and blue siblings next to it — MI_…_V01 → MI_…_VRed / MI_…_VBlue
 * (sometimes MI_…_V01_VRed); they differ in the diffuse and specular textures and the emissive colour.
 */
function teamSwap(team: string): { swap: MatSwap3; hits: () => number; misses: Set<string> } {
  let hits = 0;
  const misses = new Set<string>();
  const swap: MatSwap3 = (pkg, ref) => {
    const hit = ref ? resolve3(pkg, ref) : null;
    if (!hit) return { pkg, ref };
    const path = hit.pkg.objPath(hit.ref), cands = [path.replace(/_V0\d$/i, `_V${team}`), `${path}_V${team}`];
    for (const c of cands) {
      if (c === path) continue;
      const t = exportByPath3(hit.pkg, c);
      if (t && /Material/.test(t.exp.className)) { hits++; return { pkg: t.pkg, ref: t.ref }; }
    }
    misses.add(hit.exp.name);
    return { pkg: hit.pkg, ref: hit.ref };
  };
  return { swap, hits: () => hits, misses };
}

export async function loadCharacter3(main: VFile, ctx?: LoadContext): Promise<Model> {
  (await import('./ue3mesh')).resetMaterialCache3();
  const c = JSON.parse(new TextDecoder().decode(new Uint8Array(await main.arrayBuffer()))) as Char3;
  const parts: SkelPart3[] = [], lost: string[] = [];
  for (const p of c.parts) {
    const hit = findPart(p.path);
    if (hit) parts.push({ ...hit, label: LABEL[p.part] ?? p.part }); else lost.push(p.path);
  }
  if (!parts.length) throw new Error(`${c.name}: части персонажа не найдены (${c.parts[0]?.path.split('.')[0] ?? '?'}.upk) — откройте «Папку игры» Unreal Tournament 3`);
  // a weapon in the right hand (WeaponPoint socket), chosen among the open weapon packages
  const guns = weapons3(), want = ctx?.options?.weapon ?? 'none', gun = guns.find((g) => g.id === want);
  const attach: SkelAttach3[] = [];
  let sockInfo = '';
  if (gun) {
    const sock = await socket3(parts, 'WeaponPoint');
    if (sock) attach.push({ part: gun.part, bone: sock.bone, rel: sock.rel }); else sockInfo = 'Сокет WeaponPoint не найден';
  }
  const team = ({ red: 'Red', blue: 'Blue' } as Record<string, string>)[ctx?.options?.team ?? ''] ?? '', ts = team ? teamSwap(team) : null;
  const { verts, tris, bones, ...m } = await buildSkeletal3(parts, attach, ts?.swap);
  m.options = [{ id: 'team', label: 'Команда', value: team ? team.toLowerCase() : 'none', values: [{ id: 'none', label: 'без команды' }, { id: 'red', label: 'красная' }, { id: 'blue', label: 'синяя' }] }];
  if (guns.length) m.options.push({ id: 'weapon', label: 'Оружие', value: gun ? gun.id : 'none', values: [{ id: 'none', label: 'без оружия' }, ...guns.map((g) => ({ id: g.id, label: g.label }))] });
  m.info = [
    `Персонаж Unreal Tournament 3: ${c.name} (${c.faction || '—'}, семейство ${c.family})`,
    `Частей ${parts.length}: ${parts.map((p) => `${p.label} ${p.exp.name}`).join(', ')}`,
    `Вершин ${verts}, треугольников ${tris}, костей ${bones}, анимаций ${m.motions.length}`,
    ...(lost.length ? [`Не найдены части: ${lost.join(', ')}`] : []),
    ...(gun ? [`Оружие: ${gun.part.exp.name} в сокете WeaponPoint`] : []),
    ...(ts ? [`Команда ${team === 'Red' ? 'красная' : 'синяя'}: заменено материалов ${ts.hits()}${ts.misses.size ? ` (без командного варианта: ${[...ts.misses].join(', ')})` : ''}`] : []),
    ...(sockInfo ? [sockInfo] : []),
    ...m.info,
  ];
  return m;
}
