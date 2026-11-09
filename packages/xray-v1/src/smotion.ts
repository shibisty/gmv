// X-Ray SDK animations (ActorEditor): .skl (chunk 0x1200 with one animation), .skls (u32 count + animations in sequence),
// the same inside .object (chunk 0x0916). Animation (CSMotion, versions 6–7): name, u32 first and last frame, f32 FPS,
// u16 version, u8 flags (1 = an effect on one bone), u16 bone/part (0xFFFF = the whole body), f32 speed, accrue, falloff, power,
// u16 bone count; bone: name, u8 flags, 6 envelopes (position X, Y, Z; rotations H, P, B). Envelope (as in LightWave):
// u8×2 pre/post behavior, u16 keys; key: f32 value, f32 time (s), u8 shape (0 TCB, 1 Hermite, 2 Bezier, 3 linear,
// 4 stepped, 5 Bezier-2), except stepped, 7 u16 numbers in [−32, 32]: tension, continuity, bias, parameters ×4.
// Since version 7, marks (a name up to "\r\n", u32 count, f32×2 intervals). Bone pose: Fmatrix::setXYZi(P, H, B) + position.
import { XRAY_FX_PART } from './motion';
import type { XrayMotion, XrayTrack } from './motion';

export interface EnvKey { value: number; time: number; shape: number; tension: number; continuity: number; bias: number; param: number[] }
export interface Envelope { behavior: [number, number]; keys: EnvKey[] }
export interface SMotion {
  name: string; frameStart: number; frameEnd: number; fps: number; version: number;
  flags: number; boneOrPart: number; speed: number;
  bones: Array<{ name: string; flags: number; envs: Envelope[] }>;
}

class R {
  readonly dv: DataView;
  constructor(readonly u: Uint8Array, public p: number, readonly end: number) { this.dv = new DataView(u.buffer, u.byteOffset, u.byteLength); }
  need(n: number) { if (this.p + n > this.end) throw new Error('Анимация SDK обрезана'); }
  u8() { this.need(1); return this.u[this.p++]!; }
  u16() { this.need(2); const v = this.dv.getUint16(this.p, true); this.p += 2; return v; }
  u32() { this.need(4); const v = this.dv.getUint32(this.p, true); this.p += 4; return v; }
  f32() { this.need(4); const v = this.dv.getFloat32(this.p, true); this.p += 4; return v; }
  q16() { return -32 + (this.u16() * 64) / 65535; }
  sz() { const e = this.u.indexOf(0, this.p); if (e < 0 || e >= this.end) throw new Error('Анимация SDK: строка не закрыта'); const s = new TextDecoder('latin1').decode(this.u.subarray(this.p, e)); this.p = e + 1; return s; }
  line() { while (this.p < this.end && this.u[this.p] !== 10) this.p++; this.p++; }
}

function readEnvelope(r: R): Envelope {
  const behavior: [number, number] = [r.u8(), r.u8()], n = r.u16(), keys: EnvKey[] = [];
  for (let i = 0; i < n; i++) {
    const value = r.f32(), time = r.f32(), shape = r.u8();
    const k: EnvKey = { value, time, shape, tension: 0, continuity: 0, bias: 0, param: [0, 0, 0, 0] };
    if (shape !== 4) { k.tension = r.q16(); k.continuity = r.q16(); k.bias = r.q16(); k.param = [r.q16(), r.q16(), r.q16(), r.q16()]; }
    keys.push(k);
  }
  return { behavior, keys };
}

function readSMotion(r: R): SMotion {
  const name = r.sz(), frameStart = r.u32(), frameEnd = r.u32(), fps = r.f32(), version = r.u16();
  if (version < 6) throw new Error(`Анимация SDK версии ${version} не поддерживается (нужна 6–7)`);
  const flags = r.u8(), boneOrPart = r.u16(), speed = r.f32();
  r.f32(); r.f32(); r.f32(); // accrue, falloff, power
  const nb = r.u16(), bones: SMotion['bones'] = [];
  for (let b = 0; b < nb; b++) {
    const bn = r.sz(), bf = r.u8(), envs: Envelope[] = [];
    for (let c = 0; c < 6; c++) envs.push(readEnvelope(r));
    bones.push({ name: bn, flags: bf, envs });
  }
  if (version >= 7) { const nm = r.u32(); for (let i = 0; i < nm; i++) { r.line(); const k = r.u32(); r.p += k * 8; } }
  return { name, frameStart, frameEnd, fps, version, flags, boneOrPart, speed, bones };
}

/** Animation list: u32 count + animations (.skls, .object chunk 0x0916). */
export function parseSMotions(u: Uint8Array): SMotion[] {
  const r = new R(u, 0, u.length), n = r.u32(), out: SMotion[] = [];
  for (let i = 0; i < n; i++) out.push(readSMotion(r));
  return out;
}

