// 3ds Max ASCII export (.ase) as id Tech 4 reads it (Model_ase.cpp / ConvertASEToModelSurfaces): vertices are already in
// model space, faces are flipped to clockwise (a, c, b), t is inverted, the material is the diffuse *BITMAP path made
// relative to the game folder ("…/base/textures/x.tga" -> "textures/x"). UV offset / tiling are applied, rotation is not.
import type { ProcModel, ProcSurface } from './proc';
import { faceNormals } from './lwo';

interface AseMat { name: string; uOff: number; vOff: number; uTile: number; vTile: number; subs: AseMat[] }

/** "//doom/base/textures/a/b.tga" -> "textures/a/b". */
export function aseMaterialName(bitmap: string): string {
  let s = bitmap.replace(/\\/g, '/').toLowerCase();
  const m = /\/(?:base|d3xp|q4base|q4mp|baseq4)\/(.*)$/.exec(s) ?? /(?:^|\/)((?:textures|models|gfx|lights)\/.*)$/.exec(s);
  if (m) s = m[1]!;
  return s.replace(/\.[^./]+$/, '');
}

export function parseAse(text: string): ProcModel {
  const tok = text.match(/"[^"]*"|\{|\}|[^\s{}"]+/g) ?? [];
  let i = 0;
  const mats: AseMat[] = [];
  const surfaces = new Map<string, { pos: number[]; uv: number[]; idx: number[] }>();
  const skipBlock = () => { let d = 0; for (; i < tok.length; i++) { if (tok[i] === '{') d++; else if (tok[i] === '}' && --d === 0) { i++; return; } } };
  const parseMat = (): AseMat => { // at '{'
    const m: AseMat = { name: '', uOff: 0, vOff: 0, uTile: 1, vTile: 1, subs: [] };
    i++;
    while (i < tok.length && tok[i] !== '}') {
      const t = tok[i++]!;
      if (t === '*MAP_DIFFUSE') {
        i++;
        while (i < tok.length && tok[i] !== '}') {
          const k = tok[i++]!;
          if (k === '*BITMAP') m.name = aseMaterialName(tok[i++]!.replace(/"/g, ''));
          else if (k === '*UVW_U_OFFSET') m.uOff = +tok[i++]!;
          else if (k === '*UVW_V_OFFSET') m.vOff = +tok[i++]!;
          else if (k === '*UVW_U_TILING') m.uTile = +tok[i++]!;
          else if (k === '*UVW_V_TILING') m.vTile = +tok[i++]!;
          else if (tok[i] === '{') skipBlock();
        }
        i++;
      } else if (t === '*SUBMATERIAL') { i++; m.subs.push(parseMat()); }
      else if (tok[i] === '{') skipBlock();
    }
    i++;
    return m;
  };
  while (i < tok.length) {
    const t = tok[i++]!;
    if (t === '*MATERIAL' && tok[i + 1] === '{') { i++; mats.push(parseMat()); }
    else if (t === '*GEOMOBJECT' && tok[i] === '{') {
      i++;
      const verts: number[] = [], tverts: number[] = [], faces: number[] = [], tfaces: number[] = [];
      let matRef = 0, depth = 1;
      while (i < tok.length && depth > 0) {
        const k = tok[i++]!;
        if (k === '{') depth++;
        else if (k === '}') depth--;
        else if (k === '*MESH_VERTEX') { i++; verts.push(+tok[i++]!, +tok[i++]!, +tok[i++]!); }
        else if (k === '*MESH_FACE') { i++; i++; const a = +tok[i++]!; i++; const b = +tok[i++]!; i++; const c = +tok[i++]!; faces.push(a, c, b); }
        else if (k === '*MESH_TVERT') { i++; tverts.push(+tok[i++]!, 1 - +tok[i++]!); i++; }
        else if (k === '*MESH_TFACE') { i++; const a = +tok[i++]!, b = +tok[i++]!, c = +tok[i++]!; tfaces.push(a, c, b); }
        else if (k === '*MATERIAL_REF') matRef = +tok[i++]!;
      }
      const mat = mats[matRef];
      const name = mat?.name || mat?.subs.find((s) => s.name)?.name || '';
      const mm = mat && !mat.name && mat.subs.length ? mat.subs.find((s) => s.name) ?? mat : mat;
      let s = surfaces.get(name);
      if (!s) surfaces.set(name, (s = { pos: [], uv: [], idx: [] }));
      const withUv = tfaces.length === faces.length && tverts.length > 0, base = s.pos.length / 3;
      // one vertex per face corner (simple; the viewer merges nothing here)
      for (let f = 0; f < faces.length; f++) {
        const v = faces[f]!;
        s.pos.push(verts[v * 3] ?? 0, verts[v * 3 + 1] ?? 0, verts[v * 3 + 2] ?? 0);
        if (withUv) {
          const tv = tfaces[f]!;
          s.uv.push((tverts[tv * 2] ?? 0) * (mm?.uTile ?? 1) - (mm?.uOff ?? 0), (tverts[tv * 2 + 1] ?? 0) * (mm?.vTile ?? 1) + (mm?.vOff ?? 0));
        } else s.uv.push(0, 0);
        s.idx.push(base + f);
      }
    }
  }
  const out: ProcSurface[] = [];
  for (const [material, s] of surfaces) {
    if (!s.idx.length) continue;
    const pos = Float32Array.from(s.pos), idx = Uint32Array.from(s.idx);
    out.push({ material, pos, uv: Float32Array.from(s.uv), nor: faceNormals(pos, idx), idx });
  }
  if (!out.length) throw new Error('ASE: нет геометрии');
  return { name: '', surfaces: out };
}
