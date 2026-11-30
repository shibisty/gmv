// Unreal II: The Awakening — Legend "Golem" meshes (.gem, signature LGEM): characters, creatures, weapons.
// The file is a generic object store: a string table, objects (name, class, data block, properties) and typed
// properties (int, float, string, object reference). A GemModel refers to GemVertices, GemTriangles, GemBonePoints
// (positions and bone weights), GemTexUVFrames and GemMaterials; skins are .dds/.tga files next to the .gem.
import { boundsOf, computeNormals, makeIndices, skinnedBounds, sumTris } from '@gmvjs/core/geometry';
import { mulCol, quatMat, rigidInv } from '@gmvjs/core/math';
import { NodeSkeleton, type SkeletonNode } from '@gmvjs/core/skeleton';
import { MotionOnlyError, type Archive, type Mesh, type Model, type NodeChannel, type NodeMotion, type VFile } from '@gmvjs/core/types';

export const GEM_MAGIC = 0x4d45474c; // "LGEM"

export type GemValue = number | string;
export interface GemObject { index: number; name: string; cls: string; data: DataView; props: Map<string, GemValue[]> }
/** externals: objects of other .gem files referenced by name (table B: name, class); a reference −2 − k means externals[k]. */
export interface GemFile { strings: string[]; objects: GemObject[]; externals: Array<{ name: string; cls: string }> }

const T_INT = 1, T_FLOAT = 2, T_STRING = 3, T_OBJECT = 4;

export function parseGem(buf: ArrayBuffer | Uint8Array): GemFile {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (u8.length < 0x40 || dv.getUint32(0, true) !== GEM_MAGIC) throw new Error('Не файл Golem (.gem): нет сигнатуры LGEM');
  const h = (i: number) => dv.getUint32(4 + i * 4, true);
  const [strBytes, strCount, strOff, objCount, objOff, , , , , propCount, propOff] = [h(2), h(3), h(4), h(5), h(6), h(7), h(8), h(9), h(10), h(11), h(12)];
  const need = (o: number, n: number) => { if (o + n > u8.length) throw new Error('Golem: таблица за концом файла'); };
  need(strOff, strBytes); need(objOff, objCount * 64); need(propOff, propCount * 16);
  const strings: string[] = [];
  for (let p = strOff, end = strOff + strBytes; p < end && strings.length < strCount;) {
    let q = p;
    while (q < end && u8[q]) q++;
    strings.push(String.fromCharCode(...u8.subarray(p, q)));
    p = q + 1;
  }
  const str = (i: number) => strings[i] ?? '';
  const objects: GemObject[] = [];
  for (let i = 0; i < objCount; i++) {
    const o = objOff + i * 64, w = (k: number) => dv.getUint32(o + k * 4, true);
    const size = w(4), off = w(5), np = w(8), p0 = w(9);
    if (size) need(off, size);
    const props = new Map<string, GemValue[]>();
    for (let k = 0; k < np && p0 + k < propCount; k++) {
      const d = propOff + (p0 + k) * 16, raw = dv.getUint32(d + 4, true), t = dv.getUint32(d + 8, true), type = t & 0xffff, el = t >>> 16;
      const v: GemValue = type === T_FLOAT ? dv.getFloat32(d + 4, true) : type === T_STRING ? str(raw) : type === T_OBJECT ? (raw | 0) - 1 : raw | 0;
      const name = str(dv.getUint32(d, true)), list = props.get(name) ?? [];
      list[el] = v;
      props.set(name, list);
    }
    objects.push({ index: i, name: str(w(0)), cls: str(w(1)), data: new DataView(u8.buffer, u8.byteOffset + off, size), props });
  }
  const externals: GemFile['externals'] = [], bCount = h(7), bOff = h(8);
  for (let i = 0; i < bCount && bOff + i * 16 + 8 <= u8.length; i++) externals.push({ name: str(dv.getUint32(bOff + i * 16, true)), cls: str(dv.getUint32(bOff + i * 16 + 4, true)) });
  return { strings, objects, externals };
}

const num = (o: GemObject | undefined, k: string) => { const v = o?.props.get(k)?.[0]; return typeof v === 'number' ? v : 0; };
const ref = (g: GemFile, o: GemObject | undefined, k: string) => { const v = o?.props.get(k)?.[0]; return typeof v === 'number' && v >= 0 ? g.objects[v] : undefined; };

export interface GemBone { name: string; parent: number; t: number[]; q: number[]; s: number[] }

/** GemBoneHierarchy: 88 bytes per bone — name, parent, translation, rotation (x, y, z, w), scale, then unused floats. */
export function gemBones(g: GemFile, h: GemObject): GemBone[] {
  const n = num(h, 'BoneCount'), d = h.data, out: GemBone[] = [];
  for (let i = 0; i < n && (i + 1) * 88 <= d.byteLength; i++) {
    const o = i * 88, f = (k: number) => d.getFloat32(o + 8 + k * 4, true);
    out.push({ name: g.strings[d.getUint32(o, true)] ?? `bone ${i}`, parent: d.getInt32(o + 4, true), t: [f(0), f(1), f(2)], q: [f(3), f(4), f(5), f(6)], s: [f(7), f(8), f(9)] });
  }
  return out;
}

