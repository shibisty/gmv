// MF-A A2 (xray-1.7 net1191): retargeting Far Cry 2 animations (.mab, the Biped human skeleton) onto the X-Ray stalker skeleton (bip01_*).
//   npx vite-node tools/retarget-fc2.ts -- --fc2 <Data_Win32> --ogf <stalker.ogf> --clips <regex over the .mab path>
//                                           [--map map.json] [--out <folder>] [--name-prefix fc2_] [--report]
// Both skeletons are 3ds Max Bipeds: bone X along the bone, identical names (Pelvis/Spine/L Thigh… ↔ bip01_pelvis/bip01_spine/
// bip01_l_thigh…), but the bone roll about its own axis (X) differs between the two rigs (the hand by 85°), so the retarget is done in world
// coordinates: Δw = animW·bindW⁻¹ of the FC2 bone (after converting Max Z-up axes → X-Ray Y-up and a rotation G that aligns
// the rigs' pelvis axis), target = Δw·refW, where refW is the target bind turned by the minimal rotation so that the bone axis (X)
// points as in the FC2 bind (the FC2 rest pose is an A-pose, X-Ray's a T-pose; the roll comes from the target bind). Root (bip01): travel from the
// .mab pelvis keys and the root track D(k), multiplied by the leg length ratio; the rotation D goes to bip01, the rest to bip01_pelvis.
// Keys at 30 fps (nlerp/lerp resampling), written with writeOMF (one part, all bones; unmapped ones get the bind pose).
// Report (--report): per clip, the minimum foot and pelvis heights over frames (feet in the floor / in the air show as numbers).
import { openAsBlob, readdirSync, writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { basename, join, relative } from 'node:path';
import type { BlobFile } from '../packages/core/src/index';
import type { XrayMotion, XrayTrack } from '../packages/xray-v1/src/motion';
import { openDuniaArchive } from '../packages/dunia1/src/fat';
import { parseMab, parseSkeleton, type MabAnim, type DuniaSkelBone } from '../packages/dunia1/src/mab';
import { openVfi } from '../packages/4a/src/vfs';
import { parseMetroSkeletonInfo, metroBoneLocal } from '../packages/4a/src/model';
import { parseMetroMotion } from '../packages/4a/src/motion';
import { parseOGF, parseSMParams, readChunks, OGF } from '../packages/xray-v1/src/ogf';
import { XraySkeleton } from '../packages/xray-v1/src/skeleton';
import { writeOMF, quantRot, ESM, type OmfMotionDef } from '../packages/xray-v1/src/write-omf';

console.warn = () => {};
const args = process.argv.slice(2);
const opt = (n: string, d = '') => { const i = args.indexOf(n); if (i < 0) return d; const v = args[i + 1] ?? d; args.splice(i, 2); return v; };
const flag = (n: string) => { const i = args.indexOf(n); if (i < 0) return false; args.splice(i, 1); return true; };
// net1201: --metro <Metro 2033 folder with content.vfi>: the same retarget for 4A (the human skeleton is a Biped with X-Ray names)
const FC2 = opt('--fc2'), METRO = opt('--metro'), OGFP = opt('--ogf'), MAP = opt('--map'), OUT = opt('--out', 'out_retarget');
const CLIPS = opt('--clips', METRO ? 'delta_hit|hit_|cover|wound|limp|climb|jump|stairs|/face/' : 'hurt/receiving_wound|hmr/health|hurt/revive');
const PREFIX = opt('--name-prefix', METRO ? 'metro_' : 'fc2_'), REPORT = flag('--report'), LIMIT = parseInt(opt('--limit', '0'), 10);
const PARTS = opt('--parts'), SLOTS = opt('--slots'); // --parts <stalker_animation.omf>: body parts as in the model; --slots <json>: names/flags by rules
const ROOT_MOVE = parseFloat(opt('--root-move', '0.3')); // root travel (m) from which a clip becomes a root mover (esmRootMover, the travel goes into the root bone)
if ((!FC2 && !METRO) || !OGFP) { console.error('нужно --fc2 <Data_Win32> или --metro <папка Metro 2033>, и --ogf <модель.ogf>'); process.exit(2); }
/** Source bone names the core needs (pelvis, thighs, calf, foot). */
const SN = METRO
  ? { pelvis: 'bip01_pelvis', lthigh: 'bip01_l_thigh', rthigh: 'bip01_r_thigh', lcalf: 'bip01_l_calf', lfoot: 'bip01_l_foot' }
  : { pelvis: 'Pelvis', lthigh: 'L Thigh', rthigh: 'R Thigh', lcalf: 'L Calf', lfoot: 'L Foot' };

// ---------------------------------------------------------------- small linear algebra (quaternions [w,x,y,z], column-major 4×4 matrices)
type Q = [number, number, number, number];
type V = [number, number, number];
const qmul = (p: Q, q: Q): Q => [
  p[0] * q[0] - p[1] * q[1] - p[2] * q[2] - p[3] * q[3], p[0] * q[1] + p[1] * q[0] + p[2] * q[3] - p[3] * q[2],
  p[0] * q[2] - p[1] * q[3] + p[2] * q[0] + p[3] * q[1], p[0] * q[3] + p[1] * q[2] - p[2] * q[1] + p[3] * q[0]];
const conj = (q: Q): Q => [q[0], -q[1], -q[2], -q[3]];
const qnorm = (q: Q): Q => { const l = Math.hypot(...q) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]; };
const qrot = (q: Q, v: V): V => { const r = qmul(qmul(q, [0, v[0], v[1], v[2]]), conj(q)); return [r[1], r[2], r[3]]; };
const nlerp = (a: Q, b: Q, t: number): Q => { const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3], s = d < 0 ? -1 : 1; return qnorm([a[0] + (s * b[0] - a[0]) * t, a[1] + (s * b[1] - a[1]) * t, a[2] + (s * b[2] - a[2]) * t, a[3] + (s * b[3] - a[3]) * t]); };
const lerp = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** Quaternion [w,x,y,z] of the rotation part of a column-major matrix. */
function matQ(m: ArrayLike<number>): Q {
  const m00 = m[0]!, m11 = m[5]!, m22 = m[10]!, tr = m00 + m11 + m22;
  let q: Q;
  if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; q = [s / 4, (m[6]! - m[9]!) / s, (m[8]! - m[2]!) / s, (m[1]! - m[4]!) / s]; }
  else if (m00 > m11 && m00 > m22) { const s = Math.sqrt(1 + m00 - m11 - m22) * 2; q = [(m[6]! - m[9]!) / s, s / 4, (m[4]! + m[1]!) / s, (m[8]! + m[2]!) / s]; }
  else if (m11 > m22) { const s = Math.sqrt(1 + m11 - m00 - m22) * 2; q = [(m[8]! - m[2]!) / s, (m[4]! + m[1]!) / s, s / 4, (m[9]! + m[6]!) / s]; }
  else { const s = Math.sqrt(1 + m22 - m00 - m11) * 2; q = [(m[1]! - m[4]!) / s, (m[8]! + m[2]!) / s, (m[9]! + m[6]!) / s, s / 4]; }
  return qnorm(q);
}
/** Axis conversion Max (Z up, right-handed) → X-Ray (Y up, left-handed): P = swap(y, z). A reflection: the angle changes sign. */
const pV = (v: V): V => [v[0], v[2], v[1]];
const pQ = (q: Q): Q => [q[0], -q[1], -q[3], -q[2]];

