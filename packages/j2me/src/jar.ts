// Java ME games: a .jar (ZIP) with META-INF/MANIFEST.MF, described by a .jad. The game is named from the MIDlet
// attributes; the APIs it uses are found in the class files' constant pools (javax/microedition/m3g → JSR-184,
// com/mascotcapsule → Mascot Capsule, vendor UI extensions); every M3G model of the jar is shown side by side.
import { openZip } from '@gmvjs/core/archives/zip';
import type { LoadContext } from '@gmvjs/core/plugin';
import type { Archive, DecodedImage, Mesh, Model, NodeMotion, VFile } from '@gmvjs/core/types';
import { NodeSkeleton, type SkeletonNode } from '@gmvjs/core/skeleton';
import { boundsOf, skinnedBounds } from '@gmvjs/core/geometry';
import { findM3G, isHeadlessM3G, isM3G, M3G_ID, readM3G, T } from './m3g';
import { findPackMeshes, glMeshModel, glResource, glTextureTable, isASpriteEntry, isGlLzma, isLzmaAlone, readDogMesh, readGlMesh, readGlPack, readGlPack32, readKoMesh } from './gameloft';
import { lzmaDecode } from './lzma';
import { aspriteImage, readASprite } from './asprite';
import { classStatics } from './classfile';
import { read3ds, readMd2 } from './formats';
import { load2d } from './twod';
import { m3gModel } from './scene';
import { findMascot, isMbac, isMtra, mascotBytes, mascotModel, readMascotBmp, readMbac, readMtra } from './mascot';

/** MANIFEST.MF / .jad: "Key: value" lines, continuation lines start with a space. */
export function parseManifest(text: string): Map<string, string> {
  const out = new Map<string, string>();
  let last = '';
  for (const raw of text.replace(/\r/g, '').split('\n')) {
    if (raw.startsWith(' ') && last) { out.set(last, out.get(last)! + raw.slice(1)); continue; }
    const i = raw.indexOf(':');
    if (i <= 0) continue;
    last = raw.slice(0, i).trim();
    if (!out.has(last)) out.set(last, raw.slice(i + 1).trim());
  }
  return out;
}

export const API_MARKS: Array<[string, string]> = [
  ['javax/microedition/m3g', 'M3G (JSR-184)'],
  ['com/mascotcapsule', 'Mascot Capsule'],
  ['javax/microedition/media', 'MMAPI (JSR-135)'],
  ['javax/microedition/lcdui/game', 'MIDP 2 Game API'],
  ['com/nokia/mid', 'Nokia UI'],
  ['com/siemens', 'Siemens'],
  ['com/samsung', 'Samsung'],
  ['com/motorola', 'Motorola'],
  ['com/sonyericsson', 'Sony Ericsson'],
  ['com/vodafone', 'Vodafone'],
  ['javax/microedition/khronos/opengles', 'OpenGL ES (JSR-239)'],
];

export interface GameInfo {
  name: string; vendor: string; version: string; profile: string; configuration: string; description: string;
  icon: string; midlets: string[]; apis: string[]; m3g: string[]; png: string[];
  /** Gameloft engine meshes in packs (Asphalt 3, Nitro Street Racing): `path#offset:size`. */
  glmesh: string[];
  /** Standard formats inside the jar: 3D Studio `.3ds`, Quake II `.md2`. */
  std: string[];
  /** DogZ 3D: meshes in u32 packs and the pack of their sprite textures. */
  dogmesh: string[]; dogTextures: string | null; mbac: string[]; mtra: string[]; bmp: string[]; counts: Map<string, number>;
  /** Fishlabs-scrambled resources (restored when read). */
  scrambled: number;
  /** M3G and Mascot files found inside containers (referenced as `path#offset:size`). */
  embedded: number;
}

const latin = (u8: Uint8Array) => { let s = ''; for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]!); return s; };