export interface GemMesh {
  name: string;
  /** Positions of the points (model space). */
  points: Float32Array;
  /** Per vertex: point index and UV. */
  vPoint: Uint16Array;
  uv: Float32Array;
  /** Triangles by material: vertex indices. */
  byMat: Map<number, number[]>;
  /** Texture name of each material. */
  textures: string[];
  /** Material names in the model (skin00, skin02.twosided). */
  matNames: string[];
  /** Bone weights per point: [bone, weight] lists; bones are the hierarchy's. */
  weights: Array<Array<[number, number]>>;
  hierarchy?: GemObject;
}

/** Geometry of one GemModel. */
export function gemMesh(g: GemFile, model: GemObject): GemMesh {
  const V = ref(g, model, 'Vertices'), T = ref(g, model, 'Triangles'), BP = ref(g, model, 'BonePoints'), UV = ref(g, model, 'TexUVFrames'), M = ref(g, model, 'Materials');
  if (!V || !T || !BP) throw new Error(`${model.name}: нет вершин, граней или точек`);
  // points: bone name list, then x, y, z, weight count, first weight; then weights (bone, weight)
  const nb = num(BP, 'BoneCount'), np = num(BP, 'PointCount'), nw = num(BP, 'WeightCount'), bd = BP.data;
  const p0 = nb * 4, w0 = p0 + np * 16;
  if (w0 + nw * 8 > bd.byteLength) throw new Error(`${model.name}: точки не помещаются в блок`);
  const points = new Float32Array(np * 3), weights: GemMesh['weights'] = [];
  const bpBone = Array.from({ length: nb }, (_, i) => bd.getUint32(i * 4, true));
  const hierarchy = ref(g, BP, 'BoneHierarchy');
  const hierName = new Map<number, number>();
  if (hierarchy) for (let i = 0, n = num(hierarchy, 'BoneCount'); i < n && (i + 1) * 88 <= hierarchy.data.byteLength; i++) hierName.set(hierarchy.data.getUint32(i * 88, true), i);
  for (let i = 0; i < np; i++) {
    const o = p0 + i * 16;
    points.set([bd.getFloat32(o, true), bd.getFloat32(o + 4, true), bd.getFloat32(o + 8, true)], i * 3);
    const c = bd.getUint16(o + 12, true), s = bd.getUint16(o + 14, true), l: Array<[number, number]> = [];
    for (let k = 0; k < c && s + k < nw; k++) {
      const wo = w0 + (s + k) * 8, b = bd.getUint32(wo, true);
      l.push([hierName.get(bpBone[b] ?? -1) ?? b, bd.getFloat32(wo + 4, true)]);
    }
    weights.push(l);
  }
  // vertices: point, normal, UV, color (8 bytes)
  const nv = num(V, 'VertexCount'), vd = V.data, vPoint = new Uint16Array(nv), uvIdx = new Uint16Array(nv);
  if (nv * 8 > vd.byteLength) throw new Error(`${model.name}: вершины не помещаются в блок`);
  for (let i = 0; i < nv; i++) { vPoint[i] = Math.min(vd.getUint16(i * 8, true), np - 1); uvIdx[i] = vd.getUint16(i * 8 + 4, true); }
  const nuv = num(UV, 'TexUVCount'), ud = UV?.data, uv = new Float32Array(nv * 2);
  if (ud) for (let i = 0; i < nv; i++) { const k = uvIdx[i]!; if (k < nuv && (k + 1) * 8 <= ud.byteLength) { uv[i * 2] = ud.getFloat32(k * 8, true); uv[i * 2 + 1] = ud.getFloat32(k * 8 + 4, true); } }
  // triangles: an 80-byte header (counts), then material, 3 vertices (u16)
  const td = T.data, nt = td.getUint32(0, true), byMat = new Map<number, number[]>();
  if (80 + nt * 8 > td.byteLength) throw new Error(`${model.name}: грани не помещаются в блок`);
  for (let i = 0; i < nt; i++) {
    const o = 80 + i * 8, m = td.getUint16(o, true), a = td.getUint16(o + 2, true), b = td.getUint16(o + 4, true), c = td.getUint16(o + 6, true);
    if (a >= nv || b >= nv || c >= nv) continue;
    let l = byMat.get(m);
    if (!l) byMat.set(m, (l = []));
    l.push(a, b, c);
  }
  // materials: 32-byte header per material, then 10 records of 32 bytes each; the third holds the texture name
  const nm = num(M, 'MaterialCount'), md = M?.data, textures: string[] = [];
  for (let i = 0; i < nm; i++) {
    const o = (nm + i * 10 + 2) * 32 + 4;
    textures.push(md && o + 4 <= md.byteLength ? g.strings[md.getUint32(o, true)] ?? '' : '');
  }
  const matNames = (model.props.get('MaterialName') ?? []).map((x) => String(x ?? ''));
  return { name: model.name, points, vPoint, uv, byMat, textures, matNames, weights, hierarchy };
}

/** GemModel objects with geometry, the richest first. */
export function gemModels(g: GemFile): GemObject[] {
  const tri = (m: GemObject) => { const t = ref(g, m, 'Triangles'); return t && t.data.byteLength >= 4 ? t.data.getUint32(0, true) : 0; };
  return g.objects.filter((o) => o.cls === 'GemModel' && tri(o) > 1).sort((a, b) => tri(b) - tri(a));
}

