// A synthetic Win64 PE with UE5 reflection tables, for the schema extractor tests: Z_Construct functions
// (`lea rcx; lea rdx, params; call Construct*`), class registration entries (UTF-16 names), class / struct / enum
// parameter tables and property tables, laid out as UnrealHeaderTool emits them (UE 5.1…5.4, as in S.T.A.L.K.E.R. 2).

export type TestProp =
  | { name: string; gen: number; dim?: number }
  | { name: string; gen: 0x19; struct: string; dim?: number }
  | { name: string; gen: 0x00 | 0x1e; enum: string; dim?: number }
  | { name: string; gen: 0x16 | 0x18 | 0x21; inner: TestProp; dim?: number }
  | { name: string; gen: 0x17; key: TestProp; value: TestProp; dim?: number };

export interface TestExe {
  enums: Array<{ name: string; values: Array<[string, number]> }>;
  structs: Array<{ name: string; super?: string; props: TestProp[] }>;
  classes: Array<{ name: string; super?: string; props: TestProp[]; iface?: boolean }>;
}

const BASE = 0x140000000;
const TEXT = 0x1000, RDATA = 0x100000, DATA = 0x200000;

class Sec {
  b: number[] = [];
  constructor(readonly va: number) {}
  get pos() { return BASE + this.va + this.b.length; }
  align(n: number) { while (this.b.length % n) this.b.push(0); return this; }
  u8(v: number) { this.b.push(v & 255); return this; }
  u16(v: number) { return this.u8(v).u8(v >> 8); }
  u32(v: number) { for (let i = 0; i < 4; i++) this.b.push(Math.floor(v / 2 ** (8 * i)) & 255); return this; }
  q(v: number) { return this.u32(v % 2 ** 32).u32(Math.floor(v / 2 ** 32)); }
  patchQ(at: number, v: number) { const o = at - BASE - this.va; for (let i = 0; i < 8; i++) this.b[o + i] = Math.floor(v / 2 ** (8 * i)) & 255; }
  patch32(at: number, v: number) { const o = at - BASE - this.va; for (let i = 0; i < 4; i++) this.b[o + i] = ((v | 0) >>> (8 * i)) & 255; }
  cstr(s: string) { const at = this.pos; for (const c of s) this.u8(c.charCodeAt(0)); this.u8(0); return at; }
  wstr(s: string) { this.align(2); const at = this.pos; for (const c of s) this.u16(c.charCodeAt(0)); this.u16(0); return at; }
}

