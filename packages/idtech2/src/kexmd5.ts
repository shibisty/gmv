// Quake / Quake II rerelease (KEX engine) MD5 models: the enhanced models next to the classic ones.
//   Quake:    progs/<name>.md5mesh + progs/<name>.md5anim, frames = the frames of progs/<name>.mdl
//   Quake II: models/…/md5/tris.md5mesh + tris.md5anim (+ tris.md5scale), frames = the frames of models/…/tris.md2
// The single .md5anim holds every frame of the classic model in the same order, so it is cut into the classic model's
// sequences by frame name (stand1…, run1… -> stand, run) and played at the classic 10 frames per second.
// Skins: Quake — progs/<name>_00_00.lmp (width, height, 8-bit indices into gfx/palette.lmp; the MD5 has its own UV
// layout, the MDL skin does not fit it); Quake II — md5/<skin>.png next to the mesh, else the MD2 skin. .md5scale (JSON: joint -> frame -> scale) hides joints on some frames (heads of gibbed deaths).
import { decodeText } from '@gmvjs/core/binary';
import type { LoadContext } from '@gmvjs/core/plugin';
import type { Model, NodeChannel, NodeMotion, VertexMotion, VFile } from '@gmvjs/core/types';
import { loadMd5, parseMd5anim, parseMd5mesh } from '@gmvjs/idtech4/md5';
import { loadMd2, loadMdl } from './models';

export const KEX_FPS = 10;

/** The KEX exporter's header: "MD5Version 10 // Parameters used during export: …" and an empty commandline. */
export const isKexMd5 = (head: string) => /MD5Version\s+10\s*\/\/\s*Parameters used during export/.test(head) && /commandline\s+""/.test(head);

const norm = (p: string) => p.replace(/\\/g, '/').toLowerCase();

/** Cut one animation into sequences [start, start + count), keys rebased to 0. */
export function cutMotion(chan: Map<number, NodeChannel>, groups: readonly VertexMotion[], fps: number, scale?: Map<number, Map<number, number>>): NodeMotion[] {
  const cut = (keys: Array<[number, number[]]> | null, a: number, b: number) => (keys ? keys.filter(([f]) => f >= a && f < b).map(([f, v]) => [f - a, v] as [number, number[]]) : null);
  return groups.map((g) => {
    const a = g.start, b = g.start + g.count, sub = new Map<number, NodeChannel>();
    for (const [n, c] of chan) {
      const s = scale?.get(n);
      const scl: Array<[number, number[]]> | null = s ? Array.from({ length: g.count }, (_, i) => { const v = s.get(a + i) ?? 1; return [i, [v, v, v]]; }) : null;
      sub.set(n, { pos: cut(c.pos as Array<[number, number[]]>, a, b), rot: cut(c.rot as Array<[number, number[]]>, a, b), scl });
    }
    return { kind: 'node', name: g.name, tps: fps, chan: sub, duration: g.count / fps, frames: g.count, source: 'model' } as NodeMotion;
  });
}

/** .md5scale: {"Head": {"125": 0, …}} -> joint index -> frame -> scale. */
export function parseMd5scale(json: string, jointIndexByName: Map<string, number>): Map<number, Map<number, number>> {
  const out = new Map<number, Map<number, number>>();
  const data = JSON.parse(json) as Record<string, Record<string, number>>;
  for (const [joint, frames] of Object.entries(data)) {
    const j = jointIndexByName.get(joint.toLowerCase());
    if (j === undefined) continue;
    out.set(j, new Map(Object.entries(frames).map(([f, v]) => [+f, +v])));
  }
  return out;
}

/** Quake .lmp picture: i32 width, i32 height, 8-bit palette indices. */
export function lmpImage(u8: Uint8Array, palette: Uint8Array | null): { width: number; height: number; rgba: Uint8Array } | null {
  if (u8.length < 8) return null;
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), w = dv.getInt32(0, true), h = dv.getInt32(4, true);
  if (w <= 0 || h <= 0 || 8 + w * h > u8.length) return null;
  const rgba = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const c = u8[8 + i]!;
    if (palette) { rgba[i * 4] = palette[c * 3]!; rgba[i * 4 + 1] = palette[c * 3 + 1]!; rgba[i * 4 + 2] = palette[c * 3 + 2]!; }
    else rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = c;
    rgba[i * 4 + 3] = 255;
  }
  return { width: w, height: h, rgba };
}

