import { describe, expect, it } from 'vitest';
import type { Archive, ArchiveEntry } from '@gmvjs/core/types';
import type { LoadContext } from '@gmvjs/core/plugin';
import { isHpl1Map, loadHpl1Ent, loadHpl1Map, refFiles } from '../src/map';

const enc = (s: string) => new TextEncoder().encode(s);
function folder(files: Record<string, Uint8Array>): { ctx: LoadContext; file: (p: string) => never } {
  const entries: ArchiveEntry[] = Object.keys(files).map((path) => ({ path, size: files[path]!.length }));
  const arch = {
    name: 'redist', kind: 'folder', version: 0, entries, index: new Map(), byKey: new Map(),
    lookup: (p: string) => entries.find((e) => e.path === p) ?? null,
    read: async (e: ArchiveEntry) => files[e.path]!,
  } as unknown as Archive;
  const ctx: LoadContext = { files: [], archives: [arch], sibling: async () => null, readPath: async (p) => files[p] ?? null };
  const file = (p: string) => ({ name: p.split('/').pop()!, path: p, arrayBuffer: async () => files[p]!.slice().buffer }) as never;
  return { ctx, file };
}

// a unit triangle geometry with a textured material
const dae = (nodes: string, tex = 'file://C|/penumbra/redist/textures/wall01.tga') => `<?xml version="1.0"?>
<COLLADA version="1.4.0"><asset><up_axis>Y_UP</up_axis></asset>
<library_images><image id="img"><init_from>${tex}</init_from></image></library_images>
<library_materials><material id="mat" name="mat"><instance_effect url="#fx"/></material></library_materials>
<library_effects><effect id="fx"><profile_COMMON><technique sid="t"><phong><diffuse><texture texture="img" texcoord="uv"/></diffuse></phong></technique></profile_COMMON></effect></library_effects>
<library_geometries><geometry id="tri" name="triShape"><mesh>
  <source id="p"><float_array id="pa" count="9">0 0 0 1 0 0 0 1 0</float_array><technique_common><accessor source="#pa" count="3" stride="3"/></technique_common></source>
  <vertices id="v"><input semantic="POSITION" source="#p"/></vertices>
  <triangles material="m" count="1"><input semantic="VERTEX" source="#v" offset="0"/><p>0 1 2</p></triangles>
</mesh></geometry></library_geometries>
<library_visual_scenes><visual_scene id="s">${nodes}</visual_scene></library_visual_scenes></COLLADA>`;
const geo = `<instance_geometry url="#tri"><bind_material><technique_common><instance_material symbol="m" target="#mat"/></technique_common></bind_material></instance_geometry>`;

const DAE13 = `<?xml version="1.0"?>
<COLLADA version="1.3.1"><asset><up_axis>Y_UP</up_axis></asset>
<library type="IMAGE"><image id="img" name="img" source="./can.png"/></library>
<library type="TEXTURE"><texture id="img-DIFFUSE"><technique profile="COMMON"><input semantic="IMAGE" source="#img"/></technique></texture></library>
<library type="MATERIAL"><material id="can1"><shader><technique profile="COMMON"><pass><input semantic="TEXTURE" source="#img-DIFFUSE"/></pass></technique></shader></material></library>
<library type="GEOMETRY"><geometry id="canShape-lib" name="canShape"><mesh>
  <source id="p"><float_array id="pa" count="9">0 0 0 1 0 0 0 1 0</float_array><technique profile="COMMON"><accessor source="#pa" count="3" stride="3"/></technique></source>
  <source id="t"><float_array id="ta" count="6">0 0 1 0 0 1</float_array><technique profile="COMMON"><accessor source="#ta" count="3" stride="2"/></technique></source>
  <vertices id="v"><input semantic="POSITION" source="#p"/></vertices>
  <triangles material="#can1" count="1"><input semantic="VERTEX" idx="0" source="#v"/><input semantic="TEXCOORD" idx="1" source="#t"/><p>0 0 1 1</p><p>2 2</p></triangles>
</mesh></geometry></library>
<scene name="can"><node id="g" name="group1"><translate>0 2 0</translate><node id="c" name="can"><instance url="#canShape-lib"/></node><node id="x" name="_collider_box_1"><instance url="#canShape-lib"/></node></node></scene>
</COLLADA>`;

describe('HPL1 Collada 1.3 models', () => {
  it('reads <library type=…>, idx inputs, <instance url>, nodes right in <scene>, material pass textures', async () => {
    const { ctx, file } = folder({
      'models/can/can.dae': enc(DAE13),
      'models/can/can.mat': enc('<Material><Main Type="Diffuse"/><TextureUnits><Diffuse File="can.jpg"/></TextureUnits></Material>'),
      'models/can/can.ent': enc('<ENTITY><GRAPHICS ModelFile="can"/></ENTITY>'),
    });
    const m = await loadHpl1Ent(file('models/can/can.ent'), ctx);
    expect(m.meshes).toHaveLength(1);
    expect(m.meshes[0]).toMatchObject({ texture: 'models/can/can.jpg', vertexCount: 3 });
    expect(Array.from(m.meshes[0]!.pos.slice(3, 6))).toEqual([1, 2, 0]);
  });
});

