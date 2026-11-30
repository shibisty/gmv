// Silent Hill (PlayStation) characters: CHARA/<name>.ILM (LM models — one per bone part, the bone in the first two
// characters of the name), textures CHARA/<material>.TIM (4-bit, a palette row per polygon), skeleton and animation
// ANIM/<name>.ANM (the player: HB_BASE.ANM).
// Space: the PlayStation's X right, Y down, Z forward → viewer X, −Y, −Z (a rotation by 180° about X, no mirroring);
// model units: 256 per metre (Harry is about 430 units tall).
import { computeNormals } from '@gmvjs/core/geometry';
import { matToTRS, mulCol, rigidInv } from '@gmvjs/core/math';
import { NodeSkeleton, type SkeletonNode } from '@gmvjs/core/skeleton';
import type { Archive, ArchiveEntry, DecodedImage, Mesh, Model, NodeChannel, NodeMotion, VFile } from '@gmvjs/core/types';
import { anmPose, parseAnm, type Anm } from './anm';
import { modelBone, parseLm, type Lm } from './lm';
import { decodeTim, parseTim, type Tim } from './tim';

/** Model units → metres. */
export const SCALE = 1 / 256;

/** Local transform (PSX rotation row-major, translation) → viewer-space column-major matrix in metres. */
export function psxLocal(r: number[], t: number[]): number[] {
  // C·R·C with C = diag(1, −1, −1): the signs of rows and columns 1 and 2 flip
  const sg = [1, -1, -1], M = new Array(16).fill(0);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) M[j * 4 + i] = sg[i]! * r[i * 3 + j]! * sg[j]!;
  M[12] = t[0]! * SCALE; M[13] = -t[1]! * SCALE; M[14] = -t[2]! * SCALE; M[15] = 1;
  return M;
}

/** Point in PSX model units → viewer space (metres). */
export const psxPoint = (x: number, y: number, z: number): number[] => [x * SCALE, -y * SCALE, -z * SCALE];

/** ANM names that differ from the model names (the player HERO uses HB_BASE; Lisa, Dahlia, Sibyl…). */
const ANM_ALIAS: Record<string, string[]> = {
  HERO: ['HB_BASE', 'HR'], LISA: ['LS'], BLISA: ['BLS'], DARIA: ['DA', 'DA2'], SIBYL: ['SBL', 'SBL2'], TDRA: ['TDA'], PRSD: ['PRS'],
  BOS2: ['BOS'], DG2: ['DOG'], BD2: ['BIRD'], CLD3: ['CLD1', 'CLD2'], CLD4: ['CLD2', 'CLD1'],
};

/** ANM candidates of a character: aliases, the same name, the name without digits. */
export function anmNameFor(ilmName: string): string[] {
  const n = ilmName.toUpperCase();
  return [...new Set([...(ANM_ALIAS[n] ?? []), n, n.replace(/\d+$/, '')])];
}

async function readEntry(a: Archive, path: string): Promise<Uint8Array | null> {
  const e = a.lookup(path);
  return e ? a.read(e) : null;
}

interface TexKey { material: number; clut: number }

/**
 * Geometry of an LM model set: the models are drawn in `order`, every mesh writes its vertices to the shared slots
 * (vertexOffset…) and its primitives take the corners from the slots — so joints between bones use the vertices of the
 * neighbouring bone. Each corner keeps the bone of the model that wrote the slot.
 * place(bone, x, y, z): the corner in viewer space; uv in texels of the material's texture.
 */
export function lmGeometry(lm: Lm, place: (bone: number, p: Int16Array, i: number) => number[], skipModel?: (i: number) => boolean, order?: number[]): Array<{ key: TexKey; model: number; pos: number[]; uv: number[]; bone: number[]; transparent: boolean }> {
  const slots: Array<{ p: Int16Array; i: number; bone: number } | undefined> = new Array(256);
  const groups = new Map<string, { key: TexKey; model: number; pos: number[]; uv: number[]; bone: number[]; transparent: boolean }>();
  for (const mi of order ?? (lm.order.length ? lm.order : lm.models.map((_, i) => i))) {
    const m = lm.models[mi];
    if (!m) continue;
    const bone = Math.max(0, modelBone(m.name));
    for (const mesh of m.meshes) {
      for (let v = 0; v < mesh.pos.length / 3; v++) slots[(m.vertexOffset + v) & 255] = { p: mesh.pos, i: v, bone };
      if (skipModel?.(mi)) continue;
      for (const pr of mesh.prims) {
        const k = `${mi}|${pr.material}|${pr.clut}|${pr.transparent ? 1 : 0}`;
        let g = groups.get(k);
        if (!g) groups.set(k, (g = { key: { material: pr.material, clut: pr.clut }, model: mi, pos: [], uv: [], bone: [], transparent: pr.transparent }));
        const corner = (c: number) => {
          const s = slots[pr.idx[c]!];
          if (!s) return false;
          g!.pos.push(...place(s.bone, s.p, s.i)); g!.uv.push(pr.uv[c * 2]!, pr.uv[c * 2 + 1]!); g!.bone.push(s.bone);
          return true;
        };
        // PSX quads are drawn as (0, 1, 2) and (1, 3, 2)
        const tris = pr.idx.length === 4 ? [[0, 1, 2], [1, 3, 2]] : [[0, 1, 2]];
        for (const t of tris) {
          if (!t.every((c) => slots[pr.idx[c]!])) continue;
          for (const c of t) corner(c);
        }
      }
    }
  }
  return [...groups.values()];
}

