// LZO1X (decompression). Used in PAA and ODOL (Arma), also found in other engines.
// The stream is self-terminating: decompression runs to the end marker, the function returns the position after it.

/**
 * Decompress LZO1X from src starting at sp into dst (size known in advance).
 * @returns position in src right after the data (after the end marker).
 */
export function lzo1xDecompress(src: Uint8Array, sp: number, dst: Uint8Array): number {
  let ip = sp, op = 0, t = 0, m = 0;
  const end = dst.length;
  const fail = (msg: string): never => { throw new Error(`LZO: ${msg} (вход ${ip - sp}, выход ${op}/${end})`); };
  const lit = (n: number) => {
    if (!(op + n <= end && ip + n <= src.length)) fail('выход за границы при копировании литералов');
    dst.set(src.subarray(ip, ip + n), op); op += n; ip += n;
  };
  const copy = (from: number, n: number) => {
    if (from < 0) fail('ссылка назад за начало');
    if (op + n > end) fail('переполнение выхода');
    for (let k = 0; k < n; k++) dst[op++] = dst[from + k]!;
  };
  const longLen = (base: number) => { let n = 0; while (src[ip] === 0) { n += 255; ip++; if (ip >= src.length) fail('обрыв'); } return n + base + src[ip++]!; };

  // states: 0 = reading an instruction, 1 = after the first literal run, 2 = match (t already read), 3 = trailing literals
  let state = 0;
  if (src[ip]! > 17) {
    t = src[ip++]! - 17;
    if (t < 4) state = 3;
    else { lit(t); state = 1; }
  }
  for (;;) {
    // without this a truncated stream loops on undefined (ip/op become NaN, hence the "not less than" comparison)
    if (!(ip < src.length) || !(op <= end)) fail('обрыв входа');
    if (state === 0) {
      t = src[ip++]!;
      if (t >= 16) { state = 2; continue; }
      if (t === 0) t = longLen(15);
      lit(t + 3);
      state = 1;
      continue;
    }
    if (state === 1) {
      t = src[ip++]!;
      if (t >= 16) { state = 2; continue; }
      m = op - 0x801 - (t >> 2) - (src[ip++]! << 2);
      copy(m, 3);
    } else if (state === 2) {
      if (t >= 64) {
        m = op - 1 - ((t >> 2) & 7) - (src[ip++]! << 3);
        copy(m, (t >> 5) + 1);
      } else if (t >= 32) {
        t &= 31;
        if (t === 0) t = longLen(31);
        m = op - 1 - ((src[ip]! | (src[ip + 1]! << 8)) >> 2);
        ip += 2;
        copy(m, t + 2);
      } else if (t >= 16) {
        m = op - ((t & 8) << 11);
        t &= 7;
        if (t === 0) t = longLen(7);
        m -= (src[ip]! | (src[ip + 1]! << 8)) >> 2;
        ip += 2;
        if (m === op) return ip; // end of stream
        m -= 0x4000;
        copy(m, t + 2);
      } else {
        m = op - 1 - (t >> 2) - (src[ip++]! << 2);
        copy(m, 2);
      }
    } else {
      // state 3: t literals (1..3), then a match right away
      lit(t);
      t = src[ip++]!;
      state = 2;
      continue;
    }
    // after a match: the low 2 bits of the second-to-last byte are the literal count
    t = src[ip - 2]! & 3;
    if (t === 0) state = 0;
    else state = 3;
    if (ip >= src.length && op >= end) return ip;
  }
}
