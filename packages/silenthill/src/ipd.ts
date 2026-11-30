// Silent Hill (PlayStation) maps: BG/<map><XX><ZZ>.IPD — one 40×40 m chunk each (XX, ZZ: signed chunk coordinates in
// hex), and BG/<map>_GLB.PLM — props shared by the chunks of a map.
//   IPD header: u8 20, u8 loaded, s8 chunkX, s8 chunkZ, u32 LM block (the chunk's own models), u8 modelInfoCount,
//     u8 modelBufferCount, u8 modelOrderSize, …, u32 modelInfos (0x14), u32 modelBuffers (0x18), … u32 modelOrder (0x50).
//   Model info (16 bytes): u8 external (from _GLB.PLM), name[8] at 4, runtime pointer.
//   Model buffer (24 bytes): u8 instanceCount, u8 billboardCount, u8 rangeCount, bounds (s16 ×4), u32 instances,
//     u32 billboards, u32 ranges. Instance (36 bytes): u32 model info index, MATRIX — rotation s16 3×3 (Q3.12),
//     translation s32 ×3 relative to the chunk.
// Units: 256 per metre (Q8), as the characters.
import type { Archive, Mesh, Model, VFile } from '@gmvjs/core/types';
import { LevelBuilder } from '@gmvjs/core/levelbuilder';
import { boundsOf } from '@gmvjs/core/geometry';
import { lmGeometry, lmMeshes, psxLocal, psxPoint, TimSet } from './chara';
import { parseLm, type Lm } from './lm';

const CHUNK = 40 * 256;

export interface IpdInstance { info: number; r: number[]; t: number[] }
export interface Ipd { chunkX: number; chunkZ: number; lm: Lm | null; infos: Array<{ external: boolean; name: string }>; instances: IpdInstance[] }

const cstr = (u8: Uint8Array, o: number, n: number): string => { let s = ''; for (let i = 0; i < n && u8[o + i]; i++) s += String.fromCharCode(u8[o + i]!); return s; };

export function parseIpd(u8: Uint8Array): Ipd {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (u8[0] !== 20) throw new Error('IPD: нет сигнатуры 0x14');
  const chunkX = dv.getInt8(2), chunkZ = dv.getInt8(3), lmOff = dv.getUint32(4, true), nInfo = u8[8]!, nBuf = u8[9]!;
  const infoOff = dv.getUint32(0x14, true), bufOff = dv.getUint32(0x18, true);
  let lm: Lm | null = null;
  try { if (lmOff && lmOff < u8.length) lm = parseLm(u8, lmOff); } catch { lm = null; }
  const infos: Ipd['infos'] = [];
  for (let i = 0; i < nInfo; i++) { const o = infoOff + i * 16; infos.push({ external: u8[o] !== 0, name: cstr(u8, o + 4, 8) }); }
  const instances: IpdInstance[] = [];
  for (let b = 0; b < nBuf; b++) {
    const o = bufOff + b * 24, n = u8[o]!, io = dv.getUint32(o + 12, true);
    for (let k = 0; k < n; k++) {
      const q = io + k * 36;
      if (q + 36 > u8.length) break;
      const r: number[] = [];
      for (let j = 0; j < 9; j++) r.push(dv.getInt16(q + 4 + j * 2, true) / 4096);
      instances.push({ info: dv.getUint32(q, true), r, t: [dv.getInt32(q + 24, true), dv.getInt32(q + 28, true), dv.getInt32(q + 32, true)] });
    }
  }
  return { chunkX, chunkZ, lm, infos, instances };
}

/** Chunk files of a map: BG/ER0000.IPD … → map "ER". */
export const IPD_NAME = /^bg\/([a-z_]+?)([0-9a-f]{2})([0-9a-f]{2})\.ipd$/i;

async function readEntry(a: Archive, path: string): Promise<Uint8Array | null> { const e = a.lookup(path); return e ? a.read(e) : null; }

/** Map name of a chunk path (bg/er00fe.ipd → er), or null. */
export const mapOfChunk = (path: string): string | null => IPD_NAME.exec(path)?.[1]?.toLowerCase() ?? null;

/** Global props of a map: BG/<map>_GLB.PLM, else one whose name starts with the same letters (APR_GLB for APU). */
async function globalPlm(a: Archive, map: string): Promise<Lm | null> {
  const names = [`bg/${map}_glb.plm`, ...a.entries.map((e) => e.path).filter((p) => /^bg\/[a-z]+_glb\.plm$/.test(p) && p.slice(3, 5) === map.slice(0, 2))];
  for (const n of names) { const d = await readEntry(a, n); if (d) { try { return parseLm(d); } catch { /* next */ } } }
  return null;
}

/**
 * Place the chunks: every instance is its model (from the chunk's LM or the global PLM by name) transformed by
 * the instance matrix, offset by the chunk position.
 */
