// Static constant arrays of a Java class: its <clinit> run on a small stack machine that knows constants, array
// creation and stores (the way javac compiles `static final short[][] a = {{27, 82}, …}` and `String[] n = {"…"}`).
// Games keep their resource tables there (Gameloft: mesh → texture, texture → file name).

export type StaticValue = number | string | null | StaticValue[];

interface Cp { tag: number; a: number; b: number; s?: string; v?: number }

function readPool(dv: DataView, u8: Uint8Array): { cp: Cp[]; end: number } {
  const n = dv.getUint16(8);
  const cp: Cp[] = [{ tag: 0, a: 0, b: 0 }];
  let p = 10;
  for (let i = 1; i < n; i++) {
    const tag = u8[p]!;
    switch (tag) {
      case 1: { const len = dv.getUint16(p + 1); cp.push({ tag, a: 0, b: 0, s: utf8(u8.subarray(p + 3, p + 3 + len)) }); p += 3 + len; break; }
      case 3: cp.push({ tag, a: 0, b: 0, v: dv.getInt32(p + 1) }); p += 5; break;
      case 4: cp.push({ tag, a: 0, b: 0, v: dv.getFloat32(p + 1) }); p += 5; break;
      case 5: case 6: cp.push({ tag, a: 0, b: 0, v: tag === 5 ? Number(dv.getBigInt64(p + 1)) : dv.getFloat64(p + 1) }, { tag: 0, a: 0, b: 0 }); p += 9; i++; break;
      case 7: case 8: case 16: case 19: case 20: cp.push({ tag, a: dv.getUint16(p + 1), b: 0 }); p += 3; break;
      case 15: cp.push({ tag, a: 0, b: 0 }); p += 4; break;
      case 9: case 10: case 11: case 12: case 17: case 18: cp.push({ tag, a: dv.getUint16(p + 1), b: dv.getUint16(p + 3) }); p += 5; break;
      default: throw new Error(`class: неизвестная константа ${tag}`);
    }
  }
  return { cp, end: p };
}

/** Java "modified UTF-8" (enough for names: ASCII and 2/3-byte forms). */
function utf8(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length;) {
    const c = b[i++]!;
    if (c < 0x80) s += String.fromCharCode(c);
    else if ((c & 0xe0) === 0xc0) s += String.fromCharCode(((c & 0x1f) << 6) | (b[i++]! & 0x3f));
    else { s += String.fromCharCode(((c & 0x0f) << 12) | ((b[i]! & 0x3f) << 6) | (b[i + 1]! & 0x3f)); i += 2; }
  }
  return s;
}

/** Static fields of a class that its static initialiser fills with constants (arrays, numbers, strings). */
export function classStatics(u8: Uint8Array): Map<string, StaticValue> {
  const out = new Map<string, StaticValue>();
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (u8.length < 10 || dv.getUint32(0) !== 0xcafebabe) return out;
  const { cp, end } = readPool(dv, u8);
  const str = (i: number) => cp[i]?.s ?? '';
  let p = end + 6;
  p += 2 + dv.getUint16(p) * 2; // interfaces
  const skipMembers = () => {
    const n = dv.getUint16(p); p += 2;
    const list: Array<{ name: string; code: Uint8Array | null }> = [];
    for (let i = 0; i < n; i++) {
      const name = str(dv.getUint16(p + 2)), na = dv.getUint16(p + 6);
      p += 8;
      let code: Uint8Array | null = null;
      for (let k = 0; k < na; k++) {
        const an = str(dv.getUint16(p)), len = dv.getUint32(p + 2);
        if (an === 'Code') { const cl = dv.getUint32(p + 10); code = u8.subarray(p + 14, p + 14 + cl); }
        p += 6 + len;
      }
      list.push({ name, code });
    }
    return list;
  };
  skipMembers();
  const clinit = skipMembers().find((m) => m.name === '<clinit>')?.code;
  if (!clinit) return out;
  const fieldName = (i: number) => str(cp[cp[i]!.b]!.a);
  const constant = (i: number): StaticValue => { const c = cp[i]!; return c.tag === 8 ? str(c.a) : c.tag === 3 || c.tag === 4 ? c.v! : null; };
  const st: StaticValue[] = [];
  const cd = new DataView(clinit.buffer, clinit.byteOffset, clinit.byteLength);
  for (let pc = 0; pc < clinit.length;) {
    const op = clinit[pc]!;
    if (op >= 0x02 && op <= 0x08) { st.push(op - 3); pc++; } // iconst_m1..5
    else if (op === 0x01) { st.push(null); pc++; } // aconst_null
    else if (op === 0x10) { st.push((clinit[pc + 1]! << 24) >> 24); pc += 2; } // bipush
    else if (op === 0x11) { st.push(cd.getInt16(pc + 1)); pc += 3; } // sipush
    else if (op === 0x12) { st.push(constant(clinit[pc + 1]!)); pc += 2; } // ldc
    else if (op === 0x13) { st.push(constant(cd.getUint16(pc + 1))); pc += 3; } // ldc_w
    else if (op === 0x0b || op === 0x0c || op === 0x0d) { st.push(op - 0x0b); pc++; } // fconst
    else if (op === 0xbc) { const n = st.pop() as number; st.push(new Array(Math.max(0, n)).fill(0)); pc += 2; } // newarray
    else if (op === 0xbd) { const n = st.pop() as number; st.push(new Array(Math.max(0, n)).fill(null)); pc += 3; } // anewarray
    else if (op === 0x59) { st.push(st[st.length - 1]!); pc++; } // dup
    else if (op >= 0x4f && op <= 0x56) { const v = st.pop()!, i = st.pop() as number, a = st.pop() as StaticValue[]; if (Array.isArray(a) && i >= 0 && i < a.length) a[i] = v; pc++; } // *astore
    else if (op === 0xb3) { out.set(fieldName(cd.getUint16(pc + 1)), st.pop() ?? null); pc += 3; } // putstatic
    else if (op === 0xb1) break; // return
    else break; // anything else (calls, loops): what was read so far is kept
  }
  return out;
}
