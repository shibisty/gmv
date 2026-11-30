// Avatar: The Game character kits. An archetype in entitylibrary_full.fcb has a kit component: value 0x2A7BCA49 = the kit's
// path (graphics\av_characters\corp\_kit\corp_m.xml — the .xml itself is not shipped), value 0xA137E136 = the kit compiled to
// Dunia binary XML: hidDescriptor > component class=GraphicKitComponent > slot name=HEAD|SHIRT|ARMS|… > part meshName fileName
// (…\_Kit\Corp_M\Corp_M_Head_01.glm → the .xbg next to it) id, with weight, tag name=… (tags the part adds once chosen) and
// criteria tag=… criteria=required|exclude. The archetype's CGraphicKitComponent lists its tags (0xCF8E3B18 > 0x89A264BE,
// value 0x9B35862A). The game picks per slot, in order, a part whose required tags are all set and no excluded one is
// (randomly by weight); the chosen part's tags join the set. The 0xA3DC894F list of the archetype holds colour choices by
// ids of the colour libraries, not the parts.
import { fcbHash, parseFcb, type FcbObject } from './fcb';
import { parseRml, type RmlNode } from './rml';
import { buildXbgModel, type XbgPartInput } from './xbg';
import type { LoadContext } from '@gmvjs/core/plugin';
import type { Archive, ArchiveEntry, Model, VFile } from '@gmvjs/core/types';

export interface KitPart { slot: string; mesh: string; file: string; weight: number; tags: string[]; required: string[]; exclude: string[] }
export interface Kit { slots: Array<{ name: string; parts: KitPart[] }> }

/** .glm path of the kit → the model file: same folder and name, .xbg. */
export const kitPartFile = (glm: string) => glm.replace(/\.glm$/i, '.xbg');

export function parseKit(u: Uint8Array): Kit {
  const root = parseRml(u);
  const slots: Kit['slots'] = [];
  const walk = (n: RmlNode) => {
    for (const c of n.children) {
      if (c.name === 'slot') {
        const parts: KitPart[] = [];
        for (const p of c.children) {
          if (p.name !== 'part' || !p.attrs.fileName) continue;
          const part: KitPart = { slot: c.attrs.name ?? '', mesh: p.attrs.meshName ?? '', file: kitPartFile(p.attrs.fileName), weight: 1, tags: [], required: [], exclude: [] };
          for (const k of p.children) {
            if (k.name === 'weight') part.weight = Number(k.attrs.value ?? 1) || 0;
            else if (k.name === 'tag' && k.attrs.name) part.tags.push(k.attrs.name.toLowerCase());
            else if (k.name === 'criteria' && k.attrs.tag) (k.attrs.criteria === 'exclude' ? part.exclude : part.required).push(k.attrs.tag.toLowerCase());
          }
          parts.push(part);
        }
        slots.push({ name: c.attrs.name ?? '', parts });
      } else walk(c);
    }
  };
  walk(root);
  return { slots };
}

/**
 * Parts for a set of tags: per slot in order the first part with the highest weight whose required tags are all set and no
 * excluded tag is (the game picks randomly by weight); the chosen part's tags join the set. HEAD is never left empty.
 */
export function selectKitParts(kit: Kit, tags: readonly string[]): KitPart[] {
  const set = new Set(tags.map((t) => t.toLowerCase()));
  const out: KitPart[] = [];
  for (const s of kit.slots) {
    let best: KitPart | null = null;
    for (const p of s.parts) {
      if (p.weight <= 0 || !p.required.every((t) => set.has(t)) || p.exclude.some((t) => set.has(t))) continue;
      if (!best || p.weight > best.weight) best = p;
    }
    // a character needs a head: archetypes without a head tag get the first one not excluded (the game picks at random)
    if (!best && /^HEAD$/i.test(s.name)) best = s.parts.find((p) => p.weight > 0 && !p.exclude.some((t) => set.has(t))) ?? null;
    if (best) { out.push(best); for (const t of best.tags) set.add(t); }
  }
  return out;
}

export interface KitCharacter { name: string; kit: string; tags: string[]; parts: Array<{ slot: string; mesh: string; file: string }> }

