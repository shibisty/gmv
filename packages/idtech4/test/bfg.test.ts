import { describe, expect, it } from 'vitest';
import { memFolder } from '@gmvjs/test-utils/folder';
import { parseBproc, parseBrm } from '../src/brm';
import { decodeBimage } from '../src/bimage';
import { openResources } from '../src/resources';
import { parseLwo } from '../src/lwo';
import { parseAse } from '../src/ase';
import { entityMatrix, loadBproc, loadProc, parseDefModels } from '../src/proc';
import { makeProc } from '@gmvjs/test-utils/idtech';

/** Big-endian / little-endian byte writer. */
class W {
  b: number[] = [];
  be(v: number) { this.b.push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255); return this; }
  le(v: number) { this.b.push(v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255); return this; }
  u16be(v: number) { this.b.push((v >> 8) & 255, v & 255); return this; }
  f32le(v: number) { const d = new DataView(new ArrayBuffer(4)); d.setFloat32(0, v, true); this.b.push(...new Uint8Array(d.buffer)); return this; }
  f32be(v: number) { const d = new DataView(new ArrayBuffer(4)); d.setFloat32(0, v); this.b.push(...new Uint8Array(d.buffer)); return this; }
  str(s: string) { this.le(s.length); for (const c of s) this.b.push(c.charCodeAt(0)); return this; }
  raw(...x: number[]) { this.b.push(...x); return this; }
  bytes(u: Uint8Array) { this.b.push(...u); return this; }
  get u8(): Uint8Array<ArrayBuffer> { return Uint8Array.from(this.b); }
}

/** One-surface BRM: a quad (2 triangles) in the XY plane, UV halfs 0/1 (0x3c00 = 1.0). */
function brm(name: string, material: string): Uint8Array {
  const w = new W().raw(0x42, 0x52, 0x4d, 108).be(0).be(0).be(1);
  w.be(0).str(material).raw(1);
  for (let i = 0; i < 6; i++) w.f32le(0);
  w.be(0).raw(0, 1, 0, 0).be(4).be(4);
  const v = [[0, 0, 0, 0, 0], [10, 0, 0, 0x3c00, 0], [10, 10, 0, 0x3c00, 0x3c00], [0, 10, 0, 0, 0x3c00]];
  for (const [x, y, z, s, t] of v) { w.f32le(x!).f32le(y!).f32le(z!).u16be(s!).u16be(t!).raw(128, 128, 255, 0, 255, 128, 128, 0, 0, 0, 0, 0, 0, 0, 0, 0); }
  w.be(0).be(6);
  for (const i of [0, 2, 1, 0, 3, 2]) w.u16be(i);
  w.be(0).be(0).be(0).be(0).raw(0).be(0).be(0).be(0);
  for (let i = 0; i < 6; i++) w.f32le(0);
  w.be(0).be(0).be(0).str(name).raw(0, 0, 0, 0, 0, 0, 0, 0, 0);
  return w.u8;
}

function bproc(models: Array<[string, Uint8Array]>): Uint8Array {
  const w = new W().raw(0x50, 0x52, 0x4f, 1).be(models.length + 2).str('maps/t.map').be(0).be(0);
  for (const [n, m] of models) w.str('shadowmodel').str(n).bytes(m);
  w.str('interAreaPortals').be(1).be(1).be(3).be(0).be(0);
  for (let i = 0; i < 9; i++) w.f32be(0);
  w.str('nodes').be(1);
  for (let i = 0; i < 4; i++) w.f32be(0);
  w.be(0).be(0);
  return w.u8;
}

/** .bimage, one 2D level. */
function bimage(fmt: number, cf: number, wd: number, ht: number, data: number[]): Uint8Array {
  return new W().be(0).be(0).raw(0x0a, 0x4d, 0x49, 0x42).be(1).be(fmt).be(cf).be(wd).be(ht).be(1).be(0).be(0).be(wd).be(ht).be(data.length).raw(...data).u8;
}

function resources(files: Array<[string, Uint8Array]>): Uint8Array {
  const body = new W(), table = new W().be(files.length);
  let off = 12;
  for (const [n, d] of files) { body.bytes(d); table.str(n).be(off).be(d.length); off += d.length; }
  return new W().be(0xd000000d).be(off).be(table.b.length).bytes(body.u8).bytes(table.u8).u8;
}