/** .skl: chunk 0x1200 with one animation. */
export function parseSkl(u: Uint8Array): SMotion {
  const dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
  if (u.length < 8 || dv.getUint32(0, true) !== 0x1200) throw new Error('Не .skl (нет чанка 0x1200)');
  return readSMotion(new R(u, 8, Math.min(u.length, 8 + dv.getUint32(4, true))));
}

// ---- envelopes (evalEnvelope from the LightWave SDK, as in xrCore/envelope.cpp) ----
function outgoing(keys: EnvKey[], i: number): number {
  const k0 = keys[i]!, k1 = keys[i + 1]!, prev = keys[i - 1];
  switch (k0.shape) {
    case 0: {
      const a = (1 - k0.tension) * (1 + k0.continuity) * (1 + k0.bias), b = (1 - k0.tension) * (1 - k0.continuity) * (1 - k0.bias), d = k1.value - k0.value;
      return prev ? ((k1.time - k0.time) / (k1.time - prev.time)) * (a * (k0.value - prev.value) + b * d) : b * d;
    }
    case 3: { const d = k1.value - k0.value; return prev ? ((k1.time - k0.time) / (k1.time - prev.time)) * (k0.value - prev.value + d) : d; }
    case 1: case 2: return prev ? k0.param[1]! * ((k1.time - k0.time) / (k1.time - prev.time)) : k0.param[1]!;
    case 5: { const o = k0.param[3]! * (k1.time - k0.time); return Math.abs(k0.param[2]!) > 1e-5 ? o / k0.param[2]! : o * 1e5; }
    default: return 0;
  }
}
function incoming(keys: EnvKey[], i: number): number {
  const k0 = keys[i - 1]!, k1 = keys[i]!, next = keys[i + 1];
  switch (k1.shape) {
    case 0: {
      const a = (1 - k1.tension) * (1 - k1.continuity) * (1 + k1.bias), b = (1 - k1.tension) * (1 + k1.continuity) * (1 - k1.bias), d = k1.value - k0.value;
      return next ? ((k1.time - k0.time) / (next.time - k0.time)) * (b * (next.value - k1.value) + a * d) : a * d;
    }
    case 3: { const d = k1.value - k0.value; return next ? ((k1.time - k0.time) / (next.time - k0.time)) * (next.value - k1.value + d) : d; }
    case 1: case 2: return next ? k1.param[0]! * ((k1.time - k0.time) / (next.time - k0.time)) : k1.param[0]!;
    case 5: { const o = k1.param[1]! * (k1.time - k0.time); return Math.abs(k1.param[0]!) > 1e-5 ? o / k1.param[0]! : o * 1e5; }
    default: return 0;
  }
}
/** Bezier-2: a curve over time, the parameter is found by bisection. */
function bez2(k0: EnvKey, k1: EnvKey, time: number): number {
  const x0 = k0.time, x1 = k0.time + (k0.shape === 5 ? k0.param[2]! : (k1.time - k0.time) / 3), x3 = k1.time, x2 = k1.time + (k1.shape === 5 ? k1.param[0]! : -(k1.time - k0.time) / 3);
  const y0 = k0.value, y1 = k0.value + (k0.shape === 5 ? k0.param[3]! : outgoing([k0, k1], 0) / 3), y3 = k1.value, y2 = k1.value + (k1.shape === 5 ? k1.param[1]! : -incoming([k0, k1], 1) / 3);
  const cub = (a: number, b: number, c: number, d: number, t: number) => { const s = 1 - t; return s * s * s * a + 3 * s * s * t * b + 3 * s * t * t * c + t * t * t * d; };
  let lo = 0, hi = 1, t = 0.5;
  for (let i = 0; i < 30; i++) { t = (lo + hi) / 2; if (cub(x0, x1, x2, x3, t) < time) lo = t; else hi = t; }
  return cub(y0, y1, y2, y3, t);
}

export function evalEnvelope(env: Envelope, time: number): number {
  const K = env.keys;
  if (!K.length) return 0;
  if (K.length === 1) return K[0]!.value;
  const s = K[0]!, e = K[K.length - 1]!;
  if (time < s.time) {
    if (env.behavior[0] === 0) return 0;
    if (env.behavior[0] === 2 && e.time > s.time) time = s.time + ((((time - s.time) % (e.time - s.time)) + (e.time - s.time)) % (e.time - s.time));
    else return s.value;
  } else if (time > e.time) {
    if (env.behavior[1] === 0) return 0;
    if (env.behavior[1] === 2 && e.time > s.time) time = s.time + ((time - s.time) % (e.time - s.time));
    else return e.value;
  }
  let k = 0;
  while (k + 2 < K.length && time > K[k + 1]!.time) k++;
  const k0 = K[k]!, k1 = K[k + 1]!;
  if (time <= k0.time) return k0.value;
  if (time >= k1.time) return k1.value;
  const t = (time - k0.time) / (k1.time - k0.time);
  switch (k1.shape) {
    case 0: case 1: case 2: {
      const out = outgoing(K, k), inn = incoming(K, k + 1), t2 = t * t, t3 = t2 * t;
      const h2 = 3 * t2 - 2 * t3, h1 = 1 - h2, h4 = t3 - t2, h3 = h4 - t2 + t;
      return h1 * k0.value + h2 * k1.value + h3 * out + h4 * inn;
    }
    case 5: return bez2(k0, k1, time);
    case 3: return k0.value + t * (k1.value - k0.value);
    case 4: return k0.value;
    default: return 0;
  }
}

