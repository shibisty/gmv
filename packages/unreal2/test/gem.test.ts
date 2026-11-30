// Unreal II Golem (.gem): object store, a model with two bones, weights, UV and a material, packed rotation keys.
import { describe, expect, it } from 'vitest';
import { blueprintScripts, gemAttachments, gemLinkExternals, gemParams, gemQuat, loadGem, parseGem } from '../src/gem';

/** Packs an axis/angle rotation as Golem does: 3 sign bits, x 10 bits, y 11 bits (z = 2046 − x − y), angle 16 bits. */
function packRot(axis: [number, number, number], angle: number): number[] {
  const s = Math.abs(axis[0]) + Math.abs(axis[1]) + Math.abs(axis[2]);
  const x = Math.round((Math.abs(axis[0]) / s) * 2046), y = Math.round((Math.abs(axis[1]) / s) * 2046);
  const sign = (axis[0] < 0 ? 4 : 0) | (axis[1] < 0 ? 2 : 0) | (axis[2] < 0 ? 1 : 0);
  const lo = (sign << 21) | (x << 11) | y, a = Math.round((angle / Math.PI) * 32768) & 0xffff;
  return [lo & 255, (lo >> 8) & 255, (lo >> 16) & 255, a & 255, a >> 8];
}

function makeGem(): Uint8Array {
  const strings = [''];
  const sid = (s: string) => { let i = strings.indexOf(s); if (i < 0) { i = strings.length; strings.push(s); } return i; };
  const objs: Array<{ name: string; cls: string; data: number[]; props: Array<[string, number, number]> }> = [];
  const f32 = (v: number) => [...new Uint8Array(new Float32Array([v]).buffer)];
  const u32 = (v: number) => [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255];
  const u16 = (v: number) => [v & 255, v >> 8];
  const obj = (name: string, cls: string, data: number[], props: Array<[string, number, number]>) => { objs.push({ name, cls, data, props }); return objs.length; };
  // hierarchy: root at the origin, child 10 units up
  const bone = (name: string, parent: number, t: number[], q = [0, 0, 0, 1]) => [...u32(sid(name)), ...u32(parent >>> 0), ...t.flatMap(f32), ...q.flatMap(f32), ...[1, 1, 1].flatMap(f32), ...new Array(10).fill(0).flatMap(f32)];
  const H = obj('TestHierarchy', 'GemBoneHierarchy', [...bone('Root', -1, [0, 0, 0]), ...bone('Top', 0, [0, 10, 0], [0, 0, Math.SQRT1_2, Math.SQRT1_2])], [['BoneCount', 1, 2]]);
  const pts = [[0, 0, 0], [5, 0, 0], [0, 10, 0]];
  const V = obj('TestVertices', 'GemVertices', [0, 1, 2].flatMap((i) => [...u16(i), ...u16(i), ...u16(i), ...u16(0)]), [['VertexCount', 1, 3]]);
  const T = obj('TestTriangles', 'GemTriangles', [...u32(2), ...new Array(76).fill(0), ...u16(0), ...u16(0), ...u16(1), ...u16(2), ...u16(0), ...u16(0), ...u16(2), ...u16(1)], [['MaterialCount', 1, 1]]);
  const BP = obj('TestBonePoints', 'GemBonePoints', [
    ...u32(sid('Root')), ...u32(sid('Top')),
    ...pts.flatMap((p, i) => [...p.flatMap(f32), ...u16(1), ...u16(i)]),
    ...[[0, 1], [0, 1], [1, 1]].flatMap(([b, w]) => [...u32(b!), ...f32(w!)]),
  ], [['BoneCount', 1, 2], ['PointCount', 1, 3], ['WeightCount', 1, 3], ['BoneHierarchy', 4, H]]);
  const UV = obj('TestTexUV', 'GemTexUVFrames', [[0, 0], [1, 0], [0, 1]].flat().flatMap(f32), [['TexUVCount', 1, 3]]);
  const mat = new Array(32 * 11).fill(0);
  mat.splice(0, 4, ...u32(sid('skin00')));
  mat.splice((1 + 2) * 32 + 4, 4, ...u32(sid('TestSkin')));
  const M = obj('TestMaterials', 'GemMaterials', mat, [['MaterialCount', 1, 1]]);
  obj('TestModel', 'GemModel', [], [['Vertices', 4, V], ['Triangles', 4, T], ['BonePoints', 4, BP], ['TexUVFrames', 4, UV], ['Materials', 4, M], ['MaterialName', 3, sid('skin00')]]);
  // animation: 2 frames, "Top" keyed in both, rotated 90° about Z in frame 1
  const anim = [
    ...u32(sid('Top')),
    1, 1, 1, 1, 0, 0, // translate, rotate, scale masks per frame
    1, 1, 0, 0, ...u32(0), ...u32(0), ...u32(0),
    1, 1, 0, 0, ...u32(1), ...u32(1), ...u32(0),
    ...[0, 0, 0, 2, 0, 0].flatMap(f32), // frame 1: +2 along the bone's own X (= parent +Y after the 90° bind rotation)
    ...packRot([1, 0, 0], 0), ...packRot([0, 0, 1], Math.PI / 2),
  ];
  obj('TestWave', 'GemBoneFrames', anim, [['BoneHierarchy', 4, H], ['UsedBoneCount', 1, 1], ['FrameCount', 1, 2], ['TranslateCount', 1, 2], ['RotateCount', 1, 2], ['PlayRate', 1, 10]]);
  // layout: header, data blocks, objects, properties, strings
  const head = 0x80, out: number[] = new Array(head).fill(0), objRecs: number[] = [], propRecs: number[] = [];
  for (const o of objs) {
    const off = out.length, p0 = propRecs.length / 16;
    out.push(...o.data);
    for (const [k, t, v] of o.props) propRecs.push(...u32(sid(k)), ...(t === 2 ? f32(v) : u32(v)), ...u32(t), ...u32(0));
    objRecs.push(...u32(sid(o.name)), ...u32(sid(o.cls)), ...u32(1), ...u32(0), ...u32(o.data.length), ...u32(o.data.length ? off : 0), ...u32(0), ...u32(0), ...u32(o.props.length), ...u32(p0), ...new Array(24).fill(0));
  }
  const objOff = out.length; out.push(...objRecs);
  const propOff = out.length; out.push(...propRecs);
  const strBytes = strings.flatMap((s) => [...s].map((c) => c.charCodeAt(0)).concat(0));
  const strOff = out.length; out.push(...strBytes);
  const hdr = [...u32(0x4d45474c), ...u32(1), ...u32(out.length), ...u32(strBytes.length), ...u32(strings.length), ...u32(strOff), ...u32(objs.length), ...u32(objOff), ...u32(0), ...u32(0), ...u32(0), ...u32(0), ...u32(propRecs.length / 16), ...u32(propOff)];
  out.splice(0, hdr.length, ...hdr);
  return new Uint8Array(out);
}