// ---------------------------------------------------------------- FC2 → X-Ray bone map
const DEFAULT_MAP: Record<string, string> = {
  'Pelvis': 'bip01_pelvis', 'Spine': 'bip01_spine', 'Spine1': 'bip01_spine1', 'Spine2': 'bip01_spine2', 'Neck': 'bip01_neck', 'Head': 'bip01_head',
  'L Thigh': 'bip01_l_thigh', 'L Calf': 'bip01_l_calf', 'L Foot': 'bip01_l_foot', 'L Toe': 'bip01_l_toe0',
  'R Thigh': 'bip01_r_thigh', 'R Calf': 'bip01_r_calf', 'R Foot': 'bip01_r_foot', 'R Toe': 'bip01_r_toe0',
  'L Clavicle': 'bip01_l_clavicle', 'L UpperArm': 'bip01_l_upperarm', 'L Forearm': 'bip01_l_forearm', 'L Hand': 'bip01_l_hand',
  'R Clavicle': 'bip01_r_clavicle', 'R UpperArm': 'bip01_r_upperarm', 'R Forearm': 'bip01_r_forearm', 'R Hand': 'bip01_r_hand',
  'L Thumb01': 'bip01_l_finger0', 'L Thumb02': 'bip01_l_finger01', 'L Thumb03': 'bip01_l_finger02',
  'L Index01': 'bip01_l_finger1', 'L Index02': 'bip01_l_finger11', 'L Index03': 'bip01_l_finger12',
  'L Middle01': 'bip01_l_finger2', 'L Middle02': 'bip01_l_finger21', 'L Middle03': 'bip01_l_finger22',
  'R Thumb01': 'bip01_r_finger0', 'R Thumb02': 'bip01_r_finger01', 'R Thumb03': 'bip01_r_finger02',
  'R Index01': 'bip01_r_finger1', 'R Index02': 'bip01_r_finger11', 'R Index03': 'bip01_r_finger12',
  'R Middle01': 'bip01_r_finger2', 'R Middle02': 'bip01_r_finger21', 'R Middle03': 'bip01_r_finger22',
  'Jaw': 'jaw_1', 'L_Eye': 'eye_left', 'R_Eye': 'eye_right', 'L_Eyelid_U': 'eyelid_1',
};
const ROOT_TARGET = 'bip01'; // as in native animations: the pelvis height goes to bip01_pelvis, bip01 and the model root stay at zero…
// …except clips with travel (root mover): the travel and the rotation D(k) go into the model's root bone (root_stalker), which
// animation_movement_controller (xrGame) moves; bip01 stays at zero, the pelvis is relative to the root.