/** Packed rotation (5 bytes): axis in the low 24 bits (3 sign bits, x 10 bits, y 11 bits, z derived), angle in the high 16 bits (π/32768). Returns [w, x, y, z]. */
export function gemQuat(lo: number, hi: number): number[] {
  const v = lo & 0xffffff, sign = v >>> 21;
  let x = (v >>> 11) & 0x3ff, y = v & 0x7ff;
  if (x + y >= 2047) { x = 2047 - x; y = 2047 - y; }
  const a = [sign & 4 ? -x : x, sign & 2 ? -y : y, sign & 1 ? -(2046 - x - y) : 2046 - x - y];
  const n = Math.hypot(a[0]!, a[1]!, a[2]!) || 1, ang = (((lo >>> 24) | (hi << 8)) & 0xffff) * Math.PI / 32768, sn = Math.sin(ang / 2) / n;
  return [Math.cos(ang / 2), a[0]! * sn, a[1]! * sn, a[2]! * sn];
}

/** [w, x, y, z] product. */
const qmul = (q: number[], r: number[]) => [
  q[0]! * r[0]! - q[1]! * r[1]! - q[2]! * r[2]! - q[3]! * r[3]!,
  q[0]! * r[1]! + q[1]! * r[0]! + q[2]! * r[3]! - q[3]! * r[2]!,
  q[0]! * r[2]! - q[1]! * r[3]! + q[2]! * r[0]! + q[3]! * r[1]!,
  q[0]! * r[3]! + q[1]! * r[2]! - q[2]! * r[1]! + q[3]! * r[0]!,
];

/** v rotated by the quaternion [w, x, y, z]. */
function rotate(q: number[], v: number[]): number[] {
  const [w, x, y, z] = q as [number, number, number, number];
  const tx = 2 * (y * v[2]! - z * v[1]!), ty = 2 * (z * v[0]! - x * v[2]!), tz = 2 * (x * v[1]! - y * v[0]!);
  return [v[0]! + w * tx + y * tz - z * ty, v[1]! + w * ty + z * tx - x * tz, v[2]! + w * tz + x * ty - y * tx];
}

/** Bind rotation of a hierarchy bone as [w, x, y, z]. */
const bindQ = (b: GemBone) => [b.q[3]!, b.q[0]!, b.q[1]!, b.q[2]!];

/**
 * GemBoneFrames: bone names (string indices), per-frame bit masks of the bones keyed for translation, rotation and scale,
 * per-frame records (counts and first key of each kind, 16 bytes), translation keys (3 floats) and rotation keys (5 bytes).
 * Keys are offsets from the bind pose in the bone's own bind frame: t = t_bind + R_bind·key, R = R_bind·R_key.
 */
export function gemMotion(g: GemFile, anim: GemObject, bones: GemBone[]): NodeMotion | null {
  const n = num(anim, 'UsedBoneCount'), F = num(anim, 'FrameCount'), nT = num(anim, 'TranslateCount'), nR = num(anim, 'RotateCount'), d = anim.data;
  const bpf = (n + 7) >> 3, rate = num(anim, 'PlayRate') || 30;
  const p0 = n * 4, pf = p0 + 3 * F * bpf, pt = pf + 16 * F, pr = pt + 12 * nT;
  if (!n || !F || pr + 5 * nR > d.byteLength) return null;
  const byName = new Map(bones.map((b, i) => [b.name.toLowerCase(), i]));
  const node = Array.from({ length: n }, (_, i) => byName.get((g.strings[d.getUint32(i * 4, true)] ?? '').toLowerCase()) ?? -1);
  const mask = (kind: number, f: number, b: number) => (d.getUint8(p0 + (kind * F + f) * bpf + (b >> 3)) >> (b & 7)) & 1;
  const rank = (kind: number, f: number, b: number) => { let c = 0; for (let k = 0; k < b; k++) c += mask(kind, f, k); return c; };
  const chan = new Map<number, NodeChannel>();
  for (let b = 0; b < n; b++) {
    const ni = node[b]!;
    if (ni < 0) continue;
    const bone = bones[ni]!, bq = bindQ(bone), pos: Array<[number, number[]]> = [], rot: Array<[number, number[]]> = [];
    for (let f = 0; f < F; f++) {
      const rec = pf + f * 16;
      if (mask(0, f, b)) {
        const k = d.getUint32(rec + 4, true) + rank(0, f, b), o = pt + k * 12;
        if (k < nT) { const v = rotate(bq, [d.getFloat32(o, true), d.getFloat32(o + 4, true), d.getFloat32(o + 8, true)]); pos.push([f, [bone.t[0]! + v[0]!, bone.t[1]! + v[1]!, bone.t[2]! + v[2]!]]); }
      }
      if (mask(1, f, b)) {
        const k = d.getUint32(rec + 8, true) + rank(1, f, b), o = pr + k * 5;
        if (k < nR) rot.push([f, qmul(bq, gemQuat(d.getUint32(o, true), d.getUint8(o + 4)))]);
      }
    }
    if (pos.length || rot.length) chan.set(ni, { pos: pos.length ? pos : null, rot: rot.length ? rot : null, scl: null });
  }
  if (!chan.size) return null;
  return { kind: 'node', name: anim.name, tps: rate, chan, duration: Math.max(1, F - 1) / rate, frames: F };
}

