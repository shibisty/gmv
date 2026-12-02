// Fast Collada (.dae) parsing without a DOM: geometry, nodes with matrices, materials and textures; skins
// (parseColladaRig) and node animations (colladaMotion) with linear keys.
// Needed where assimp is too slow (BeamNG: 80+ MB dae files), where nodes must be picked by name, or where animations
// live in separate files (HPL1 characters).
import { computeNormals, makeIndices } from '@gmvjs/core/geometry';
import { identity, matToTRS, mulCol, transpose } from '@gmvjs/core/math';
import type { Mesh, NodeChannel, NodeMotion } from '@gmvjs/core/types';

export interface ColladaMesh extends Mesh {
  /** Scene node name (name, otherwise id). */
  nodeName: string;
  /** Geometry name (name, otherwise id). */
  geometryName?: string;
  /** Node world matrix (column-major); vertices are already transformed to world coordinates. */
  world: Float64Array;
  /** Source position index of every vertex (for skin weights). */
  positionIndex?: Int32Array;
}
export interface ColladaScene {
  upAxis: 'Y_UP' | 'Z_UP' | 'X_UP';
  meshes: ColladaMesh[];
  /** All node names that have geometry. */
  nodeNames: string[];
  /** Every scene node with its world matrix (including skipped ones, whose children are not visited). */
  nodes: ColladaNode[];
}
export interface ColladaNode { name: string; world: Float64Array; parent: number; skipped: boolean }
export interface ColladaOptions {
  /** Take only nodes with these names (case-insensitive). */
  nodes?: ReadonlySet<string>;
  /** Skip a node with its subtree (it is still listed in ColladaScene.nodes): engine helper nodes, references. */
  skip?: (name: string) => boolean;
}

const attr = (tag: string, name: string): string | undefined => {
  const m = new RegExp(`\\s${name}\\s*=\\s*"([^"]*)"`).exec(tag);
  return m ? m[1] : undefined;
};
const nums = (s: string): number[] => {
  const out: number[] = [];
  for (const t of s.trim().split(/\s+/)) if (t) out.push(+t);
  return out;
};

/** Find the matching closing tag, taking nesting of same-named tags into account. */
function closeOf(xml: string, name: string, from: number): number {
  const open = new RegExp(`<${name}[\\s>/]|</${name}>`, 'g');
  open.lastIndex = from;
  let depth = 0, m: RegExpExecArray | null;
  while ((m = open.exec(xml))) {
    if (m[0].startsWith('</')) { if (--depth === 0) return m.index; }
    else {
      const end = xml.indexOf('>', m.index);
      if (xml[end - 1] !== '/') depth++;
      else if (depth === 0) return end;
    }
  }
  return xml.length;
}

/** All top-level <name ...>…</name> elements inside [a, b). */
function elements(xml: string, name: string, a = 0, b = xml.length): Array<{ tag: string; body: string; start: number }> {
  const out: Array<{ tag: string; body: string; start: number }> = [], re = new RegExp(`<${name}[\\s>/]`, 'g');
  re.lastIndex = a;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) && m.index < b) {
    const tagEnd = xml.indexOf('>', m.index), tag = xml.slice(m.index, tagEnd + 1);
    if (tag.endsWith('/>')) { out.push({ tag, body: '', start: m.index }); continue; }
    const close = closeOf(xml, name, m.index);
    out.push({ tag, body: xml.slice(tagEnd + 1, close), start: m.index });
    re.lastIndex = close + name.length + 3;
  }
  return out;
}
const first = (xml: string, name: string) => elements(xml, name)[0];
/** A library: <library_xxx> (Collada 1.4+) or <library type="XXX"> (Collada 1.3). */
const library = (xml: string, name: string) =>
  first(xml, `library_${name}`) ?? elements(xml, 'library').find((l) => (attr(l.tag, 'type') ?? '').toLowerCase() === name.replace(/s$/, '').replace(/ie$/, 'y'));

interface Source { data: number[]; stride: number }
interface Prim { material: string; inputs: Array<{ semantic: string; source: string; offset: number; set: number }>; count: number; vcount: number[] | null; p: number[] }