// ---------------------------------------------------------------- X-Ray slots: "FC2 clip → X-Ray name/flags" rules
// name: a template, {n} = the rule counter (starting at from), {1}.. = regex groups; part 65535 = the whole body (as in
// native critical_hit), otherwise the part number from --parts; aliases = more names for the same motion (weapon slots 1..3 of
// critical_hit share keys with three descriptions). Without a rule: PREFIX + the clip's short name, flags 0, part 65535.
interface SlotRule { match: string; name: string; from?: number; flags?: number; part?: number; aliases?: string[]; lua?: string; rootMover?: boolean; inPlace?: boolean }
const SIDE: Record<string, string> = { left: 'legs_left', right: 'legs_right', front: 'legs_left', back: 'legs_right' };
const UPPER: Record<string, string> = { left: 'hend_left', right: 'hend_right', front: 'torso', back: 'torso' };
const DEFAULT_SLOTS: SlotRule[] = [
  // FC2 critical hits (hurt_critical{up,low}{dir}, with travel) → norm_{weapon}_critical_hit_{part}_{n}: like the native ones
  // (flags 18 = StopAtEnd|UseFootSteps, the whole body); "up" = torso/arms, "low" = legs; numbering from 2 (natives are _0, _1)
  { match: 'hurt_?(?:move)?critical(up|low)(front|back|left|right)', name: 'norm_1_critical_hit_{P}_{n}', from: 2, flags: 18, part: 65535, aliases: ['norm_2_critical_hit_{P}_{n}', 'norm_3_critical_hit_{P}_{n}'] },
  { match: 'hurtspothead', name: 'norm_1_critical_hit_head_{n}', from: 2, flags: 18, part: 65535, aliases: ['norm_2_critical_hit_head_{n}', 'norm_3_critical_hit_head_{n}'] },
  // wounded in place → falling into "wounded" (the Lua state entry), lying = cycles, getting up = the exit
  { match: 'hurtspot(l|r)(up|dwn)', name: 'fc2_fall_{n}', flags: 2, part: 65535, lua: 'into', rootMover: false }, // net1201: travel in the pelvis keeps the object on the ground (a root mover with 1 m of travel on a slope left the body in the air)
  { match: 'lying(idle\\d|turn\\d|callph|drawph|fireph)', name: 'fc2_lying_{n}', flags: 0, part: 65535, lua: 'idle' },
  { match: 'lyingexpire', name: 'fc2_lying_die_{n}', flags: 2, part: 65535, rootMover: false },
  { match: 'getupmulti|kneerecover', name: 'fc2_getup_{n}', flags: 2, part: 65535, lua: 'out' },
  { match: 'diehead', name: 'fc2_die_{n}', flags: 2, part: 65535, rootMover: false },
  // light hits → variants of the stalker's additive reactions (character_hit_animations: channel 2/3, key 0 is subtracted,
  // a `<name>_v1.._vN` pool since net1200): the top (torso, part 1) by the hit side, the bottom (legs, part 0) as a sweep
  { match: 'hurt_minorupback', name: 'hitback17_v{n}', from: 1, flags: 2, part: 1 },
  { match: 'hurt_minorupfront', name: 'hitfront17_v{n}', from: 1, flags: 2, part: 1 },
  { match: 'hurt_minorupleft', name: 'hitf_left17_v{n}', from: 1, flags: 2, part: 1 },
  { match: 'hurt_minorupright', name: 'hitf_right17_v{n}', from: 1, flags: 2, part: 1 },
  { match: 'hurt_minorlowleft', name: 'hit_downl_v{n}', from: 1, flags: 2, part: 0 },
  { match: 'hurt_minorlowright', name: 'hit_downr_v{n}', from: 1, flags: 2, part: 0 },
  { match: 'hurt_minorlow(front|back)', name: 'hitf_down17_v{n}', from: 1, flags: 2, part: 0 },
  // net1205: limping → wounded walk variants (`dmg_norm_walk_fwd_N`, a legs pool: natives are _0, _1; the engine picks
  // randomly). An in-place cycle (root travel and rotation removed, the AI drives the character), part 0 = legs, as for the natives.
  { match: '3rdge_limpwalk\\dphfast', name: 'dmg_norm_walk_fwd_{n}', from: 2, flags: 0, part: 0, rootMover: false, inPlace: true },
];
// net1205: Metro: 4A additive reactions (`delta_hit_*`, 5 frames) → variants of the stalker reaction pools (from 41: 1..40 are
// FC2; since net1205 the engine iterates numbers with gaps), wounded ones get `metro_*` names (Lua), the rest `metro_*`
const DEFAULT_SLOTS_METRO: SlotRule[] = [
  { match: 'delta_hit_danger_tors_fwd|delta_hit_danger_head_fwd', name: 'hitback17_v{n}', from: 41, flags: 2, part: 1, rootMover: false },
  { match: 'delta_hit_danger_tors_bwd|delta_hit_danger_head_bwd', name: 'hitfront17_v{n}', from: 41, flags: 2, part: 1, rootMover: false },
  { match: 'delta_hit_danger_tors_left', name: 'hitf_left17_v{n}', from: 41, flags: 2, part: 1, rootMover: false },
  { match: 'delta_hit_danger_tors_right', name: 'hitf_right17_v{n}', from: 41, flags: 2, part: 1, rootMover: false },
  { match: 'delta_hit_danger_hand_left', name: 'hit_left_shoulder17_v{n}', from: 41, flags: 2, part: 1, rootMover: false },
  { match: 'delta_hit_danger_hand_right', name: 'hit_right_shoulder17_v{n}', from: 41, flags: 2, part: 1, rootMover: false },
  { match: 'delta_hit_danger_leg_left', name: 'hit_downl_v{n}', from: 41, flags: 2, part: 0, rootMover: false },
  { match: 'delta_hit_danger_leg_right', name: 'hit_downr_v{n}', from: 41, flags: 2, part: 0, rootMover: false },
  // net1206: face: Metro idles (gaze, blinking, jaw) → `head_idle_v{n}` variants (part 2 = the head: eyes,
  // eyelid, jaw); since net1206 the engine cycles head variants over time
  { match: '/face/(face_idle_0[5-7]|face_idle_ygy_0|face_idle_close_eyes_0|face_idle_smex|face_idle_fear|face_kivaet|fedor_ulybka)', name: 'head_idle_v{n}', from: 1, flags: 0, part: 2, rootMover: false },
];
const slotRules: SlotRule[] = SLOTS ? JSON.parse(readFileSync(SLOTS, 'utf8')) : METRO ? DEFAULT_SLOTS_METRO : DEFAULT_SLOTS;
const slotCount = new Map<string, number>(); // the {n} counter is per resulting name (torso and legs are numbered separately)
function applySlot(path: string): { name: string; def: OmfMotionDef; lua?: string; rootMover?: boolean; inPlace?: boolean } | null {
  for (const r of slotRules) {
    const m = new RegExp(r.match, 'i').exec(path);
    if (!m) continue;
    const sub = (t: string) => {
      let o = t;
      if (m[1] && m[2]) o = o.replace('{P}', (m[1].toLowerCase() === 'up' ? UPPER : SIDE)[m[2].toLowerCase()] ?? 'torso');
      return o.replace(/\{(\d)\}/g, (_, g) => m[Number(g)] ?? '');
    };
    const key = sub(r.name), n = slotCount.get(key) ?? (r.from ?? 0); slotCount.set(key, n + 1);
    const fill = (t: string) => sub(t).replace('{n}', String(n));
    return { name: fill(r.name), def: { flags: r.flags ?? 0, boneOrPart: r.part ?? 65535, aliases: r.aliases?.map(fill) }, lua: r.lua, rootMover: r.rootMover, inPlace: r.inPlace };
  }
  return null;
}

async function diskFile(path: string, rel: string): Promise<BlobFile> {
  const f = new File([await openAsBlob(path)], basename(path));
  Object.defineProperty(f, 'webkitRelativePath', { value: rel.replace(/\\/g, '/') });
  return f;
}
function walk(dir: string, out: string[]): void { for (const e of readdirSync(dir, { withFileTypes: true })) { const p = join(dir, e.name); if (e.isDirectory()) walk(p, out); else out.push(p); } }