/**
 * Animations for a skeleton: those of the same hierarchy object, otherwise (another .gem) those whose bones mostly
 * match by name.
 */
export function gemMotions(g: GemFile, bones: GemBone[], hierarchy?: GemObject): NodeMotion[] {
  const all = g.objects.filter((a) => a.cls === 'GemBoneFrames');
  const own = hierarchy ? all.filter((a) => ref(g, a, 'BoneHierarchy') === hierarchy) : [];
  const names = new Set(bones.map((b) => b.name.toLowerCase()));
  const fits = (a: GemObject) => {
    const n = num(a, 'UsedBoneCount');
    let hit = 0;
    for (let i = 0; i < n && (i + 1) * 4 <= a.data.byteLength; i++) if (names.has((g.strings[a.data.getUint32(i * 4, true)] ?? '').toLowerCase())) hit++;
    return n > 0 && hit * 2 >= n;
  };
  const out: NodeMotion[] = [];
  for (const a of own.length ? own : all.filter(fits)) { const m = gemMotion(g, a, bones); if (m) out.push(m); }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Shared animations of modular characters (marines, mercenaries, Skaarj): Meshes/Characters/Biped/*Anims.gem and
 * *Anims.gem next to the model, taken when their bones match the skeleton by name.
 */
/**
 * Shared animation sets: `*Anims*.gem` (not ragdolls) in Meshes/Characters/Biped or the model's own folder. The set the
 * blueprint's Scripts point to (ArmorAnimsScripts → ArmorAnims.gem) is the default; option `anims` picks another or all.
 */
function animSets(archives: readonly Archive[], main: VFile): Array<{ a: Archive; e: Archive['entries'][number]; name: string }> {
  const parent = (p: string) => p.split('/').slice(-2, -1)[0] ?? '';
  const own = parent((main.webkitRelativePath || main.path || main.name).toLowerCase());
  const out: Array<{ a: Archive; e: Archive['entries'][number]; name: string }> = [], seen = new Set<string>();
  for (const a of archives) for (const e of a.entries) {
    const p = e.path.toLowerCase(), dir = parent(p), name = e.path.slice(e.path.lastIndexOf('/') + 1);
    if (!/anims[^/]*\.gem$/.test(p) || /ragdoll/.test(p) || seen.has(name.toLowerCase()) || (dir !== 'biped' && (!own || dir !== own))) continue;
    seen.add(name.toLowerCase());
    out.push({ a, e, name });
  }
  return out;
}

async function sharedMotions(sets: ReturnType<typeof animSets>, bones: GemBone[]): Promise<NodeMotion[]> {
  const out: NodeMotion[] = [];
  for (const { a, e, name } of sets) {
    const pg = await cachedGem(a, e);
    if (pg) for (const m of gemMotions(pg, bones)) out.push({ ...m, source: name });
  }
  return out;
}

/**
 * Model files whose blueprints use one of the scripts defined in an animation file (ArmorAnims.gem → MarineLightBody.gem…),
 * full characters (blueprints with attached heads) first.
 */
async function animUsers(archives: readonly Archive[], anims: GemFile): Promise<VFile[]> {
  const defined = new Set(anims.objects.filter((o) => o.cls === 'GemScripts').map((o) => o.name.toLowerCase()));
  const found: Array<{ file: VFile; score: number; path: string }> = [];
  if (!defined.size) return [];
  for (const a of archives) for (const e of a.entries) {
    if (!/\.gem$/i.test(e.path) || /anims[^/]*\.gem$/i.test(e.path)) continue;
    // not cached: every model file of the game is looked at once
    const g = await a.read(e).then((b) => parseGem(b)).catch(() => null);
    const bps = g?.objects.filter((o) => o.cls === 'GemBlueprint' && ref(g, o, 'Model')) ?? [];
    if (!g || !bps.length || !blueprintScripts(g, bps).some((n) => defined.has(n))) continue;
    const full = bps.some((bp) => gemAttachments(g, bp, new Map([...gemParams(bp)].map(([k, v]) => [k.toLowerCase(), v[0]!]))).length);
    found.push({ file: a.fileOf(e), score: full ? 1 : 0, path: e.path.toLowerCase() });
  }
  return found.sort((x, y) => y.score - x.score || x.path.localeCompare(y.path)).map((x) => x.file);
}

/** Names of the GemScripts a blueprint uses (through CommonBlueprint too): "ArmorAnimsScripts", "MercFem", "SkaarjAnimScripts"… */
export function blueprintScripts(g: GemFile, bps: readonly GemObject[]): string[] {
  const r = new Set<string>(), seen = new Set<GemObject>();
  const walk = (bp: GemObject | undefined): void => {
    if (!bp || seen.has(bp)) return;
    seen.add(bp);
    for (const v of bp.props.get('Scripts') ?? []) {
      const e = typeof v === 'number' && v <= -2 ? g.externals[-2 - v] : undefined;
      if (e && e.cls === 'GemScripts') r.add(e.name.toLowerCase());
    }
    // MercJapMedium and others take their Scripts from zMercJapMedium_Common_Base
    for (const c of bp.props.get('CommonBlueprint') ?? []) if (typeof c === 'number' && c >= 0) walk(g.objects[c]);
  };
  bps.forEach(walk);
  return [...r];
}

/**
 * Axes of AttachAxes ("zxy"): the parent's axis k is the attached part's axis spec[k] (a permutation; chosen by the
 * head of MarineLight on "Merc Head": the other reading tilts the face back).
 */
function axesMat(spec: string): Float64Array {
  const M = new Float64Array(16);
  M[15] = 1;
  for (let k = 0; k < 3; k++) M['xyz'.indexOf((spec[k] ?? 'xyz'[k]!).toLowerCase()) * 4 + k] = 1;
  return M;
}

type Attach = { bp: number; node: string; axes: string; cond: string };
/**
 * Attachments of a character blueprint: CommonBlueprint lists are laid in from CommonBlueprintBaseIndex, the blueprint's
 * own non-empty entries override them; entries whose AttachParamCondition ("Head = Black") fails are dropped.
 */
export function gemAttachments(g: GemFile, bp: GemObject, params: ReadonlyMap<string, string>, depth = 0): Attach[] {
  const out: Array<Attach | undefined> = [];
  const lay = (o: GemObject, base: number, d: number): void => {
    const common = o.props.get('CommonBlueprint') ?? [], bases = o.props.get('CommonBlueprintBaseIndex') ?? [];
    if (d < 4) common.forEach((c, j) => { if (typeof c === 'number' && c >= 0 && g.objects[c]) lay(g.objects[c]!, base + (Number(bases[j]) || 0), d + 1); });
    const bps = o.props.get('AttachBlueprint') ?? [], nodes = o.props.get('AttachNode') ?? [], axes = o.props.get('AttachAxes') ?? [], cond = o.props.get('AttachParamCondition') ?? [];
    const n = Math.max(bps.length, nodes.length, cond.length);
    for (let k = 0; k < n; k++) {
      const prev = out[base + k] ?? { bp: -1, node: '', axes: 'xyz', cond: '' };
      out[base + k] = {
        bp: typeof bps[k] === 'number' ? bps[k] as number : prev.bp, node: nodes[k] != null ? String(nodes[k]) : prev.node,
        axes: axes[k] != null ? String(axes[k]) : prev.axes, cond: cond[k] != null ? String(cond[k]) : prev.cond,
      };
    }
  };
  lay(bp, 0, depth);
  return out.filter((a): a is Attach => !!a && a.bp <= -2 && paramOk(a.cond, params));
}
function paramOk(cond: string, params: ReadonlyMap<string, string>): boolean {
  if (!cond.trim()) return true;
  const m = /^\s*(\w+)\s*=\s*(\w+)\s*$/.exec(cond);
  return m ? (params.get(m[1]!.toLowerCase()) ?? '').toLowerCase() === m[2]!.toLowerCase() : true;
}
/** DefaultParams ("Head = (Black | Scar)"): every parameter with its alternatives; the first is the default. */
export function gemParams(bp: GemObject): Map<string, string[]> {
  const r = new Map<string, string[]>();
  for (const s of bp.props.get('DefaultParams') ?? []) {
    for (const m of String(s).matchAll(/(\w+)\s*=\s*(\([^)]*\)|\w+)/g)) r.set(m[1]!, m[2]!.replace(/[()]/g, '').split('|').map((x) => x.trim()).filter(Boolean));
  }
  return r;
}