/** Identify a game from its archive (and the .jad attributes, which win over the manifest's). */
export async function identify(arc: Archive, jad?: Map<string, string>): Promise<GameInfo> {
  const mfEntry = arc.entries.find((e) => e.path.toLowerCase() === 'meta-inf/manifest.mf');
  const mf = mfEntry ? parseManifest(new TextDecoder('utf-8').decode(await arc.read(mfEntry))) : new Map<string, string>();
  const at = (k: string) => jad?.get(k) ?? mf.get(k) ?? '';
  const midlets = [...new Set([...(jad ?? new Map()).keys(), ...mf.keys()].filter((k) => /^MIDlet-\d+$/.test(k)))].map((k) => (jad?.get(k) ?? mf.get(k) ?? '').split(',')[0]!.trim()).filter(Boolean);
  const icon = (at('MIDlet-Icon') || (jad?.get('MIDlet-1') ?? mf.get('MIDlet-1') ?? '').split(',')[1]?.trim() || '').replace(/^\//, '');
  const apis = new Set<string>(), counts = new Map<string, number>(), m3g: string[] = [], png: string[] = [], glmesh: string[] = [], dogmesh: string[] = [], std: string[] = [], mbac: string[] = [], mtra: string[] = [], bmp: string[] = [];
  let scrambled = 0, embedded = 0, dogTextures: string | null = null, dogSprites = 0;
  for (const e of arc.entries) {
    const p = e.path.toLowerCase(), ext = p.includes('.') ? p.slice(p.lastIndexOf('.') + 1) : '';
    counts.set(ext || '—', (counts.get(ext || '—') ?? 0) + 1);
    if (ext === 'class') {
      if (apis.size === API_MARKS.length) continue;
      const s = latin(await arc.read(e));
      for (const [mark, name] of API_MARKS) if (s.includes(mark)) apis.add(name);
    } else if (ext === 'png' || ext === 'gif' || ext === 'jpg') png.push(e.path);
    else if (ext === '3ds' || ext === 'md2') std.push(e.path);
    else if (!/^(png|mid|midi|wav|amr|mp3|txt|mf|jpg|gif|ott|mmf)$/.test(ext) && (e.size ?? 13) > 12) {
      // models are often stored without an extension: look at the magic
      let h = (await arc.read(e)).subarray(0, 32);
      if (/^(mbac|mtra|bmp|m3g)$/.test(ext) && !isMbac(h) && !isMtra(h) && !isM3G(h) && !(h[0] === 0x42 && h[1] === 0x4d)) {
        const m = mascotBytes(await arc.read(e));
        if (m.scrambled) { scrambled++; h = m.data.subarray(0, 32); }
      }
      let found: ReturnType<typeof findM3G> = [];
      if (isM3G(h) && ext === 'm3g') m3g.push(e.path);
      else if (ext !== 'm3g' && !isMbac(h) && !isMtra(h) && (found = findM3G(mascotBytes(await arc.read(e)).data)).length) {
        // M3G inside a container (Gameloft: res/N, *.bar, objectMeshes…): one reference per embedded file
        if (found.length === 1 && found[0]!.offset === 0 && found[0]!.size === e.size) m3g.push(e.path);
        else for (const f of found) m3g.push(`${e.path}#${f.offset}:${f.size}`);
        if (!isM3G(h)) embedded += found.length;
      } else if (isM3G(h)) m3g.push(e.path);
      else if (isMbac(h)) mbac.push(e.path);
      else if (isMtra(h)) mtra.push(e.path);
      else if (h[0] === 0x42 && h[1] === 0x4d && h[28] === 8) bmp.push(e.path);
      else if (!ext && isHeadlessM3G(h)) m3g.push(`${e.path}|i`);
      // other engines' files under the .m3g name (In-Fusio, "GNS") still count, to be reported as unreadable
      else if (ext === 'm3g') m3g.push(e.path);
      else if (ext !== 'bmp') {
        let u = mascotBytes(await arc.read(e)).data, ref = e.path;
        // LZMA-packed packs (K.O. Fighters, Midnight Pool 2): referenced as `path|z4#offset:size`
        // raw LZMA files (Pro Rally Racing): `path|z0#…`
        const zp = ext ? -1 : isGlLzma(u) ? 4 : isLzmaAlone(u) ? 0 : -1;
        if (zp >= 0) { try { u = lzmaDecode(u, zp); ref += `|z${zp}`; } catch { /* not LZMA */ } }
        if (zp >= 0 && ref !== e.path) {
          // whatever the unpacked file holds: M3G (Pro Rally cars), packs of meshes, Mascot figures
          const found = findM3G(u);
          for (const f of found) m3g.push(`${ref}#${f.offset}:${f.size}`);
          embedded += found.length;
        }
        const gl = ext ? [] : findPackMeshes(u);
        for (const x of gl) glmesh.push(`${ref}#${x.offset}:${x.size}`);
        // DogZ 3D packs (u32 offsets, continued in <name>1, <name>2…): meshes and sprite textures
        const p32 = ext || gl.length || /\d$/.test(e.path) ? null : readGlPack32(await joinParts(arc, e.path));
        if (p32) {
          const whole = await joinParts(arc, e.path);
          for (const x of p32) if (readDogMesh(whole.subarray(x.offset, x.offset + x.size))) dogmesh.push(`${e.path}|c#${x.offset}:${x.size}`);
          const sprites = p32.filter((x) => isASpriteEntry(whole.subarray(x.offset, x.offset + x.size))).length;
          if (sprites > dogSprites) { dogSprites = sprites; dogTextures = `${e.path}|c`; }
        }
        // Mascot figures inside the game's own container
        const f = gl.length ? { mbac: [], mtra: [], bmp: [] } : findMascot(u);
        for (const x of f.mbac) mbac.push(`${e.path}#${x.offset}:${x.size}`);
        for (const x of f.mtra) mtra.push(`${e.path}#${x.offset}:${x.size}`);
        for (const x of f.bmp) bmp.push(`${e.path}#${x.offset}:${x.size}`);
        embedded += f.mbac.length;
      }
    }
  }
  return {
    name: at('MIDlet-Name'), vendor: at('MIDlet-Vendor'), version: at('MIDlet-Version'), description: at('MIDlet-Description'),
    profile: at('MicroEdition-Profile'), configuration: at('MicroEdition-Configuration'), icon, midlets, apis: [...apis], m3g, png, glmesh, dogmesh, std, dogTextures: dogmesh.length ? dogTextures : null, mbac, mtra, bmp, counts, scrambled, embedded,
  };
}

/**
 * Several models side by side (each keeps its skeleton and animations; node indices are shifted): one row along X,
 * or rows of about √n models stacked along Z when there are many.
 */
export function gallery(models: Array<{ label: string; model: Model }>, gap = 0.15): Model {
  const nodes: SkeletonNode[] = [], meshes: Mesh[] = [], motions: NodeMotion[] = [];
  // Z-up parts are turned Y-up in their root node: (x, y, z) → (x, z, −y)
  const bnd = models.map(({ model: { bounds: b, defaultZUp } }) => (defaultZUp ? { min: [b.min[0]!, b.min[2]!, -b.max[1]!], max: [b.max[0]!, b.max[2]!, -b.min[1]!] } : b));
  const sizes = bnd.map((b) => [b.max[0]! - b.min[0]!, b.max[1]! - b.min[1]!, b.max[2]! - b.min[2]!]);
  const unit = Math.max(1e-6, ...sizes.map((s) => Math.max(...s))) * gap;
  const perRow = models.length > 12 ? Math.ceil(Math.sqrt(models.length)) : models.length;
  const place: Array<[number, number]> = [];
  let x = 0, z = 0, depth = 0;
  for (const [mi, s] of sizes.entries()) {
    if (mi && mi % perRow === 0) { z += depth + unit; x = 0; depth = 0; }
    place.push([x, z + s[2]! / 2]);
    x += s[0]! + unit; depth = Math.max(depth, s[2]!);
  }
  for (const [mi, { label, model }] of models.entries()) {
    const b = bnd[mi]!, base = nodes.length, [px, pz] = place[mi]!;
    const rot = model.defaultZUp ? [1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0] : [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
    const root: SkeletonNode = { name: label, parent: -1, local: [...rot, px - b.min[0]!, 0, pz - (b.min[2]! + b.max[2]!) / 2, 1], offset: null, helper: true };
    nodes.push(root);
    const sk = model.skeleton as NodeSkeleton | null;
    const src = sk?.nodes ?? [];
    for (const nd of src) nodes.push({ ...nd, parent: nd.parent < 0 ? base : nd.parent + base + 1 });
    for (const m of model.meshes) {
      const bone = new Float32Array(m.bone.length);
      for (let i = 0; i < bone.length; i++) bone[i] = m.bone[i]! + base + 1;
      meshes.push({ ...m, name: `${label} · ${m.name}`, bone, ...(m.skinned ? {} : { skinned: true, bone: new Float32Array(m.vertexCount * 4).fill(base), weight: new Float32Array(m.vertexCount * 4).map((_, k) => (k % 4 ? 0 : 1)) }) });
    }
    for (const mo of model.motions) {
      if (mo.kind !== 'node') continue;
      const chan = new Map([...mo.chan].map(([k, v]) => [k + base + 1, v] as const));
      motions.push({ ...mo, name: models.length > 1 ? `${label} · ${mo.name}` : mo.name, chan });
    }
  }
  const skeleton = new NodeSkeleton(nodes);
  const vis = meshes.filter((m) => !m.defaultHidden);
  return { meshes, skeleton, motions, bounds: skinnedBounds(skeleton, vis.length ? vis : meshes), defaultZUp: false, cameraYaw: 0, info: [] };
}

const MAX_MODELS = 256;

/**
 * Scenes exported Z-up (tracks, pitches, cars of some EA / Gameloft / Superscape games; the game turns them in
 * code). Z is the smallest extent and below half of Y, and the model is either flat (Z under a fifth of X and Y)
 * or most of its surface faces ±Z. Y-up characters (side normals as much along X as along Z) and floors are left.
 */
export function looksZUp(model: Pick<Model, 'bounds' | 'meshes'>): boolean {
  const b = model.bounds;
  const dx = b.max[0]! - b.min[0]!, dy = b.max[1]! - b.min[1]!, dz = b.max[2]! - b.min[2]!;
  if (!(dz < 0.5 * dy && dz <= dx && dy > 0)) return false;
  if (dz < 0.2 * Math.min(dx, dy)) return true;
  const area = [0, 0, 0];
  for (const m of model.meshes) {
    if (m.defaultHidden) continue;
    const P = m.pos, I = m.indices;
    for (let i = 0; i + 2 < I.length; i += 3) {
      const a = I[i]! * 3, c = I[i + 1]! * 3, d = I[i + 2]! * 3;
      const ux = P[c]! - P[a]!, uy = P[c + 1]! - P[a + 1]!, uz = P[c + 2]! - P[a + 2]!, vx = P[d]! - P[a]!, vy = P[d + 1]! - P[a + 1]!, vz = P[d + 2]! - P[a + 2]!;
      area[0] += Math.abs(uy * vz - uz * vy); area[1] += Math.abs(uz * vx - ux * vz); area[2] += Math.abs(ux * vy - uy * vx);
    }
  }
  return area[2]! > 1.3 * Math.max(area[0]!, area[1]!);
}

/** Load the M3G models of a game archive into one model (gallery), with the game's description in the info. */
/** The "3D models / 2D graphics" choice of a game. */
function viewOption(value: '3d' | '2d'): NonNullable<Model['options']> {
  return [{ id: 'view', label: 'Показ', values: [{ id: '3d', label: '3D-модели' }, { id: '2d', label: '2D-графика' }], value }];
}

/** Load a game: its 3D models (a gallery), or with `view: '2d'` — and when it has none — its pictures and sprites. */
export async function loadGame(arc: Archive, label: string, jad?: Map<string, string>, view?: string): Promise<Model> {
  const g = await identify(arc, jad);
  const info: string[] = [];
  info.push(`Java ME: ${g.name || label}${g.version ? ` ${g.version}` : ''}${g.vendor ? ` — ${g.vendor}` : ''}`);
  if (g.description) info.push(g.description);
  info.push(`Платформа: ${[g.profile, g.configuration].filter(Boolean).join(', ') || 'не указана'}${g.apis.length ? `; API: ${g.apis.join(', ')}` : ''}`);
  const top = [...g.counts].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${k} ${v}`).join(', ');
  info.push(`Файлов ${arc.entries.length}: ${top}`);
  if (view === '2d') {
    const m2 = await load2d(arc, decodeAny, info);
    if (m2) { m2.options = viewOption('2d'); return m2; }
  }
  const parts: Array<{ label: string; model: Model }> = [];
  const failed: string[] = [];
  let empty = 0, m3gGuessed = 0, zUp = 0;
  const pngCache = new Map<string, DecodedImage | null>();
  for (const path of g.m3g.slice(0, MAX_MODELS)) {
    try {
      const u = await readRef(arc, path);
      if (!u) continue;
      const f = await readM3G(u);
      const ext = await externalImages(f.objects, (uri) => { const x = arc.lookup(uri.replace(/^\//, '').toLowerCase()); return x ? arc.read(x).then((u) => mascotBytes(u).data) : Promise.resolve(null); });
      const placeholder = f.objects.some((o) => o?.type === T.Image2D && (o as { width: number }).width * (o as { height: number }).height <= 16);
      const fallback = placeholder ? await guessAtlas(arc, path.replace(/#.*$/, ''), g.png, pngCache) : null;
      if (fallback) m3gGuessed++;
      const label = refLabel(path);
      const mm = m3gModel(f, { label, external: ext, fallback });
      if (looksZUp(mm)) { mm.defaultZUp = true; zUp++; }
      parts.push({ label: label.replace(/\.m3g$/i, ''), model: mm });
    } catch (err) {
      // cameras, lights and texture-only files have nothing to draw
      if (/нет мешей/.test((err as Error).message)) empty++; else failed.push(`${path}: ${(err as Error).message}`);
    }
  }
  let mascotNoTex = 0;
  for (const path of g.mbac.slice(0, Math.max(0, MAX_MODELS - parts.length))) {
    try {
      const u = await readRef(arc, path);
      if (!u) continue;
      const fig = readMbac(u);
      const textures = await guessTextures(arc, path, g.bmp, fig.numTextures, uvExtent(fig));
      if (!textures.some(Boolean) && fig.polys.some((p) => p.tex >= 0)) mascotNoTex++;
      const actions: Array<{ name: string; actions: ReturnType<typeof readMtra> }> = [];
      // in a container, actions only when it holds one figure (otherwise which table drives which figure is in code)
      const own = fileOf(path) === path || g.mbac.filter((p) => fileOf(p) === fileOf(path)).length === 1;
      if (own) for (const t of sameStem(path, g.mtra)) { try { const tu = await readRef(arc, t); if (tu) actions.push({ name: base(t), actions: readMtra(tu) }); } catch { /* skip */ } }
      const label = refLabel(path);
      parts.push({ label: label.replace(/\.mbac$/i, ''), model: mascotModel(fig, { label, textures, actions }) });
    } catch (err) { failed.push(`${path}: ${(err as Error).message}`); }
  }
  let glTex = 0;
  const stdImages = new Map<string, DecodedImage | null>();
  if (g.glmesh.length) {
    // mesh number = entry number in its pack; textures from the game's static tables
    const ids = new Map<string, number>();
    for (const file of new Set(g.glmesh.map(fileOf))) {
      const u = await readRef(arc, file), entries = u ? readGlPack(u) : null;
      entries?.forEach((x, i) => ids.set(`${file}#${x.offset}:${x.size}`, i));
    }
    const statics = [];
    for (const e of arc.entries) if (/\.class$/i.test(e.path)) { try { statics.push(classStatics(await arc.read(e))); } catch { /* not a class */ } }
    const table = glTextureTable(statics, (p) => !!arc.lookup(p), [...ids.values()]);
    const images = new Map<string, DecodedImage | null>();
    for (const path of g.glmesh.slice(0, Math.max(0, MAX_MODELS - parts.length))) {
      const u = await readRef(arc, path), ko = u && !readGlMesh(u) ? readKoMesh(u) : null, m = ko ?? (u ? readGlMesh(u) : null);
      if (!m) continue;
      // the 2008 engine names its textures by number: res/NN.tex (LZMA-packed sprites)
      const tex = ko ? (ko.texture < 1000 ? `res/${String(ko.texture).padStart(2, '0')}.tex` : undefined) : table.get(ids.get(path) ?? -1);
      if (tex && !images.has(tex)) { const te = arc.lookup(tex); let im: DecodedImage | null = null; try { const raw = te ? await arc.read(te) : null; im = !raw ? null : /\.png$/i.test(tex) ? await decodePng(glResource(raw)) : aspriteImage(readASprite(isGlLzma(raw) ? lzmaDecode(raw, 4) : raw)); } catch { /* unreadable */ } images.set(tex, im); }
      const image = tex ? images.get(tex) : null;
      if (image) glTex++;
      parts.push({ label: refLabel(path), model: glMeshModel(m, path, image ? { name: tex!, image } : null) });
    }
  }
  for (const path of g.std.slice(0, Math.max(0, MAX_MODELS - parts.length))) {
    try {
      const u = await readRef(arc, path);
      if (!u) continue;
      const meshes = /\.md2$/i.test(path) ? [readMd2(u, base(path))] : read3ds(u);
      const sub: Array<{ label: string; model: Model }> = [];
      for (const m of meshes) {
        // the texture by its file name anywhere in the jar (games often convert .bmp / .pcx to .png / .gif)
        const stem = m.texture.replace(/^.*[\\/]/, '').replace(/\.[^.]*$/, '').toLowerCase();
        const tp = stem ? g.png.find((p) => base(p) === stem) : undefined;
        let image: DecodedImage | null = null;
        if (tp) { if (!stdImages.has(tp)) { const te = arc.lookup(tp); stdImages.set(tp, te ? await decodePng(mascotBytes(await arc.read(te)).data) : null); } image = stdImages.get(tp) ?? null; }
        const mm = glMeshModel({ pos: m.pos, uv: m.uv ?? new Float32Array(m.pos.length / 3 * 2), indices: m.indices }, `${path} · ${m.name}`, image ? { name: tp!, image } : null);
        mm.meshes[0]!.name = m.name;
        sub.push({ label: m.name, model: mm });
      }
      if (!sub.length) continue;
      // one model per file: its objects keep their positions
      const model = sub.length === 1 ? sub[0]!.model : { ...sub[0]!.model, meshes: sub.flatMap((x) => x.model.meshes), bounds: boundsOf(sub.flatMap((x) => x.model.meshes)) };
      if (/\.3ds$/i.test(path)) model.defaultZUp = true;
      parts.push({ label: path.replace(/\.(3ds|md2)$/i, ''), model });
    } catch (err) { failed.push(`${path}: ${(err as Error).message}`); }
  }
  if (g.dogmesh.length) {
    const atlas = g.dogTextures ? await readRef(arc, g.dogTextures) : null, entries = atlas ? readGlPack32(atlas) : null;
    const images = new Map<number, DecodedImage | null>();
    for (const path of g.dogmesh.slice(0, Math.max(0, MAX_MODELS - parts.length))) {
      const u = await readRef(arc, path), m = u ? readDogMesh(u) : null;
      if (!m) continue;
      if (!images.has(m.texture)) {
        const x = entries?.[m.texture];
        let im: DecodedImage | null = null;
        try { im = x && atlas ? aspriteImage(readASprite(atlas.subarray(x.offset, x.offset + x.size))) : null; } catch { /* unreadable */ }
        images.set(m.texture, im);
      }
      const image = images.get(m.texture);
      if (image) glTex++;
      parts.push({ label: refLabel(path), model: glMeshModel(m, path, image ? { name: `${g.dogTextures}#${m.texture}`, image } : null) });
    }
  }
  if (!parts.length) {
    const why = g.mbac.length ? (failed.length ? `модели Mascot Capsule не прочитаны (${failed.slice(0, 2).join('; ')})` : 'модели Mascot Capsule не прочитаны')
      : g.m3g.length ? (failed.length ? `M3G не прочитаны (${failed.slice(0, 2).join('; ')})` : 'в файлах M3G нет геометрии')
      : g.apis.includes('Mascot Capsule') ? 'игра использует Mascot Capsule, но файлов MBAC не найдено (они упакованы в собственный архив игры)'
      : g.apis.includes('M3G (JSR-184)') ? 'игра использует M3G, но строит сцену кодом — файлов .m3g нет'
      : '3D-моделей нет — игра двухмерная';
    // no 3D: the game's pictures and sprites
    const m2 = await load2d(arc, decodeAny, [...info, `3D: ${why}`]);
    if (m2) return m2;
    throw new Error(`${info[0]}. ${why}`);
  }
  const model = parts.length === 1 ? parts[0]!.model : gallery(parts);
  const total = g.m3g.length + g.mbac.length + g.glmesh.length + g.dogmesh.length + g.std.length;
  const kinds = [g.m3g.length && `M3G ${g.m3g.length}`, g.mbac.length && `Mascot ${g.mbac.length}, анимаций MTRA ${g.mtra.length}`, g.glmesh.length && `Gameloft ${g.glmesh.length}`, g.dogmesh.length && `DogZ ${g.dogmesh.length}`, g.std.length && `3DS/MD2 ${g.std.length}`].filter(Boolean).join(', ');
  model.info = [...info, `Моделей: ${parts.length} (${kinds})${total > MAX_MODELS ? `, показаны первые ${MAX_MODELS}` : ''}${empty ? `, без геометрии (камеры, текстуры) ${empty}` : ''}${failed.length ? `, не прочитано ${failed.length}` : ''}`,
    ...(g.mbac.length ? [`Текстуры Mascot назначает код игры — подобраны по именам .bmp${mascotNoTex ? `; без текстуры ${mascotNoTex}` : ''}`] : []),
    ...(m3gGuessed ? [`Текстуры ${m3gGuessed} моделей M3G игра подставляет кодом (в файлах — заглушки 2×2) — подобраны по именам .png`] : []),
    ...(g.dogmesh.length ? [`Меши DogZ 3D: ${g.dogmesh.length}${glTex ? `, с текстурой ${glTex}` : ''}`] : []),
    ...(g.glmesh.length ? [`Меши движка Gameloft: ${g.glmesh.length}${glTex ? `, с текстурой по таблицам классов игры ${glTex}` : ' (без текстур — таблиц текстур в классах не найдено)'}`] : []),
    ...(zUp ? [`Моделей M3G, выгруженных с осью Z вверх (повёрнуты): ${zUp}`] : []),
    ...(g.embedded ? [`Из контейнеров игры извлечено моделей: ${g.embedded}`] : []),
    ...(g.scrambled ? [`Переставленные байты (Fishlabs) восстановлены в ${g.scrambled} файлах`] : []),
    ...(failed.length ? [`Не прочитаны: ${failed.slice(0, 3).join('; ')}${failed.length > 3 ? '…' : ''}`] : []),
    ...(parts.length === 1 ? parts[0]!.model.info : [])];
  model.options = viewOption('3d');
  return model;
}