// ---------------------------------------------------------------- source
// The retarget core works in Max axes (Z up, as the FC2 .mab): Metro data (Y up, as X-Ray) is converted into them by the same
// pV/pQ (both operations are their own inverses), the core converts back. A source clip is a MabAnim (keys by bone number).
interface ClipSrc { path: string; rel: string; read(): Promise<MabAnim> }
let src: DuniaSkelBone[] = [];
let clipSrc: ClipSrc[] = [];
if (FC2) {
  const files = await Promise.all((() => { const p: string[] = []; walk(FC2, p); return p; })().map((p) => diskFile(p, basename(FC2) + '/' + relative(FC2, p))));
  const fat = files.find((f) => /\.fat$/i.test(f.name) && !/sound|shader/i.test(f.name));
  if (!fat) throw new Error('в папке нет .fat');
  const arc = await openDuniaArchive(fat, files);
  if (!arc) throw new Error('архив Dunia не открылся');
  const HUMAN = 'graphics/characters/_common/';
  const skEntry = arc.lookup('graphics\\characters\\_common\\pelvis_ref.skeleton') ?? arc.entries.find((e) => e.path.toLowerCase() === HUMAN + 'pelvis_ref.skeleton');
  if (!skEntry) throw new Error('скелет людей не найден');
  src = parseSkeleton(await arc.read(skEntry));
  clipSrc = arc.entries.filter((e) => e.path.toLowerCase().startsWith(HUMAN) && e.path.toLowerCase().endsWith('.mab'))
    .map((e) => ({ path: e.path, rel: e.path.slice(HUMAN.length).replace(/\.mab$/i, ''), read: async () => parseMab(await arc.read(e)) }));
} else {
  const files = await Promise.all((() => { const p: string[] = []; walk(METRO, p); return p; })().map((p) => diskFile(p, basename(METRO) + '/' + relative(METRO, p))));
  const vfi = files.find((f) => /\.vfi$/i.test(f.name));
  if (!vfi) throw new Error('в папке нет content.vfi');
  const arc = await openVfi(vfi, files);
  const skE = arc.entries.find((e) => /(^|\/)human\.skeleton$/i.test(e.path));
  if (!skE) throw new Error('human.skeleton не найден');
  const info = parseMetroSkeletonInfo(await arc.read(skE));
  // skeleton: bip01 (the root, the character's travel) moves into the root track, the pelvis becomes the root; bones in file order
  const file = info.bones, root = file.findIndex((b) => b.name.toLowerCase() === 'bip01');
  const keep = file.map((_, i) => i).filter((i) => i !== root);
  const newIdx = new Map(keep.map((fi, k) => [fi, k]));
  const byName = new Map(file.map((b, i) => [b.name, i]));
  const bindQ = (b: { rot: number[]; pos: number[] }): Q => matQ(metroBoneLocal(b.rot, b.pos));
  // net1201: in Metro the character height is in bip01 (the pelvis is at zero relative to it), while the core has it in the pelvis (as in FC2 and native
  // X-Ray). So bip01 is decomposed: root = bip01 heading + its horizontal travel; pelvis = root⁻¹ ∘ bip01 ∘ pelvis.
  const pelF = file.findIndex((b) => b.name.toLowerCase() === 'bip01_pelvis');
  const yawOf = (q: Q): Q => qnorm([q[0], 0, q[2], 0]); // rotation about Y (Y up in Metro)
  const split = (bq: Q, bp: V, lq: Q, lp: V): { rq: Q; rp: V; pq: Q; pp: V } => {
    const rq = yawOf(bq), rp: V = [bp[0], 0, bp[2]];
    const wq = qnorm(qmul(bq, lq)), w = qrot(bq, lp), wp: V = [w[0] + bp[0], w[1] + bp[1], w[2] + bp[2]];
    const ri = conj(rq), pq = qnorm(qmul(ri, wq)), pp = qrot(ri, [wp[0] - rp[0], wp[1] - rp[1], wp[2] - rp[2]]);
    return { rq, rp, pq, pp };
  };
  const bindSplit = root >= 0 && pelF >= 0 ? split(bindQ(file[root]!), file[root]!.pos as V, bindQ(file[pelF]!), file[pelF]!.pos as V) : null;
  src = keep.map((fi) => {
    const b = file[fi]!, pi = byName.get(b.parent) ?? -1;
    const q = fi === pelF && bindSplit ? bindSplit.pq : bindQ(b), p = fi === pelF && bindSplit ? bindSplit.pp : (b.pos as V);
    return { name: b.name, parent: pi >= 0 && pi !== root ? newIdx.get(pi)! : -1, rot: pQ(q), pos: pV(p) } as DuniaSkelBone;
  });
  if (bindSplit) console.log(`Metro: bip01 разложен - таз в bind на высоте ${bindSplit.pp[1].toFixed(2)} м`);
  const folders = info.motionFolders;
  const motE = arc.entries.filter((e) => e.path.toLowerCase().endsWith('.motion') && folders.some((d) => { const p = e.path.toLowerCase(); return p.startsWith(d) || p.startsWith('motions/' + d) || p.includes('/' + d); }));
  console.log(`Metro: human.skeleton - ${file.length} костей, папки движений ${folders.join(', ')}, движений ${motE.length}`);
  clipSrc = motE.map((e) => ({ path: e.path, rel: e.path.replace(/\.motion$/i, ''), read: async () => {
    const m = parseMetroMotion(await arc.read(e), e.path, (fb) => fb);
    // net1205: 4A additive clips (`human/delta/…`): a key is a correction to the rest pose; into a pose: bind ∘ delta (rotation),
    // bind + delta (translation). Key 0 is nearly the rest pose; in X-Ray the reaction channel subtracts key 0 and gets the delta back.
    if (/(^|\/)delta(\/|_)/i.test(e.path)) for (const [fb, ch] of m.chan) {
      const b = file[fb]; if (!b) continue;
      const bq = bindQ(b), bp = b.pos as V;
      if (ch.rot) ch.rot = ch.rot.map(([k, q]) => [k, qnorm(qmul(bq, q as Q))]);
      if (ch.pos) ch.pos = ch.pos.map(([k, p]) => [k, [bp[0] + (p as V)[0], bp[1] + (p as V)[1], bp[2] + (p as V)[2]]]);
    }
    const a: MabAnim = { version: 0, duration: m.duration, rate: 30, keys: m.frames ?? 1, rootRot: null, rootPos: null, constRot: new Map(), rotKeys: new Map(), constPos: new Map(), posKeys: new Map() };
    const N = Math.max(1, m.frames ?? 1), at = <T,>(arr: Array<[number, T]> | null | undefined, k: number, d: T): T => (arr && arr.length ? arr[Math.min(k, arr.length - 1)]![1] : d);
    if (root >= 0 && pelF >= 0) { // root and pelvis per frame from bip01 and the pelvis (see split)
      const cr = m.chan.get(root), cp = m.chan.get(pelF);
      const rr: number[][] = [], rp: number[][] = [], pr: number[][] = [], pp: number[][] = [];
      for (let k = 0; k < N; k++) {
        const r = split(at(cr?.rot as Array<[number, Q]>, k, bindQ(file[root]!)), at(cr?.pos as Array<[number, V]>, k, file[root]!.pos as V),
          at(cp?.rot as Array<[number, Q]>, k, bindQ(file[pelF]!)), at(cp?.pos as Array<[number, V]>, k, file[pelF]!.pos as V));
        rr.push(pQ(r.rq)); rp.push(pV(r.rp)); pr.push(pQ(r.pq)); pp.push(pV(r.pp));
      }
      a.rootRot = rr; a.rootPos = rp;
      const kp = newIdx.get(pelF)!; a.rotKeys.set(kp, pr); a.posKeys.set(kp, pp);
    }
    for (const [fb, ch] of m.chan) {
      if (fb === root || fb === pelF) continue;
      const qs = (ch.rot ?? []).map(([, q]) => pQ(q as Q) as number[]), ps = ch.pos?.map(([, p]) => pV(p as V) as number[]) ?? [];
      const k = newIdx.get(fb); if (k === undefined) continue;
      if (qs.length > 1) a.rotKeys.set(k, qs); else if (qs.length) a.constRot.set(k, qs[0]!);
      if (ps.length > 1) a.posKeys.set(k, ps); else if (ps.length) a.constPos.set(k, ps[0]!);
    }
    return a;
  } }));
}
const srcIdx = new Map(src.map((b, i) => [b.name, i]));
const srcBindQ: Q[] = src.map((b) => pQ(qnorm(b.rot as Q)));
const srcBindP: V[] = src.map((b) => pV(b.pos as V));

