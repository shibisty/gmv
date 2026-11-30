import { describe, expect, it } from 'vitest';
import { findFileTable, fileName, DIRS_NTSC } from '../src/fs';
import { decodeTim, parseTim } from '../src/tim';
import { parseLm } from '../src/lm';
import { lmGeometry, psxLocal } from '../src/chara';
import { anmPose, parseAnm } from '../src/anm';
import { parseIpd } from '../src/ipd';

/** Little-endian byte writer. */
class W {
  b: number[] = [];
  u8(v: number) { this.b.push(v & 255); return this; }
  u16(v: number) { return this.u8(v).u8(v >> 8); }
  u32(v: number) { for (let i = 0; i < 4; i++) this.u8(v >>> (8 * i)); return this; }
  str(s: string, n: number) { for (let i = 0; i < n; i++) this.u8(i < s.length ? s.charCodeAt(i) : 0); return this; }
  at(o: number, v: number) { for (let i = 0; i < 4; i++) this.b[o + i] = (v >>> (8 * i)) & 255; }
  pad(n: number) { while (this.b.length < n) this.u8(0); return this; }
}

/** Table entry: sector, size in 256-byte blocks, directory, 8-character name, type. */
function entry(w: W, sector: number, blocks: number, dir: number, name: string, type: number) {
  const c = (i: number) => (i < name.length ? name.charCodeAt(i) - 32 : 0) & 63;
  w.u32((sector | (blocks << 19)) >>> 0);
  w.u32((dir | (c(0) << 4) | (c(1) << 10) | (c(2) << 16) | (c(3) << 22)) >>> 0);
  w.u32((c(4) | (c(5) << 6) | (c(6) << 12) | (c(7) << 18) | (type << 24)) >>> 0);
}