/** Bytes of a model reference: an archive path, or `path#offset:size` for a file inside a container. */
export async function readRef(arc: Archive, ref: string): Promise<Uint8Array | null> {
  const m = /^(.*)#(\d+):(\d+)$/.exec(ref);
  let file = m ? m[1]! : ref;
  if (file.endsWith('|i')) {
    // M3G stored without its identifier
    const e = arc.lookup(file.slice(0, -2));
    if (!e) return null;
    const raw = await arc.read(e), u = new Uint8Array(raw.length + 12);
    u.set(M3G_ID); u.set(raw, 12);
    return m ? u.subarray(+m[2]!, +m[2]! + +m[3]!) : u;
  }
  if (file.endsWith('|c')) { const u = await joinParts(arc, file.slice(0, -2)); return m ? u.subarray(+m[2]!, +m[2]! + +m[3]!) : u; }
  const zm = /\|z(\d)$/.exec(file), z = !!zm;
  if (zm) file = file.slice(0, -3);
  const e = arc.lookup(file);
  if (!e) return null;
  let u: Uint8Array;
  if (z) {
    let cache = unpacked.get(arc);
    if (!cache) unpacked.set(arc, cache = new Map());
    u = cache.get(file) ?? lzmaDecode(await arc.read(e), +zm![1]!);
    cache.set(file, u);
  } else u = mascotBytes(await arc.read(e)).data;
  return m ? u.subarray(+m[2]!, +m[2]! + +m[3]!) : u;
}