describe('HPL1 levels', () => {
  it('parses _ref_ names (new style, then old style)', () => {
    expect(refFiles('_ref_kitchen_soup_can_rationcan1')).toEqual(['kitchen_soup_can', 'soup_can_rationcan1']);
    expect(refFiles('_room1')).toEqual([]);
  });

  it('assembles rooms, skips helpers and places _ref_ entities from .ent files with .mat textures', async () => {
    const map = dae(`
      <node name="_room1"><node name="wall_noshadow">${geo}</node></node>
      <node name="_collider_box_1">${geo}</node>
      <node name="_ref_props_crate_box1"><translate>0 0 5</translate><node name="child">${geo}</node></node>
      <node name="_ref_missing_thing_x1"><translate>1 0 0</translate></node>`);
    expect(isHpl1Map(map)).toBe(true);
    const { ctx, file } = folder({
      'maps/level01.dae': enc(map),
      'textures/wall01.mat': enc('<Material><Main Type="Diffuse"/><TextureUnits><Diffuse File="wall01.jpg"/></TextureUnits></Material>'),
      'models/props/props_crate.ent': enc('<ENTITY><MAIN Name="props_crate" Type="Object"/><GRAPHICS ModelFile = "props_crate" /></ENTITY>'),
      'models/props/props_crate.dae': enc(dae(`<node name="crate">${geo}</node><node name="_collider_box_1">${geo}</node>`, './crate.tga')),
      'models/props/crate.mat': enc('<Material><Main Type="Modulative"/><TextureUnits><Diffuse File="crate.jpg"/></TextureUnits></Material>'),
    });
    const m = await loadHpl1Map(file('maps/level01.dae'), ctx);
    const wall = m.meshes.find((x) => x.texture === 'textures/wall01.jpg')!;
    expect(wall.vertexCount).toBe(3);
    const crate = m.meshes.find((x) => x.texture === 'models/props/crate.jpg')!;
    expect(crate.defaultHidden).toBe(true); // Modulative material
    expect(Array.from(crate.pos.slice(0, 3))).toEqual([0, 0, 5]);
    expect(crate.vertexCount).toBe(3); // the entity's collider is skipped
    expect(m.meshes.reduce((s, x) => s + x.vertexCount, 0)).toBe(6); // the map's collider is skipped
    expect(m.info.join('\n')).toMatch(/сущностей \(_ref\): 2, размещено: 1[\s\S]*не найдено: 1/);
  });

  it('opens a .ent with SUBMESH material overrides', async () => {
    const { ctx, file } = folder({
      'models/props/props_crate.ent': enc('<ENTITY><SUBMESH Name="triShape" MaterialFile="crate_red"/><GRAPHICS ModelFile="props_crate"/></ENTITY>'),
      'models/props/props_crate.dae': enc(dae(`<node name="crate">${geo}</node>`)),
      'models/props/crate_red.mat': enc('<Material><Main Type="Diffuse"/><TextureUnits><Diffuse File="crate_red.jpg"/></TextureUnits></Material>'),
    });
    const m = await loadHpl1Ent(file('models/props/props_crate.ent'), ctx);
    expect(m.meshes[0]!.texture).toBe('models/props/crate_red.jpg');
  });
});

// two joints: Root at the origin, Bone at x = 1 (rotateZ animated); three vertices: one on Root, two on Bone
const SKIN = `<?xml version="1.0"?>
<COLLADA version="1.4.0"><asset><up_axis>Y_UP</up_axis></asset>
<library_geometries><geometry id="g" name="bodyShape"><mesh>
  <source id="p"><float_array id="pa" count="9">0 0 0 2 0 0 1 1 0</float_array><technique_common><accessor source="#pa" count="3" stride="3"/></technique_common></source>
  <vertices id="v"><input semantic="POSITION" source="#p"/></vertices>
  <triangles material="m" count="1"><input semantic="VERTEX" source="#v" offset="0"/><p>0 1 2</p></triangles>
</mesh></geometry></library_geometries>
<library_controllers><controller id="sc"><skin source="#g"><bind_shape_matrix>1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1</bind_shape_matrix>
  <source id="j"><Name_array id="ja" count="2">Root Bone</Name_array></source>
  <source id="ib"><float_array id="iba" count="32">1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 1 0 0 -1 0 1 0 0 0 0 1 0 0 0 0 1</float_array></source>
  <source id="w"><float_array id="wa" count="1">1</float_array></source>
  <joints><input semantic="JOINT" source="#j"/><input semantic="INV_BIND_MATRIX" source="#ib"/></joints>
  <vertex_weights count="3"><input semantic="JOINT" offset="0" source="#j"/><input semantic="WEIGHT" offset="1" source="#w"/><vcount>1 1 1</vcount><v>0 0 1 0 1 0</v></vertex_weights>
</skin></controller></library_controllers>
<library_visual_scenes><visual_scene id="s">
  <node id="body" name="body"><instance_controller url="#sc"><skeleton>#Root</skeleton></instance_controller></node>
  <node id="Root" name="Root" sid="Root" type="JOINT"><translate sid="translate">0 0 0</translate>
    <node id="Bone" name="Bone" sid="Bone" type="JOINT"><translate sid="translate">1 0 0</translate><rotate sid="rotateZ">0 0 1 0</rotate></node>
    <node id="_collider_capsule_Root" name="_collider_capsule_Root"/>
  </node>
</visual_scene></library_visual_scenes></COLLADA>`;
const ANIM = `<?xml version="1.0"?>
<COLLADA version="1.4.0"><asset><up_axis>Y_UP</up_axis></asset>
<library_animations><animation id="a">
  <source id="t"><float_array id="ta" count="2">0 1</float_array><technique_common><accessor source="#ta" count="2"/></technique_common></source>
  <source id="o"><float_array id="oa" count="2">0 90</float_array><technique_common><accessor source="#oa" count="2"/></technique_common></source>
  <sampler id="s"><input semantic="INPUT" source="#t"/><input semantic="OUTPUT" source="#o"/></sampler>
  <channel source="#s" target="Bone/rotateZ.ANGLE"/>
</animation></library_animations>
<library_visual_scenes><visual_scene id="s">
  <node id="Root" name="Root" sid="Root" type="JOINT"><translate sid="translate">0 0 0</translate>
    <node id="Bone" name="Bone" sid="Bone" type="JOINT"><translate sid="translate">1 0 0</translate><rotate sid="rotateZ">0 0 1 0</rotate></node>
  </node>
</visual_scene></library_visual_scenes></COLLADA>`;

