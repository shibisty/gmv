// Unreal Engine 3 transforms: Vector / Rotator properties, actor and socket matrices, conversion to viewer space.
import type { Prop3 } from './ue3pkg';

/** Centimetres → metres. */
export const S = 0.01;

/** Vector / Rotator struct property. */
export function vec3(p: Map<string, Prop3>, k: string, def: number[]): number[] {
  const v = p.get(k);
  if (!v || !(v.raw instanceof Uint8Array) || v.raw.length < 12) return def;
  const dv = new DataView(v.raw.buffer, v.raw.byteOffset, 12), le = v.le !== false;
  return v.struct === 'Rotator' ? [dv.getInt32(0, le), dv.getInt32(4, le), dv.getInt32(8, le)] : [dv.getFloat32(0, le), dv.getFloat32(4, le), dv.getFloat32(8, le)];
}

/** UE transform (column-major 4×4, UE units): rotation axes as in FRotationMatrix, scale per axis. */
export function ueMatrix(loc: number[], rot: number[], scale: number[]): number[] {
  const a = (v: number) => (v * Math.PI) / 32768, P = a(rot[0]!), Y = a(rot[1]!), R = a(rot[2]!);
  const CP = Math.cos(P), SP = Math.sin(P), CY = Math.cos(Y), SY = Math.sin(Y), CR = Math.cos(R), SR = Math.sin(R);
  const ax = [[CP * CY, CP * SY, SP], [SR * SP * CY - CR * SY, SR * SP * SY + CR * CY, -SR * CP], [-(CR * SP * CY + SR * SY), CY * SR - CR * SP * SY, CR * CP]];
  const M = new Array(16).fill(0);
  for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) M[c * 4 + r] = ax[c]![r]! * scale[c]!;
  M[12] = loc[0]!; M[13] = loc[1]!; M[14] = loc[2]!; M[15] = 1;
  return M;
}

export function mul(A: number[], B: number[]): number[] {
  const M = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += A[k * 4 + r]! * B[c * 4 + k]!; M[c * 4 + r] = s; }
  return M;
}

/** UE matrix → viewer space (Y mirrored, centimetres → metres); mesh vertices are already in viewer space. */
export function toViewer(U: number[]): number[] {
  const sg = [1, -1, 1], M = new Array(16).fill(0);
  for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) M[c * 4 + r] = sg[r]! * U[c * 4 + r]! * sg[c]!;
  M[12] = U[12]! * S; M[13] = -U[13]! * S; M[14] = U[14]! * S; M[15] = 1;
  return M;
}
