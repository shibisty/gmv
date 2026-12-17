// Metro 2033 level objects from level.bin: props, doors, wagons, NPCs — meshes/<visual>.model models in the poses from the file.
// level.bin = "levl", u32 size, QuickLZ -> binary config (see config.ts). Pose: 4×4 matrix by rows (row vector × M).
// Objects attached to others (parent_id ≠ 0xffff: weapons in hands, player hands) are not shown.
import { quicklzDecompress } from './quicklz';
import type { InstancedScene, Mesh, PlacementRange } from '@gmvjs/core/types';
import { metroEntities, parseMetroConfig, type MetroEntity } from './config';
import { metroEntitiesNoDebug } from './levelbin-ll';
import { applyMetroPreset, isCollisionPart, metroAttachMatrix, partsToMeshes, readMetroModel, type MetroModelData, type MetroPart } from './model';

const IDENT16 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
/** Product of 4×4 matrices in the row-vector layout (v·a·b): rows, translation in the last row. */
function rowMul(a: ArrayLike<number>, b: ArrayLike<number>): number[] {
  const o = new Array<number>(16).fill(0);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) for (let k = 0; k < 4; k++) o[r * 4 + c] += a[r * 4 + k]! * b[k * 4 + c]!;
  return o;
}

export function unpackLevelBin(u: Uint8Array): Uint8Array {
  if (u.length >= 8 && u[0] === 0x6c && u[1] === 0x65 && u[2] === 0x76 && u[3] === 0x6c) { // «levl»
    const size = new DataView(u.buffer, u.byteOffset, u.byteLength).getUint32(4, true);
    // Last Light / Redux: not packed (the size is the rest of the file)
    if (size === u.length - 8) return u.subarray(8);
    return quicklzDecompress(u.subarray(8), size);
  }
  return u;
}

const SKIP = new Set(['PLAYERS_HANDS', 'PLAYERS_KNIFE', 'HANDS_FOR_DREZINA', 'PLAYER']);
/** Classes that hold attached things in hands or on the body (characters, monsters, weapons). */
const HOLDER = /^(?:NPC|NPC_FX|HUMAN|WOMAN|WOMAN_STRIP|KID|PLAYER|DUMMY_NPC|SIMPLE_NPC|SIMPLE_MONSTER|MONSTER|WATCHMAN|NOSALIS|NOSALIS_FEMALE|NOSACH|LURKER|RAT|ARAHIND|HARPY|LIBRARIAN|DARK|DARKCHILD|AQUA_\w+|BIG_MOTHER|GRIZLY|AMEBA|STRETCHY_\w+|s_actor|WEAPON\w*|PLAYERS_\w+)$/;

export interface PlacedObjects { meshes: Mesh[]; info: string[]; entities: MetroEntity[]; instances: InstancedScene }