/** Quaternion from a rotation matrix (rows, as in the X-Ray skeleton's quatLocal). */
export function quatOfRows(o: ArrayLike<number>): [number, number, number, number] {
  const tr = o[0]! + o[5]! + o[10]!;
  let x: number, y: number, z: number, w: number;
  if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; w = s / 4; x = (o[9]! - o[6]!) / s; y = (o[2]! - o[8]!) / s; z = (o[4]! - o[1]!) / s; }
  else if (o[0]! > o[5]! && o[0]! > o[10]!) { const s = Math.sqrt(1 + o[0]! - o[5]! - o[10]!) * 2; x = s / 4; w = (o[9]! - o[6]!) / s; y = (o[1]! + o[4]!) / s; z = (o[2]! + o[8]!) / s; }
  else if (o[5]! > o[10]!) { const s = Math.sqrt(1 + o[5]! - o[0]! - o[10]!) * 2; y = s / 4; w = (o[2]! - o[8]!) / s; x = (o[1]! + o[4]!) / s; z = (o[6]! + o[9]!) / s; }
  else { const s = Math.sqrt(1 + o[10]! - o[0]! - o[5]!) * 2; z = s / 4; w = (o[4]! - o[1]!) / s; x = (o[2]! + o[8]!) / s; y = (o[6]! + o[9]!) / s; }
  return [x, y, z, w];
}

/**
 * SDK animation → X-Ray tracks per model bone (by name): envelopes are evaluated at every frame, the rotation (setXYZi)
 * is converted to a quaternion. local(rot, pos, out) is the bone matrix from angles, as for this skeleton's bind pose.
 */
export function smotionToXray(sm: SMotion, boneNames: readonly string[], local: (rot: number[], pos: number[], o: Float32Array) => void, parts: Array<{ name: string; bones: string[] }> = []): XrayMotion {
  const frames = Math.max(1, sm.frameEnd - sm.frameStart), fps = sm.fps > 0 ? sm.fps : 30;
  const idx = new Map(boneNames.map((n, i) => [n.toLowerCase(), i]));
  const tracks: XrayTrack[] = [], M = new Float32Array(16);
  for (const b of sm.bones) {
    const bi = idx.get(b.name.toLowerCase());
    if (bi === undefined) continue;
    const rot = new Int16Array(frames * 4), trans = new Float32Array(frames * 3);
    let px = 0, py = 0, pz = 0, pw = 1;
    for (let f = 0; f < frames; f++) {
      const t = (sm.frameStart + f) / fps, E = b.envs;
      const T = [evalEnvelope(E[0]!, t), evalEnvelope(E[1]!, t), evalEnvelope(E[2]!, t)];
      local([evalEnvelope(E[4]!, t), evalEnvelope(E[3]!, t), evalEnvelope(E[5]!, t)], T, M);
      let [x, y, z, w] = quatOfRows(M);
      if (x * px + y * py + z * pz + w * pw < 0) { x = -x; y = -y; z = -z; w = -w; } // no sign jumps between frames
      [px, py, pz, pw] = [x, y, z, w];
      rot[f * 4] = Math.round(x * 32767); rot[f * 4 + 1] = Math.round(y * 32767); rot[f * 4 + 2] = Math.round(z * 32767); rot[f * 4 + 3] = Math.round(w * 32767);
      trans.set(T, f * 3);
    }
    tracks[bi] = { rot, trans };
  }
  const m: XrayMotion = { kind: 'xray', name: sm.name, frames, duration: frames / fps, tracks };
  // body part or effect bone, as for OGF animations
  if (sm.flags & 1) {
    const t = tracks[sm.boneOrPart];
    if (t) { m.tracks = []; m.tracks[sm.boneOrPart] = t; m.part = XRAY_FX_PART; }
  } else if (sm.boneOrPart !== 0xffff && parts.length > 1 && parts[sm.boneOrPart]) {
    const p = parts[sm.boneOrPart]!, keep: XrayTrack[] = [];
    for (const n of p.bones) { const i = idx.get(n.toLowerCase()); if (i !== undefined && tracks[i]) keep[i] = tracks[i]!; }
    m.tracks = keep; m.part = p.name;
  }
  return m;
}