const gemCache = new WeakMap<Archive, Map<string, Promise<GemFile | null>>>();
function cachedGem(a: Archive, e: Archive['entries'][number]): Promise<GemFile | null> {
  let c = gemCache.get(a);
  if (!c) gemCache.set(a, (c = new Map()));
  let v = c.get(e.path);
  if (!v) { v = a.read(e).then((b) => parseGem(b)).catch(() => null); c.set(e.path, v); }
  return v;
}
/** An object by class and name among the .gem files of the main file's folder (then of all open archives). */
async function findObject(archives: readonly Archive[], main: VFile, name: string, cls: string): Promise<{ g: GemFile; o: GemObject } | null> {
  const want = name.toLowerCase(), dir = (main.path ?? '').toLowerCase().replace(/[^/]*$/, '');
  const cands = archives.flatMap((a) => a.entries.filter((e) => /\.gem$/i.test(e.path)).map((e) => ({ a, e })))
    .sort((x, y) => Number(!x.e.path.toLowerCase().startsWith(dir)) - Number(!y.e.path.toLowerCase().startsWith(dir)));
  for (const { a, e } of cands.slice(0, 300)) {
    const g = await cachedGem(a, e);
    const o = g?.objects.find((x) => x.cls === cls && x.name.toLowerCase() === want);
    if (g && o) return { g, o };
  }
  return null;
}
const findBlueprint = async (archives: readonly Archive[], main: VFile, name: string) => {
  const r = await findObject(archives, main, name, 'GemBlueprint');
  return r && { g: r.g, bp: r.o };
};

