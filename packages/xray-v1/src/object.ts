// X-Ray SDK source object (.object, "EOBJ"): meshes with vertices, faces, UV maps (vmap) and smoothing groups,
// surfaces (engine shader, compiler shader, game material, texture). X-Ray coordinates: left-handed, Y up.
export const EOBJ = {
  MAIN: 0x7777, VERSION: 0x0900, FLAGS: 0x0903, SURFACES: 0x0905, SURFACES2: 0x0906, SURFACES3: 0x0907, MESHES: 0x0910,
  USERDATA: 0x0912, SMOTIONS: 0x0916, BONEPARTS: 0x0919, BONES: 0x0921, REVISION: 0x0922, BONEPARTS2: 0x0923, LOD_REF: 0x0925, SMOTION_REFS: 0x0926,
} as const;
/** Bone chunks (BONES2): version, name/parent/weight map, bind pose (position, setXYZi angles, length). */
const BONE = { DEF: 0x0002, BIND_POSE: 0x0003 } as const;
export const EMESH = {
  VERSION: 0x1000, NAME: 0x1001, FLAGS: 0x1002, BBOX: 0x1004, VERTS: 0x1005, FACES: 0x1006, VMREFS: 0x1008, SFACE: 0x1009,
  OPTIONS: 0x1010, VMAPS1: 0x1011, VMAPS2: 0x1012, SG: 0x1013,
} as const;

/** Object flags (EditObject): dynamic, progressive, LOD, HOM, multiple usage, sound occluder, HQ export. */
export const EOBJ_FLAG = { DYNAMIC: 1, PROGRESSIVE: 2, USING_LOD: 4, HOM: 8, MULTIPLE_USAGE: 16, SOUND_OCCLUDER: 32, HQ_EXPORT: 64 } as const;

export interface XrSurface {
  name: string; eshader: string; cshader: string; gamemtl: string; texture: string; vmap: string; flags: number; fvf: number;
}
export interface XrVmap {
  name: string; dim: number; poly: boolean; type: number;
  /** size × dim values. */
  data: Float32Array;
  vertices: Uint32Array;
  /** For "poly" maps: the face number of every record. */
  faces: Uint32Array | null;
}
export interface XrEditMesh {
  name: string; flags: number; options: [number, number];
  points: Float32Array;
  /** 3 corners per face: [point, vmref]. */
  faces: Uint32Array;
  sg: Uint32Array | null;
  /** vmref -> a list of [vmap number, index in the vmap]. */
  vmrefs: Array<Array<[number, number]>>;
  /** Surface -> face numbers. */
  sfaces: Array<{ surface: string; faces: Uint32Array }>;
  vmaps: XrVmap[];
}
export interface XrObject {
  version: number; flags: number; userdata: string; lodRef: string;
  surfaces: XrSurface[]; meshes: XrEditMesh[];
  revision: { owner: string; created: number; modifier: string; modified: number } | null;
  /** Top-level chunks the reader does not parse (bones, animations…): kept as is. */
  extra: Array<{ id: number; data: Uint8Array }>;
}

/** A Windows-1251 character (SDK strings: texture and material names may be in Russian). */
const cp1251 = (c: number) => String.fromCharCode(c < 128 ? c : c >= 0xc0 ? c + 0x350 : c === 0xa8 ? 0x401 : c === 0xb8 ? 0x451 : c);

class R {
  readonly dv: DataView; readonly u8: Uint8Array;
  constructor(readonly buf: ArrayBuffer, public pos: number, public end: number) { this.dv = new DataView(buf); this.u8 = new Uint8Array(buf); }
  b() { return this.dv.getUint8(this.pos++); }
  w() { const v = this.dv.getUint16(this.pos, true); this.pos += 2; return v; }
  d() { const v = this.dv.getUint32(this.pos, true); this.pos += 4; return v; }
  f() { const v = this.dv.getFloat32(this.pos, true); this.pos += 4; return v; }
  sz() { let s = ''; while (this.pos < this.end) { const c = this.u8[this.pos++]!; if (!c) break; s += cp1251(c); } return s; }
}

