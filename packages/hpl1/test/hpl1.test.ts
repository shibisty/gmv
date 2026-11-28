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
