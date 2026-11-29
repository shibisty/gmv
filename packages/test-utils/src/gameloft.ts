// Synthetic Gameloft resources: an ASprite and a class whose static initialiser fills constant arrays.

/** 2×2 sprite, one module, one frame, palette 0x8888 of 2 colours, encoding I256RLE: pixels 0 1 / 1 1. */
export function makeASprite(lengthPrefix = false): Uint8Array {
  const b: number[] = [];
  const u16 = (v: number) => b.push(v & 255, (v >> 8) & 255);
  const u32 = (v: number) => { u16(v & 0xffff); u16(v >>> 16); };
  u16(0x03df); u32(0x01000000); // version, flags: palette
  u16(1); b.push(2, 2); // one module 2×2 (u8 sizes)
  u16(1); b.push(0, 0, 0, 0); // frame module: module 0 at 0,0
  u16(1); b.push(1, 0); u16(0); b.push(0, 0, 2, 2); // frame: 1 module from 0, bounds
  u16(0); u16(0); // animation frames, animations
  u16(0x8888); b.push(1, 2); u32(0x00000000); u32(0xff102030); // 1 palette, 2 colours (0 transparent)
  u16(0x56f2); // I256RLE
  const data = [1, 0, 3, 1]; // run of 1 × index 0, run of 3 × index 1
  u16(data.length); b.push(...data);
  const out = Uint8Array.from(b);
  if (!lengthPrefix) return out;
  const w = new Uint8Array(out.length + 2); w[0] = out.length & 255; w[1] = out.length >> 8; w.set(out, 2);
  return w;
}

/**
 * A class `T` with `static String[] n = {"car", "house"}` and `static short[][] t = {{1}, null, {0}}`, compiled the
 * way javac does it (iconst, anewarray / newarray, dup, ldc, sastore / aastore, putstatic).
 */
export function makeTableClass(): Uint8Array {
  const b: number[] = [];
  const u8 = (v: number) => b.push(v & 255);
  const u16 = (v: number) => b.push((v >> 8) & 255, v & 255);
  const u32 = (v: number) => { u16(v >>> 16); u16(v & 0xffff); };
  const utf = (s: string) => { u8(1); u16(s.length); for (const c of s) u8(c.charCodeAt(0)); };
  u32(0xcafebabe); u16(0); u16(45);
  // constant pool: 1 "T" 2 Class#1 3 "java/lang/Object" 4 Class#3 5 "car" 6 String#5 7 "house" 8 String#7
  // 9 "n" 10 "[Ljava/lang/String;" 11 NameAndType 9,10 12 Fieldref 2,11 13 "t" 14 "[[S" 15 NaT 13,14 16 Fieldref 2,15
  // 17 "java/lang/String" 18 Class#17 19 "[S" 20 Class#19 21 "<clinit>" 22 "()V" 23 "Code"
  u16(24);
  utf('T'); u8(7); u16(1); utf('java/lang/Object'); u8(7); u16(3); utf('car'); u8(8); u16(5); utf('house'); u8(8); u16(7);
  utf('n'); utf('[Ljava/lang/String;'); u8(12); u16(9); u16(10); u8(9); u16(2); u16(11);
  utf('t'); utf('[[S'); u8(12); u16(13); u16(14); u8(9); u16(2); u16(15);
  utf('java/lang/String'); u8(7); u16(17); utf('[S'); u8(7); u16(19); utf('<clinit>'); utf('()V'); utf('Code');
  u16(0x21); u16(2); u16(4); u16(0); // access, this, super, interfaces
  u16(0); // fields (not needed by the reader)
  const code = [
    0x05, 0xbd, 0, 18, 0x59, 0x03, 0x12, 6, 0x53, 0x59, 0x04, 0x12, 8, 0x53, 0xb3, 0, 12, // n = {"car","house"}
    0x06, 0xbd, 0, 20, 0x59, 0x03, 0x04, 0xbc, 9, 0x59, 0x03, 0x04, 0x56, 0x53, 0x59, 0x04, 0x01, 0x53,
    0x59, 0x05, 0x04, 0xbc, 9, 0x59, 0x03, 0x03, 0x56, 0x53, 0xb3, 0, 16, 0xb1, // t = {{1}, null, {0}}
  ];
  u16(1); u16(8); u16(21); u16(22); u16(1); u16(23); u32(12 + code.length); u16(6); u16(0); u32(code.length); for (const c of code) u8(c); u16(0); u16(0);
  u16(0); // class attributes
  return Uint8Array.from(b);
}