export function writeUeExe(spec: TestExe): Uint8Array {
  const text = new Sec(TEXT), rdata = new Sec(RDATA), data = new Sec(DATA);
  // construct functions and a filler
  const ctor = { cls: text.pos, struct: text.pos + 16, enm: text.pos + 32 };
  for (let i = 0; i < 48; i++) text.u8(0xc3);
  const fns = new Map<string, number>(); // 'S:Name' / 'E:Name' / 'C:Name' -> Z_Construct address
  const pending: Array<() => void> = [];
  const pendingParams: Array<[string, number]> = [];
  const zConstruct = (key: string, target: number): { setParams(p: number): void } => {
    const at = text.pos;
    fns.set(key, at);
    text.u8(0x48).u8(0x83).u8(0xec).u8(0x28); // sub rsp, 28
    text.u8(0x48).u8(0x8d).u8(0x0d).u32(0x1000); // lea rcx, [rip+…]
    const lea = text.pos;
    text.u8(0x48).u8(0x8d).u8(0x15).u32(0); // lea rdx, [rip+params]
    const call = text.pos;
    text.u8(0xe8).u32(target - (call + 5));
    text.u8(0x48).u8(0x83).u8(0xc4).u8(0x28).u8(0xc3);
    return { setParams: (p) => text.patch32(lea + 3, p - (lea + 7)) };
  };
  const fn = (key: string) => fns.get(key) ?? (() => { throw new Error(`test exe: no ${key}`); })();

  const propTables = (props: TestProp[]): [number, number] => {
    // flatten in UHT order: inner/key/value before their container
    const flat: TestProp[] = [];
    const add = (p: TestProp) => {
      if ('inner' in p) add({ ...p.inner, name: p.name });
      if ('key' in p) { add({ ...p.value, name: p.name }); add({ ...p.key, name: p.name }); }
      if (p.gen === 0x1e) flat.push({ name: 'UnderlyingType', gen: 0x00 });
      flat.push(p);
    };
    props.forEach(add);
    const recs = flat.map((p) => {
      rdata.align(8);
      const at = rdata.pos;
      const name = 0; // patched below
      rdata.q(name).q(0).q(0).u8(p.gen | (p.gen === 0x12 ? 0x40 : 0)).u8(0).u8(0).u8(0).u32(0x45).q(0).q(0).u16(p.dim ?? 1).u16(0).u32(0).q(0);
      pending.push(() => {
        rdata.patchQ(at, names.get(p.name)!);
        if ('struct' in p) rdata.patchQ(at + 56, fn('S:' + p.struct));
        if ('enum' in p) rdata.patchQ(at + 56, fn('E:' + p.enum));
      });
      return at;
    });
    rdata.align(8);
    const arr = rdata.pos;
    for (const r of recs) rdata.q(r);
    return [arr, recs.length];
  };

  // names
  const names = new Map<string, number>();
  const allProps = (ps: TestProp[]): TestProp[] => ps.flatMap((p) => [p, ...('inner' in p ? allProps([p.inner]) : []), ...('key' in p ? allProps([p.key, p.value]) : [])]);
  for (const n of new Set(['UnderlyingType', ...[...spec.structs, ...spec.classes].flatMap((s) => allProps(s.props).map((p) => p.name))])) names.set(n, rdata.cstr(n));

  for (const e of spec.enums) {
    const z = zConstruct('E:' + e.name, ctor.enm);
    rdata.align(8);
    const vals = rdata.pos;
    const strs = e.values.map(([n]) => n);
    for (const [, v] of e.values) rdata.q(0).q(v < 0 ? 2 ** 64 + v : v);
    const nameAt = rdata.cstr(e.name), cpp = rdata.cstr(e.name + '::Type');
    strs.forEach((s, i) => { const at = rdata.cstr(e.name + '::' + s); rdata.patchQ(vals + i * 16, at); });
    rdata.align(8);
    const params = rdata.pos;
    rdata.q(TEXT + BASE).q(0).q(nameAt).q(cpp).q(vals).u32(0x45).u16(e.values.length).u16(0);
    z.setParams(params);
  }
  for (const s of spec.structs) zConstruct('S:' + s.name, ctor.struct);
  for (const c of spec.classes) zConstruct('C:' + c.name, ctor.cls);
  for (const s of spec.structs) {
    const nameAt = rdata.cstr(s.name);
    const [arr, n] = propTables(s.props);
    rdata.align(8);
    const params = rdata.pos;
    rdata.q(TEXT + BASE).q(0).q(0).q(nameAt).q(arr).u16(n).u16(8).u16(8).u16(0).u32(0x45).u32(1);
    pending.push(() => { if (s.super) rdata.patchQ(params + 8, fn('S:' + s.super)); });
    pendingParams.push(['S:' + s.name, params]);
  }
  for (const c of spec.classes) {
    // StaticClass stub and the registration entry
    const staticClass = text.pos;
    text.u8(0xc3).u8(0xcc).u8(0xcc).u8(0xcc);
    const w = rdata.wstr('U' + c.name);
    rdata.align(8);
    const reg = rdata.pos;
    rdata.q(0).q(staticClass).q(w).q(DATA + BASE).u32(0).u32(0);
    pending.push(() => rdata.patchQ(reg, fn('C:' + c.name)));
    const [arr, n] = propTables(c.props);
    rdata.align(8);
    const deps = rdata.pos;
    rdata.q(0).q(0);
    pending.push(() => { if (c.super) rdata.patchQ(deps, fn('C:' + c.super)); });
    const params = rdata.pos;
    rdata.q(staticClass).q(0).q(DATA + BASE).q(deps).q(0).q(arr).q(0).u32(2 | (n << 15)).u32(c.iface ? 0x4001 : 1);
    pendingParams.push(['C:' + c.name, params]);
  }
  for (const f of pending) f();
  for (const [key, params] of pendingParams) {
    const at = fn(key);
    text.patch32(at + 11 + 3, params - (at + 11 + 7));
  }
  data.q(0);

  // PE image: headers, then sections at their virtual addresses (file alignment = section alignment for simplicity)
  const secs = [{ name: '.text', s: text }, { name: '.rdata', s: rdata }, { name: '.data', s: data }];
  const size = DATA + data.b.length;
  const img = new Uint8Array(size);
  const dv = new DataView(img.buffer);
  img[0] = 0x4d; img[1] = 0x5a; dv.setUint32(0x3c, 0x80, true);
  dv.setUint32(0x80, 0x4550, true); dv.setUint16(0x84, 0x8664, true); dv.setUint16(0x86, secs.length, true); dv.setUint16(0x94, 240, true);
  dv.setBigUint64(0x98 + 24, BigInt(BASE), true);
  secs.forEach(({ name, s }, i) => {
    const h = 0x98 + 240 + i * 40;
    for (let k = 0; k < name.length; k++) img[h + k] = name.charCodeAt(k);
    dv.setUint32(h + 8, s.b.length, true); dv.setUint32(h + 12, s.va, true); dv.setUint32(h + 16, s.b.length, true); dv.setUint32(h + 20, s.va, true);
    img.set(s.b, s.va);
  });
  return img;
}