// ---------------------------------------------------------------- target
const ab = readFileSync(OGFP);
const ogf = parseOGF(ab.buffer.slice(ab.byteOffset, ab.byteOffset + ab.byteLength) as ArrayBuffer);
const tgt = ogf.bones, tgtIdx = new Map(tgt.map((b, i) => [b.name.toLowerCase(), i]));
const xsk = new XraySkeleton(tgt);
// bindLocalV is stored by rows for a row vector; read as column-major it is the regular rotation matrix
const tgtBindQ: Q[] = tgt.map((_, i) => matQ(xsk.bindLocalV[i]!));
const tgtBindP: V[] = tgt.map((_, i) => [xsk.bindLocalV[i]![12]!, xsk.bindLocalV[i]![13]!, xsk.bindLocalV[i]![14]!]);
// Metro: bones with the same names as the stalker's (except the roots): the map by name match
// net1206: the 4A face (40 bn_* bones) → 4 stalker facial bones: jaw, eyeballs, eyelid (one for both eyes)
const METRO_FACE: Record<string, string> = { bn_jaw: 'jaw_1', bn_eyeball_l: 'eye_left', bn_eyeball_r: 'eye_right', bn_blink_upper_l: 'eyelid_1' };
const map: Record<string, string> = MAP ? JSON.parse(readFileSync(MAP, 'utf8')) : METRO ? { ...Object.fromEntries(src.map((b) => b.name).filter((n) => tgtIdx.has(n.toLowerCase()) && !/^(bip01|root_stalker)$/i.test(n)).map((n) => [n, n])), ...METRO_FACE } : DEFAULT_MAP;
const pairs: Array<[number, number]> = [];
for (const [s, t] of Object.entries(map)) { const si = srcIdx.get(s), ti = tgtIdx.get(t.toLowerCase()); if (si !== undefined && ti !== undefined) pairs.push([si, ti]); else console.log(`! карта: ${s} → ${t}: ${si === undefined ? 'нет в FC2' : 'нет в модели'}`); }
const legLen = (names: string[], idx: Map<string, number>, P: V[]) => names.reduce((s, n) => { const i = idx.get(n); return i === undefined ? s : s + Math.hypot(...P[i]!); }, 0);
const legRatio = legLen(['bip01_l_calf', 'bip01_l_foot'], tgtIdx, tgtBindP) / (legLen([SN.lcalf, SN.lfoot], srcIdx, srcBindP) || 1);
const rootT = tgtIdx.get(ROOT_TARGET) ?? -1, pelvisS = srcIdx.get(SN.pelvis) ?? 0;
// world bind poses of both rigs and the rotation G (about Y) aligning the pelvis axis (left thigh → right)
const worldOf = (par: number[], Lq: Q[], Lp: V[]): Array<{ q: Q; p: V }> => {
  // net1201: the bone order in the file need not go from parent to children (the Metro skeleton): world poses with memoization
  const w: Array<{ q: Q; p: V }> = [];
  const at = (i: number): { q: Q; p: V } => {
    if (w[i]) return w[i]!;
    const pa = par[i]!;
    if (pa < 0) return (w[i] = { q: Lq[i]!, p: Lp[i]! });
    const P = at(pa), r = qrot(P.q, Lp[i]!);
    return (w[i] = { q: qnorm(qmul(P.q, Lq[i]!)), p: [r[0] + P.p[0], r[1] + P.p[1], r[2] + P.p[2]] });
  };
  for (let i = 0; i < par.length; i++) at(i);
  return w;
};
const srcPar = src.map((b) => b.parent), tgtPar = tgt.map((b) => b.parent);
const srcBindW = worldOf(srcPar, srcBindQ, srcBindP), tgtBindW = worldOf(tgtPar, tgtBindQ, tgtBindP);
const hipAxis = (idx: Map<string, number>, W: Array<{ q: Q; p: V }>, l: string, r: string): V | null => { const a = idx.get(l), b = idx.get(r); if (a === undefined || b === undefined) return null; return [W[a]!.p[0] - W[b]!.p[0], 0, W[a]!.p[2] - W[b]!.p[2]]; };
const hs = hipAxis(srcIdx, srcBindW, SN.lthigh, SN.rthigh), ht = hipAxis(tgtIdx, tgtBindW, 'bip01_l_thigh', 'bip01_r_thigh');
const yaw = hs && ht ? Math.atan2(ht[0], ht[2]) - Math.atan2(hs[0], hs[2]) : 0;
const Gb: Q = [Math.cos(yaw / 2), 0, Math.sin(yaw / 2), 0], Gbi = conj(Gb); // from the bind pose: for the target's reference pose (refW)
// G for animation frames is below, after the Yb correction (FC2 animations face differently from .skeleton: another −90° of heading)
let G: Q = Gb, Gi: Q = conj(Gb);
/** Minimal rotation mapping unit vector a to b. */
const aimQ = (a: V, b: V): Q => {
  const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  if (d < -0.999999) { const ax: V = Math.abs(a[0]) < 0.9 ? [0, -a[2], a[1]] : [-a[1], a[0], 0]; const l = Math.hypot(...ax) || 1; return [0, ax[0] / l, ax[1] / l, ax[2] / l]; }
  return qnorm([1 + d, a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]);
};
const boneDir = (q: Q): V => qrot(q, [1, 0, 0]);
// the target reference pose: bind, turned so the bone axes point as in FC2 (in the X-Ray system, after G)
const srcOf = new Map<number, number>(pairs.map(([si, ti]) => [ti, si]));
const tgtRefW: Q[] = tgt.map((_, ti) => { const si = srcOf.get(ti); if (si === undefined || !/^bip01/i.test(tgt[ti]!.name)) return tgtBindW[ti]!.q; /* net1206: the face (jaw, eyes, eyelid) without the bone-axis turn */ return qnorm(qmul(aimQ(boneDir(tgtBindW[ti]!.q), qrot(Gb, boneDir(srcBindW[si]!.q))), tgtBindW[ti]!.q)); });
console.log(`совмещение ригов: поворот G по bind ${(yaw * 180 / Math.PI).toFixed(1)}°`);
{ // net1201: source mirroring check (Metro): both rigs' triple (thigh L−R, up, forward along the toe) has the same sign
  const toe = (idx: Map<string, number>, W: Array<{ q: Q; p: V }>, n: string, f: string) => { const a = idx.get(n), b = idx.get(f); return a === undefined || b === undefined ? null : [W[b]!.p[0] - W[a]!.p[0], W[b]!.p[1] - W[a]!.p[1], W[b]!.p[2] - W[a]!.p[2]] as V; };
  const sTo = toe(srcIdx, srcBindW, METRO ? 'bip01_l_foot' : 'L Foot', METRO ? 'bip01_l_toe0' : 'L Toe'), tTo = toe(tgtIdx, tgtBindW, 'bip01_l_foot', 'bip01_l_toe0');
  const tri = (h: V | null, f: V | null) => (h && f ? Math.sign(h[0] * f[2] - h[2] * f[0]) : 0); // the sign of (thigh × forward) along the vertical
  const sh = srcIdx.get(SN.lthigh), sr = srcIdx.get(SN.rthigh);
  const hS = sh !== undefined && sr !== undefined ? [srcBindW[sh]!.p[0] - srcBindW[sr]!.p[0], srcBindW[sh]!.p[1] - srcBindW[sr]!.p[1], srcBindW[sh]!.p[2] - srcBindW[sr]!.p[2]] as V : null; // srcBindW is already in X-Ray axes
  const sgS = tri(hS, sTo), sgT = tri(ht, tTo);
  console.log(`зеркальность: источник ${sgS}, X-Ray ${sgT}${sgS && sgT && sgS !== sgT ? ' - РАЗНАЯ: источник зеркален, перенос поменяет лево/право (нужна поправка)' : ' - совпадает'}`);
}
const YAW_OPT = opt('--yaw', ''); // manual animation heading correction relative to bind, degrees (otherwise from the first standing clip)
/** Source world poses at frame t without the root track (for estimating the heading). */
function srcWorldAt(a: MabAnim, t: number): Array<{ q: Q; p: V }> {
  const sq: Q[] = srcBindQ.map((q) => q.slice() as Q), sp: V[] = srcBindP.map((p) => p.slice() as V);
  for (let si = 0; si < src.length; si++) { const q = sampleQ(a, si, t), p = sampleP(a, si, t); if (q) sq[si] = pQ(q); if (p) sp[si] = pV(p); }
  return worldOf(srcPar, sq, sp);
}
/** Heading of FC2 animations relative to the .skeleton bind (Yb): from the pelvis axis of a standing clip at frame 0. Folded into G. */
function applyBaseYaw(a: MabAnim | null, from: string): void {
  let yb = 0;
  if (YAW_OPT) yb = parseFloat(YAW_OPT) * Math.PI / 180;
  else if (a && hs) {
    const w = srcWorldAt(a, 0), l = srcIdx.get(SN.lthigh)!, r = srcIdx.get(SN.rthigh)!;
    const ha: V = [w[l]!.p[0] - w[r]!.p[0], w[l]!.p[1] - w[r]!.p[1], w[l]!.p[2] - w[r]!.p[2]];
    yb = Math.atan2(ha[0], ha[2]) - Math.atan2(hs[0], hs[2]);
  }
  const Yb: Q = [Math.cos(yb / 2), 0, Math.sin(yb / 2), 0];
  G = qnorm(qmul(Gb, conj(Yb))); Gi = conj(G);
  console.log(`курс анимаций к bind: ${(yb * 180 / Math.PI).toFixed(1)}° (${from}); G для кадров ${(2 * Math.atan2(G[2], G[0]) * 180 / Math.PI).toFixed(1)}°`);
}
console.log(`FC2 костей ${src.length}, X-Ray ${tgt.length}, пар ${pairs.length}, ноги ${legRatio.toFixed(3)}`);

