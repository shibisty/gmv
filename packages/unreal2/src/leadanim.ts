// Splinter Cell: Conviction animations: data/AnimationsBundle/Pc/**/Animations.bundle with the names in the .bundleDebugInfo
// next to it (Blacklist: LZX-packed clips, no names — the bundle's folder and the name hash). Each clip ("AnD\x1a", 15 frames per second) rotates the bones of the shared biped skeleton by index (0–52 the body:
// root, hips, spine, arms, legs; the face bones are not in the body clips) as offsets from the bind pose.
import type { Archive, BlobFile, NodeChannel, NodeMotion } from '@gmvjs/core/types';
import { matToTRS } from '@gmvjs/core/math';
import type { SkeletonNode } from '@gmvjs/core/skeleton';

export interface LeadClipEntry {
  name: string; blob: BlobFile; off: number; size: number;
  /** Blacklist: the clip is LZX-compressed (XMemCompress frames) to `size` bytes and unpacks to `unpacked`. */
  unpacked?: number;
  /** Key for keeping one clip per animation (Blacklist: the name hash — clips repeat in many folders). */
  key?: string;
}

/** Whole Blacklist bundles read once (thousands of small reads cost more than the file), least recently used first. */
const bundleBytes = new Map<BlobFile, Promise<Uint8Array>>();
let bundleTotal = 0;
function bundleData(b: BlobFile): Promise<Uint8Array> {
  let p = bundleBytes.get(b);
  if (p) { bundleBytes.delete(b); bundleBytes.set(b, p); return p; }
  p = b.arrayBuffer().then((x) => new Uint8Array(x));
  bundleBytes.set(b, p); bundleTotal += b.size;
  for (const [k] of bundleBytes) { if (bundleTotal <= 192 << 20 || k === b) break; bundleBytes.delete(k); bundleTotal -= k.size; }
  return p;
}
const clipRaw = async (c: LeadClipEntry, len: number): Promise<Uint8Array> =>
  c.unpacked && c.blob.size <= 32 << 20 ? (await bundleData(c.blob)).subarray(c.off, c.off + Math.min(c.size, len)) : new Uint8Array(await c.blob.slice(c.off, c.off + Math.min(c.size, len)).arrayBuffer());

/** The clip's first `n` bytes (unpacked): a compressed clip needs only its first LZX frame for the head. */
export async function leadClipHead(c: LeadClipEntry, n = 0xa0): Promise<Uint8Array> {
  if (!c.unpacked) return new Uint8Array(await c.blob.slice(c.off, c.off + Math.min(c.size, n)).arrayBuffer());
  // the head is in the first LZX frame, in its first few hundred packed bytes (block head, Huffman tables, the start)
  const { lzxDecompress, xmemDecompress } = await import('@gmvjs/codecs');
  const m = Math.min(n, c.unpacked);
  // (a short read only for the head itself: past the read the bit reader gives zeros, so more bytes need the whole frame)
  for (const len of n <= 0x100 ? [0x800, 0x8000 + 0x400] : [0x8000 + 0x400]) {
    const raw = await clipRaw(c, len);
    try {
      if (raw[0] === 0xff && raw.length > 5) {
        const us = (raw[1]! << 8) | raw[2]!, cs = (raw[3]! << 8) | raw[4]!;
        return lzxDecompress(raw, 5, Math.min(raw.length, 5 + cs), us, 17, m).subarray(0, m);
      }
      return xmemDecompress(raw, 0, raw.length, Math.min(0x8000, c.unpacked), 17, m).subarray(0, m);
    } catch (e) { if (len > 0x800 || raw.length >= c.size) throw e; }
  }
  throw new Error('LZX: заголовок клипа не распакован');
}

/** The clip's bytes (unpacked). */
export async function leadClipData(c: LeadClipEntry): Promise<Uint8Array> {
  const raw = await clipRaw(c, c.size);
  if (!c.unpacked) return raw;
  const { xmemDecompress } = await import('@gmvjs/codecs');
  return xmemDecompress(raw, 0, raw.length, c.unpacked);
}

/**
 * Bundle directory: Auto/* start with u32 1, u32 2, u32 hash, u32 base (0x28), u32 data size, "bundle"; OnDemand/* have
 * no head (base 0). At base: u32 count, u32 0, then count × 32 bytes [u32 name hash, u32 offset from base, u32 size,
 * tag "mab" (a clip) / "MaB" (its streamed piece) / "CaB" (a camera clip) + zeros].
 * The debug info: u32 count, then 164-byte records [u32 hash, name (80), name (80)].
 */