describe('HPL1 characters', () => {
  const skinPos = (m: Awaited<ReturnType<typeof loadHpl1Ent>>, v: number) => {
    const me = m.meshes[0]!, M = m.skeleton!.skinV[me.bone[v * 4]!]!, x = me.pos[v * 3]!, y = me.pos[v * 3 + 1]!, z = me.pos[v * 3 + 2]!;
    return [0, 1, 2].map((r) => Math.round((M[r]! * x + M[4 + r]! * y + M[8 + r]! * z + M[12 + r]!) * 1000) / 1000 + 0);
  };
  it('reads the skin and plays the animations listed by the .ent (linear keys, Speed)', async () => {
    const { ctx, file } = folder({
      'models/characters/x/character_x.ent': enc('<ENTITY><GRAPHICS ModelFile="character_x_base.dae"/><ANIMATIONS><Animation File="character_x_bend.dae" Name="Bend" Speed="2"/></ANIMATIONS></ENTITY>'),
      'models/characters/x/character_x_base.dae': enc(SKIN),
      'models/characters/x/character_x_bend.dae': enc(ANIM),
    });
    const m = await loadHpl1Ent(file('models/characters/x/character_x.ent'), ctx);
    expect(m.skeleton!.n).toBe(3); // body, Root, Bone (the collider is skipped)
    expect(m.motions.map((x) => x.name)).toEqual(['Bend']);
    m.skeleton!.pose(null, 0, false);
    expect(skinPos(m, 1)).toEqual([2, 0, 0]);
    const mo = await m.motions[0]!.load!();
    expect(mo.duration).toBe(0.5);
    m.skeleton!.pose(mo, 0.5, false); // the end: 90° about Z at the Bone joint
    expect(skinPos(m, 1)).toEqual([1, 1, 0]);
    expect(skinPos(m, 0)).toEqual([0, 0, 0]);
    m.skeleton!.pose(mo, 0.25, false); // half way: 45°
    expect(skinPos(m, 1)).toEqual([1.707, 0.707, 0]);
  });

  it('opens a skinned …_base.dae on its own and finds its entity', async () => {
    const { ctx, file } = folder({
      'models/characters/x/character_x.ent': enc('<ENTITY><GRAPHICS ModelFile="character_x_base.dae"/><ANIMATIONS><Animation File="character_x_bend.dae" Name="Bend"/></ANIMATIONS></ENTITY>'),
      'models/characters/x/character_x_base.dae': enc(SKIN),
      'models/characters/x/character_x_bend.dae': enc(ANIM),
    });
    const { hpl1Engine } = await import('../src/index');
    const m = await hpl1Engine.formats![0]!.load(file('models/characters/x/character_x_base.dae'), ctx);
    expect(m.info.join(' ')).toContain('character_x.ent');
    expect(m.motions).toHaveLength(1);
    // a file with geometry, skin and keys: its own animation comes first
    const both = SKIN.replace('<library_visual_scenes>', ANIM.slice(ANIM.indexOf('<library_animations>'), ANIM.indexOf('</library_animations>') + 21) + '<library_visual_scenes>');
    const { ctx: c2, file: f2 } = folder({ 'models/x/x_walk.dae': enc(both) });
    const w = await hpl1Engine.formats![0]!.load(f2('models/x/x_walk.dae'), c2);
    expect(w.motions[0]!.name).toBe('x_walk');
    expect(w.motions[0]!.duration).toBe(1);
    await expect(hpl1Engine.formats![0]!.load(file('models/characters/x/character_x_bend.dae'), ctx)).rejects.toHaveProperty('motionOnly', true);
  });
});
