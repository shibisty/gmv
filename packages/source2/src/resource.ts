// Source 2 compiled resources (*_c): header, blocks (RERL, RED2/REDI, DATA, MDAT, MBUF, CTRL…), KV3 data.
// Layout after ValveResourceFormat (MIT).
import { isKV3, readKV3, type KV } from './kv3';

export interface ResBlock { type: string; offset: number; size: number }
export interface Resource {
  u8: Uint8Array;
  dv: DataView;
  version: number;
  blocks: ResBlock[];
  block(type: string): ResBlock | undefined;
  /** KV3 of a block (DATA by default); null if the block is not binary KV3. */
  kv(type?: string): KV | null;
  /** KV3 of a block by index (models may have several MDAT blocks). */
  kvAt(index: number): KV | null;
  /** External references (RERL): resource paths. */
  refs: string[];
}

export function readResource(data: ArrayBuffer | Uint8Array): Resource {
  const u8 = data instanceof Uint8Array ? data : new Uint8Array(data), dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (u8.length < 16) throw new Error('Не ресурс Source 2: файл слишком мал');
  const headerVersion = dv.getUint16(4, true), version = dv.getUint16(6, true), blockOff = dv.getUint32(8, true), count = dv.getUint32(12, true);
  if (headerVersion !== 12 || count > 64) throw new Error('Не ресурс Source 2 (версия заголовка ' + headerVersion + ')');
  const blocks: ResBlock[] = [];
  for (let i = 0; i < count; i++) {
    const o = 8 + blockOff + i * 12;
    if (o + 12 > u8.length) break;
    const type = String.fromCharCode(u8[o]!, u8[o + 1]!, u8[o + 2]!, u8[o + 3]!);
    blocks.push({ type, offset: o + 4 + dv.getUint32(o + 4, true), size: dv.getUint32(o + 8, true) });
  }
  const cache = new Map<number, KV | null>();
  const kvAt = (i: number): KV | null => {
    if (cache.has(i)) return cache.get(i)!;
    const b = blocks[i];
    const v = b && b.size >= 4 && isKV3(u8, b.offset) ? readKV3(u8, b.offset, b.offset + b.size) : null;
    cache.set(i, v);
    return v;
  };
  const res: Resource = {
    u8, dv, version, blocks,
    block: (t) => blocks.find((b) => b.type === t),
    kv: (t = 'DATA') => { const i = blocks.findIndex((b) => b.type === t); return i < 0 ? null : kvAt(i); },
    kvAt,
    refs: [],
  };
  // RERL: u32 offset (relative) + u32 count; entries of 16 bytes: u64 id, u32 rel offset of the name (from that field), u32 unused
  const rerl = res.block('RERL');
  if (rerl && rerl.size >= 8) {
    const base = rerl.offset + dv.getUint32(rerl.offset, true), n = dv.getUint32(rerl.offset + 4, true);
    for (let i = 0; i < n && base + i * 16 + 16 <= u8.length; i++) {
      const e = base + i * 16, so = e + 8 + dv.getUint32(e + 8, true);
      let s = '';
      for (let p = so; p < u8.length && u8[p]; p++) s += String.fromCharCode(u8[p]!);
      res.refs.push(s);
    }
  }
  return res;
}

/** A KV3 object field helpers. */
export const kvObj = (v: KV | undefined): Record<string, KV> | null => (v && typeof v === 'object' && !Array.isArray(v) && !ArrayBuffer.isView(v) ? (v as Record<string, KV>) : null);
export const kvArr = (v: KV | undefined): KV[] => (Array.isArray(v) ? v : []);
export const kvNum = (v: KV | undefined, d = 0): number => (typeof v === 'number' ? v : typeof v === 'boolean' ? +v : d);
export const kvStr = (v: KV | undefined, d = ''): string => (typeof v === 'string' ? v : d);
export const kvNums = (v: KV | undefined): number[] => (Array.isArray(v) ? v.map((x) => kvNum(x)) : ArrayBuffer.isView(v) && !(v instanceof DataView) ? Array.from(v as unknown as ArrayLike<number>) : []);