export async function readLeadBundle(bundle: BlobFile, dbg: BlobFile | null, folder = ''): Promise<LeadClipEntry[]> {
  const h = new DataView(await bundle.slice(0, 0x30).arrayBuffer());
  if (h.byteLength < 0x30) throw new Error(`${bundle.name}: не бандл анимаций`);
  const headed = h.getUint32(0, true) === 1 && h.getUint32(4, true) === 2;
  // Blacklist: base 0x14 (Auto) or 0 (OnDemand); at base u32 count, u32 1, then 12-byte entries [hash, offset from base,
  // u32 unpacked size | 0x10000000]; each clip is LZX-compressed (XMemCompress frames), no names anywhere
  const bb = headed ? h.getUint32(12, true) : 0;
  if (bb + 8 <= 0x30 && h.getUint32(bb + 4, true) === 1) {
    const n = h.getUint32(bb, true);
    if (n > 200000 || bb + 8 + n * 12 > bundle.size) throw new Error(`${bundle.name}: неверный каталог`);
    const dir = new DataView(await bundle.slice(bb + 8, bb + 8 + n * 12).arrayBuffer());
    const items = [...Array(n)].map((_, i) => ({ hash: dir.getUint32(i * 12, true), off: dir.getUint32(i * 12 + 4, true), size: dir.getUint32(i * 12 + 8, true) }));
    const offs = items.map((x) => x.off).sort((a, b) => a - b);
    return items.map((x) => {
      const k = offs.indexOf(x.off), end = k + 1 < offs.length ? offs[k + 1]! : bundle.size - bb, hex = x.hash.toString(16).padStart(8, '0');
      const packed = (x.size & 0x10000000) !== 0;
      return { name: `${folder ? `${folder}/` : ''}${hex}`, key: hex, blob: bundle, off: bb + x.off, size: (packed ? end : x.off + (x.size & 0xffffff)) - x.off, unpacked: packed ? x.size & 0xffffff : undefined };
    });
  }
  const base = headed ? h.getUint32(12, true) : 0, n = headed ? (base + 4 <= 0x30 ? h.getUint32(base, true) : 0) : h.getUint32(0, true);
  if (!headed && (h.getUint32(4, true) !== 0 || 8 + n * 32 > bundle.size)) throw new Error(`${bundle.name}: не бандл анимаций`);
  if (base > 256 || n > 200000) throw new Error(`${bundle.name}: неверный каталог`);
  const dir = new DataView(await bundle.slice(base + 8, base + 8 + n * 32).arrayBuffer());
  const names = new Map<number, string>();
  if (dbg) {
    const d = new Uint8Array(await dbg.arrayBuffer()), dv = new DataView(d.buffer), c = d.length >= 4 ? dv.getUint32(0, true) : 0;
    for (let i = 0, p = 4; i < c && p + 164 <= d.length; i++, p += 164) {
      let e = p + 4;
      while (e < p + 84 && d[e]) e++;
      names.set(dv.getUint32(p, true), String.fromCharCode(...d.subarray(p + 4, e)));
    }
  }
  const out: LeadClipEntry[] = [];
  for (let i = 0; i < n && (i + 1) * 32 <= dir.byteLength; i++) {
    const o = i * 32;
    if (dir.getUint8(o + 12) !== 0x6d) continue; // "mab": whole clips; "MaB" pieces repeat their frames
    const hash = dir.getUint32(o, true), name = (names.get(hash) ?? `anim_${hash.toString(16).padStart(8, '0')}.mab`).replace(/\.mab$/i, '');
    out.push({ name, blob: bundle, off: base + dir.getUint32(o + 4, true), size: dir.getUint32(o + 8, true) });
  }
  return out;
}

export interface LeadClip {
  frames: number;
  fps: number;
  duration: number;
  /** Bones with a rotation every frame and the packed rotations frame by frame (frames × bones). */
  rotBones: number[];
  rot: Uint32Array;
  /** Bones with a position every frame (local, centimetres: x, y, z per frame and bone) — debris, CameraNode. */
  posBones: number[];
  bonePos: Float32Array;
  /** Bones with key rotations (the fingers), the key times (seconds) and the rotations key by key. */
  keyBones: number[];
  keyTimes: number[];
  keyRot: Uint32Array;
  /** Root position (x, y, z per frame; centimetres) and heading (i16, ±32768 = ±180°) when present. */
  pos: Float32Array | null;
  yaw: Int16Array | null;
}

