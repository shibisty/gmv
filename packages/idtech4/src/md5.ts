// id Tech 4: Doom 3 / Quake 4 MD5 — skeleton (.md5mesh) and animations (.md5anim).
import { cstr, decodeText } from '@gmvjs/core/binary';
import { boundsOf, computeNormals, makeIndices, skinnedBounds, sumTris } from '@gmvjs/core/geometry';
import { mulCol, quatMat, rigidInv } from '@gmvjs/core/math';
import { NodeSkeleton, type SkeletonNode } from '@gmvjs/core/skeleton';
import type { Mesh, Model, Motion, NodeChannel, NodeMotion, VertexMotion } from '@gmvjs/core/types';


// ---------- Doom 3 / Quake 4: MD5 ----------
const JOINT = /^"([^"]+)"\s+(-?\d+)\s+\(\s*(\S+)\s+(\S+)\s+(\S+)\s*\)\s+\(\s*(\S+)\s+(\S+)\s+(\S+)\s*\)/;
const lines = (text: string) => text.split(/\r?\n/).map((l) => l.replace(/\/\/.*$/, '').trim()).filter(Boolean);
const quatW = (x: number, y: number, z: number) => -Math.sqrt(Math.max(0, 1 - x * x - y * y - z * z));
const rotate = (q: number[], v: number[]) => { // q = [w,x,y,z]
  const [w, x, y, z] = q as [number, number, number, number];
  const cx = y * v[2]! - z * v[1]! + w * v[0]!, cy = z * v[0]! - x * v[2]! + w * v[1]!, cz = x * v[1]! - y * v[0]! + w * v[2]!;
  return [v[0]! + 2 * (y * cz - z * cy), v[1]! + 2 * (z * cx - x * cz), v[2]! + 2 * (x * cy - y * cx)];
};

interface Md5Joint { name: string; parent: number; pos: number[]; q: number[] }
interface Md5Mesh { shader: string; verts: Array<{ u: number; v: number; start: number; count: number }>; tris: Array<number[]>; weights: Array<{ joint: number; bias: number; pos: number[] }> }