/**
 * A model whose Vertices / Triangles / BonePoints / TexUVFrames / Materials live in another .gem (ColonistMaleHeadRaff
 * takes the geometry of ColonistMaleHeadC and only has its own materials): those objects are brought into a copy of
 * the file, with the bone hierarchy the foreign BonePoints refer to.
 */
export async function gemWithExternals(g: GemFile, model: GemObject, archives: readonly Archive[] | undefined, main: VFile): Promise<{ g: GemFile; model: GemObject }> {
  return archives ? gemLinkExternals(g, model, (name, cls) => findObject(archives, main, name, cls)) : { g, model };
}
export async function gemLinkExternals(g: GemFile, model: GemObject, find: (name: string, cls: string) => Promise<{ g: GemFile; o: GemObject } | null>): Promise<{ g: GemFile; model: GemObject }> {
  const keys = ['Vertices', 'Triangles', 'BonePoints', 'TexUVFrames', 'Materials'].filter((k) => { const v = model.props.get(k)?.[0]; return typeof v === 'number' && v <= -2; });
  if (!keys.length) return { g, model };
  const objects = [...g.objects], externals = [...g.externals], props = new Map(model.props);
  const add = (o: GemObject) => { objects.push({ ...o, index: objects.length }); return objects.length - 1; };
  for (const k of keys) {
    const e = g.externals[-2 - (model.props.get(k)![0] as number)];
    const hit = e && await find(e.name, e.cls);
    if (!hit) continue;
    let o = hit.o;
    const h = o.props.get('BoneHierarchy')?.[0];
    if (typeof h === 'number' && h !== -1) {
      const op = new Map(o.props);
      if (h >= 0 && hit.g.objects[h]) op.set('BoneHierarchy', [add(hit.g.objects[h]!)]);
      else if (h <= -2 && hit.g.externals[-2 - h]) { externals.push(hit.g.externals[-2 - h]!); op.set('BoneHierarchy', [-2 - (externals.length - 1)]); }
      o = { ...o, props: op };
    }
    props.set(k, [add(o)]);
  }
  const m2: GemObject = { ...model, props }, at = g.objects.indexOf(model);
  if (at >= 0) objects[at] = m2;
  return { g: { ...g, objects, externals }, model: m2 };
}

/**
 * Parts of a character blueprint: every AttachBlueprint (an external reference) at its AttachNode. The part's own
 * skeleton is hung under that bone, turned by AttachAxes; its model is skinned to its own bones (faces, eyelids, lamps).
 */
async function attachParts(g: GemFile, list: readonly Attach[], main: VFile, archives: readonly Archive[], bones: GemBone[], base: NodeSkeleton, info: string[]): Promise<{ skeleton: NodeSkeleton; meshes: Mesh[] } | null> {
  const subs = list.map((a) => a.bp), nodes = list.map((a) => a.node || undefined), axes = list.map((a) => a.axes);
  const all: SkeletonNode[] = [...base.nodes], world: Float64Array[] = all.map((_, i) => rigidInv(all[i]!.offset!));
  const meshes: Mesh[] = [];
  for (let i = 0; i < subs.length; i++) {
    const v = subs[i];
    if (typeof v !== 'number' || v > -2) continue;
    const ext = g.externals[-2 - v];
    if (!ext) continue;
    const hit = await findBlueprint(archives, main, ext.name);
    if (!hit) { info.push(`${ext.name}: не найден`); continue; }
    const own0 = ref(hit.g, hit.bp, 'Model'), res = own0 ? await gemWithExternals(hit.g, own0, archives, main) : undefined;
    if (res) hit.g = res.g;
    const model = res?.model, points = ref(hit.g, model, 'BonePoints'), hierarchy = ref(hit.g, points, 'BoneHierarchy');
    // AttachScriptMimic parts (Izarian armour, hair, heads) are skinned straight to the character's own hierarchy
    const mimic = !hierarchy && !!points && num(points, 'BoneCount') === bones.length;
    const at = bones.findIndex((b) => b.name.toLowerCase() === String(nodes[i] ?? '').toLowerCase());
    if (!model || (!hierarchy && !mimic)) { info.push(`${ext.name}: нет модели`); continue; }
    if (!mimic && at < 0) { if (nodes[i]) info.push(`${ext.name}: нет кости ${nodes[i]}`); continue; }
    const pb = hierarchy ? gemBones(hit.g, hierarchy) : bones, off = mimic ? 0 : all.length, A = axesMat(String(axes[i] ?? 'xyz')), own: Float64Array[] = [];
    if (!mimic) pb.forEach((b, k) => {
      const raw = quatMat(bindQ(b), b.t, b.s), inner = b.parent >= 0 && b.parent < k;
      own[k] = inner ? mulCol(own[b.parent]!, raw) : raw;
      const parent = inner ? b.parent + off : at, local = inner ? raw : mulCol(A, raw);
      world.push(mulCol(world[parent]!, local));
      // the skin offset is the bind pose of the part in its own file: its vertices are stored there
      all.push({ name: `${ext.name}/${b.name}`, parent, local, offset: rigidInv(own[k]!) });
    });
    const gm = gemMesh(hit.g, model), nv = gm.vPoint.length, pos = new Float32Array(nv * 3), bone = new Float32Array(nv * 4), weight = new Float32Array(nv * 4);
    for (let k = 0; k < nv; k++) {
      const p = gm.vPoint[k]! * 3;
      pos[k * 3] = gm.points[p]!; pos[k * 3 + 1] = gm.points[p + 1]!; pos[k * 3 + 2] = gm.points[p + 2]!;
      const l = (gm.weights[gm.vPoint[k]!] ?? []).filter(([b]) => b < pb.length).sort((a, b) => b[1] - a[1]).slice(0, 4), sum = l.reduce((s2, x) => s2 + x[1], 0) || 1;
      l.forEach(([b, w], j) => { bone[k * 4 + j] = b + off; weight[k * 4 + j] = w / sum; });
      if (!l.length) { bone[k * 4] = off; weight[k * 4] = 1; }
    }
    for (const [m, idx] of [...gm.byMat].sort((a, b) => a[0] - b[0])) {
      const tex = gm.textures[m] || gm.matNames[m] || `material ${m}`;
      meshes.push({ name: `${ext.name} · ${tex}`, texture: tex, shader: '', vertexCount: nv, pos, nor: computeNormals(pos, idx), uv: gm.uv, bone, weight, indices: makeIndices(nv, idx), skinned: true });
    }
    info.push(mimic ? `${ext.name} по скелету` : `${ext.name} на ${nodes[i]}`);
  }
  if (!meshes.length) return null;
  return { skeleton: new NodeSkeleton(all), meshes };
}