/** Bytes the head grows by after the masks: Blacklist clips (version ≥ 0x108) have five 224-bit masks, Conviction four. */
const clipShift = (dv: DataView): number => (dv.getUint32(4, true) >= 0x108 ? 0x1c : 0);
/**
 * The clip's bone masks: rotated every frame, by keys, with positions. Conviction: masks 0x14, 0x30, 0x4c. Blacklist: the
 * first mask holds every animated bone, the fourth (0x68) the key-rotated ones (fingers); the per-frame ones are the rest.
 */
function clipMasks(u8: Uint8Array): { rot: number[]; key: number[]; pos: number[] } {
  if (clipShift(new DataView(u8.buffer, u8.byteOffset, u8.byteLength)) === 0) return { rot: bitsOf(u8, 0x14), key: bitsOf(u8, 0x30), pos: bitsOf(u8, 0x4c) };
  const key = bitsOf(u8, 0x68), ks = new Set(key);
  return { rot: bitsOf(u8, 0x14).filter((b) => !ks.has(b)), key, pos: bitsOf(u8, 0x4c) };
}
const bitsOf = (u8: Uint8Array, at: number): number[] => {
  const out: number[] = [];
  for (let i = 0; i < 224; i++) if ((u8[at + (i >> 3)]! >> (i & 7)) & 1) out.push(i);
  return out;
};

/**
 * A clip: "AnD\x1a", u32 0x107 (Blacklist 0x108: one more mask, see clipShift), u32 name hash, u32 hash, u16 0xffff, u16 flags; bone masks of 224 bits at 0x14 (rotation every
 * frame), 0x30 (key rotations), 0x4c, 0x68; f32 duration at 0xa0 and at 0xa4 eight u32 offsets (in 4-byte words) of the
 * blocks: [1] the root's tracks (objects: their path), [2] the character's path (heading and position), [5] the rotations
 * every frame, [6] the key rotations. A block: u32 size, u8 type, u8 0, u8 channel, u8 flags, u16 count, u16 frames or fps.
 * Types: 3 f32 per frame (channels 3, 4, 5 = x, y, z), 4 i16 per frame (channel 1 = heading), 8 packed rotations
 * (u32 fps, then frames × bones), 10 key rotations (u32 stride, count × f32 times, count × bones).
 */