/** level.bin objects, merged into meshes by texture. read: a file relative to content/meshes/. */
export async function placeLevelObjects(bin: Uint8Array, read: (rel: string) => Promise<Uint8Array | null>): Promise<PlacedObjects> {
  const raw = unpackLevelBin(bin), nd = metroEntitiesNoDebug(raw);
  const ents = nd ? nd.entities : metroEntities(parseMetroConfig(raw));
  const cache = new Map<string, MetroPart[] | null>(), files = new Map<string, MetroModelData | null>(), missing = new Set<string>();
  const fileOf = (visual: string) => visual.toLowerCase().replace(/\\/g, '/').split('@')[0]!;
  const modelData = async (file: string): Promise<MetroModelData | null> => {
    let data = files.get(file);
    if (data === undefined) {
      const u = await read(file + '.model');
      data = null;
      if (u) { try { data = await readMetroModel(u, read, file); } catch { data = null; } }
      files.set(file, data);
    }
    return data;
  };
  // World pose. Last Light / Redux keep the world pose of attached objects too (lamps on cables, props on a railcar).
  // Things on characters, monsters and weapons: by the attachment bone or locator of the holder's model in the bind pose
  // (characters stand in it here) — helmets, gas masks, head lamps, pouches; without a bone (a weapon in the slot) not shown.
  const byId = new Map(ents.map((e) => [e.id, e])), worlds = new Map<MetroEntity, Promise<number[] | null>>();
  let onBone = 0;
  const worldOf = (e: MetroEntity, depth = 0): Promise<number[] | null> => {
    let w = worlds.get(e);
    if (!w) worlds.set(e, (w = (async () => {
      if (e.parent === 0xffff) return e.pose;
      const p = byId.get(e.parent);
      if (!p || depth > 64) return null;
      const wp = await worldOf(p, depth + 1);
      if (!wp) return null;
      if (HOLDER.test(p.cls) || !nd) {
        if (!e.attBone || !p.visual) return null;
        const data = await modelData(fileOf(p.visual)), b = data ? metroAttachMatrix(data, e.attBone) : null;
        if (!b) return null;
        onBone++;
        return rowMul(rowMul(e.attOffset ?? IDENT16, b), wp);
      }
      if (!e.pose || e.pose.slice(12, 15).every((v) => Math.abs(v) < 1e-4)) return null;
      return e.pose;
    })()));
    return w;
  };
  const groups = new Map<string, { texture: string; shader: string; material: string; pos: number[]; nor: number[]; uv: number[]; idx: number[] }>();
  const protoOf = new Map<string, number>(), instances: InstancedScene = { meshes: [], protos: [], placements: [] };
  const groupIndex = (k: string) => [...groups.keys()].indexOf(k);
  let placed = 0, tris = 0, attached = 0;
  for (const e of ents) {
    if (!e.visual || !e.pose || SKIP.has(e.cls)) continue;
    const M = await worldOf(e);
    if (!M) { attached++; continue; }
    if (e.visual.startsWith('$')) continue; // $edit_geom: editor geometry
    // "static\\…\\trash_01@wet": the part after @ is a model preset (wet, bloody, armour colour…); the file is without it
    const [file0 = '', presetName] = e.visual.toLowerCase().replace(/\\/g, '/').split('@'), file = file0, key = presetName ? `${file}@${presetName}` : file;
    let parts = cache.get(key);
    if (parts === undefined) {
      const data = await modelData(file);
      // collision parts are not drawn; a preset (wet, bloody…) changes textures by surface name
      const own = data?.parts.filter((p) => !isCollisionPart(p)) ?? [];
      parts = own.length ? applyMetroPreset(own, data!.presets?.find((x) => x.name.toLowerCase() === presetName)) : null;
      if (!parts) missing.add(file);
      cache.set(key, parts);
    }
    if (!parts) continue;
    let pi = protoOf.get(key);
    if (pi === undefined) {
      pi = instances.protos.length;
      protoOf.set(key, pi);
      instances.protos.push({ name: key, parts: parts.map((p) => {
        const gk = `${p.texture}|${p.shader}|${p.material}`;
        if (!groups.has(gk)) groups.set(gk, { texture: p.texture, shader: p.shader, material: p.material, pos: [], nor: [], uv: [], idx: [] });
        return { mesh: groupIndex(gk), pos: Float32Array.from(p.pos), nor: Float32Array.from(p.nor), uv: Float32Array.from(p.uv), indices: Uint32Array.from(p.idx) };
      }) });
    }
    const ranges: PlacementRange[] = [];
    instances.placements.push({ proto: pi, name: e.name, pose: M.slice(0, 16), group: e.cls || 'прочее', ranges });
    for (const [partIndex, p] of parts.entries()) {
      const gk = `${p.texture}|${p.shader}|${p.material}`;
      let g = groups.get(gk);
      if (!g) groups.set(gk, (g = { texture: p.texture, shader: p.shader, material: p.material, pos: [], nor: [], uv: [], idx: [] }));
      const base = g.pos.length / 3, n = p.pos.length / 3;
      ranges.push({ mesh: groupIndex(gk), part: partIndex, vStart: base, vCount: n, iStart: g.idx.length, iCount: p.idx.length - (p.idx.length % 3) });
      for (let i = 0; i < n; i++) {
        const x = p.pos[i * 3]!, y = p.pos[i * 3 + 1]!, z = p.pos[i * 3 + 2]!;
        g.pos.push(x * M[0]! + y * M[4]! + z * M[8]! + M[12]!, x * M[1]! + y * M[5]! + z * M[9]! + M[13]!, x * M[2]! + y * M[6]! + z * M[10]! + M[14]!);
        const nx = p.nor[i * 3]!, ny = p.nor[i * 3 + 1]!, nz = p.nor[i * 3 + 2]!;
        const ax = nx * M[0]! + ny * M[4]! + nz * M[8]!, ay = nx * M[1]! + ny * M[5]! + nz * M[9]!, az = nx * M[2]! + ny * M[6]! + nz * M[10]!, l = Math.hypot(ax, ay, az) || 1;
        g.nor.push(ax / l, ay / l, az / l);
        g.uv.push(p.uv[i * 2]!, p.uv[i * 2 + 1]!);
      }
      // a mirrored pose (negative determinant) flips triangle winding
      const det = M[0]! * (M[5]! * M[10]! - M[6]! * M[9]!) - M[1]! * (M[4]! * M[10]! - M[6]! * M[8]!) + M[2]! * (M[4]! * M[9]! - M[5]! * M[8]!);
      for (let i = 0; i + 2 < p.idx.length; i += 3) {
        if (det < 0) g.idx.push(base + p.idx[i]!, base + p.idx[i + 2]!, base + p.idx[i + 1]!);
        else g.idx.push(base + p.idx[i]!, base + p.idx[i + 1]!, base + p.idx[i + 2]!);
      }
      tris += p.idx.length / 3;
    }
    placed++;
  }
  // groups without triangles (a prototype without instances has none) are not dropped: prototype mesh numbers must match
  const meshes = partsToMeshes([...groups.values()], false, true).map((m) => ({ ...m, name: `объекты · ${m.texture || '?'}` }));
  instances.meshes = meshes.map((_, i) => i);
  const withVisual = ents.filter((e) => e.visual).length;
  const info = [
    `level.bin${nd ? (nd.version ? ` (версия ${nd.version})` : ' (патч Steam, без имён полей)') : ''}: объектов ${ents.length}, с моделью ${withVisual}; показано ${placed} (моделей ${[...cache.values()].filter(Boolean).length}, треугольников ${tris})`,
    ...(onBone ? [`На персонажах по костям: ${onBone}`] : []),
    ...(attached ? [nd ? `Прикреплённые без кости к персонажам и оружию не показаны: ${attached}` : `Прикреплённые к другим объектам без кости не показаны: ${attached}`] : []),
    ...(missing.size ? [`Модели не найдены или не прочитаны: ${missing.size} (${[...missing].slice(0, 5).join(', ')}${missing.size > 5 ? '…' : ''})`] : []),
  ];
  return { meshes, info, entities: ents, instances };
}