describe('DOOM 3 BFG binary formats', () => {
  it('reads BRM static models and .bproc levels', () => {
    const m = parseBrm(brm('models/x', 'textures/a/b'));
    expect(m.name).toBe('models/x');
    expect(m.surfaces[0]!.material).toBe('textures/a/b');
    expect(Array.from(m.surfaces[0]!.uv.slice(2, 4))).toEqual([1, 0]);
    expect(Array.from(m.surfaces[0]!.idx)).toEqual([0, 2, 1, 0, 3, 2]);
    expect(m.surfaces[0]!.nor[2]).toBeCloseTo(1, 1);
    const p = parseBproc(bproc([['_area0', brm('_area0', 'textures/a/floor')], ['_prelight_x', brm('_prelight_x', 'q')], ['func_static_1', brm('func_static_1', 'textures/a/crate')]]));
    expect(p.mapName).toBe('maps/t.map');
    expect(p.models.map((x) => x.name)).toEqual(['_area0', 'func_static_1']);
  });

  it('decodes .bimage: RGBA8, YCoCg DXT5, coverage alpha', () => {
    const rgba = decodeBimage(bimage(1, 0, 1, 1, [10, 20, 30, 40]).slice().buffer);
    expect(Array.from(rgba.rgba!)).toEqual([10, 20, 30, 40]);
    // DXT5 block: alpha (Y) 128, colour (Co, Cg, scale) = 565 (16, 32, 0) ≈ (0.5, 0.5, 0): mid grey
    const blk = [128, 128, 0, 0, 0, 0, 0, 0, 0x00, 0x84, 0x00, 0x84, 0, 0, 0, 0];
    const g = decodeBimage(bimage(8, 2, 4, 4, blk).slice().buffer);
    for (const c of g.rgba!.slice(0, 3)) expect(Math.abs(c - 128)).toBeLessThan(8);
    // with a coverage map (green = alpha) appended
    const both = new Uint8Array([...bimage(1, 0, 1, 1, [1, 2, 3, 255]), ...bimage(1, 3, 1, 1, [0, 77, 0, 255])]);
    expect(decodeBimage(both.slice().buffer).rgba![3]).toBe(77);
  });

  it('opens .resources: entries, the texture index by image name with the best usage', async () => {
    const rez = resources([
      ['generated/images/textures/a/b_d#__0100.bimage', bimage(1, 0, 1, 1, [1, 2, 3, 255])],
      ['generated/images/textures/a/b_d#__1000.bimage', bimage(1, 3, 1, 1, [0, 9, 0, 255])],
      ['generated/images/textures/a/b_d#__0300.bimage', bimage(1, 0, 1, 1, [0, 0, 0, 0])],
      ['Maps/T.map', new TextEncoder().encode('{ "classname" "worldspawn" }')],
    ]);
    const a = await openResources(new File([rez.slice().buffer], 'x.resources'));
    expect(a.entries.map((e) => e.path)).toContain('maps/t.map');
    const e = a.byKey.get('textures/a/b_d')!;
    expect(e.path).toContain('#__0100');
    const img = decodeBimage(await a.fileOf(e).arrayBuffer());
    expect(Array.from(img.rgba!)).toEqual([1, 2, 3, 9]); // alpha from the coverage map
  });

  it('builds a .bproc level and places entity models: proc models, .blwo files, entityDef classnames', async () => {
    const map = `{ "classname" "worldspawn" }
{ "classname" "func_static" "name" "func_static_1" "model" "func_static_1" "origin" "100 0 0" }
{ "classname" "func_static" "name" "chair" "model" "models/chair.lwo" "origin" "0 50 0" "angle" "90" }
{ "classname" "moveable_can" "name" "can" "origin" "0 0 20" }`;
    const { ctx, file } = memFolder({
      'generated/maps/t.bproc': bproc([['_area0', brm('_area0', 'textures/a/floor')], ['func_static_1', brm('func_static_1', 'textures/a/crate')]]),
      'maps/t.map': map,
      'def/m.def': 'entityDef moveable_base { "model" "models/base.ase" }\nentityDef moveable_can { "inherit" "moveable_base" }',
      'generated/rendermodels/models/chair.blwo': brm('models/chair', 'models/chair'),
      'generated/rendermodels/models/base.base': brm('models/base', 'models/can'),
    });
    const m = await loadBproc(file('generated/maps/t.bproc'), ctx);
    expect(m.info.join('\n')).toContain('размещено 2 (2 моделей)');
    const chair = m.meshes.find((x) => x.texture === 'models/chair')!;
    // (10,0,0) yawed 90° -> (0,10,0), +50 Y
    expect(Array.from(chair.pos.slice(3, 6)).map((v) => Math.round(v))).toEqual([0, 60, 0]);
    const can = m.meshes.find((x) => x.texture === 'models/can')!;
    expect(can.pos[2]).toBe(20);
  });
});