export function parseLeadClip(u8: Uint8Array): LeadClip {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (u8.length < 0xc4 || dv.getUint32(0, true) !== 0x1a446e41) throw new Error('не клип анимации Conviction (AnD)');
  // Blacklist (version 0x108): a fifth mask at 0x84, so the rest of the head is 0x1c bytes further
  const sh = clipShift(dv);
  if (u8.length < 0xc4 + sh) throw new Error('клип анимации короче заголовка');
  const duration = dv.getFloat32(0xa0 + sh, true), T = (k: number) => dv.getUint32(0xa4 + sh + k * 4, true) * 4;
  const masks = clipMasks(u8), m1 = masks.rot, m2 = masks.key;
  // rotations every frame; a few clips have none (only the path): their frame count comes from the path's tracks
  const at = T(5), hasRot = at > 0 && at + 16 <= u8.length && u8[at + 4] === 8;
  // Blacklist: a few clips (~1.5 %) keep their rotations in another packing (block type 11: 8 bytes per bone, then the frames)
  if (at > 0 && at + 16 <= u8.length && u8[at + 4] === 11) throw new Error('повороты клипа упакованы иначе (блок типа 11) — пока не читаются');
  const g = T(2) || T(1);
  const nc = hasRot ? dv.getUint16(at + 8, true) : 0, fps = (hasRot ? dv.getUint32(at + 12, true) : 15) || 15;
  const frames = hasRot ? dv.getUint16(at + 10, true) : g && g + 12 <= u8.length ? dv.getUint16(g + 8, true) : 0;
  if (!frames) throw new Error('в клипе нет ни поворотов, ни пути');
  // a frame: the bones of the first mask in order, each a packed rotation, followed by x, y, z (f32) when the bone is in
  // the third mask (debris of breaking walls; the body's CameraNode)
  const m3 = new Set(masks.pos), stride = nc >> 2;
  let rotBones = m1, posBones = m1.filter((b) => m3.has(b));
  if (m1.length + posBones.length * 3 !== stride) { rotBones = m1.slice(0, Math.min(stride, m1.length)); posBones = []; }
  const nb = rotBones.length, np = posBones.length;
  if (at + 16 + stride * frames * 4 > u8.length) throw new Error('блок поворотов за пределами клипа');
  const rot = new Uint32Array(frames * nb), bonePos = new Float32Array(frames * np * 3);
  for (let f = 0; f < frames && hasRot; f++) {
    let q = at + 16 + f * stride * 4, k = 0;
    rotBones.forEach((b, i) => {
      rot[f * nb + i] = dv.getUint32(q, true); q += 4;
      if (np && m3.has(b)) { for (let c = 0; c < 3; c++) bonePos[(f * np + k) * 3 + c] = dv.getFloat32(q + c * 4, true); q += 12; k++; }
    });
  }
  let keyBones: number[] = [], keyTimes: number[] = [], keyRot = new Uint32Array(0);
  const kt = T(6);
  if (kt && kt + 16 <= u8.length && u8[kt + 4] === 10) {
    const nk = dv.getUint16(kt + 8, true), stride = dv.getUint32(kt + 12, true), kb = stride >> 2;
    const end = kt + 16 + nk * 4 + nk * stride;
    if (end <= u8.length && kb <= m2.length) {
      keyBones = m2.slice(0, kb);
      for (let i = 0; i < nk; i++) keyTimes.push(dv.getFloat32(kt + 16 + i * 4, true));
      keyRot = new Uint32Array(u8.slice(kt + 16 + nk * 4, end).buffer);
    }
  }
  // positions: the character's path, else the root's tracks (objects)
  let pos: Float32Array | null = null, yaw: Int16Array | null = null;
  if (g) {
    const xyz: Array<Float32Array | null> = [null, null, null];
    for (let p = g; p + 12 <= u8.length;) {
      const size = dv.getUint32(p, true), type = u8[p + 4]!, ch = u8[p + 6]!, n = dv.getUint16(p + 8, true);
      // Blacklist: the tracks follow a 12-byte group head (type 0)
      if (type === 0 && size === 12 && p === g) { p += size; continue; }
      if (size < 12 || p + size > u8.length || (type !== 3 && type !== 4)) break;
      if (type === 3 && ch >= 3 && ch <= 5 && 12 + n * 4 <= size) {
        const v = new Float32Array(frames);
        for (let f = 0; f < frames; f++) v[f] = dv.getFloat32(p + 12 + Math.min(f, n - 1) * 4, true);
        xyz[ch - 3] = v;
      }
      if (type === 4 && ch === 1 && n && 12 + n * 2 <= size) {
        yaw = new Int16Array(frames);
        for (let f = 0; f < frames; f++) yaw[f] = dv.getInt16(p + 12 + Math.min(f, n - 1) * 2, true);
      }
      p += size;
    }
    if (xyz.some(Boolean)) {
      pos = new Float32Array(frames * 3);
      for (let f = 0; f < frames; f++) for (let k = 0; k < 3; k++) pos[f * 3 + k] = xyz[k]?.[f] ?? 0;
    }
  }
  return { frames, fps, duration: duration > 0 ? duration : Math.max(1, frames - 1) / fps, rotBones, rot, posBones, bonePos, keyBones, keyTimes, keyRot, pos, yaw };
}

const QS = Math.SQRT1_2 / 511.5;
/**
 * A packed rotation: the top 2 bits are the number of the dropped (largest, positive) component, the 30 bits below are the
 * other three from the low bits up, 10 bits each over ±1/√2; the four in the order w, x, y, z. Returns [w, x, y, z].
 */
export function leadQuat(word: number): number[] {
  const i = word >>> 30, c = [((word & 1023) - 511.5) * QS, (((word >>> 10) & 1023) - 511.5) * QS, (((word >>> 20) & 1023) - 511.5) * QS];
  c.splice(i, 0, Math.sqrt(Math.max(0, 1 - c[0]! * c[0]! - c[1]! * c[1]! - c[2]! * c[2]!)));
  return c;
}

