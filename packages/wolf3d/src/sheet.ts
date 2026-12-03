// VSWAP.<ext> on its own: every wall page and sprite as 2D content (one pixel = one unit), walls first.
import type { DecodedImage, Mesh, Model } from '@gmvjs/core/types';
import { spriteImage, wallImage, type Vswap } from './data';

const GAP = 4, COLS = 16;

function quad(name: string, image: DecodedImage, x: number, y: number, alpha: boolean): Mesh {
  return { name, texture: `wolf3d:${name}`, image, vertexCount: 4, pos: new Float32Array([x, y, 0, x + 64, y, 0, x, y - 64, 0, x + 64, y - 64, 0]),
    nor: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), uv: new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]),
    bone: new Float32Array(16), weight: new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]), indices: Uint16Array.from([0, 2, 1, 1, 2, 3]),
    skinned: false, ...(alpha ? { alphaTest: true } : {}) };
}

export function vswapSheet(v: Vswap, pal: Uint8Array | null, label: string): Model {
  const meshes: Mesh[] = [];
  let k = 0, rowsWalls = 0;
  for (let i = 0; i < v.spriteStart; i++) {
    const p = v.page(i);
    if (!p || p.length < 4096) continue;
    meshes.push(quad(i >= v.spriteStart - 8 ? `дверь ${i - (v.spriteStart - 8)}` : `стена ${i >> 1}${i & 1 ? ' (тёмная)' : ''}`, wallImage(p, pal), (k % COLS) * (64 + GAP), -Math.floor(k / COLS) * (64 + GAP), false));
    k++;
  }
  rowsWalls = Math.ceil(k / COLS);
  let s = 0;
  for (let i = v.spriteStart; i < v.soundStart; i++) {
    const p = v.page(i);
    if (!p || p.length < 8) continue;
    meshes.push(quad(`спрайт ${i - v.spriteStart}`, spriteImage(p, pal), (s % COLS) * (64 + GAP), -(rowsWalls + 1 + Math.floor(s / COLS)) * (64 + GAP), true));
    s++;
  }
  if (!meshes.length) throw new Error(`${label}: нет страниц`);
  const rows = rowsWalls + 1 + Math.ceil(s / COLS);
  return { meshes, skeleton: null, motions: [], view2d: true, defaultZUp: false, cameraYaw: 0,
    bounds: { min: [0, -rows * (64 + GAP), 0], max: [COLS * (64 + GAP), 0, 0] },
    info: [`VSWAP: ${label} — стен и дверей ${k}, спрайтов ${s}, звуков ${v.chunks - v.soundStart}`, pal ? 'Палитра: из исполняемого файла игры' : 'Палитра не найдена (нет WOLF3D.EXE / SPEAR.EXE рядом) — в градациях серого'] };
}