// ---------------------------------------------------------------- retarget
const FPS = 30;
function sampleQ(a: MabAnim, b: number, t: number): Q | null {
  const keys = a.rotKeys.get(b);
  if (keys) { const f = Math.min(t * a.rate, keys.length - 1), k = Math.floor(f), k2 = Math.min(k + 1, keys.length - 1); return nlerp(keys[k] as Q, keys[k2] as Q, f - k); }
  const c = a.constRot.get(b); return c ? qnorm(c as Q) : null;
}
function sampleP(a: MabAnim, b: number, t: number): V | null {
  const keys = a.posKeys.get(b);
  if (keys) { const f = Math.min(t * a.rate, keys.length - 1), k = Math.floor(f), k2 = Math.min(k + 1, keys.length - 1); return lerp(keys[k] as V, keys[k2] as V, f - k); }
  const c = a.constPos.get(b); return c ? (c as V) : null;
}
/** Footstep marks (as in the natives: "Left foot", "Right foot", support intervals in seconds): the foot is below its clip minimum
 *  + 6 cm and the horizontal speed is < 0.6 m/s. Needed by clips with esmUseFootSteps: IK places the feet by them. */
function footMarks(foot: Array<Array<V>>, frames: number): Array<{ name: string; intervals: Array<[number, number]> }> {
  return ['Left foot', 'Right foot'].map((name, k) => {
    const P = foot[k]!, minY = Math.min(...P.map((p) => p[1])), iv: Array<[number, number]> = [];
    let start = -1;
    for (let f = 0; f <= frames; f++) {
      let planted = false;
      if (f < frames) {
        const a = P[Math.max(0, f - 1)]!, b = P[Math.min(frames - 1, f + 1)]!, dt = (Math.min(frames - 1, f + 1) - Math.max(0, f - 1)) / FPS;
        const v = dt > 0 ? Math.hypot(b[0] - a[0], b[2] - a[2]) / dt : 0;
        planted = P[f]![1] < minY + 0.06 && v < 0.6;
      }
      if (planted && start < 0) start = f;
      if (!planted && start >= 0) { if (f - start >= 2) iv.push([start / FPS, (f - 1) / FPS]); start = -1; }
    }
    return { name, intervals: iv };
  });
}
function retarget(name: string, a: MabAnim, allowRootMover = true, inPlace = false): { motion: XrayMotion; report: string; rootMover: boolean; marks: ReturnType<typeof footMarks> } {
  const frames = Math.max(2, Math.round(a.duration * FPS) + 1);
  const rot: Int16Array[] = tgt.map(() => new Int16Array(frames * 4));
  const trans: Float32Array[] = tgt.map(() => new Float32Array(frames * 3));
  const nRoot = Math.max(a.rootPos?.length ?? 0, a.rootRot?.length ?? 0);
  const r0: Q = (a.rootRot?.[0] as Q | undefined) ?? [1, 0, 0, 0], p0: V = (a.rootPos?.[0] as V | undefined) ?? [0, 0, 0];
  const rootAt = (t: number): { q: Q; p: V } => {
    if (nRoot < 1) return { q: [1, 0, 0, 0], p: [0, 0, 0] };
    const f = Math.min(t * a.rate, nRoot - 1), k = Math.floor(f), k2 = Math.min(k + 1, nRoot - 1), u = f - k;
    const rk = nlerp((a.rootRot?.[k] as Q | undefined) ?? r0, (a.rootRot?.[k2] as Q | undefined) ?? r0, u);
    const pk = lerp((a.rootPos?.[k] as V | undefined) ?? p0, (a.rootPos?.[k2] as V | undefined) ?? p0, u);
    return { q: rk, p: pk };
  };
  let minFoot = Infinity, minPelvis = Infinity, maxPelvis = -Infinity;
  const foot: Array<Array<V>> = [[], []];
  // root travel over the clip (from the .mab root track) decides whether it is a root mover
  let travel = 0;
  if (nRoot > 1) { const e = rootAt(a.duration); const d = qrot(conj(r0), [e.p[0] - p0[0], e.p[1] - p0[1], 0]); travel = Math.hypot(d[0], d[1]); }
  const rootMover = allowRootMover && travel >= ROOT_MOVE;
  for (let f = 0; f < frames; f++) {
    const t = Math.min(f / FPS, a.duration);
    // source: local poses of the frame (no key = bind), the pelvis with the root track D(k) on top
    const sq: Q[] = srcBindQ.map((q) => q.slice() as Q), sp: V[] = srcBindP.map((p) => p.slice() as V);
    for (let si = 0; si < src.length; si++) { const q = sampleQ(a, si, t), p = sampleP(a, si, t); if (q) sq[si] = pQ(q); if (p) sp[si] = pV(p); }
    const lpS = sampleP(a, pelvisS, t); // absolute pelvis position in the animation frame (Z up)
    const hSrc = tgtBindP[rootT >= 0 ? rootT : 0]![1] / (legRatio || 1); // .skeleton has no height (the pelvis is at the origin): taken from the stalker
    const pel: V = lpS ?? [0, 0, hSrc];
    let D: Q = [1, 0, 0, 0], pelPos: V = pel, rootRel: V = [0, 0, 0];
    if (nRoot > 0) {
      const r = rootAt(t);
      D = qmul(conj(r0), r.q);
      const dt: V = [r.p[0] - p0[0], r.p[1] - p0[1], r.p[2] - p0[2]];
      const rel = qrot(conj(r0), dt), rp = qrot(D, pel);
      rootRel = rel;
      pelPos = [rel[0] + rp[0], rel[1] + rp[1], rel[2] + rp[2]];
      if (inPlace) { D = [1, 0, 0, 0]; rootRel = [0, 0, 0]; pelPos = pel; } // in-place cycle: root travel and heading removed
    }
    sq[pelvisS] = qnorm(qmul(pQ(D), sq[pelvisS]!)); sp[pelvisS] = pV(pelPos);
    const srcW = worldOf(srcPar, sq, sp);
    // target: world rotations = G·Δw·G⁻¹·refW for mapped bones; the rest keep the local bind
    const lq: Q[] = tgtBindQ.map((q) => q.slice() as Q), lp: V[] = tgtBindP.map((p) => p.slice() as V);
    const tw: Q[] = [];
    // the model root (root_stalker) and bip01: for a root mover the root carries D(k) and the horizontal travel, otherwise everything is zero
    const rootM = tgtPar[rootT]! >= 0 ? tgtPar[rootT]! : rootT; // the model's root bone (the parent of bip01)
    const pelT = tgtIdx.get('bip01_pelvis') ?? -1;
    const pw = qrot(G, pV(pelPos)); const pelW: V = [pw[0] * legRatio, pw[1] * legRatio, pw[2] * legRatio]; // the pelvis in the world
    // the root carries only yaw (heading): the game object must stay upright (the roll/pitch of D(k) in a fall goes to the pelvis),
    // otherwise the stalker's XFORM tilts and the logic throws exceptions (xrFrame fc2_fall_0: "error in stalker…" every frame)
    const rq: Q = rootMover ? (() => { const fq = qnorm(qmul(G, qmul(pQ(D), Gi))), fw = qrot(fq, [0, 0, 1]), y = Math.atan2(fw[0], fw[2]); return [Math.cos(y / 2), 0, Math.sin(y / 2), 0] as Q; })() : [1, 0, 0, 0];
    const rtp: V = rootMover ? (() => { const r = qrot(G, pV(rootRel)); return [r[0] * legRatio, 0, r[2] * legRatio] as V; })() : [0, 0, 0];
    const tp: V[] = tgtBindP.map((p) => p.slice() as V); // world positions for the root/bip01/pelvis are computed explicitly
    for (let ti = 0; ti < tgt.length; ti++) {
      const par = tgtPar[ti]!, si = srcOf.get(ti);
      if (ti === rootM) { tw[ti] = rq; lp[ti] = rtp; continue; }
      if (ti === rootT) { tw[ti] = rq; lp[ti] = [0, 0, 0]; continue; }
      if (si !== undefined) tw[ti] = qnorm(qmul(qmul(G, qmul(qmul(srcW[si]!.q, conj(srcBindW[si]!.q)), Gbi)), tgtRefW[ti]!)); // G·Δw·Gb⁻¹·refW: on the left G with the animation heading correction, on the right Gb of the bind pose (refW is built from Gb)
      else tw[ti] = par < 0 ? tgtBindQ[ti]! : qnorm(qmul(tw[par]!, tgtBindQ[ti]!));
      lq[ti] = par < 0 ? tw[ti]! : qnorm(qmul(conj(tw[par]!), tw[ti]!));
      if (ti === pelT) { const d: V = [pelW[0] - rtp[0], pelW[1] - rtp[1], pelW[2] - rtp[2]]; lp[ti] = qrot(conj(rq), d); }
    }
    void tp;
    // writing + report (world foot and pelvis heights)
    const world: Array<{ q: Q; p: V }> = [];
    for (let i = 0; i < tgt.length; i++) {
      const par = tgt[i]!.parent;
      world[i] = par < 0 ? { q: lq[i]!, p: lp[i]! } : { q: qnorm(qmul(world[par]!.q, lq[i]!)), p: (() => { const r = qrot(world[par]!.q, lp[i]!); return [r[0] + world[par]!.p[0], r[1] + world[par]!.p[1], r[2] + world[par]!.p[2]] as V; })() };
      const qw = conj(lq[i]!); // X-Ray: Fmatrix::rotation(q) is a matrix for a row vector, i.e. the inverse rotation
      const q16 = quantRot([qw[1], qw[2], qw[3], qw[0]]);
      rot[i]!.set(q16, f * 4); trans[i]!.set(lp[i]!, f * 3);
    }
    ['bip01_l_foot', 'bip01_r_foot'].forEach((n, k) => { const i = tgtIdx.get(n); if (i !== undefined) { minFoot = Math.min(minFoot, world[i]!.p[1]); foot[k]!.push(world[i]!.p); } });
    const pi = tgtIdx.get('bip01_pelvis'); if (pi !== undefined) { minPelvis = Math.min(minPelvis, world[pi]!.p[1]); maxPelvis = Math.max(maxPelvis, world[pi]!.p[1]); }
  }
  const tracks: XrayTrack[] = tgt.map((_, i) => ({ rot: rot[i]!, trans: trans[i]!, constT: false }));
  const motion: XrayMotion = { kind: 'xray', name, frames, tracks, duration: frames / FPS };
  return { motion, rootMover, marks: footMarks(foot, frames), report: `${name}: кадров ${frames}, стопы min y ${minFoot.toFixed(2)}, таз y ${minPelvis.toFixed(2)}–${maxPelvis.toFixed(2)}${rootMover ? `, ход ${travel.toFixed(2)} м (root mover)` : ''}` };
}

