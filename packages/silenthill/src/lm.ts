// LM — the model container of Silent Hill (PlayStation): characters (.ILM), global map props (.PLM) and the local props
// embedded in map chunks (.IPD). Offsets are relative to the start of the LM block.
//   Header (20 bytes): u8 '0', u8 version (6), u8 loaded, u8 materialCount, u32 materials, u8 modelCount (+3), u32 models,
//     u32 modelOrder (draw order: model indices).
//   Material (24 bytes): name[8] (the texture: CHARA/<name>.TIM, BG/<name>.TIM…), then runtime fields.
//   Model (16 bytes): name[8] (characters: two digits of the bone, then the part name), u8 meshCount, u8 vertexOffset,
//     u8 normalOffset, u8 flags, u32 meshes.
//   Mesh (24 bytes): u8 primitiveCount, vertexCount, normalCount, extra count, u32 primitives, vertices XY (s16 pairs),
//     vertices Z (s16), normals (s8 ×3 + count), extra.
//   Primitive (20 bytes): u0 v0, u16 CLUT (row = value >> 6, set relative to the texture in the file), u1 v1, u8 t-page,
//     u8 material : 7 | semi-transparent : 1, u2 v2, u3 v3, 4 vertex slots (the 4th = 0xFF: a triangle), 4 normal slots.
// Vertex slots are global for a model set: a mesh writes its vertices to slots vertexOffset…, and a primitive may use
// slots written by meshes drawn before it (characters stitch the joints of neighbouring bones this way).

export interface LmPrim { uv: number[]; clut: number; material: number; transparent: boolean; idx: number[] }
export interface LmMesh { pos: Int16Array; prims: LmPrim[] }
export interface LmModel { name: string; vertexOffset: number; normalOffset: number; meshes: LmMesh[] }
export interface Lm { materials: string[]; models: LmModel[]; order: number[]; name: string }

const cstr = (u8: Uint8Array, o: number, n: number): string => { let s = ''; for (let i = 0; i < n && u8[o + i]; i++) s += String.fromCharCode(u8[o + i]!); return s; };

export function parseLm(u8: Uint8Array, base = 0): Lm {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (u8[base] !== 0x30) throw new Error('LM: нет сигнатуры «0»');
  const at = (o: number) => base + o;
  const nMat = u8[base + 3]!, matOff = dv.getUint32(base + 4, true), nModel = u8[base + 8]!, modelOff = dv.getUint32(base + 12, true), orderOff = dv.getUint32(base + 16, true);
  const materials: string[] = [];
  for (let i = 0; i < nMat; i++) materials.push(cstr(u8, at(matOff + i * 24), 8));
  const models: LmModel[] = [];
  for (let i = 0; i < nModel; i++) {
    const o = at(modelOff + i * 16);
    const name = cstr(u8, o, 8), meshCount = u8[o + 8]!, vertexOffset = u8[o + 9]!, normalOffset = u8[o + 10]!, meshOff = dv.getUint32(o + 12, true);
    const meshes: LmMesh[] = [];
    for (let m = 0; m < meshCount; m++) {
      const h = at(meshOff + m * 24);
      if (h + 24 > u8.length) break;
      const np = u8[h]!, nv = u8[h + 1]!, primOff = at(dv.getUint32(h + 4, true)), xyOff = at(dv.getUint32(h + 8, true)), zOff = at(dv.getUint32(h + 12, true));
      const pos = new Int16Array(nv * 3);
      for (let v = 0; v < nv; v++) {
        pos[v * 3] = dv.getInt16(xyOff + v * 4, true); pos[v * 3 + 1] = dv.getInt16(xyOff + v * 4 + 2, true); pos[v * 3 + 2] = dv.getInt16(zOff + v * 2, true);
      }
      const prims: LmPrim[] = [];
      for (let p = 0; p < np; p++) {
        const q = primOff + p * 20;
        if (q + 20 > u8.length) break;
        const quad = u8[q + 15] !== 0xff;
        prims.push({
          uv: quad ? [u8[q]!, u8[q + 1]!, u8[q + 4]!, u8[q + 5]!, u8[q + 8]!, u8[q + 9]!, u8[q + 10]!, u8[q + 11]!] : [u8[q]!, u8[q + 1]!, u8[q + 4]!, u8[q + 5]!, u8[q + 8]!, u8[q + 9]!],
          clut: dv.getUint16(q + 2, true) >> 6, material: u8[q + 7]! & 0x7f, transparent: (u8[q + 7]! & 0x80) !== 0,
          idx: quad ? [u8[q + 12]!, u8[q + 13]!, u8[q + 14]!, u8[q + 15]!] : [u8[q + 12]!, u8[q + 13]!, u8[q + 14]!],
        });
      }
      meshes.push({ pos, prims });
    }
    models.push({ name, vertexOffset, normalOffset, meshes });
  }
  const order: number[] = [];
  for (let i = 0; i < nModel; i++) order.push(u8[at(orderOff + i)]!);
  return { materials, models, order, name: cstr(u8, base + 20, 16) };
}

/** Bone of a character model from its name ("01CHEST_" → 1), or −1. */
export function modelBone(name: string): number {
  const m = /^(\d\d)/.exec(name);
  return m ? Number(m[1]) : -1;
}