export function parseMd5mesh(text: string): { joints: Md5Joint[]; meshes: Md5Mesh[] } {
  const L = lines(text), joints: Md5Joint[] = [], meshes: Md5Mesh[] = [];
  for (let i = 0; i < L.length; i++) {
    if (/^joints\s*\{/.test(L[i]!)) {
      for (i++; i < L.length && L[i] !== '}'; i++) {
        const m = JOINT.exec(L[i]!);
        if (m) joints.push({ name: m[1]!, parent: +m[2]!, pos: [+m[3]!, +m[4]!, +m[5]!], q: [quatW(+m[6]!, +m[7]!, +m[8]!), +m[6]!, +m[7]!, +m[8]!] });
      }
    } else if (/^mesh\s*\{/.test(L[i]!)) {
      const mesh: Md5Mesh = { shader: '', verts: [], tris: [], weights: [] };
      for (i++; i < L.length && L[i] !== '}'; i++) {
        const s = L[i]!;
        let m: RegExpExecArray | null;
        if ((m = /^shader\s+"([^"]*)"/.exec(s))) mesh.shader = m[1]!;
        else if ((m = /^vert\s+(\d+)\s+\(\s*(\S+)\s+(\S+)\s*\)\s+(\d+)\s+(\d+)/.exec(s))) mesh.verts[+m[1]!] = { u: +m[2]!, v: +m[3]!, start: +m[4]!, count: +m[5]! };
        else if ((m = /^tri\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)/.exec(s))) mesh.tris[+m[1]!] = [+m[2]!, +m[3]!, +m[4]!];
        else if ((m = /^weight\s+(\d+)\s+(\d+)\s+(\S+)\s+\(\s*(\S+)\s+(\S+)\s+(\S+)\s*\)/.exec(s))) mesh.weights[+m[1]!] = { joint: +m[2]!, bias: +m[3]!, pos: [+m[4]!, +m[5]!, +m[6]!] };
      }
      meshes.push(mesh);
    }
  }
  if (!joints.length || !meshes.length) throw new Error('Не MD5mesh: нет joints/mesh');
  return { joints, meshes };
}

export function parseMd5anim(text: string, jointIndexByName: Map<string, number>): { fps: number; nFrames: number; chan: Map<number, NodeChannel> } {
  const L = lines(text);
  const num = (re: RegExp) => { for (const l of L) { const m = re.exec(l); if (m) return +m[1]!; } return 0; };
  const fps = num(/^frameRate\s+(\d+)/) || 24;
  const hier: Array<{ name: string; flags: number; start: number }> = [], base: Array<{ p: number[]; q: number[] }> = [], frames: number[][] = [];
  for (let i = 0; i < L.length; i++) {
    const h = /^(hierarchy|bounds|baseframe|frame)\s*(\d*)\s*\{/.exec(L[i]!);
    if (!h) continue;
    const vals: number[] = [];
    for (i++; i < L.length && L[i] !== '}'; i++) {
      if (h[1] === 'hierarchy') { const m = /^"([^"]+)"\s+(-?\d+)\s+(\d+)\s+(\d+)/.exec(L[i]!); if (m) hier.push({ name: m[1]!, flags: +m[3]!, start: +m[4]! }); }
      else if (h[1] === 'baseframe') { const m = /^\(\s*(\S+)\s+(\S+)\s+(\S+)\s*\)\s*\(\s*(\S+)\s+(\S+)\s+(\S+)\s*\)/.exec(L[i]!); if (m) base.push({ p: [+m[1]!, +m[2]!, +m[3]!], q: [+m[4]!, +m[5]!, +m[6]!] }); }
      else if (h[1] === 'frame') for (const t of L[i]!.split(/\s+/)) vals.push(+t);
    }
    if (h[1] === 'frame') frames[+h[2]!] = vals;
  }
  if (!hier.length || !frames.length) throw new Error('Не MD5anim: нет hierarchy/frame');
  const chan = new Map<number, NodeChannel>();
  hier.forEach((j, ji) => {
    const node = jointIndexByName.get(j.name.toLowerCase()) ?? ji, pos: Array<[number, number[]]> = [], rot: Array<[number, number[]]> = [];
    frames.forEach((vals, f) => {
      const p = base[ji]!.p.slice(), q = base[ji]!.q.slice();
      let k = j.start;
      if (j.flags & 1) p[0] = vals[k++]!;
      if (j.flags & 2) p[1] = vals[k++]!;
      if (j.flags & 4) p[2] = vals[k++]!;
      if (j.flags & 8) q[0] = vals[k++]!;
      if (j.flags & 16) q[1] = vals[k++]!;
      if (j.flags & 32) q[2] = vals[k++]!;
      pos.push([f, p]);
      rot.push([f, [quatW(q[0]!, q[1]!, q[2]!), q[0]!, q[1]!, q[2]!]]);
    });
    chan.set(node, { pos, rot, scl: null });
  });
  return { fps, nFrames: frames.length, chan };
}

export function loadMd5(text: string): Model {
  const { joints, meshes: src } = parseMd5mesh(text);
  const abs = joints.map((j) => quatMat(j.q, j.pos));
  const nodes: SkeletonNode[] = joints.map((j, i) => ({
    name: j.name, parent: j.parent, offset: rigidInv(abs[i]!), local: j.parent >= 0 ? mulCol(rigidInv(abs[j.parent]!), abs[i]!) : abs[i]!,
  }));
  const meshes: Mesh[] = src.map((s, mi) => {
    const nv = s.verts.length, pos = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), bone = new Float32Array(nv * 4), weight = new Float32Array(nv * 4);
    for (let v = 0; v < nv; v++) {
      const vt = s.verts[v];
      if (!vt) continue;
      uv[v * 2] = vt.u; uv[v * 2 + 1] = vt.v;
      const ws = s.weights.slice(vt.start, vt.start + vt.count).filter(Boolean), p = [0, 0, 0];
      for (const w of ws) { const j = joints[w.joint]!, r = rotate(j.q, w.pos); for (let k = 0; k < 3; k++) p[k] += w.bias * (j.pos[k]! + r[k]!); }
      pos.set(p, v * 3);
      const top = ws.slice().sort((a, b) => b.bias - a.bias).slice(0, 4), sum = top.reduce((a, w) => a + w.bias, 0) || 1;
      top.forEach((w, k) => { bone[v * 4 + k] = w.joint; weight[v * 4 + k] = w.bias / sum; });
    }
    const idx: number[] = [];
    for (const t of s.tris) if (t) idx.push(t[0]!, t[1]!, t[2]!);
    return { name: `mesh ${mi}`, texture: s.shader, shader: s.shader, vertexCount: nv, pos, nor: computeNormals(pos, idx), uv, bone, weight, indices: makeIndices(nv, idx), skinned: true };
  });
  const sk = new NodeSkeleton(nodes), bounds = skinnedBounds(sk, meshes), byName = new Map(joints.map((j, i) => [j.name.toLowerCase(), i]));
  return {
    meshes, skeleton: sk, motions: [], bounds, flipZ: false, defaultZUp: true, cameraYaw: Math.PI / 2,
    info: [`MD5mesh: костей ${joints.length}, мешей ${meshes.length}, треугольников ${sumTris(meshes)}`, 'Анимации: .md5anim (из папки модели в pk4 подгружаются сами)'],
    loadMotions: async (file) => {
      const a = parseMd5anim(decodeText(await file.arrayBuffer()), byName);
      const m: NodeMotion = { kind: 'node', name: file.name.replace(/\.[^.]+$/, ''), tps: a.fps, chan: a.chan, duration: a.nFrames / a.fps, frames: a.nFrames };
      return [m];
    },
  };
}