const file = (u: Uint8Array, name: string) => Object.assign(new Blob([u.slice().buffer]), { name });

describe('Golem .gem', () => {
  it('unpacks axis/angle rotations', () => {
    expect(gemQuat(0xfff, 0)[0]).toBe(1);
    const [lo, hi] = ((b: number[]) => [b[0]! | (b[1]! << 8) | (b[2]! << 16) | (b[3]! << 24), b[4]!])(packRot([0, 0, 1], Math.PI / 2));
    const q = gemQuat(lo!, hi!);
    expect(q[0]).toBeCloseTo(Math.SQRT1_2, 3);
    expect(q[3]).toBeCloseTo(Math.SQRT1_2, 3);
    expect(Math.abs(q[1]!) + Math.abs(q[2]!)).toBeLessThan(1e-3);
  });

  it('reads the object store', () => {
    const g = parseGem(makeGem());
    const model = g.objects.find((o) => o.cls === 'GemModel')!;
    expect(model.name).toBe('TestModel');
    expect(model.props.get('MaterialName')).toEqual(['skin00']);
  });

  it('builds a skinned model with its animation', async () => {
    const m = await loadGem(file(makeGem(), 'Test.gem') as never);
    expect(m.meshes).toHaveLength(1);
    expect(m.meshes[0]!.texture).toBe('TestSkin');
    expect(Array.from(m.meshes[0]!.uv)).toEqual([0, 0, 1, 0, 0, 1]);
    expect((m.skeleton as unknown as { nodes: Array<{ name: string }> }).nodes.map((n) => n.name)).toEqual(['Root', 'Top']);
    expect(Array.from(m.meshes[0]!.bone.subarray(8, 9))).toEqual([1]);
    expect(m.motions).toHaveLength(1);
    const ch = (m.motions[0] as { chan: Map<number, { pos: Array<[number, number[]]>; rot: Array<[number, number[]]> }> }).chan.get(1)!;
    expect(ch.rot[1]![1][0]).toBeCloseTo(0, 3); // bind 90° · key 90° about Z = 180°
    expect(ch.pos[1]![1][0]).toBeCloseTo(0, 4);
    expect(ch.pos[1]![1][1]).toBeCloseTo(12, 4);
  });
});

