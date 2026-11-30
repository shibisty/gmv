// Byte pair encoding (Philip Gage, 1994) — the compression of Sega Rally Championship (PC) track textures; the game
// carries the Saturn decoder translated to x86. Input: blocks, each — a pair table (count bytes; a count above 127
// skips count − 127 codes that stand for themselves; a code that differs from its left byte has a right byte), u16
// big-endian packed size, packed bytes (codes expand recursively into their pairs).
export function bpeDecode(src: Uint8Array, start: number, length: number, expected = 0): Uint8Array {
  let o = start, out = new Uint8Array(Math.max(expected, length * 2)), n = 0;
  const end = Math.min(src.length, start + length), left = new Uint8Array(256), right = new Uint8Array(256), stack = new Uint8Array(256 * 2);
  const put = (b: number) => { if (n >= out.length) { const g = new Uint8Array(out.length * 2); g.set(out); out = g; } out[n++] = b; };
  while (o < end) {
    for (let c = 0; c < 256; c++) left[c] = c;
    for (let c = 0; ;) {
      if (o >= end) throw new Error('BPE: данные обрезаны');
      let count = src[o++]!;
      if (count > 127) { c += count - 127; count = 0; }
      if (c >= 256) break;
      for (let i = 0; i <= count && c < 256; i++, c++) {
        if (o >= end) throw new Error('BPE: данные обрезаны');
        left[c] = src[o++]!;
        if (c !== left[c]) right[c] = src[o++]!;
      }
      if (c >= 256) break;
    }
    let size = (src[o]! << 8) | src[o + 1]!; o += 2;
    for (let sp = 0; ;) {
      let c: number;
      if (sp) c = stack[--sp]!;
      else { if (!size--) break; if (o >= end) throw new Error('BPE: данные обрезаны'); c = src[o++]!; }
      if (c === left[c]) put(c);
      else { if (sp + 2 > stack.length) throw new Error('BPE: переполнение стека'); stack[sp++] = right[c]!; stack[sp++] = left[c]!; }
    }
    if (o > end + 2) throw new Error('BPE: данные обрезаны');
  }
  return out.subarray(0, n);
}