/** Chunks [id u32, size u32] within a range. */
export function chunksOf(buf: ArrayBuffer, start: number, end: number): Array<{ id: number; start: number; end: number }> {
  const dv = new DataView(buf), out: Array<{ id: number; start: number; end: number }> = [];
  let p = start;
  while (p + 8 <= end) {
    const id = dv.getUint32(p, true), size = dv.getUint32(p + 4, true);
    if (p + 8 + size > end) throw new Error(`.object: чанк 0x${id.toString(16)} выходит за границы`);
    out.push({ id, start: p + 8, end: p + 8 + size });
    p += 8 + size;
  }
  return out;
}

function parseMesh(buf: ArrayBuffer, start: number, end: number): XrEditMesh {
  const m: XrEditMesh = { name: '', flags: 0, options: [0, 0], points: new Float32Array(0), faces: new Uint32Array(0), sg: null, vmrefs: [], sfaces: [], vmaps: [] };
  for (const c of chunksOf(buf, start, end)) {
    const r = new R(buf, c.start, c.end);
    switch (c.id) {
      case EMESH.NAME: m.name = r.sz(); break;
      case EMESH.FLAGS: m.flags = r.b(); break;
      case EMESH.OPTIONS: m.options = [r.d(), r.d()]; break;
      case EMESH.VERTS: { const n = r.d(); m.points = new Float32Array(n * 3); for (let k = 0; k < n * 3; k++) m.points[k] = r.f(); break; }
      case EMESH.FACES: { const n = r.d(); m.faces = new Uint32Array(n * 6); for (let k = 0; k < n * 6; k++) m.faces[k] = r.d(); break; }
      case EMESH.SG: { const n = (c.end - c.start) >> 2; m.sg = new Uint32Array(n); for (let k = 0; k < n; k++) m.sg[k] = r.d(); break; }
      case EMESH.VMREFS: {
        const n = r.d();
        for (let k = 0; k < n; k++) { const cnt = r.b(), ref: Array<[number, number]> = []; for (let i = 0; i < cnt; i++) ref.push([r.d(), r.d()]); m.vmrefs.push(ref); }
        break;
      }
      case EMESH.SFACE: {
        const n = r.w();
        for (let k = 0; k < n; k++) { const surface = r.sz(), cnt = r.d(), faces = new Uint32Array(cnt); for (let i = 0; i < cnt; i++) faces[i] = r.d(); m.sfaces.push({ surface, faces }); }
        break;
      }
      case EMESH.VMAPS2: case EMESH.VMAPS1: {
        // old objects (early SoC SDK): VMAPS1 has no vertex list, the map is indexed only through vmref
        const read = (withVerts: boolean) => {
          const q = new R(buf, c.start, c.end), n = q.d(), list: XrVmap[] = [];
          for (let k = 0; k < n; k++) {
            const name = q.sz(), dim = q.b(), poly = c.id === EMESH.VMAPS2 ? q.b() !== 0 : false, type = q.b(), size = q.d();
            if (q.pos + size * dim * 4 > c.end) return null;
            const data = new Float32Array(size * dim);
            for (let i = 0; i < size * dim; i++) data[i] = q.f();
            const vertices = new Uint32Array(withVerts ? size : 0);
            if (withVerts) { if (q.pos + size * 4 > c.end) return null; for (let i = 0; i < size; i++) vertices[i] = q.d(); }
            let faces: Uint32Array | null = null;
            if (poly) { if (q.pos + size * 4 > c.end) return null; faces = new Uint32Array(size); for (let i = 0; i < size; i++) faces[i] = q.d(); }
            list.push({ name, dim, poly, type, data, vertices, faces });
          }
          return q.pos === c.end ? list : null;
        };
        const list = read(true) ?? (c.id === EMESH.VMAPS1 ? read(false) : null);
        if (!list) throw new Error(`.object: чанк меша 0x${c.id.toString(16)} разобран неверно`);
        m.vmaps.push(...list);
        r.pos = c.end;
        break;
      }
    }
    if (r.pos > c.end) throw new Error(`.object: чанк меша 0x${c.id.toString(16)} разобран неверно`);
  }
  return m;
}