describe('Golem character blueprints', () => {
  const obj = (name: string, props: Record<string, unknown[]>) => ({ cls: 'GemBlueprint', name, props: new Map(Object.entries(props)) });
  // MercJapMedium layout: heads from a common blueprint at 10, a held helmet at 20 that needs HoldHelmet
  const g = { externals: [], objects: [
    obj('Common_Head', { AttachBlueprint: [-3, -4], AttachNode: ['Merc Head', 'Merc Head'], AttachAxes: ['zxy', 'zxy'], AttachParamCondition: ['Head = Black', 'Head = Scar'] }),
    obj('Common_Misc', { AttachNode: ['Merc L Finger2Nub'], AttachParamCondition: ['HoldHelmet = True'] }),
    obj('Merc', { Model: [5], CommonBlueprint: [0, 1], CommonBlueprintBaseIndex: [10, 20], AttachBlueprint: [...Array(20).fill(null), -9],
      DefaultParams: ['Head = (Black | Scar)'] }),
  ] } as never;
  const bp = (g as { objects: Array<{ props: Map<string, unknown[]> }> }).objects[2] as never;
  it('lays common blueprints at their base index and filters by parameters', () => {
    expect(gemParams(bp).get('Head')).toEqual(['Black', 'Scar']);
    expect(gemAttachments(g, bp, new Map([['head', 'Black']]))).toEqual([{ bp: -3, node: 'Merc Head', axes: 'zxy', cond: 'Head = Black' }]);
    expect(gemAttachments(g, bp, new Map([['head', 'Scar'], ['holdhelmet', 'True']])).map((a) => [a.bp, a.node])).toEqual([[-4, 'Merc Head'], [-9, 'Merc L Finger2Nub']]);
  });
});

describe('Golem external geometry', () => {
  it('links a model\'s external objects and the hierarchy they use into a copy of the file', async () => {
    const o = (index: number, cls: string, name: string, props: Record<string, unknown[]> = {}) => ({ index, cls, name, data: new DataView(new ArrayBuffer(4)), props: new Map(Object.entries(props)) });
    const other = { strings: [], externals: [], objects: [o(0, 'GemBoneHierarchy', 'HeadCHierarchy'), o(1, 'GemBonePoints', 'HeadCBonePoints', { BoneHierarchy: [0] })] };
    const model = o(0, 'GemModel', 'RaffModel', { BonePoints: [-2], Materials: [1] });
    const g = { strings: [], externals: [{ name: 'HeadCBonePoints', cls: 'GemBonePoints' }], objects: [model, o(1, 'GemMaterials', 'RaffMaterials')] };
    const r = await gemLinkExternals(g as never, model as never, async (name) => name === 'HeadCBonePoints' ? { g: other as never, o: other.objects[1] as never } : null);
    const objs = r.g.objects;
    expect(r.model.props.get('Materials')).toEqual([1]);
    const bp = objs[r.model.props.get('BonePoints')![0] as number]!;
    expect(bp.name).toBe('HeadCBonePoints');
    expect(objs[bp.props.get('BoneHierarchy')![0] as number]!.name).toBe('HeadCHierarchy');
    expect(g.objects[0]).toBe(model); // the original file is untouched
  });
});

describe('Golem animation sets', () => {
  it('collects the scripts of a blueprint through its common blueprints', () => {
    const obj = (name: string, props: Record<string, unknown[]>) => ({ cls: 'GemBlueprint', name, props: new Map(Object.entries(props)) });
    const g = { externals: [{ name: 'ArmorAnimsScripts', cls: 'GemScripts' }, { name: 'MercJapMediumRagdoll', cls: 'GemRagdoll' }],
      objects: [obj('Common_Base', { Scripts: [-2, 3] }), obj('Merc', { Model: [5], CommonBlueprint: [0] })] };
    expect(blueprintScripts(g as never, [g.objects[1] as never])).toEqual(['armoranimsscripts']);
  });
});