/** Textures of LM materials: <dir>/<name>.TIM, decoded per palette row on demand. */
export class TimSet {
  private tims = new Map<number, Tim | null>();
  private imgs = new Map<string, DecodedImage | null>();
  constructor(private a: Archive, private lm: Lm, private dirs: string[]) {}
  async tim(material: number): Promise<Tim | null> {
    if (!this.tims.has(material)) {
      let t: Tim | null = null;
      const name = this.lm.materials[material];
      for (const d of name ? this.dirs : []) {
        const u = await readEntry(this.a, `${d}/${name}.tim`);
        if (u) { try { t = parseTim(u); break; } catch { /* next */ } }
      }
      this.tims.set(material, t);
    }
    return this.tims.get(material)!;
  }
  async image(key: TexKey): Promise<DecodedImage | null> {
    const k = `${key.material}|${key.clut}`;
    if (!this.imgs.has(k)) {
      const t = await this.tim(key.material);
      // palette rows are relative to the texture's CLUT in the files (absolute after loading: then minus its row)
      const row = t && key.clut >= t.cluts.length && key.clut - t.clutY >= 0 ? key.clut - t.clutY : key.clut;
      const img = t ? decodeTim(t, row) : null;
      this.imgs.set(k, img ? { ...img, name: `${this.lm.materials[key.material]}.tim#${key.clut}` } as DecodedImage : null);
    }
    return this.imgs.get(k)!;
  }
}

/** Meshes of geometry groups: one per model part, material and palette; texture coordinates in texels → 0…1. */
export async function lmMeshes(lm: Lm, groups: ReturnType<typeof lmGeometry>, texs: TimSet | null, opt: { skinned?: boolean; hidden?: (model: number) => boolean; label?: (model: number) => string } = {}): Promise<{ meshes: Mesh[]; missingTex: number }> {
  const meshes: Mesh[] = [];
  let missingTex = 0;
  for (const g of groups) {
    const n = g.pos.length / 3;
    if (!n) continue;
    const img = texs ? await texs.image(g.key) : null;
    if (!img) missingTex++;
    const W = img?.width ?? 256, H = img?.height ?? 256;
    const uv = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { uv[i * 2] = (g.uv[i * 2]! + 0.5) / W; uv[i * 2 + 1] = (g.uv[i * 2 + 1]! + 0.5) / H; }
    const pos = Float32Array.from(g.pos), idx = Array.from({ length: n }, (_, i) => i);
    const bone = new Float32Array(n * 4), weight = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { bone[i * 4] = opt.skinned ? g.bone[i]! : 0; weight[i * 4] = 1; }
    const model = lm.models[g.model]!;
    meshes.push({
      name: opt.label ? opt.label(g.model) : `${model.name}${g.key.clut ? ` · палитра ${g.key.clut}` : ''}`, texture: img?.name ?? lm.materials[g.key.material] ?? '', shader: '', vertexCount: n, pos, nor: computeNormals(pos, idx), uv,
      bone, weight, indices: n > 65535 ? Uint32Array.from(idx) : Uint16Array.from(idx), skinned: !!opt.skinned,
      ...(img ? { image: img, alphaTest: true } : { color: [0.7, 0.65, 0.6] }),
      ...(opt.hidden?.(g.model) ? { defaultHidden: true } : {}),
    } as Mesh);
  }
  return { meshes, missingTex };
}

/** Skeleton nodes at frame 0 of the ANM (bind pose) and the world matrices of that pose. */
function anmSkeleton(anm: Anm): { nodes: SkeletonNode[]; world: Float64Array[] } {
  const pose = anmPose(anm, 0), world: Float64Array[] = [], nodes: SkeletonNode[] = [];
  anm.bones.forEach((b, i) => {
    const L = psxLocal(pose[i]!.r, pose[i]!.t);
    world.push(b.parent >= 0 && b.parent < i ? mulCol(world[b.parent]!, L) : Float64Array.from(L));
    nodes.push({ name: `bone${String(i).padStart(2, '0')}`, parent: b.parent >= 0 && b.parent < i ? b.parent : -1, local: L, offset: rigidInv(world[i]!) });
  });
  return { nodes, world };
}