export function parseObject(buf: ArrayBuffer): XrObject {
  const top = chunksOf(buf, 0, buf.byteLength).find((c) => c.id === EOBJ.MAIN);
  if (!top) throw new Error('Не объект X-Ray SDK (.object): нет чанка 0x7777');
  const o: XrObject = { version: 0, flags: 0, userdata: '', lodRef: '', surfaces: [], meshes: [], revision: null, extra: [] };
  for (const c of chunksOf(buf, top.start, top.end)) {
    const r = new R(buf, c.start, c.end);
    switch (c.id) {
      case EOBJ.VERSION: o.version = r.w(); break;
      case EOBJ.FLAGS: o.flags = r.d(); break;
      case EOBJ.USERDATA: o.userdata = r.sz(); break;
      case EOBJ.LOD_REF: o.lodRef = r.sz(); break;
      case EOBJ.MESHES: for (const mc of chunksOf(buf, c.start, c.end)) o.meshes.push(parseMesh(buf, mc.start, mc.end)); break;
      case EOBJ.SURFACES3: case EOBJ.SURFACES2: {
        const n = r.d();
        for (let k = 0; k < n; k++) {
          const s: XrSurface = { name: r.sz(), eshader: r.sz(), cshader: r.sz(), gamemtl: c.id === EOBJ.SURFACES3 ? r.sz() : 'default', texture: r.sz(), vmap: r.sz(), flags: r.d(), fvf: r.d(), };
          r.d(); // number of UV sets
          o.surfaces.push(s);
        }
        break;
      }
      case EOBJ.REVISION: o.revision = { owner: r.sz(), created: r.d(), modifier: r.sz(), modified: r.d() }; break;
      default: o.extra.push({ id: c.id, data: new Uint8Array(buf.slice(c.start, c.end)) });
    }
  }
  if (o.version !== 0x10) throw new Error(`.object версии 0x${o.version.toString(16)} не поддерживается (нужна 0x10, SDK ТЧ/ЧН/ЗП)`);
  return o;
}

/** Display mesh: per face corner, a point + UV from vmref; normals by smoothing groups. */
export interface XrObjectMesh { name: string; surface: XrSurface | undefined; pos: Float32Array; nor: Float32Array; uv: Float32Array; indices: Uint32Array; bone?: Float32Array; weight?: Float32Array }