describe('Doom 3 / Quake 4 entity model files', () => {
  it('reads LWO2: first layer, surface tags, (x, z, y), VMAD over VMAP, t inverted', () => {
    const ch = (id: string, body: W) => { const w = new W(); for (const c of id) w.raw(c.charCodeAt(0)); w.be(body.b.length).bytes(body.u8); if (body.b.length & 1) w.raw(0); return w; };
    const s0 = (w: W, s: string) => { for (const c of s) w.raw(c.charCodeAt(0)); w.raw(0); if ((s.length + 1) & 1) w.raw(0); return w; };
    const tags = s0(new W(), 'textures/a/b.tga');
    const pnts = new W(); for (const p of [[0, 0, 0], [1, 0, 0], [0, 0, 2]]) pnts.f32be(p[0]!).f32be(p[1]!).f32be(p[2]!);
    const pols = new W().raw(70, 65, 67, 69).u16be(3).u16be(0).u16be(1).u16be(2);
    const ptag = new W().raw(83, 85, 82, 70).u16be(0).u16be(0);
    const vmap = s0(new W().raw(84, 88, 85, 86).u16be(2), 'uv'); for (const [v, u, t] of [[0, 0, 0], [1, 1, 0], [2, 0, 1]]) vmap.u16be(v!).f32be(u!).f32be(t!);
    const vmad = s0(new W().raw(84, 88, 85, 86).u16be(2), 'uv').u16be(1).u16be(0).f32be(0.5).f32be(0.25);
    const body = new W().raw(76, 87, 79, 50).bytes(ch('TAGS', tags).u8).bytes(ch('LAYR', new W().u16be(0).u16be(0).raw(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0)).u8)
      .bytes(ch('PNTS', pnts).u8).bytes(ch('VMAP', vmap).u8).bytes(ch('POLS', pols).u8).bytes(ch('PTAG', ptag).u8).bytes(ch('VMAD', vmad).u8)
      .bytes(ch('LAYR', new W().u16be(1).u16be(0)).u8).bytes(ch('PNTS', new W().f32be(9).f32be(9).f32be(9)).u8);
    const lwo = new W().raw(70, 79, 82, 77).be(body.b.length).bytes(body.u8).u8;
    const m = parseLwo(lwo);
    expect(m.surfaces).toHaveLength(1);
    const s = m.surfaces[0]!;
    expect(s.material).toBe('textures/a/b');
    expect(Array.from(s.pos)).toEqual([0, 0, 0, 1, 0, 0, 0, 2, 0]);
    expect(Array.from(s.uv)).toEqual([0, 1, 0.5, 0.75, 0, 0]);
  });

  it('reads ASE: bitmap path -> material, faces flipped, t inverted', () => {
    const m = parseAse(`*MATERIAL_LIST { *MATERIAL_COUNT 1 *MATERIAL 0 { *MATERIAL_NAME "m" *MAP_DIFFUSE { *BITMAP "//doom/base/textures/a/b.tga" *UVW_U_OFFSET 0.0 } } }
*GEOMOBJECT { *NODE_NAME "o" *NODE_TM { *TM_ROW0 1 0 0 } *MESH { *MESH_VERTEX_LIST { *MESH_VERTEX 0 0 0 0 *MESH_VERTEX 1 1 0 0 *MESH_VERTEX 2 0 1 0 }
*MESH_FACE_LIST { *MESH_FACE 0: A: 0 B: 1 C: 2 AB: 1 BC: 1 CA: 1 *MESH_SMOOTHING 1 *MESH_MTLID 0 }
*MESH_TVERTLIST { *MESH_TVERT 0 0 0 0 *MESH_TVERT 1 1 0 0 *MESH_TVERT 2 0 1 0 } *MESH_TFACELIST { *MESH_TFACE 0 0 1 2 } } *MATERIAL_REF 0 }`);
    const s = m.surfaces[0]!;
    expect(s.material).toBe('textures/a/b');
    expect(Array.from(s.pos)).toEqual([0, 0, 0, 0, 1, 0, 1, 0, 0]);
    expect(Array.from(s.uv)).toEqual([0, 1, 0, 0, 1, 1]);
  });

  it('places .lwo / .ase entity models in a text .proc level; defs follow inherit', async () => {
    expect(parseDefModels('entityDef a { "inherit" "b" } model x { mesh y } entityDef b { "model" "m.lwo" }').get('b')!.model).toBe('m.lwo');
    const M = entityMatrix(new Map([['angle', '180'], ['origin', '1 2 3']]));
    expect(M.map((v) => Math.round(v) + 0)).toEqual([-1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 1, 2, 3, 1]);
    const { ctx, file } = memFolder({
      'maps/t.proc': makeProc(),
      'maps/t.map': '{ "classname" "worldspawn" }\n{ "classname" "func_static" "name" "x" "model" "models/box.ase" "origin" "0 0 64" }',
      'models/box.ase': '*MATERIAL_LIST { *MATERIAL 0 { *MAP_DIFFUSE { *BITMAP "c:/doom/base/textures/box.tga" } } } *GEOMOBJECT { *MESH { *MESH_VERTEX_LIST { *MESH_VERTEX 0 0 0 0 *MESH_VERTEX 1 1 0 0 *MESH_VERTEX 2 0 1 0 } *MESH_FACE_LIST { *MESH_FACE 0: A: 0 B: 1 C: 2 } } *MATERIAL_REF 0 }',
    });
    const m = await loadProc(file('maps/t.proc'), ctx);
    const box = m.meshes.find((x) => x.texture === 'textures/box')!;
    expect(box.pos[2]).toBe(64);
  });
});
