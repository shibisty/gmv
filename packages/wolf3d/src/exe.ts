// The game palette lives only in the executable (WOLF3D.EXE / SPEAR.EXE), which ships packed with LZEXE 0.91. The
// executable is unpacked (unlzexe algorithm) and the 256-colour VGA palette (6-bit components) is found by the
// standard EGA colours its first 16 entries start with. Nothing of the game is stored in this package.

/** Unpack an LZEXE 0.91 ("LZ91") executable: the load module after the header is an LZ bit stream. */
export function unLzexe(u8: Uint8Array): Uint8Array | null {
  if (u8.length < 0x20 || u8[0] !== 0x4d || u8[1] !== 0x5a) return null;
  if (String.fromCharCode(u8[0x1c]!, u8[0x1d]!, u8[0x1e]!, u8[0x1f]!) !== 'LZ91') return null;
  let p = (u8[8]! | (u8[9]! << 8)) * 16;
  const out: number[] = [];
  const word = () => { const v = u8[p]! | (u8[p + 1]! << 8); p += 2; return v; };
  const byte = () => u8[p++]!;
  let buf = word(), cnt = 16;
  const bit = () => { const b = buf & 1; if (--cnt === 0) { buf = word(); cnt = 16; } else buf >>= 1; return b; };
  for (let guard = 0; guard < 4_000_000 && p < u8.length; guard++) {
    if (bit()) { out.push(byte()); continue; }
    let len: number, span: number;
    if (!bit()) {
      len = ((bit() << 1) | bit()) + 2;
      span = byte() | 0xff00;
    } else {
      const lo = byte(), hi = byte();
      span = lo | ((hi & 0xf8) << 5) | 0xe000;
      len = (hi & 7) + 2;
      if (len === 2) {
        len = byte();
        if (len === 0) return Uint8Array.from(out); // end mark
        if (len === 1) continue; // segment change
        len++;
      }
    }
    span -= 0x10000;
    for (let i = 0; i < len; i++) out.push(out[out.length + span] ?? 0);
  }
  return null;
}

// black, blue, green, cyan, red, magenta (6-bit): how every Wolf3D-family palette starts
const SIG = [0, 0, 0, 0, 0, 42, 0, 42, 0, 0, 42, 42, 42, 0, 0, 42, 0, 42];

/** The 6-bit palette inside an (unpacked or plain) executable, as 8-bit RGB (768 bytes), or null. */
export function exePalette(exe: Uint8Array): Uint8Array | null {
  const data = unLzexe(exe) ?? exe;
  for (let i = 0; i + 768 <= data.length; i++) {
    let ok = true;
    for (let k = 0; k < SIG.length && ok; k++) ok = data[i + k] === SIG[k];
    if (!ok) continue;
    let max = 0;
    for (let k = 0; k < 768; k++) max = Math.max(max, data[i + k]!);
    if (max > 63) continue;
    const pal = new Uint8Array(768);
    for (let k = 0; k < 768; k++) pal[k] = Math.round((data[i + k]! * 255) / 63);
    return pal;
  }
  return null;
}