/** A file followed by its continuations `<path>1`, `<path>2`… (DogZ 3D packs), joined once per archive. */
export async function joinParts(arc: Archive, path: string): Promise<Uint8Array> {
  let cache = joined.get(arc);
  if (!cache) joined.set(arc, cache = new Map());
  const hit = cache.get(path);
  if (hit) return hit;
  const parts: Uint8Array[] = [];
  for (let k = 0; ; k++) { const e = arc.lookup(k ? `${path}${k}` : path); if (!e) break; parts.push(await arc.read(e)); }
  const out = new Uint8Array(parts.reduce((s, x) => s + x.length, 0));
  let o = 0;
  for (const x of parts) { out.set(x, o); o += x.length; }
  cache.set(path, out);
  return out;
}
const joined = new WeakMap<Archive, Map<string, Uint8Array>>();

/** LZMA-unpacked files of an archive (read once). */
const unpacked = new WeakMap<Archive, Map<string, Uint8Array>>();

/** A picture (PNG, GIF, JPEG, BMP) decoded by the browser; null elsewhere or when unreadable. */
const decodeAny = (u: Uint8Array) => decodePng(u);

/** PNG decoded in the browser (createImageBitmap); null elsewhere or when unreadable. */
async function decodePng(u8: Uint8Array): Promise<DecodedImage | null> {
  if (typeof createImageBitmap !== 'function') return null;
  try {
    const bitmap = await createImageBitmap(new Blob([u8.slice().buffer]), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    return { bitmap, width: bitmap.width, height: bitmap.height };
  } catch { return null; }
}

const SPECIAL = /sky|shadow|terrain|fx|spec|star|space|font|icon|logo|menu|interface|gui|hud|button|splash/i;
const words = (p: string) => base(p).toLowerCase().split(/[^a-z]+/).filter((w) => w.length >= 3);

/**
 * Atlas for an M3G model whose image is a placeholder: a .png named like the model, else one sharing a word with
 * it (skybox, terrain, shadow…), else the largest ordinary texture in the model's folder or a "textures" folder.
 */
export function pickAtlas(model: string, pngs: readonly string[], size: (p: string) => number): string | null {
  const same = sameStem(model, [...pngs]);
  if (same.length) return same[0]!;
  const near = pngs.filter((p) => dirOf(p) === dirOf(model) || /(^|\/)(textures?|tex)\//i.test(p));
  const mw = words(model);
  const shared = near.filter((p) => words(p).some((w) => mw.includes(w)));
  if (shared.length) return shared.sort((a, b) => size(b) - size(a))[0]!;
  const plain = near.filter((p) => !SPECIAL.test(base(p)));
  return plain.sort((a, b) => size(b) - size(a))[0] ?? null;
}

async function guessAtlas(arc: Archive, model: string, pngs: string[], cache: Map<string, DecodedImage | null>): Promise<{ name: string; image: DecodedImage } | null> {
  const p = pickAtlas(model, pngs, (x) => arc.lookup(x)?.size ?? 0);
  if (!p) return null;
  if (!cache.has(p)) { const e = arc.lookup(p); cache.set(p, e ? await decodePng(mascotBytes(await arc.read(e)).data) : null); }
  const image = cache.get(p);
  return image ? { name: p, image } : null;
}

/** Decoded PNG / JPEG of ExternalReference objects used as images. */
export async function externalImages(objects: ReadonlyArray<{ type: number; index: number } | undefined>, read: (uri: string) => Promise<Uint8Array | null>): Promise<Map<number, DecodedImage>> {
  const out = new Map<number, DecodedImage>();
  for (const o of objects) {
    const uri = (o as { uri?: string } | undefined)?.uri;
    if (!o || o.type !== T.ExternalReference || !uri || !/\.(png|jpe?g|gif|bmp)$/i.test(uri) || typeof createImageBitmap !== 'function') continue;
    const b = await read(uri);
    if (!b) continue;
    try {
      const bitmap = await createImageBitmap(new Blob([b.slice().buffer]), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
      out.set(o.index, { bitmap, width: bitmap.width, height: bitmap.height });
    } catch { /* unreadable image */ }
  }
  return out;
}

/** .jar opened directly, or found from a .jad (MIDlet-Jar-URL, otherwise the same name). */
export async function loadJarOrJad(main: VFile, ctx: LoadContext): Promise<Model> {
  const isJad = /\.jad$/i.test(main.name);
  let jad: Map<string, string> | undefined, jarBytes: ArrayBuffer, jarName = main.name;
  if (isJad) {
    jad = parseManifest(new TextDecoder('utf-8').decode(await main.arrayBuffer()));
    const url = (jad.get('MIDlet-Jar-URL') ?? '').split(/[\\/]/).pop() ?? '';
    const candidates = [url, main.name.replace(/\.jad$/i, '.jar')].filter(Boolean);
    let found: ArrayBuffer | null = null;
    for (const c of candidates) { found = await ctx.sibling(c); if (found) { jarName = c; break; } }
    if (!found) throw new Error(`${main.name}: рядом нет ${candidates.join(' или ')} — откройте .jad вместе с .jar`);
    jarBytes = found;
  } else jarBytes = await main.arrayBuffer();
  const blob = new Blob([jarBytes]) as Blob & { name: string };
  Object.defineProperty(blob, 'name', { value: jarName });
  const arc = await openZip(blob as never);
  return loadGame(arc, jarName.replace(/\.jar$/i, ''), jad, ctx.options?.view);
}

const fileOf = (ref: string) => ref.replace(/#\d+:\d+$/, '');
const base = (p: string) => fileOf(p).split('/').pop()!.replace(/\.[^.]*$/, '').toLowerCase();
const dirOf = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/') + 1) : '');
/** Files whose name starts with the model's stem (car.mbac → car.mtra, car_anim.mtra). */
function sameStem(model: string, list: string[]): string[] {
  // inside a container: the files of the same container
  if (fileOf(model) !== model) return list.filter((p) => fileOf(p) === fileOf(model));
  const b = base(model);
  return list.filter((p) => { const x = base(p); return x === b || (b.length >= 3 && x.startsWith(b)) || (x.length >= 3 && b.startsWith(x)); });
}

/**
 * Textures of a Mascot figure: the game binds them in code, so they are guessed — .bmp files named like the model,
 * otherwise, in the model's folder, as many textures as the figure has when the count matches, otherwise the only one.
 */
async function guessTextures(arc: Archive, model: string, bmps: string[], count: number, uv: [number, number]): Promise<Array<{ name: string; image: DecodedImage } | null>> {
  const read = async (p: string) => { try { const u = await readRef(arc, p); return u ? readMascotBmp(u) : null; } catch { return null; } };
  let picked = sameStem(model, bmps).sort();
  if (!picked.length) {
    const here = bmps.filter((p) => dirOf(p) === dirOf(model)).sort();
    picked = here.length === count || here.length === 1 ? here : bmps.length === 1 ? bmps : [];
  }
  if (!picked.length && count === 1 && uv[0] > 0) {
    // shared atlases (Fishlabs ships.bmp…): the largest texture the coordinates fit into
    let best: { p: string; area: number } | null = null;
    for (const p of bmps) {
      const im = await read(p);
      if (im && im.width >= uv[0] && im.height >= uv[1] && (!best || im.width * im.height > best.area)) best = { p, area: im.width * im.height };
    }
    if (best) picked = [best.p];
  }
  const out: Array<{ name: string; image: DecodedImage } | null> = [];
  for (let i = 0; i < count; i++) {
    const p = picked[i] ?? (count === 1 ? undefined : picked[0]);
    const im = p ? await read(p) : null;
    out.push(im ? { name: p!, image: im } : null);
  }
  return out;
}

/** Largest texture coordinate of a figure (texels). */
function uvExtent(f: ReturnType<typeof readMbac>): [number, number] {
  let u = 0, v = 0;
  for (const p of f.polys) for (let i = 0; i < p.uv.length; i += 2) { u = Math.max(u, p.uv[i]! + 1); v = Math.max(v, p.uv[i + 1]! + 1); }
  return [u, v];
}

/** A model reference as a label: `res/61 @4` for a piece of a container, without the unpacking marks. */
function refLabel(ref: string): string {
  return ref.replace(/\|(z\d|c|i)(?=#|$)/, '').replace(/#(\d+):\d+$/, ' @$1');
}