const qmul = (a: ArrayLike<number>, b: ArrayLike<number>): number[] => [
  a[0]! * b[0]! - a[1]! * b[1]! - a[2]! * b[2]! - a[3]! * b[3]!,
  a[0]! * b[1]! + a[1]! * b[0]! + a[2]! * b[3]! - a[3]! * b[2]!,
  a[0]! * b[2]! - a[1]! * b[3]! + a[2]! * b[0]! + a[3]! * b[1]!,
  a[0]! * b[3]! + a[1]! * b[2]! - a[2]! * b[1]! + a[3]! * b[0]!,
];
/** Game space (Z up) into ours (mirrored Y): the rotation conjugated by the mirror. */
const mirror = (q: number[]): number[] => [q[0]!, -q[1]!, q[2]!, -q[3]!];

/**
 * The clip on a skeleton (nodes in our space, centimetres × scale): local rotation = bind · clip rotation (all in the game's
 * space, conjugated by the mirror into ours). The root's position and rotation are given in the frame of the character's
 * path, turned by the heading; they are put into one frame (the heading relative to the first frame) and the path starts at
 * the origin across the floor, the height as is.
 */
export function leadMotion(name: string, c: LeadClip, nodes: readonly SkeletonNode[], scale: number, relZ = false): NodeMotion {
  const bind = nodes.map((n) => matToTRS(n.local).q);
  const chan = new Map<number, NodeChannel>();
  const nb = c.rotBones.length, kb = c.keyBones.length;
  c.rotBones.forEach((b, k) => {
    if (b >= nodes.length) return;
    const rot: Array<[number, number[]]> = [];
    for (let f = 0; f < c.frames; f++) rot.push([f, qmul(bind[b]!, mirror(leadQuat(c.rot[f * nb + k]!)))]);
    chan.set(b, { pos: null, rot, scl: null });
  });
  const np = c.posBones.length;
  c.posBones.forEach((b, k) => {
    const ch = chan.get(b);
    if (!ch || b === 0) return;
    const pos: Array<[number, number[]]> = [];
    for (let f = 0; f < c.frames; f++) { const o = (f * np + k) * 3; pos.push([f, [c.bonePos[o]! * scale, -c.bonePos[o + 1]! * scale, c.bonePos[o + 2]! * scale]]); }
    ch.pos = pos;
  });
  c.keyBones.forEach((b, k) => {
    if (b >= nodes.length || chan.has(b)) return;
    const rot: Array<[number, number[]]> = c.keyTimes.map((t, i) => [t * c.fps, qmul(bind[b]!, mirror(leadQuat(c.keyRot[i * kb + k]!)))]);
    chan.set(b, { pos: null, rot, scl: null });
  });
  if (nodes.length && (c.pos || c.yaw)) {
    const r = chan.get(0) ?? { pos: null, rot: [[0, bind[0]!]], scl: null };
    const ang = (f: number) => (c.yaw ? ((c.yaw[Math.min(c.frames - 1, Math.max(0, f))]! - c.yaw[0]!) / 32768) * Math.PI : 0);
    if (c.pos) {
      const p = c.pos, pos: Array<[number, number[]]> = [];
      // props: the path is a place in the scene — also the height is taken from the first frame, over the bind pose's
      let x0 = 0, y0 = 0;
      const z0 = relZ ? p[2]! - (nodes[0]!.local[14]! / scale) : 0;
      for (let f = 0; f < c.frames; f++) {
        const a = ang(f), x = Math.cos(a) * p[f * 3]! - Math.sin(a) * p[f * 3 + 1]!, y = Math.sin(a) * p[f * 3]! + Math.cos(a) * p[f * 3 + 1]!;
        if (!f) { x0 = x; y0 = y; }
        pos.push([f, [(x - x0) * scale, -(y - y0) * scale, (p[f * 3 + 2]! - z0) * scale]]);
      }
      r.pos = pos;
    }
    // the heading turns about Z; mirrored, the angle changes sign
    if (c.yaw && r.rot) r.rot = r.rot.map(([t, q]) => { const a = -ang(Math.round(t)); return [t, qmul([Math.cos(a / 2), 0, 0, Math.sin(a / 2)], q)]; });
    chan.set(0, r);
  }
  return { kind: 'node', name, tps: c.fps, chan, duration: c.duration, frames: c.frames };
}

/**
 * Body clips for a skeleton: Sam's meshes (sam*) take sam_* and the level scenes with Sam in the name; the others the NPC
 * clips (all but sam_*); objects and cameras are left out. Blacklist clips go by their bundle folder.
 */