function readGeometry(body: string): { sources: Map<string, Source>; vertices: Map<string, string>; prims: Prim[] } {
  const sources = new Map<string, Source>(), vertices = new Map<string, string>(), prims: Prim[] = [];
  const mesh = first(body, 'mesh');
  if (!mesh) return { sources, vertices, prims };
  for (const s of elements(mesh.body, 'source')) {
    const fa = first(s.body, 'float_array'), acc = first(s.body, 'accessor');
    if (!fa) continue;
    sources.set(attr(s.tag, 'id') ?? '', { data: nums(fa.body), stride: +(acc ? attr(acc.tag, 'stride') ?? '1' : '1') });
  }
  for (const v of elements(mesh.body, 'vertices')) {
    const pos = elements(v.body, 'input').find((i) => attr(i.tag, 'semantic') === 'POSITION');
    if (pos) vertices.set(attr(v.tag, 'id') ?? '', (attr(pos.tag, 'source') ?? '').replace(/^#/, ''));
  }
  for (const kind of ['triangles', 'polylist', 'polygons']) {
    for (const t of elements(mesh.body, kind)) {
      const inputs = elements(t.body, 'input').map((i) => ({
        semantic: attr(i.tag, 'semantic') ?? '', source: (attr(i.tag, 'source') ?? '').replace(/^#/, ''), offset: +(attr(i.tag, 'offset') ?? attr(i.tag, 'idx') ?? 0), set: +(attr(i.tag, 'set') ?? 0),
      }));
      const vc = kind === 'polylist' ? first(t.body, 'vcount') : undefined;
      // <polygons>: one <p> per polygon
      const ps = elements(t.body, 'p');
      const p: number[] = [], vcount: number[] | null = kind === 'triangles' ? null : [];
      const stride = Math.max(...inputs.map((i) => i.offset)) + 1;
      for (const x of ps) { const a = nums(x.body); for (const v of a) p.push(v); if (kind === 'polygons') vcount!.push(a.length / stride); }
      if (vc) for (const v of nums(vc.body)) vcount!.push(v);
      prims.push({ material: (attr(t.tag, 'material') ?? '').replace(/^#/, ''), inputs, count: +(attr(t.tag, 'count') ?? 0), vcount, p });
    }
  }
  return { sources, vertices, prims };
}

function nodeMatrix(body: string): Float64Array {
  // only the node's own transforms count (up to the first nested <node>)
  const own = body.slice(0, (() => { const i = body.search(/<node[\s>]/); return i < 0 ? body.length : i; })());
  let m = identity();
  const re = /<(matrix|translate|rotate|scale)[^>]*>([^<]*)<\/\1>/g;
  let x: RegExpExecArray | null;
  while ((x = re.exec(own))) {
    const v = nums(x[2]!);
    let t = identity();
    if (x[1] === 'matrix') t = transpose(v);
    else if (x[1] === 'translate') { t[12] = v[0]!; t[13] = v[1]!; t[14] = v[2]!; }
    else if (x[1] === 'scale') { t[0] = v[0]!; t[5] = v[1]!; t[10] = v[2]!; }
    else {
      const [ax, ay, az, deg] = v as [number, number, number, number], l = Math.hypot(ax, ay, az) || 1, a = (deg * Math.PI) / 180;
      const u = [ax / l, ay / l, az / l], c = Math.cos(a), s = Math.sin(a), C = 1 - c;
      const R = [c + u[0]! * u[0]! * C, u[0]! * u[1]! * C - u[2]! * s, u[0]! * u[2]! * C + u[1]! * s,
        u[1]! * u[0]! * C + u[2]! * s, c + u[1]! * u[1]! * C, u[1]! * u[2]! * C - u[0]! * s,
        u[2]! * u[0]! * C - u[1]! * s, u[2]! * u[1]! * C + u[0]! * s, c + u[2]! * u[2]! * C];
      for (let r = 0; r < 3; r++) for (let c2 = 0; c2 < 3; c2++) t[c2 * 4 + r] = R[r * 3 + c2]!;
    }
    m = mulCol(m, t);
  }
  return m;
}

export function parseCollada(xml: string, opt: ColladaOptions = {}): ColladaScene {
  const upAxis = ((/<up_axis>\s*(\w+)\s*<\/up_axis>/.exec(xml)?.[1] ?? 'Y_UP') as ColladaScene['upAxis']);
  const materials = materialsOf(xml);
  // geometry: position index of <geometry id> in the text; read lazily, only what is needed
  const geomAt = new Map<string, { tag: string; body: string }>();
  const libGeo = library(xml, 'geometries');
  if (libGeo) for (const g of elements(libGeo.body, 'geometry')) geomAt.set(attr(g.tag, 'id') ?? '', g);

  // skin controllers: drawn in the bind pose (bind_shape_matrix · source geometry), without the node transform
  const controllers = new Map<string, { geometry: string; bindShape: Float64Array }>();
  const libCtl = first(xml, 'library_controllers');
  if (libCtl) for (const c of elements(libCtl.body, 'controller')) {
    const skin = first(c.body, 'skin');
    if (!skin) continue;
    const bsm = /<bind_shape_matrix>([^<]*)<\/bind_shape_matrix>/.exec(skin.body)?.[1];
    controllers.set(attr(c.tag, 'id') ?? '', { geometry: (attr(skin.tag, 'source') ?? '').replace(/^#/, ''), bindShape: bsm ? transpose(nums(bsm)) : identity() });
  }
  const meshes: ColladaMesh[] = [], nodeNames: string[] = [], nodes: ColladaNode[] = [];
  const want = opt.nodes ? new Set([...opt.nodes].map((s) => s.toLowerCase())) : null;
  const walk = (body: string, parent: Float64Array, pi: number) => {
    for (const n of elements(body, 'node')) {
      const name = attr(n.tag, 'name') ?? attr(n.tag, 'id') ?? '', world = mulCol(parent, nodeMatrix(n.body));
      const skipped = !!opt.skip?.(name), me = nodes.length;
      nodes.push({ name, world, parent: pi, skipped });
      if (skipped) continue;
      const take = !want || want.has(name.toLowerCase()); // only nodes with this name (children are separate parts)
      const own = n.body.slice(0, (() => { const i = n.body.search(/<node[\s>]/); return i < 0 ? n.body.length : i; })());
      const inst = [
        ...elements(own, 'instance_geometry').map((ig) => ({ ig, id: (attr(ig.tag, 'url') ?? '').replace(/^#/, ''), world })),
        // Collada 1.3: <instance url="#geometry"/>
        ...elements(own, 'instance').map((ig) => ({ ig, id: (attr(ig.tag, 'url') ?? '').replace(/^#/, ''), world })),
        ...elements(own, 'instance_controller').flatMap((ig) => {
          const c = controllers.get((attr(ig.tag, 'url') ?? '').replace(/^#/, ''));
          return c ? [{ ig, id: c.geometry, world: c.bindShape }] : [];
        }),
      ];
      for (const { ig, id, world } of inst) {
        nodeNames.push(name);
        if (!take) continue;
        const g = geomAt.get(id);
        if (!g) continue;
        const bind = new Map<string, string>();
        for (const im of elements(ig.body, 'instance_material')) bind.set(attr(im.tag, 'symbol') ?? '', (attr(im.tag, 'target') ?? '').replace(/^#/, ''));
        const geometryName = attr(g.tag, 'name') ?? attr(g.tag, 'id') ?? '';
        for (const bm of buildMeshes(readGeometry(g.body), name, world, (sym) => materials.get(bind.get(sym) ?? sym) ?? { name: sym, texture: '' })) meshes.push({ ...bm, geometryName });
      }
      walk(n.body, world, me);
    }
  };
  const vs = first(xml, 'library_visual_scenes');
  if (vs) for (const scene of elements(vs.body, 'visual_scene')) walk(scene.body, identity(), -1);
  else { const sc = first(xml, 'scene'); if (sc) walk(sc.body, identity(), -1); } // Collada 1.3: nodes right in <scene>
  return { upAxis, meshes, nodeNames, nodes };
}

function buildMeshes(geo: ReturnType<typeof readGeometry>, nodeName: string, world: Float64Array, mat: (sym: string) => { name: string; texture: string }): ColladaMesh[] {
  const out: ColladaMesh[] = [];
  const nm = mulCol(world, identity()); // normals: without scale/shear the upper 3×3 is enough
  for (const pr of geo.prims) {
    const vin = pr.inputs.find((i) => i.semantic === 'VERTEX'), nin = pr.inputs.find((i) => i.semantic === 'NORMAL');
    const tin = pr.inputs.filter((i) => i.semantic === 'TEXCOORD').sort((a, b) => a.set - b.set)[0];
    if (!vin) continue;
    const posSrc = geo.sources.get(geo.vertices.get(vin.source) ?? vin.source), norSrc = nin && geo.sources.get(nin.source), uvSrc = tin && geo.sources.get(tin.source);
    if (!posSrc) continue;
    const stride = Math.max(...pr.inputs.map((i) => i.offset)) + 1;
    // polygons -> triangles as a fan
    const corners: number[] = [];
    if (!pr.vcount) for (let i = 0; i < pr.p.length / stride; i++) corners.push(i);
    else {
      let c = 0;
      for (const n of pr.vcount) { for (let k = 1; k + 1 < n; k++) corners.push(c, c + k, c + k + 1); c += n; }
    }
    const map = new Map<string, number>(), pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [], pix: number[] = [];
    for (const c of corners) {
      const base = c * stride, pi = pr.p[base + vin.offset]!, ni = nin ? pr.p[base + nin.offset]! : -1, ti = tin ? pr.p[base + tin.offset]! : -1;
      const key = `${pi}/${ni}/${ti}`;
      let v = map.get(key);
      if (v === undefined) {
        v = map.size; map.set(key, v); pix.push(pi);
        const s = posSrc.stride, x = posSrc.data[pi * s]!, y = posSrc.data[pi * s + 1]!, z = posSrc.data[pi * s + 2]!;
        pos.push(world[0]! * x + world[4]! * y + world[8]! * z + world[12]!, world[1]! * x + world[5]! * y + world[9]! * z + world[13]!, world[2]! * x + world[6]! * y + world[10]! * z + world[14]!);
        if (norSrc && ni >= 0) {
          const t = norSrc.stride, a = norSrc.data[ni * t]!, b = norSrc.data[ni * t + 1]!, d = norSrc.data[ni * t + 2]!;
          nor.push(nm[0]! * a + nm[4]! * b + nm[8]! * d, nm[1]! * a + nm[5]! * b + nm[9]! * d, nm[2]! * a + nm[6]! * b + nm[10]! * d);
        }
        if (uvSrc && ti >= 0) uv.push(uvSrc.data[ti * uvSrc.stride]!, 1 - uvSrc.data[ti * uvSrc.stride + 1]!);
        else uv.push(0, 0);
      }
      idx.push(v);
    }
    const n = map.size;
    if (!n) continue;
    const P = Float32Array.from(pos);
    let N: Float32Array;
    if (nor.length === n * 3) {
      N = Float32Array.from(nor);
      for (let i = 0; i < n; i++) { const l = Math.hypot(N[i * 3]!, N[i * 3 + 1]!, N[i * 3 + 2]!) || 1; N[i * 3] /= l; N[i * 3 + 1] /= l; N[i * 3 + 2] /= l; }
    } else N = computeNormals(P, idx);
    const m = mat(pr.material), weight = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) weight[i * 4] = 1;
    out.push({ name: nodeName, nodeName, world, texture: m.texture, material: m.name, shader: '', vertexCount: n, pos: P, nor: N, uv: Float32Array.from(uv),
      bone: new Float32Array(n * 4), weight, indices: makeIndices(n, idx), skinned: false, positionIndex: Int32Array.from(pix) });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Skeleton, skins and animations

/** One transform element of a node (<translate|rotate|scale|matrix sid>), values as written. */
interface Xform { type: string; sid: string; v: number[] }
export interface ColladaRigNode {
  id: string;
  name: string;
  sid: string;
  parent: number;
  /** Local matrix (column-major) and world matrix of the scene pose. */
  local: Float64Array;
  world: Float64Array;
  /** Inverse bind matrix from a skin (INV_BIND_MATRIX), when the node is a skin joint. */
  invBind: Float64Array | null;
  /** The node carries geometry rigidly (instance_geometry): its meshes are in node space. */
  rigid: boolean;
}
export interface ColladaRig {
  upAxis: ColladaScene['upAxis'];
  nodes: ColladaRigNode[];
  /**
   * Meshes: skin meshes in the bind pose (bind_shape_matrix · position) with up to 4 joints per vertex
   * (bone = node index, weights normalised); rigid meshes in their node's space, bound to that node with weight 1.
   */
  meshes: ColladaMesh[];
  /** Number of skin controllers used. */
  skins: number;
}

const xformsOf = (body: string): Xform[] => {
  const own = body.slice(0, (() => { const i = body.search(/<node[\s>]/); return i < 0 ? body.length : i; })());
  const out: Xform[] = [], re = /<(matrix|translate|rotate|scale)([^>]*)>([^<]*)<\/\1>/g;
  let x: RegExpExecArray | null;
  while ((x = re.exec(own))) out.push({ type: x[1]!, sid: /\ssid="([^"]*)"/.exec(x[2]!)?.[1] ?? '', v: nums(x[3]!) });
  return out;
};
const xformMatrix = (xs: readonly Xform[]): Float64Array => {
  let m = identity();
  for (const x of xs) {
    const tag = x.type === 'matrix' ? 'matrix' : x.type;
    m = mulCol(m, nodeMatrix(`<${tag}>${x.v.join(' ')}</${tag}>`));
  }
  return m;
};

/** Scene nodes with their transform elements (for the rig and for animation files). */
function sceneNodes(xml: string, skip?: (name: string) => boolean) {
  const out: Array<{ id: string; name: string; sid: string; parent: number; xf: Xform[]; body: string; local: Float64Array; world: Float64Array }> = [];
  const walk = (body: string, parent: number) => {
    for (const n of elements(body, 'node')) {
      const id = attr(n.tag, 'id') ?? '', name = attr(n.tag, 'name') ?? id;
      if (skip?.(name)) continue;
      const xf = xformsOf(n.body), local = xformMatrix(xf), me = out.length;
      out.push({ id, name, sid: attr(n.tag, 'sid') ?? '', parent, xf, body: n.body, local, world: parent >= 0 ? mulCol(out[parent]!.world, local) : local });
      walk(n.body, me);
    }
  };
  const vs = first(xml, 'library_visual_scenes');
  if (vs) for (const scene of elements(vs.body, 'visual_scene')) walk(scene.body, -1);
  return out;
}

/** Skinned model: scene nodes as the skeleton, skin controllers, rigid geometry attached to nodes. */
export function parseColladaRig(xml: string, opt: Pick<ColladaOptions, 'skip'> = {}): ColladaRig {
  const upAxis = ((/<up_axis>\s*(\w+)\s*<\/up_axis>/.exec(xml)?.[1] ?? 'Y_UP') as ColladaScene['upAxis']);
  const sn = sceneNodes(xml, opt.skip);
  const nodes: ColladaRigNode[] = sn.map((n) => ({ id: n.id, name: n.name, sid: n.sid, parent: n.parent, local: n.local, world: n.world, invBind: null, rigid: false }));
  const byRef = new Map<string, number>();
  sn.forEach((n, i) => { for (const k of [n.sid, n.name, n.id]) if (k) byRef.set(k, i); }); // id wins
  const matScene = materialsOf(xml);
  const geomAt = new Map<string, { tag: string; body: string }>();
  const libGeo = library(xml, 'geometries');
  if (libGeo) for (const g of elements(libGeo.body, 'geometry')) geomAt.set(attr(g.tag, 'id') ?? '', g);
  const ctl = new Map<string, string>();
  const libCtl = first(xml, 'library_controllers');
  if (libCtl) for (const c of elements(libCtl.body, 'controller')) ctl.set(attr(c.tag, 'id') ?? '', c.body);
  const meshes: ColladaMesh[] = [];
  let skins = 0;
  const bindOf = (ig: { body: string }) => {
    const bind = new Map<string, string>();
    for (const im of elements(ig.body, 'instance_material')) bind.set(attr(im.tag, 'symbol') ?? '', (attr(im.tag, 'target') ?? '').replace(/^#/, ''));
    return (sym: string) => matScene.get(bind.get(sym) ?? sym) ?? { name: sym, texture: '' };
  };
  sn.forEach((n, ni) => {
    const own = n.body.slice(0, (() => { const i = n.body.search(/<node[\s>]/); return i < 0 ? n.body.length : i; })());
    for (const ig of [...elements(own, 'instance_geometry'), ...elements(own, 'instance')]) {
      const g = geomAt.get((attr(ig.tag, 'url') ?? '').replace(/^#/, ''));
      if (!g) continue;
      for (const m of buildMeshes(readGeometry(g.body), n.name, identity(), bindOf(ig))) {
        m.world = n.world;
        m.bone.fill(0); for (let v = 0; v < m.vertexCount; v++) m.bone[v * 4] = ni;
        m.skinned = true;
        meshes.push({ ...m, geometryName: attr(g.tag, 'name') ?? attr(g.tag, 'id') ?? '' });
      }
      nodes[ni]!.rigid = true;
    }
    for (const ic of elements(own, 'instance_controller')) {
      const body = ctl.get((attr(ic.tag, 'url') ?? '').replace(/^#/, ''));
      const skin = body ? first(body, 'skin') : undefined;
      if (!skin) continue;
      const g = geomAt.get((attr(skin.tag, 'source') ?? '').replace(/^#/, ''));
      if (!g) continue;
      const bsm = /<bind_shape_matrix>([^<]*)<\/bind_shape_matrix>/.exec(skin.body)?.[1];
      const bindShape = bsm ? transpose(nums(bsm)) : identity();
      // sources by id: names (Name_array / IDREF_array) or numbers
      const src = new Map<string, { names?: string[]; data?: number[] }>();
      for (const s of elements(skin.body, 'source')) {
        const na = first(s.body, 'Name_array') ?? first(s.body, 'IDREF_array'), fa = first(s.body, 'float_array');
        src.set(attr(s.tag, 'id') ?? '', na ? { names: na.body.trim().split(/\s+/).filter(Boolean) } : { data: fa ? nums(fa.body) : [] });
      }
      const inputs = (b: string) => elements(b, 'input').map((i) => ({ sem: attr(i.tag, 'semantic') ?? '', src: src.get((attr(i.tag, 'source') ?? '').replace(/^#/, '')), off: +(attr(i.tag, 'offset') ?? 0) }));
      const jt = first(skin.body, 'joints'), vw = first(skin.body, 'vertex_weights');
      if (!jt || !vw) continue;
      const ji = inputs(jt.body), jNames = ji.find((i) => i.sem === 'JOINT')?.src?.names ?? [], ibm = ji.find((i) => i.sem === 'INV_BIND_MATRIX')?.src?.data ?? [];
      const jointNode = jNames.map((nm) => byRef.get(nm) ?? -1);
      jointNode.forEach((nd, j) => { if (nd >= 0 && !nodes[nd]!.invBind && ibm.length >= (j + 1) * 16) nodes[nd]!.invBind = transpose(ibm.slice(j * 16, j * 16 + 16)); });
      const wi = inputs(vw.body), jIn = wi.find((i) => i.sem === 'JOINT'), wIn = wi.find((i) => i.sem === 'WEIGHT');
      const stride = Math.max(...wi.map((i) => i.off)) + 1, vc = nums(first(vw.body, 'vcount')?.body ?? ''), vv = nums(first(vw.body, 'v')?.body ?? '');
      const wdata = wIn?.src?.data ?? [];
      // influences per source position
      const infl: Array<Array<[number, number]>> = [];
      for (let p = 0, k = 0; p < vc.length; p++) {
        const list: Array<[number, number]> = [];
        for (let c = 0; c < vc[p]!; c++, k += stride) {
          const j = vv[k + (jIn?.off ?? 0)]!, w = wdata[vv[k + (wIn?.off ?? 1)]!] ?? 0;
          const nd = j >= 0 ? jointNode[j] ?? -1 : -1;
          if (nd >= 0 && w > 0) list.push([nd, w]);
        }
        infl.push(list.sort((a, b) => b[1] - a[1]).slice(0, 4));
      }
      skins++;
      for (const m of buildMeshes(readGeometry(g.body), n.name, bindShape, bindOf(ic))) {
        const pix = m.positionIndex!;
        for (let v = 0; v < m.vertexCount; v++) {
          const list = infl[pix[v]!] ?? [];
          const sum = list.reduce((s, x) => s + x[1], 0);
          for (let k = 0; k < 4; k++) { m.bone[v * 4 + k] = list[k]?.[0] ?? 0; m.weight[v * 4 + k] = list[k] ? list[k]![1] / sum : k === 0 && !list.length ? 1 : 0; }
        }
        m.skinned = true;
        meshes.push({ ...m, geometryName: attr(g.tag, 'name') ?? attr(g.tag, 'id') ?? '' });
      }
    }
  });
  return { upAxis, nodes, meshes, skins };
}

/** Materials: id → name and texture (material → effect → sampler/surface → image; Collada 1.3 texture library). */
function materialsOf(xml: string): Map<string, { name: string; texture: string }> {
  const images = new Map<string, string>();
  const libImg = library(xml, 'images');
  if (libImg) for (const im of elements(libImg.body, 'image')) {
    const init = /<init_from>\s*([^<]*?)\s*<\/init_from>/.exec(im.body)?.[1] ?? attr(im.tag, 'source') ?? '';
    images.set(attr(im.tag, 'id') ?? '', decodeURIComponent(init.replace(/^file:\/+/, '')));
  }
  const effectTex = new Map<string, string>();
  const libFx = first(xml, 'library_effects');
  if (libFx) for (const fx of elements(libFx.body, 'effect')) {
    const diffuse = first(fx.body, 'diffuse') ?? first(fx.body, 'emission');
    const tex = diffuse ? /<texture\s[^>]*texture="([^"]*)"/.exec(diffuse.body)?.[1] : undefined;
    if (!tex) continue;
    // texture -> newparam sampler -> surface -> image (Collada 1.4) or image directly
    let img = tex;
    const samp = new RegExp(`<newparam sid="${tex}">[\\s\\S]*?<source>([^<]*)</source>`).exec(fx.body)?.[1];
    if (samp) img = new RegExp(`<newparam sid="${samp}">[\\s\\S]*?<init_from>([^<]*)</init_from>`).exec(fx.body)?.[1] ?? img;
    effectTex.set(attr(fx.tag, 'id') ?? '', images.get(img) ?? img);
  }
  // Collada 1.3: <library type="TEXTURE"><texture id><input semantic="IMAGE" source="#image"/>, used by a material pass input
  const tex13 = new Map<string, string>();
  const libTex = elements(xml, 'library').find((l) => attr(l.tag, 'type') === 'TEXTURE');
  if (libTex) for (const t of elements(libTex.body, 'texture')) {
    const src = /<input[^>]*semantic="IMAGE"[^>]*source="#([^"]*)"/.exec(t.body)?.[1];
    if (src) tex13.set(attr(t.tag, 'id') ?? '', images.get(src) ?? src);
  }
  const materials = new Map<string, { name: string; texture: string }>();
  const libMat = library(xml, 'materials');
  if (libMat) for (const m of elements(libMat.body, 'material')) {
    const fx = (/<instance_effect url="#([^"]*)"/.exec(m.body)?.[1]) ?? '';
    const t13 = /<input[^>]*semantic="TEXTURE"[^>]*source="#([^"]*)"/.exec(m.body)?.[1];
    materials.set(attr(m.tag, 'id') ?? '', { name: attr(m.tag, 'name') ?? attr(m.tag, 'id') ?? '', texture: effectTex.get(fx) ?? (t13 ? tex13.get(t13) ?? '' : '') });
  }
  return materials;
}

/** Linear sample of a key list (clamped at the ends), as HPL1 CreateAnimTrack fills the gaps. */
function sample(times: number[], values: number[], stride: number, t: number, comp: number): number {
  const n = times.length;
  if (!n) return 0;
  if (t <= times[0]!) return values[comp]!;
  if (t >= times[n - 1]!) return values[(n - 1) * stride + comp]!;
  let i = 0;
  while (i + 1 < n && times[i + 1]! < t) i++;
  const a = times[i]!, b = times[i + 1]!, f = b > a ? (t - a) / (b - a) : 0;
  return values[i * stride + comp]! * (1 - f) + values[(i + 1) * stride + comp]! * f;
}

export const COLLADA_TPS = 30;

/**
 * Node animation of a Collada file: <library_animations> channels "node/sid", "node/sid.X|Y|Z|ANGLE",
 * "node/sid(i)(j)" (matrix element). For every node the times of all its channels are merged and the local matrix is
 * rebuilt from the node's transform elements with the animated values (keys linear, tangents ignored), then split into
 * TRS keys. Nodes of the file without channels get one key with their pose (as HPL1 does for unanimated bones).
 * `target` maps a node (id, name, sid) to the skeleton index (-1: not in the skeleton).
 */
export function colladaMotion(xml: string, name: string, target: (id: string, name: string, sid: string) => number): NodeMotion {
  const sn = sceneNodes(xml);
  const byId = new Map(sn.map((n, i) => [n.id, i] as const));
  // samplers and their sources
  const lib = first(xml, 'library_animations');
  const ch = new Map<number, Array<{ sid: string; member: string; times: number[]; values: number[]; stride: number }>>();
  if (lib) {
    const srcs = new Map<string, { data: number[]; stride: number }>();
    for (const s of elements(lib.body, 'source')) {
      const fa = first(s.body, 'float_array'), acc = first(s.body, 'accessor');
      if (fa) srcs.set(attr(s.tag, 'id') ?? '', { data: nums(fa.body), stride: +(acc ? attr(acc.tag, 'stride') ?? '1' : '1') });
    }
    const samplers = new Map<string, { input?: string; output?: string }>();
    for (const s of elements(lib.body, 'sampler')) {
      const x: { input?: string; output?: string } = {};
      for (const i of elements(s.body, 'input')) {
        const sem = attr(i.tag, 'semantic'), src = (attr(i.tag, 'source') ?? '').replace(/^#/, '');
        if (sem === 'INPUT') x.input = src; else if (sem === 'OUTPUT') x.output = src;
      }
      samplers.set(attr(s.tag, 'id') ?? '', x);
    }
    for (const c of elements(lib.body, 'channel')) {
      const smp = samplers.get((attr(c.tag, 'source') ?? '').replace(/^#/, '')), tgt = attr(c.tag, 'target') ?? '';
      const m = /^([^/]+)\/([^.(]+)(.*)$/.exec(tgt);
      if (!smp?.input || !smp.output || !m) continue;
      const ni = byId.get(m[1]!);
      const ti = srcs.get(smp.input), vo = srcs.get(smp.output);
      if (ni === undefined || !ti || !vo) continue;
      (ch.get(ni) ?? ch.set(ni, []).get(ni)!).push({ sid: m[2]!, member: m[3]!.replace(/^\./, '').toUpperCase(), times: ti.data, values: vo.data, stride: vo.stride });
    }
  }
  const chan = new Map<number, NodeChannel>();
  let end = 0;
  sn.forEach((n, i) => {
    const bi = target(n.id, n.name, n.sid);
    if (bi < 0) return;
    const list = ch.get(i) ?? [];
    const times = [...new Set(list.flatMap((c) => c.times))].sort((a, b) => a - b);
    if (!times.length) times.push(0);
    const pos: Array<[number, number[]]> = [], rot: Array<[number, number[]]> = [], scl: Array<[number, number[]]> = [];
    for (const t of times) {
      const xf = n.xf.map((x) => ({ ...x, v: x.v.slice() }));
      for (const c of list) {
        const x = xf.find((e) => e.sid === c.sid);
        if (!x) continue;
        const mem = c.member, idx = /^\((\d+)\)\((\d+)\)$/.exec(mem);
        if (!mem) for (let k = 0; k < Math.min(c.stride, x.v.length); k++) x.v[k] = sample(c.times, c.values, c.stride, t, k);
        else if (idx && x.type === 'matrix') x.v[+idx[1]! * 4 + +idx[2]!] = sample(c.times, c.values, c.stride, t, 0);
        else {
          const k = mem === 'ANGLE' ? 3 : mem === 'X' ? 0 : mem === 'Y' ? 1 : mem === 'Z' ? 2 : -1;
          if (k >= 0) x.v[k] = sample(c.times, c.values, c.stride, t, 0);
        }
      }
      const trs = matToTRS(xformMatrix(xf)), f = t * COLLADA_TPS;
      pos.push([f, [...trs.t]]); rot.push([f, [...trs.q]]); scl.push([f, [...trs.s]]);
      end = Math.max(end, t);
    }
    chan.set(bi, { pos, rot, scl });
  });
  return { kind: 'node', name, tps: COLLADA_TPS, chan, duration: end, frames: Math.round(end * COLLADA_TPS) + 1 };
}