export function objectMeshes(o: XrObject, smoothing: 'auto' | 'cop' | 'soc' = 'auto', boneOfMap?: Map<string, number>): XrObjectMesh[] {
  const out: XrObjectMesh[] = [];
  for (const m of o.meshes) {
    const nf = m.faces.length / 6, P = m.points;
    // face normals
    const fn = new Float32Array(nf * 3);
    for (let f = 0; f < nf; f++) {
      const a = m.faces[f * 6]! * 3, b = m.faces[f * 6 + 2]! * 3, c = m.faces[f * 6 + 4]! * 3;
      const ux = P[b]! - P[a]!, uy = P[b + 1]! - P[a + 1]!, uz = P[b + 2]! - P[a + 2]!, vx = P[c]! - P[a]!, vy = P[c + 1]! - P[a + 1]!, vz = P[c + 2]! - P[a + 2]!;
      // normal = (b − a) × (c − a): the same as for a compiled level (checked on labx8: face winding is preserved)
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      fn[f * 3] = nx; fn[f * 3 + 1] = ny; fn[f * 3 + 2] = nz;
    }
    // faces around a point
    const around: number[][] = Array.from({ length: P.length / 3 }, () => []);
    for (let f = 0; f < nf; f++) for (let k = 0; k < 3; k++) around[m.faces[f * 6 + k * 2]!]!.push(f);
    // CoP (SDK 0.7): sg has one bit per face edge (bit k = edge k→k+1 is hard); SoC/CS: a smoothing group mask.
    // The file has no format flag: values below 8 on all faces are treated as edges (as found on SDK 0.7 objects).
    const sgv = m.sg, copEdges = smoothing === 'cop' || (smoothing === 'auto' && !!sgv && sgv.every((v) => v < 8));
    const hard = new Set<string>();
    if (copEdges) for (let f = 0; f < nf; f++) for (let k = 0; k < 3; k++) if ((sgv![f]! >> k) & 1) {
      const a = m.faces[f * 6 + k * 2]!, b = m.faces[f * 6 + ((k + 1) % 3) * 2]!;
      hard.add(a < b ? `${a}_${b}` : `${b}_${a}`);
    }
    const others = (f: number, pt: number) => { const r: number[] = []; for (let k = 0; k < 3; k++) { const q = m.faces[f * 6 + k * 2]!; if (q !== pt) r.push(q); } return r; };
    /** Faces whose normals are smoothed with face f at point pt. */
    const smoothFan = (f: number, pt: number): number[] => {
      if (!sgv) return around[pt]!;
      if (!copEdges) { const g0 = sgv[f]!; return g0 ? around[pt]!.filter((g) => g === f || (sgv[g]! & g0) !== 0) : [f]; }
      const seen = new Set([f]), stack = [f];
      while (stack.length) {
        const g = stack.pop()!;
        for (const q of others(g, pt)) {
          if (hard.has(pt < q ? `${pt}_${q}` : `${q}_${pt}`)) continue;
          for (const h of around[pt]!) if (!seen.has(h) && others(h, pt).includes(q)) { seen.add(h); stack.push(h); }
        }
      }
      return [...seen];
    };
    const uvOf = (vmref: number): [number, number] => {
      const ref = m.vmrefs[vmref];
      if (!ref) return [0, 0];
      for (const [vm, idx] of ref) { const map = m.vmaps[vm]; if (map && map.type === 0 && map.dim === 2) return [map.data[idx * 2]!, map.data[idx * 2 + 1]!]; }
      return [0, 0];
    };
    for (const sf of m.sfaces.length ? m.sfaces : [{ surface: o.surfaces[0]?.name ?? '', faces: Uint32Array.from({ length: nf }, (_, i) => i) }]) {
      const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [], key = new Map<string, number>(), bone: number[] = [], weight: number[] = [];
      for (const f of sf.faces) {
        for (let k = 0; k < 3; k++) {
          const pt = m.faces[f * 6 + k * 2]!, vr = m.faces[f * 6 + k * 2 + 1]!;
          let nx = 0, ny = 0, nz = 0;
          for (const g of smoothFan(f, pt)) { nx += fn[g * 3]!; ny += fn[g * 3 + 1]!; nz += fn[g * 3 + 2]!; }
          const l = Math.hypot(nx, ny, nz) || 1;
          nx /= l; ny /= l; nz /= l;
          const [u, v] = uvOf(vr), k2 = `${pt}|${u}|${v}|${nx.toFixed(3)}|${ny.toFixed(3)}|${nz.toFixed(3)}`;
          let vi = key.get(k2);
          if (vi === undefined) {
            vi = pos.length / 3; key.set(k2, vi);
            pos.push(P[pt * 3]!, P[pt * 3 + 1]!, P[pt * 3 + 2]!); nor.push(nx, ny, nz); uv.push(u, v);
            if (boneOfMap) { const [bi, w] = cornerWeights(m, vr, boneOfMap); bone.push(...bi); weight.push(...w); }
          }
          idx.push(vi);
        }
      }
      if (idx.length) out.push({ name: `${m.name}: ${sf.surface}`, surface: o.surfaces.find((s) => s.name === sf.surface), pos: Float32Array.from(pos), nor: Float32Array.from(nor), uv: Float32Array.from(uv), indices: Uint32Array.from(idx), ...(boneOfMap ? { bone: Float32Array.from(bone), weight: Float32Array.from(weight) } : {}) });
    }
  }
  return out;
}

/** Object bone: name, parent (number), vertex weight map name, bind pose. */
export interface XrObjectBone { name: string; parent: number; wmap: string; rot: number[]; pos: number[] }
export interface XrObjectSkeleton { bones: XrObjectBone[]; parts: Array<{ name: string; bones: string[] }>; motions: Uint8Array | null; motionRefs: string[] }