export async function loadGem(main: VFile, ctx?: { options?: Readonly<Record<string, string>>; archives?: readonly Archive[] }): Promise<Model> {
  let g = parseGem(new Uint8Array(await main.arrayBuffer()));
  // weapons, turrets, ships: blueprints with StaticMesh parts on the skeleton take precedence over the bare model
  if (g.objects.some((o) => o.cls === 'GemBlueprint' && o.props.get('AttachStaticMesh')?.length)) {
    const { gemBlueprints, loadGemBlueprint } = await import('./gemrig');
    return loadGemBlueprint(main, g, gemBlueprints(g), ctx);
  }
  let models = gemModels(g);
  if (!models.length && ctx?.archives) {
    // heads that reuse another file's geometry with their own materials
    for (const m of g.objects.filter((o) => o.cls === 'GemModel')) g = (await gemWithExternals(g, m, ctx.archives, main)).g;
    models = gemModels(g);
  }
  if (!models.length) {
    if (g.objects.some((o) => o.cls === 'GemBoneFrames')) {
      const archives = ctx?.archives;
      throw new MotionOnlyError(`${main.name}: только анимации — откройте сначала модель персонажа`, archives && (async (options) => {
        // the first user model whose skeleton takes these animations (EnergyRifleTest uses Izarian scripts but not their bones)
        for (const file of (await animUsers(archives, g)).slice(0, 6)) {
          const m = await loadGem(file, { archives, options: { anims: main.name, ...options } }).catch(() => null);
          if (!m?.motions.length) continue;
          m.info.unshift(`Анимации ${main.name} показаны на модели ${file.name}`);
          return m;
        }
        return null;
      }));
    }
    throw new Error(`${main.name}: в файле нет моделей (только скрипты)`);
  }
  // characters: blueprints with a model and other blueprints (heads, helmets) from neighbouring .gem files attached to bones
  const chars = g.objects.filter((o) => o.cls === 'GemBlueprint' && ref(g, o, 'Model') && gemAttachments(g, o, new Map([...gemParams(o)].map(([k, v]) => [k.toLowerCase(), v[0]!]))).length);
  const charBp = chars.length ? chars.find((b) => b.name === ctx?.options?.character) ?? (ctx?.options?.character === 'none' ? undefined : chars[0]) : undefined;
  const params = charBp ? gemParams(charBp) : new Map<string, string[]>();
  const chosen = new Map([...params].map(([k, v]) => { const o = ctx?.options?.[`param.${k}`]; return [k.toLowerCase(), o && v.includes(o) ? o : v[0]!]; }));
  const pick = charBp ? ref(g, charBp, 'Model')! : models.find((m) => m.name === ctx?.options?.model) ?? models[0]!;
  const gm = gemMesh(g, pick), nv = gm.vPoint.length, pos = new Float32Array(nv * 3);
  for (let i = 0; i < nv; i++) { const p = gm.vPoint[i]! * 3; pos[i * 3] = gm.points[p]!; pos[i * 3 + 1] = gm.points[p + 1]!; pos[i * 3 + 2] = gm.points[p + 2]!; }
  // skeleton: local = T·R·S of each hierarchy bone, skin offset = inverse bind world
  const bones = gm.hierarchy ? gemBones(g, gm.hierarchy) : [];
  let skeleton: NodeSkeleton | null = null;
  const bone = new Float32Array(nv * 4), weight = new Float32Array(nv * 4);
  if (bones.length) {
    const world: Float64Array[] = [];
    const nodes: SkeletonNode[] = bones.map((b, i) => {
      const local = quatMat(bindQ(b), b.t, b.s);
      world[i] = b.parent >= 0 && b.parent < i ? mulCol(world[b.parent]!, local) : local;
      return { name: b.name, parent: b.parent >= 0 && b.parent < i ? b.parent : -1, local, offset: rigidInv(world[i]!) };
    });
    skeleton = new NodeSkeleton(nodes);
    for (let i = 0; i < nv; i++) {
      const l = (gm.weights[gm.vPoint[i]!] ?? []).filter(([b]) => b < bones.length).sort((a, b) => b[1] - a[1]).slice(0, 4), sum = l.reduce((s, x) => s + x[1], 0) || 1;
      l.forEach(([b, w], k) => { bone[i * 4 + k] = b; weight[i * 4 + k] = w / sum; });
      if (!l.length) weight[i * 4] = 1;
    }
  }
  const meshes: Mesh[] = [];
  for (const [m, idx] of [...gm.byMat].sort((a, b) => a[0] - b[0])) {
    const tex = gm.textures[m] || gm.matNames[m] || `material ${m}`;
    meshes.push({ name: `${gm.matNames[m] || `material ${m}`} · ${tex}`, texture: tex, shader: '', vertexCount: nv, pos, nor: computeNormals(pos, idx), uv: gm.uv,
      bone, weight, indices: makeIndices(nv, idx), skinned: !!skeleton });
  }
  const attachInfo: string[] = [];
  if (charBp && skeleton && ctx?.archives) {
    const extra = await attachParts(g, gemAttachments(g, charBp, chosen), main, ctx.archives, bones, skeleton, attachInfo);
    if (extra) { skeleton = extra.skeleton; meshes.push(...extra.meshes); }
  }
  if (!meshes.length) throw new Error(`${pick.name}: нет граней`);
  const motions = skeleton ? gemMotions(g, bones, gm.hierarchy) : [];
  let animOpt: { id: string; label: string; values: Array<{ id: string; label: string }>; value: string } | undefined;
  if (skeleton && !motions.length && ctx?.archives) {
    const sets = animSets(ctx.archives, main);
    const users = charBp ? [charBp] : g.objects.filter((o) => o.cls === 'GemBlueprint' && ref(g, o, 'Model') === pick);
    const scripts = new Set(blueprintScripts(g, users.length ? users : g.objects.filter((o) => o.cls === 'GemBlueprint')));
    // the set whose file defines one of those scripts (ArmorAnims.gem: ArmorAnimsScripts; MercFemAnims.gem: MercFem)
    const named: typeof sets = [];
    if (scripts.size) for (const x of sets) {
      const pg = await cachedGem(x.a, x.e);
      if (pg?.objects.some((o) => o.cls === 'GemScripts' && scripts.has(o.name.toLowerCase()))) named.push(x);
    }
    const want = ctx.options?.anims, byName = (n: string) => sets.filter((x) => x.name.toLowerCase() === n.toLowerCase());
    const chosen = want === 'all' ? sets : want && byName(want).length ? byName(want) : named;
    motions.push(...await sharedMotions(chosen.length ? chosen : sets, bones));
    if (sets.length > 1 && motions.length) animOpt = { id: 'anims', label: 'Анимации', values: [...sets.map((x) => ({ id: x.name, label: x.name })), { id: 'all', label: 'все наборы' }],
      value: chosen.length === 1 ? chosen[0]!.name : 'all' };
  }
  const info = [`Golem: ${pick.name} — вершин ${nv}, точек ${gm.points.length / 3}, треугольников ${sumTris(meshes)}, материалов ${meshes.length}`];
  if (bones.length) {
    const shared = [...new Set(motions.map((m) => m.source).filter(Boolean))];
    info.push(`Костей: ${bones.length}, анимаций: ${motions.length}${shared.length ? ` (общие: ${shared.join(', ')})` : ''}`);
  }
  if (models.length > 1) info.push(`Моделей в файле: ${models.length}`);
  if (charBp) info.push(`Персонаж ${charBp.name}${attachInfo.length ? `: ${attachInfo.join('; ')}` : ''}`);
  const modelOpt = { id: 'model', label: 'Модель', values: models.map((m) => ({ id: m.name, label: m.name })), value: pick.name };
  const options = [
    ...(chars.length ? [{ id: 'character', label: 'Персонаж', values: [{ id: 'none', label: 'только модели файла' }, ...chars.map((b) => ({ id: b.name, label: b.name }))], value: charBp?.name ?? 'none' },
      ...[...params].filter(([, v]) => v.length > 1).map(([k, v]) => ({ id: `param.${k}`, label: k, values: v.map((x) => ({ id: x, label: x })), value: chosen.get(k.toLowerCase())! }))] : []),
    ...(models.length > 1 && !charBp ? [modelOpt] : []),
    ...(animOpt ? [animOpt] : []),
  ];
  return {
    meshes, skeleton, motions, bounds: skeleton ? skinnedBounds(skeleton, meshes) : boundsOf([{ pos }]), flipZ: false, info,
    ...(skeleton ? { loadMotions: async (file: VFile) => {
      const other = parseGem(new Uint8Array(await file.arrayBuffer()));
      const list = gemMotions(other, bones);
      if (!list.length) throw new Error(`${file.name}: нет анимаций для этого скелета`);
      return list.map((m) => ({ ...m, source: file.name }));
    } } : {}),
    ...(options.length ? { options } : {}),
  };
}