export function leadClipFor(mesh: string, clip: string): boolean {
  // Blacklist: clips have no names, only the bundle's folder ("SamStand/1a2b3c4d"): Sam's folders for Sam, the NPC ones for the rest
  const slash = clip.indexOf('/');
  if (slash > 0) {
    const f = clip.slice(0, slash).toLowerCase();
    return /^sam/i.test(mesh) ? f.startsWith('sam') : /^(npc|civ|common|multi|movebody|coop|adv|default|ondemand)/.test(f);
  }
  const c = clip.toLowerCase(), pre = c.split('_')[0]!;
  if (/^(cam|menu|obj|mae|stickycam|map|window|fpp)$/.test(pre)) return false;
  return /^sam/i.test(mesh) ? pre === 'sam' || (/^[mc]\d\d$/.test(pre) && c.includes('sam')) : pre !== 'sam';
}

/** Body clips by their names (Sam, NPCs, civilians): not read for the props' skeletons. */
const BODY = /^(sam|npc|male|fem|merc|elite|armerc|thug|coste|civ|cop|cam|menu|mae|stickycam|fpp|multi|h2h|interrogation|fight|trap)_/i;
const lastBones = new Map<string, Promise<number>>();
/** The highest bone a clip animates (its masks), from its head; −1 for a body clip (bones 0, 1, 2… of the biped). */
function lastBone(c: LeadClipEntry): Promise<number> {
  const key = `${c.blob.name}|${c.blob.size}|${c.off}`;
  let p = lastBones.get(key);
  if (!p) {
    p = leadClipHead(c).then((u) => {
      if (u.length < 0x84 || u[0] !== 0x41 || u[1] !== 0x6e || u[2] !== 0x44) return -1;
      const m1 = clipMasks(u).rot;
      // the body: bones 0–10, 26–29 (right arm), 45–52 (legs) [+ 53]
      if ((m1.length === 23 || m1.length === 24) && m1.includes(26) && m1.includes(45) && m1.includes(52)) return -1;
      return Math.max(-1, ...m1, ...bitsOf(u, 0x30), ...bitsOf(u, 0x4c), ...bitsOf(u, 0x68), ...(u.length >= 0xa0 && clipShift(new DataView(u.buffer, u.byteOffset)) ? bitsOf(u, 0x84) : []));
    }).catch(() => -1);
    lastBones.set(key, p);
  }
  return p;
}

const bodyClips = new WeakMap<BlobFile, Map<number, Promise<'body' | 'body11' | 'other'>>>();
/**
 * Blacklist: is this a clip of the biped body? Its bundles mix body clips with props' 1-bone clips and no names tell
 * them apart: a body clip animates at least 10 bones, all within the biped's 0–53, the hips among them. 'body11': a body
 * clip whose rotations use the other packing (block type 11, ~20 % of the clips), not read yet.
 */
export function leadBodyClip(c: LeadClipEntry): Promise<'body' | 'body11' | 'other'> {
  let per = bodyClips.get(c.blob);
  if (!per) bodyClips.set(c.blob, (per = new Map()));
  let p = per.get(c.off);
  if (!p) {
    p = leadClipHead(c, 0xe0).then(async (u) => {
      if (u.length < 0xe0 || u[0] !== 0x41 || u[1] !== 0x6e || u[2] !== 0x44) return 'other' as const;
      const all = [...bitsOf(u, 0x14), ...bitsOf(u, 0x30), ...bitsOf(u, 0x4c), ...bitsOf(u, 0x68), ...bitsOf(u, 0x84)];
      if (!(all.length >= 10 && all.includes(1) && Math.max(...all) <= 53)) return 'other' as const;
      // the rotation block's type (its head lies further in the clip)
      const dv = new DataView(u.buffer, u.byteOffset, u.byteLength), at = dv.getUint32(0xc0 + 5 * 4, true) * 4;
      if (!at) return 'body' as const;
      const h = at + 8 <= 0x8000 ? await leadClipHead(c, at + 8) : await leadClipData(c);
      return h[at + 4] === 11 ? 'body11' as const : 'body' as const;
    }).catch(() => 'other' as const);
    per.set(c.off, p);
  }
  return p;
}