describe('Silent Hill (PlayStation)', () => {
  it('file table in the executable: 6-bit names, paths and types; zero-size entries do not break the table', () => {
    const w = new W().pad(100);
    entry(w, 64, 4, 3, 'HERO', 7); entry(w, 68, 0, 1, 'HB_M6S05', 4); entry(w, 68, 2, 1, 'HB_BASE', 4);
    for (let i = 0; i < 120; i++) entry(w, 70 + i, 1, 2, `T${i}`, 0);
    w.u32(0xffffffff).u32(0xffffffff).u32(0xffffffff);
    const t = findFileTable(Uint8Array.from(w.b));
    expect(t.length).toBe(123);
    expect(t.slice(0, 3).map((f) => [fileName(f, DIRS_NTSC), f.sector, f.size])).toEqual([['CHARA/HERO.ILM', 64, 1024], ['ANIM/HB_M6S05.ANM', 68, 0], ['ANIM/HB_BASE.ANM', 68, 512]]);
  });

  it('TIM: 4-bit image with two palettes, colour 0 transparent', () => {
    const w = new W().u32(0x10).u32(8);
    w.u32(12 + 64).u16(0).u16(480).u16(16).u16(2);
    for (let i = 0; i < 16; i++) w.u16(i === 1 ? 0x001f : 0); // palette 0: index 1 = red
    for (let i = 0; i < 16; i++) w.u16(i === 1 ? 0x7c00 : 0); // palette 1: index 1 = blue
    w.u32(12 + 4).u16(0).u16(0).u16(1).u16(2).u8(0x01).u8(0x00).u8(0x00).u8(0x01); // 4×2: row 0 = 1,0,0,0; row 1 = 0,0,1,0
    const t = parseTim(Uint8Array.from(w.b));
    expect([t.bpp, t.width, t.height, t.cluts.length, t.clutY]).toEqual([4, 4, 2, 2, 480]);
    const a = decodeTim(t, 0), b = decodeTim(t, 1);
    expect(Array.from(a.rgba.subarray(0, 8))).toEqual([255, 0, 0, 255, 0, 0, 0, 0]);
    expect(Array.from(b.rgba.subarray(24, 28))).toEqual([0, 0, 255, 255]);
  });

  /** LM with two bone models: model 1 writes slots 0–2, model 0 writes slots 3–4 and stitches a triangle to slot 2. */
  function makeLm(): Uint8Array {
    const w = new W();
    w.u8(0x30).u8(6).u8(0).u8(1).u32(20).u8(2).u8(0).u8(0).u8(0).u32(44).u32(76).str('TEX', 8).pad(44);
    const mesh0 = 80, mesh1 = 104;
    w.str('01BODY', 8).u8(1).u8(3).u8(0).u8(0).u32(mesh0); // model 0: vertexOffset 3
    w.str('02HEAD', 8).u8(1).u8(0).u8(0).u8(0).u32(mesh1); // model 1: vertexOffset 0
    w.pad(76).u8(1).u8(0).pad(80); // draw order: 1, then 0
    // mesh 0: 1 prim, 2 verts; mesh 1: 1 prim, 3 verts
    w.u8(1).u8(2).u8(0).u8(0).u32(128).u32(148).u32(156).u32(0).u32(0);
    w.u8(1).u8(3).u8(0).u8(0).u32(160).u32(180).u32(192).u32(0).u32(0);
    // prim of mesh 0: slots 3, 4, 2 (2 = head's vertex), CLUT row 1
    w.u8(0).u8(0).u16(1 << 6).u8(8).u8(0).u8(0).u8(0).u8(0).u8(8).u8(0).u8(0).u8(3).u8(4).u8(2).u8(0xff).u32(0);
    w.u16(10).u16(0).u16(20).u16(0).u16(0).u16(0).pad(160); // body verts (10,0,0), (20,0,0)
    w.u8(0).u8(0).u16(0).u8(1).u8(0).u8(0).u8(0).u8(0).u8(1).u8(0).u8(0).u8(0).u8(1).u8(2).u8(0xff).u32(0);
    w.u16(0).u16(0).u16(1).u16(0).u16(0).u16(5).u16(0).u16(0).u16(0).pad(200); // head verts (0,0,0), (1,0,0), (0,5,0)
    return Uint8Array.from(w.b);
  }

  it('LM: models drawn in order write shared vertex slots; a primitive uses the slots of an earlier bone', () => {
    const lm = parseLm(makeLm());
    expect(lm.materials).toEqual(['TEX']);
    expect(lm.models.map((m) => [m.name, m.vertexOffset])).toEqual([['01BODY', 3], ['02HEAD', 0]]);
    expect(lm.order).toEqual([1, 0]);
    const g = lmGeometry(lm, (bone, p, i) => [p[i * 3]! + bone * 100, p[i * 3 + 1]!, p[i * 3 + 2]!]);
    const body = g.find((x) => x.model === 0)!;
    expect(body.key).toEqual({ material: 0, clut: 1 });
    expect(body.pos).toEqual([110, 0, 0, 120, 0, 0, 200, 5, 0]);
    expect(body.bone).toEqual([1, 1, 2]);
  });

  it('ANM: bones with parents, rotations and translations per keyframe (translation << shift); PSX → viewer axes', () => {
    const w = new W();
    w.u16(40).u8(1).u8(1).u16(12).u16(2).u32(0xffffffff).u32(0).u16(2).u8(2).u8(0);
    w.u8(0xff).u8(0xff).u8(0).u8(0).u8(0).u8(0); // root: translation 0
    w.u8(0).u8(0).u8(0xff).u8(0).u8(0xf6).u8(0); // child: rotation 0, bind (0, −10, 0)
    w.pad(40);
    w.u8(1).u8(2).u8(3).u8(0).u8(0x80).u8(0).u8(0x7f).u8(0).u8(0).u8(0).u8(0).u8(0x7f); // frame 0: t (1,2,3), R = [[0,-1,0],[1,0,0],[0,0,1]]
    w.u8(0).u8(0).u8(0).u8(0x7f).u8(0).u8(0).u8(0).u8(0x7f).u8(0).u8(0).u8(0).u8(0x7f);
    const a = parseAnm(Uint8Array.from(w.b));
    expect([a.bones.length, a.frames, a.bones[1]!.bind]).toEqual([2, 2, [0, -40, 0]]);
    const p = anmPose(a, 0);
    expect(p[0]!.t).toEqual([4, 8, 12]);
    expect(p[1]!.r.map((v) => Math.round(v * 128))).toEqual([0, -128, 0, 127, 0, 0, 0, 0, 127]);
    const M = psxLocal([1, 0, 0, 0, 1, 0, 0, 0, 1], [256, 512, 0]);
    expect([M[12], M[13], M[14], M[5], M[10]]).toEqual([1, -2, -0, 1, 1]);
  });

  it('IPD: chunk position, model infos (local / global PLM) and instances with Q3.12 matrices', () => {
    const w = new W().u8(20).u8(0).u8(0xff).u8(2).u32(0).u8(1).u8(1).u8(0).pad(0x14).u32(0x60).u32(0x70).pad(0x60);
    w.u8(1).pad(0x64).str('LAMP', 8).u32(0);
    w.u8(1).u8(0).u8(0).u8(0).u32(0).u32(0).u32(0x88).u32(0).u32(0).pad(0x88);
    w.u32(0); for (const v of [4096, 0, 0, 0, 4096, 0, 0, 0, 4096]) w.u16(v); w.u16(0).u32(256).u32((-512) >>> 0).u32(1024);
    const ipd = parseIpd(Uint8Array.from(w.b));
    expect([ipd.chunkX, ipd.chunkZ, ipd.lm]).toEqual([-1, 2, null]);
    expect(ipd.infos).toEqual([{ external: true, name: 'LAMP' }]);
    expect(ipd.instances).toEqual([{ info: 0, r: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [256, -512, 1024] }]);
  });
});