/** All keyframes of an ANM as one animation (the game cuts clips from it with its own tables). */
export function anmMotion(anm: Anm, name: string, tps = 30): NodeMotion {
  const chan = new Map<number, NodeChannel>();
  anm.bones.forEach((_, i) => chan.set(i, { pos: [], rot: [], scl: null }));
  for (let f = 0; f < anm.frames; f++) {
    anmPose(anm, f).forEach((p, i) => {
      const trs = matToTRS(psxLocal(p.r, p.t)), c = chan.get(i)!;
      c.pos!.push([f, [trs.t[0]!, trs.t[1]!, trs.t[2]!]]);
      const q = trs.q, n = Math.hypot(q[0]!, q[1]!, q[2]!, q[3]!) || 1;
      c.rot!.push([f, [q[0]! / n, q[1]! / n, q[2]! / n, q[3]! / n]]);
    });
  }
  return { kind: 'node', name, tps, chan, duration: Math.max(1, anm.frames - 1) / tps, frames: anm.frames };
}

export async function loadIlm(main: VFile): Promise<Model> {
  const a = main.archive;
  const u8 = new Uint8Array(await main.arrayBuffer()), lm = parseLm(u8);
  const base = (main.path ?? main.name).replace(/^.*\//, '').replace(/\.[^.]+$/, '');
  const info: string[] = [`Silent Hill: персонаж ${base} (моделей ${lm.models.length}, материалов ${lm.materials.length})`];
  let anm: Anm | null = null, anmName = '';
  // the skeleton must cover the bones the parts name
  const maxBone = Math.max(0, ...lm.models.map((m) => modelBone(m.name)));
  const names = anmNameFor(base);
  if (a) for (const e of a.entries) { const m = /^anim\/([^/]+)\.anm$/.exec(e.path); if (m && m[1]![0] === base[0]?.toLowerCase() && !names.includes(m[1]!.toUpperCase())) names.push(m[1]!.toUpperCase()); }
  if (a) for (const n of names) {
    const d = await readEntry(a, `anim/${n}.anm`);
    if (!d) continue;
    try { const x = parseAnm(d); if (x.bones.length > maxBone) { anm = x; anmName = n; break; } } catch { /* next */ }
  }
  const sk = anm ? anmSkeleton(anm) : null;
  const place = (bone: number, p: Int16Array, i: number): number[] => {
    const v = psxPoint(p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!), W = sk?.world[bone];
    if (!W) return v;
    return [W[0]! * v[0]! + W[4]! * v[1]! + W[8]! * v[2]! + W[12]!, W[1]! * v[0]! + W[5]! * v[1]! + W[9]! * v[2]! + W[13]!, W[2]! * v[0]! + W[6]! * v[1]! + W[10]! * v[2]! + W[14]!];
  };
  const groups = lmGeometry(lm, place);
  const texs = a ? new TimSet(a, lm, ['chara', 'item', 'bg', 'test']) : null;
  // variant parts of a bone (hands holding a weapon, a second hip): hidden by default
  const seen = new Set<number>();
  const variant = lm.models.map((m) => { const b = modelBone(m.name); const v = b >= 0 && seen.has(b) && m.vertexOffset === 0 && /\d$/.test(m.name.slice(2)); seen.add(b); return v; });
  const { meshes, missingTex } = await lmMeshes(lm, groups, texs, { skinned: !!sk, hidden: (mi) => variant[mi]! });
  const skeleton = sk ? new NodeSkeleton(sk.nodes) : null;
  const motions: NodeMotion[] = anm ? [anmMotion(anm, `${anmName}: все кадры (${anm.frames})`)] : [];
  if (anm) info.push(`Скелет и анимация: ANIM/${anmName}.ANM — костей ${anm.bones.length}, кадров ${anm.frames}; клипы игра нарезает таблицами своего кода, поэтому кадры идут одной дорожкой`);
  else info.push('Анимация не найдена (ANIM/<имя>.ANM): модель в позе файла, части костей не расставлены');
  if (missingTex) info.push(`Без текстуры частей: ${missingTex}`);
  const all = meshes.flatMap((m) => Array.from(m.pos));
  const min = [0, 1, 2].map((k) => Math.min(...all.filter((_, i) => i % 3 === k))), max = [0, 1, 2].map((k) => Math.max(...all.filter((_, i) => i % 3 === k)));
  return { meshes, skeleton, motions, bounds: { min, max }, flipZ: false, defaultZUp: false, cameraYaw: 0, info };
}