// ---------------------------------------------------------------- clips
const re = new RegExp(CLIPS, 'i');
const clips = clipSrc.filter((e) => re.test(e.rel));
const picked = LIMIT > 0 ? clips.slice(0, LIMIT) : clips;
// heading correction: the first standing clip (pelvis above 0.6 m at frame 0, the pelvis axis horizontal)
{
  let ref: MabAnim | null = null, refName = 'нет стоячего клипа - без поправки';
  for (const e of picked) {
    try {
      const a = await e.read();
      const w = srcWorldAt(a, 0), l = srcIdx.get(SN.lthigh)!, r = srcIdx.get(SN.rthigh)!;
      const pel = sampleP(a, pelvisS, 0), hy = Math.abs(w[l]!.p[1] - w[r]!.p[1]), hxz = Math.hypot(w[l]!.p[0] - w[r]!.p[0], w[l]!.p[2] - w[r]!.p[2]);
      if (pel && pel[2] > 0.6 && hy < 0.3 * hxz) { ref = a; refName = e.rel; break; }
    } catch { /* could not parse: next */ }
  }
  applyBaseYaw(ref, refName);
}
console.log(`клипов по «${CLIPS}»: ${clips.length}${LIMIT ? `, берём ${picked.length}` : ''}`);
mkdirSync(OUT, { recursive: true });
const motions: Array<{ motion: XrayMotion; def: OmfMotionDef }> = [];
const report: string[] = [];
const seen = new Set<string>();
const lua: Record<string, string[]> = { into: [], idle: [], out: [] };
for (const e of picked) {
  const rel = e.rel;
  let short = rel.split('/').pop()!;
  short = short.replace(/^(1st|3rd|mul|3d)ge_(fulb|uppb|lowb|syns|synm|gest)_/, '').replace(/_[+-]\d{3}(fw|lt|rt|bk)/, '').replace(/_(nowep|sedea|seade|prak\d)/, '').replace(/_i1$|_l1$|_ph$/, '');
  const slot = applySlot(rel);
  let name = (slot ? slot.name : PREFIX + short).toLowerCase().replace(/[^a-z0-9_]/g, '_');
  for (let k = 2; seen.has(name); k++) name = `${slot ? slot.name : PREFIX + short}_${k}`.toLowerCase();
  seen.add(name);
  try {
    const a = await e.read();
    const r = retarget(name, a, slot?.rootMover !== false, slot?.inPlace === true);
    const def: OmfMotionDef = slot ? { ...slot.def } : { flags: 0, boneOrPart: 65535 };
    if (r.rootMover) def.flags = (def.flags ?? 0) | ESM.ROOT_MOVER;
    if ((def.flags ?? 0) & ESM.USE_FOOT_STEPS) def.marks = r.marks;
    motions.push({ motion: r.motion, def });
    if (slot?.lua) lua[slot.lua]!.push(name);
    report.push(r.report + (slot ? ` ← ${rel}` : ''));
  } catch (err) { report.push(`! ${e.path}: ${(err as Error).message}`); }
}
// body parts as in the model (from its .omf set): then part in the descriptions and partition match the natives
let parts: Array<{ name: string; bones: string[] }> | undefined;
if (PARTS) {
  const pb = readFileSync(PARTS), pab = pb.buffer.slice(pb.byteOffset, pb.byteOffset + pb.byteLength) as ArrayBuffer;
  const pc = readChunks(pab, 0, pab.byteLength).find((x) => x.id === OGF.S_SMPARAMS);
  const sm = pc ? parseSMParams(pab, pc) : null;
  if (sm) parts = sm.parts.map((p) => ({ name: p.name, bones: p.bones.filter((b) => tgtIdx.has(b.toLowerCase())) }));
}
const omf = writeOMF({ bones: tgt.map((b) => b.name), parts, motions });
// the "wounded" state for state_mgr_animation_list.script (xr_wounded): entry = falling, cycle = lying, exit = getting up
if (lua.idle!.length) {
  const L = (xs: string[]) => xs.map((x) => `"${x}"`).join(', ');
  const st = `\t\twounded_fc2 = { prop = { maxidle = 5, sumidle = 10, rnd = 70 },\n\t\t\tinto = { [0] = {${L(lua.into!.length ? lua.into! : [lua.idle![0]!])}} },\n\t\t\tout = { [0] = {${L(lua.out!.length ? lua.out! : [lua.idle![0]!])}} },\n\t\t\tidle = { [0] = "${lua.idle![0]}" },\n\t\t\trnd = { [0] = {${L(lua.idle!.slice(1))}} } },\n`;
  writeFileSync(join(OUT, 'state_mgr_animation_list_fc2.lua'), '-- вставить в таблицу animations state_mgr_animation_list.script (net1195); выбор состояния - wounded_state = wounded_fc2 в логике\n' + st);
}
const omfPath = join(OUT, `${PREFIX.replace(/_$/, '') || 'fc2'}_animation.omf`);
writeFileSync(omfPath, omf);
writeFileSync(join(OUT, 'retarget_report.txt'), report.join('\n') + '\n');
if (!existsSync(join(OUT, 'bone_map.json'))) writeFileSync(join(OUT, 'bone_map.json'), JSON.stringify(map, null, 1));
console.log(`написано: ${omfPath} (${motions.length} движений, ${omf.length} байт); отчёт ${join(OUT, 'retarget_report.txt')}`);
if (REPORT) console.log(report.join('\n'));