/** Bones (0x0921), body parts (0x0923/0x0919), animations (0x0916, like .skls) and .omf references (0x0926) from the object chunks. */
export function objectSkeleton(o: XrObject): XrObjectSkeleton | null {
  const get = (id: number) => o.extra.find((c) => c.id === id)?.data;
  const bc = get(EOBJ.BONES);
  if (!bc) return null;
  const buf = bc.buffer.slice(bc.byteOffset, bc.byteOffset + bc.byteLength) as ArrayBuffer;
  const raw: Array<{ name: string; parent: string; wmap: string; rot: number[]; pos: number[] }> = [];
  for (const b of chunksOf(buf, 0, buf.byteLength)) {
    const sub = chunksOf(buf, b.start, b.end), def = sub.find((c) => c.id === BONE.DEF), bp = sub.find((c) => c.id === BONE.BIND_POSE);
    if (!def) continue;
    const r = new R(buf, def.start, def.end), name = r.sz(), parent = r.sz(), wmap = r.sz();
    let pos = [0, 0, 0], rot = [0, 0, 0];
    if (bp && bp.end - bp.start >= 24) { const q = new R(buf, bp.start, bp.end); pos = [q.f(), q.f(), q.f()]; rot = [q.f(), q.f(), q.f()]; }
    raw.push({ name, parent, wmap, rot, pos });
  }
  if (!raw.length) return null;
  const at = new Map(raw.map((b, i) => [b.name.toLowerCase(), i]));
  const bones = raw.map((b) => ({ name: b.name, parent: b.parent ? at.get(b.parent.toLowerCase()) ?? -1 : -1, wmap: b.wmap || b.name, rot: b.rot, pos: b.pos }));
  const parts: XrObjectSkeleton['parts'] = [];
  const pc = get(EOBJ.BONEPARTS2);
  if (pc) {
    try {
      const pb = pc.buffer.slice(pc.byteOffset, pc.byteOffset + pc.byteLength) as ArrayBuffer, r = new R(pb, 0, pb.byteLength), n = r.d();
      for (let i = 0; i < n; i++) { const name = r.sz(), k = r.d(), list: string[] = []; for (let j = 0; j < k; j++) list.push(r.sz()); parts.push({ name, bones: list }); }
    } catch { parts.length = 0; }
  }
  const motionRefs: string[] = [];
  const rc = get(EOBJ.SMOTION_REFS);
  if (rc) {
    const rb = rc.buffer.slice(rc.byteOffset, rc.byteOffset + rc.byteLength) as ArrayBuffer, r = new R(rb, 0, rb.byteLength);
    // CoP: u32 count + strings; older SDKs: one comma-separated string
    const n = rb.byteLength >= 4 ? new DataView(rb).getUint32(0, true) : 0;
    if (n > 0 && n < 1000) { r.d(); for (let i = 0; i < n && r.pos < r.end; i++) motionRefs.push(r.sz()); }
    else motionRefs.push(...r.sz().split(',').map((x) => x.trim()).filter(Boolean));
  }
  return { bones, parts, motions: get(EOBJ.SMOTIONS) ?? null, motionRefs };
}

/** Vertex weights of a face corner (vmref): up to 4 bones from weight maps (type-1 vmaps), normalized. */
export function cornerWeights(m: XrEditMesh, vmref: number, boneOfMap: Map<string, number>): [number[], number[]] {
  const list: Array<[number, number]> = [];
  for (const [vm, idx] of m.vmrefs[vmref] ?? []) {
    const map = m.vmaps[vm];
    if (!map || map.type !== 1) continue;
    const b = boneOfMap.get(map.name.toLowerCase());
    if (b !== undefined) list.push([b, map.data[idx]!]);
  }
  if (!list.length) return [[0, 0, 0, 0], [1, 0, 0, 0]];
  list.sort((a, b) => b[1] - a[1]);
  const top = list.slice(0, 4), sum = top.reduce((a, x) => a + x[1], 0) || 1;
  const bi = [0, 0, 0, 0], w = [0, 0, 0, 0];
  top.forEach(([b, x], i) => { bi[i] = b; w[i] = x / sum; });
  if (top.length === 1) w[0] = 1;
  return [bi, w];
}