export async function loadKexMd5(main: VFile, ctx: LoadContext): Promise<Model> {
  const text = decodeText(await main.arrayBuffer());
  const m = loadMd5(text);
  const path = norm(main.path ?? main.name), dir = path.includes('/') ? path.slice(0, path.lastIndexOf('/') + 1) : '';
  const name = path.slice(dir.length).replace(/\.md5mesh$/, '');
  const quake2 = /(^|\/)md5\/$/.test(dir), classicDir = quake2 ? dir.replace(/md5\/$/, '') : dir;
  const read = async (p: string) => (await ctx.readPath(p)) ?? (dir ? null : await ctx.sibling(p.slice(p.lastIndexOf('/') + 1)).then((b) => (b ? new Uint8Array(b) : null)));
  const info: string[] = [`${quake2 ? 'Quake II' : 'Quake'} rerelease MD5 · ${main.name}`];
  // the classic model: sequences and the skin
  let groups: VertexMotion[] = [];
  const classicPath = classicDir + name + (quake2 ? '.md2' : '.mdl');
  const classic = await read(classicPath);
  if (classic) {
    const buf = classic.slice().buffer;
    if (quake2) {
      const md2 = loadMd2(buf);
      groups = md2.motions as VertexMotion[];
      const skin = norm(md2.meshes[0]?.texture ?? ''), base = skin.slice(skin.lastIndexOf('/') + 1).replace(/\.\w+$/, '');
      const png = base && (await ctx.readPath(dir + base + '.png')) ? dir + base + '.png' : skin;
      if (png) for (const me of m.meshes) { me.texture = png; me.shader = png; }
      if (png) info.push(`Скин: ${png}`);
    } else groups = loadMdl(buf, await ctx.readPath('gfx/palette.lmp')).motions as VertexMotion[];
  } else info.push(`${classicPath} не найден — анимация не делится на последовательности`);
  if (!quake2) {
    // also for models with no classic .mdl (ammo boxes and health packs were maps/b_*.bsp)
    const palette = await ctx.readPath('gfx/palette.lmp');
    const skinPath = dir + name + '_00_00.lmp', lmp = await read(skinPath), img = lmp ? lmpImage(lmp, palette) : null;
    if (img) { for (const me of m.meshes) me.image = img; info.push(`Скин: ${skinPath}${palette ? '' : ' (без палитры gfx/palette.lmp — в градациях серого)'}`); }
  }
  // the animation, cut into the classic sequences
  const byName = new Map(parseMd5mesh(text).joints.map((j, i) => [j.name.toLowerCase(), i] as const));
  const animText = await read(dir + name + '.md5anim');
  if (animText) {
    const a = parseMd5anim(decodeText(animText.slice().buffer), byName);
    const scaleBytes = quake2 ? await read(dir + name + '.md5scale') : null;
    let scale: Map<number, Map<number, number>> | undefined;
    if (scaleBytes) { try { scale = parseMd5scale(decodeText(scaleBytes.slice().buffer), byName); } catch { /* ignore */ } }
    const total = groups.reduce((s, g) => s + g.count, 0);
    if (!groups.length || total !== a.nFrames) groups = [{ kind: 'vertex', name: name, start: 0, count: a.nFrames, fps: KEX_FPS, duration: a.nFrames / KEX_FPS }];
    m.motions = cutMotion(a.chan, groups, KEX_FPS, scale);
    info.push(`Анимации: ${m.motions.length} (кадров ${a.nFrames}${total === a.nFrames ? ', по именам кадров классической модели' : ''})${scale ? `, скрытие костей из ${name}.md5scale` : ''}`);
  }
  m.info = [...info, ...m.info.filter((l) => !l.startsWith('Анимации:'))];
  return m;
}