const ENTITY = fcbHash('Entity'), HID_NAME = fcbHash('hidName');
const KIT_PATH = 0x2a7bca49, KIT_DATA = 0xa137e136, TAG_LIST = 0xcf8e3b18, TAG = 0x89a264be, TAG_NAME = 0x9b35862a;
const str = (v?: Uint8Array) => (v ? new TextDecoder('latin1').decode(v.subarray(0, v.at(-1) === 0 ? -1 : undefined)) : '');

/** Characters and creatures (kits under graphics\av_characters and av_creatures) of an entity library, with their parts. */
export function kitCharacters(lib: Uint8Array, filter = /\\av_(characters|creatures)\\/i): KitCharacter[] {
  const root = parseFcb(lib), out: KitCharacter[] = [], kits = new Map<string, Kit | null>();
  const visit = (e: FcbObject) => {
    let kitPath = '', data: Uint8Array | undefined;
    const tags: string[] = [];
    const walk = (c: FcbObject) => {
      if (c.values.has(KIT_PATH) && c.values.has(KIT_DATA)) { kitPath = str(c.values.get(KIT_PATH)); data = c.values.get(KIT_DATA); }
      if (c.type === TAG_LIST) for (const t of c.children) if (t.type === TAG) { const s = str(t.values.get(TAG_NAME)); if (s) tags.push(s); }
      c.children.forEach(walk);
    };
    walk(e);
    if (!kitPath || !data || !filter.test(kitPath)) return;
    const key = kitPath.toLowerCase();
    let kit = kits.get(key);
    if (kit === undefined) { try { kit = parseKit(data); } catch { kit = null; } kits.set(key, kit); }
    if (!kit) return;
    const parts = selectKitParts(kit, tags);
    if (parts.length) out.push({ name: str(e.values.get(HID_NAME)), kit: kitPath, tags, parts: parts.map((p) => ({ slot: p.slot, mesh: p.mesh, file: p.file })) });
  };
  const walk = (o: FcbObject) => { if (o.type === ENTITY) visit(o); else o.children.forEach(walk); };
  walk(root);
  return out;
}

export const KIT_MARK = 'DUNIA-KIT\n';

const byNameCache = new WeakMap<Archive, Map<string, ArchiveEntry>>();
/** .xbg entries by file name (the first one in path order). */
function xbgByName(arc: Archive): Map<string, ArchiveEntry> {
  let m = byNameCache.get(arc);
  if (!m) {
    m = new Map();
    for (const e of arc.entries) if (e.path.endsWith('.xbg')) { const n = e.path.slice(e.path.lastIndexOf('/') + 1); if (!m.has(n)) m.set(n, e); }
    byNameCache.set(arc, m);
  }
  return m;
}

/** An assembled character (a virtual .avchar file: KIT_MARK + JSON of KitCharacter). */
export async function loadKitCharacter(text: string, main: VFile, ctx: LoadContext): Promise<Model> {
  const c = JSON.parse(text.slice(KIT_MARK.length)) as KitCharacter;
  const arc = main.archive ?? ctx.archives.find((a) => a.kind === 'avatar-pak') ?? null;
  if (!arc) throw new Error('Персонаж Avatar открывается из архивов игры (папка Data_Win32)');
  const inputs: XbgPartInput[] = [], missing: string[] = [];
  for (const p of c.parts) {
    // some kits point at a folder that was not shipped: then the same file name elsewhere (the shared _kit, another NPC)
    const e = arc.lookup(p.file) ?? xbgByName(arc).get(p.file.split('\\').pop()!.toLowerCase());
    if (!e || !e.size) { missing.push(p.file.split('\\').pop()!); continue; }
    inputs.push({ path: p.file, name: p.file.split('\\').pop()!, u: await arc.read(e) });
  }
  if (!inputs.length) throw new Error(`${c.name}: детали кита не найдены (${missing.join(', ')})`);
  const info = [
    `Кит ${c.kit.split('\\').pop()}${c.tags.length ? `, теги: ${c.tags.join(', ')}` : ''}`,
    `Детали: ${c.parts.map((p) => `${p.slot} — ${p.mesh}`).join('; ')}`,
  ];
  if (missing.length) info.push(`Не найдены: ${missing.join(', ')}`);
  return buildXbgModel(arc, inputs, `Avatar: The Game (Dunia): ${c.name}`, info);
}