async function buildChunks(a: Archive, chunks: Array<{ name: string; ipd: Ipd }>, glb: Lm | null, info: string[]): Promise<Model> {
  const B = new LevelBuilder(), texCache = new Map<Lm, TimSet>(), protos = new Map<string, { pi: number; parts: Mesh[] } | null>();
  const texsOf = (lm: Lm) => { let t = texCache.get(lm); if (!t) texCache.set(lm, (t = new TimSet(a, lm, ['bg', 'item', 'chara', 'test']))); return t; };
  let placed = 0, missing = 0, noTex = 0;
  const missingNames = new Set<string>();
  for (const { name, ipd } of chunks) {
    for (const inst of ipd.instances) {
      const inf = ipd.infos[inst.info];
      if (!inf) continue;
      const lm = inf.external ? glb : ipd.lm;
      const mi = lm ? lm.models.findIndex((m) => m.name === inf.name) : -1;
      if (!lm || mi < 0) { missing++; missingNames.add(inf.name); continue; }
      const key = `${inf.external ? 'glb' : name}|${inf.name}`;
      let pr = protos.get(key);
      if (pr === undefined) {
        const groups = lmGeometry(lm, (_b, p, i) => psxPoint(p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!), undefined, [mi]);
        const r = await lmMeshes(lm, groups, texsOf(lm), { label: () => inf.name });
        noTex += r.missingTex;
        pr = r.meshes.length ? { pi: B.proto(key, r.meshes, 'sh1', (p) => `карта · ${p.texture.replace(/\.tim#\d+$/, '')}`), parts: r.meshes } : null;
        protos.set(key, pr);
      }
      if (!pr) continue;
      const M = psxLocal(inst.r, [inst.t[0]! + ipd.chunkX * CHUNK, inst.t[1]!, inst.t[2]! + ipd.chunkZ * CHUNK]);
      B.place(pr.pi, pr.parts, M, inf.name, name);
      placed++;
    }
  }
  const meshes = B.build();
  if (!meshes.length) throw new Error('на карте нет моделей');
  info.push(`Чанков ${chunks.length}, объектов ${placed}, разных моделей ${[...protos.values()].filter(Boolean).length}${missing ? `; не найдено моделей: ${missing} (${[...missingNames].slice(0, 5).join(', ')})` : ''}${noTex ? `; частей без текстуры: ${noTex}` : ''}`);
  return { meshes, instances: B.scene, skeleton: null, motions: [], bounds: boundsOf(meshes), flipZ: false, defaultZUp: false, cameraYaw: 0, info };
}

/** One chunk (.IPD) or a whole map (.sh1map entry: all chunks of the map). */
export async function loadIpd(main: VFile): Promise<Model> {
  const a = main.archive;
  if (!a) throw new Error('Чанк карты Silent Hill открывается из архива SILENT. (образ диска)');
  const path = (main.path ?? main.name).toLowerCase();
  const whole = path.endsWith('.sh1map');
  const map = whole ? path.replace(/^.*\//, '').replace(/\.sh1map$/, '') : mapOfChunk(path) ?? '';
  const files = whole ? a.entries.filter((e) => mapOfChunk(e.path) === map) : [a.lookup(path)!];
  const chunks: Array<{ name: string; ipd: Ipd }> = [];
  for (const e of files) {
    if (!e) continue;
    try { chunks.push({ name: e.path.replace(/^.*\//, '').replace(/\.ipd$/, '').toUpperCase(), ipd: parseIpd(await a.read(e)) }); } catch { /* skip */ }
  }
  if (!chunks.length) throw new Error(`карта ${map}: нет чанков .IPD`);
  const glb = await globalPlm(a, map);
  const info = [`Silent Hill: ${whole ? `карта ${map.toUpperCase()} целиком` : `чанк ${chunks[0]!.name} (${chunks[0]!.ipd.chunkX}, ${chunks[0]!.ipd.chunkZ})`}; общие модели: ${glb ? `${map.toUpperCase()}_GLB.PLM (${glb.models.length})` : 'нет'}`];
  return buildChunks(a, chunks, glb, info);
}

/** A global prop file (.PLM) on its own: its models side by side. */
export async function loadPlm(main: VFile): Promise<Model> {
  const a = main.archive, lm = parseLm(new Uint8Array(await main.arrayBuffer()));
  const texs = a ? new TimSet(a, lm, ['bg', 'item', 'chara', 'test']) : null;
  const meshes: Mesh[] = [];
  let x = 0;
  for (let mi = 0; mi < lm.models.length; mi++) {
    const groups = lmGeometry(lm, (_b, p, i) => psxPoint(p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!), undefined, [mi]);
    const { meshes: ms } = await lmMeshes(lm, groups, texs, { label: () => lm.models[mi]!.name });
    if (!ms.length) continue;
    const b = boundsOf(ms), dx = x - b.min[0]!;
    for (const m of ms) for (let i = 0; i < m.pos.length; i += 3) m.pos[i] += dx;
    x += b.max[0]! - b.min[0]! + 0.5;
    meshes.push(...ms);
  }
  if (!meshes.length) throw new Error('в PLM нет моделей');
  return { meshes, skeleton: null, motions: [], bounds: boundsOf(meshes), flipZ: false, defaultZUp: false, cameraYaw: 0, info: [`Silent Hill: ${main.name} — моделей ${lm.models.length}, материалов ${lm.materials.length}`] };
}