/** Words of the clip names by the family of a prop's skeleton (the root bone's prefix). */
const FAMILY: Array<[RegExp, string[]]> = [
  [/^car_/i, ['car', 'hummer', 'humvee', 'suv', 'truck', 'escalade', 'vodnik', 'bucher', 'police', 'cady']],
  [/^helico_/i, ['heli', 'chopper', 'uh60', 'bell']],
  [/^turret_/i, ['turret', 'camera']],
];
/** Words of mesh names that say nothing about the object. */
const GENERIC = /^(spec|main|all|body|door|wall|walls|explosion|ceiling|celling|floor|basic|remote|abanr|fbcos|redst|musem|museum|markt|airfi|lincm|wasmo|white|stgar|thire|rbaku|modzo|banya)$/;

/**
 * Clips of a prop's skeleton (vehicles, turrets, breaking walls, the surveillance camera): scene and object clips that
 * fit the skeleton and name the object — by its family (cars, helicopters, turrets: the root bone's prefix or a family word
 * in the mesh's name) or a word of the mesh's name (forklift, sandbintower, breachwall).
 */
export async function leadPropClips(clips: readonly LeadClipEntry[], mesh: string, bones: number, root = ''): Promise<LeadClipEntry[]> {
  const m = mesh.toLowerCase(), words = m.split(/[^a-z]+/).filter((w) => w.length >= 4 && !GENERIC.test(w));
  const family = FAMILY.find(([re, list]) => re.test(root) || list.some((w) => w.length >= 5 && m.includes(w)))?.[1] ?? [];
  // a family word as a word of the clip's name (policecar2cops_car, heli_arrival — not weaponcart)
  const famHit = (n: string) => n.split('_').some((t) => family.some((w) => t === w || t.endsWith(w) || new RegExp(`^${w}\\d`).test(t)));
  const wordHit = (n: string) => words.some((w) => w.length >= 6 && n.includes(w));
  const cand = clips.filter((c) => !BODY.test(c.name) && (famHit(c.name.toLowerCase()) || wordHit(c.name.toLowerCase())));
  const out: LeadClipEntry[] = [];
  for (let i = 0; i < cand.length; i += 256) {
    const part = cand.slice(i, i + 256), last = await Promise.all(part.map(lastBone));
    part.forEach((c, k) => {
      const b = last[k]!, n = c.name.toLowerCase();
      if (b < 0 || b >= bones) return;
      // the family: a clip of the whole skeleton (cars: up to bone 22, hummer doors 16); the mesh's own word: any that fits
      if (wordHit(n) || (famHit(n) && b * 2 >= bones - 1)) out.push(c);
    });
  }
  return out;
}

const bundles = new WeakMap<BlobFile, Promise<LeadClipEntry[]>>();
/** All clips of the bundles in the opened folders (data/AnimationsBundle/Pc/**), one per name. */
export async function leadClips(archives: readonly Archive[]): Promise<LeadClipEntry[]> {
  const seen = new Map<string, LeadClipEntry>();
  for (const a of archives) {
    if (!a.blobOf) continue;
    for (const e of a.entries) {
      // camera clips (Camera/CamAnims.bundle) are not body or prop clips
      if (!/animationsbundle\/pc\/.*\.bundle$/i.test(e.path) || /\/camera\/[^/]+$/i.test(e.path)) continue;
      const blob = a.blobOf(e);
      if (!blob) continue;
      let p = bundles.get(blob);
      if (!p) {
        const de = a.lookup(e.path + 'debuginfo') ?? a.entries.find((x) => x.path === `${e.path}debuginfo`) ?? null;
        p = readLeadBundle(blob, de ? a.blobOf(de) : null, e.path.split('/').slice(-2, -1)[0] ?? '');
        bundles.set(blob, p);
      }
      // one per name; Blacklist names are "folder/hash" and the same clip may sit in several folders: callers pick by
      // folder first and then keep one per key (leadUniqueClips)
      for (const c of await p.catch(() => [])) if (!seen.has(c.name)) seen.set(c.name, c);
    }
  }
  return [...seen.values()].sort((x, y) => x.name.localeCompare(y.name));
}

/** One clip per animation (Blacklist clips repeat in several folders under the same hash). */
export function leadUniqueClips(clips: readonly LeadClipEntry[]): LeadClipEntry[] {
  const seen = new Set<string>();
  return clips.filter((c) => { const k = c.key ?? c.name; if (seen.has(k)) return false; seen.add(k); return true; });
}
