// Растр плана уровня HPL (Amnesia .map, Penumbra .dae) для карт gsr: геометрия уровня грузится загрузчиками gmv
// (как в просмотрщике), затем сверху: полы (треугольники с нормалью вверх) → клетка + высота, стены (почти вертикальные) →
// отрезки клеток с диапазоном высот. Выход — то же, что bspmap.raster в gsr/tools/vtmb-pack (их читает
// gsr/tools/hpl-pack/maps.py): <out>/<карта>.plan — строка JSON + Int32 клеток пола, Float32 высот, стены.
// Координаты: HPL Y-вверх, метры → план X = x·S, Y = −z·S (север — вверх), Z = y·S, S = 40 (единицы как у Source/VTMB).
//   npx vite-node tools/hpl-plan.ts -- <папка игры> <выход> <файл уровня относительно папки игры>…
import { mkdirSync, openAsBlob, readdirSync, writeFileSync } from 'node:fs';
import { basename, join, relative } from 'node:path';
import { createRegistry, ViewerSession, type BlobFile } from '../packages/core/src/index';
import { hpl1Engine } from '../packages/hpl1/src/index';
import { hpl2Engine } from '../packages/hpl2/src/index';

console.warn = () => {};
const S = 40;
const [root, out, ...maps] = process.argv.slice(2).filter((a) => a !== '--');
if (!root || !out || !maps.length) { console.error('hpl-plan <папка игры> <выход> <уровень>…'); process.exit(2); }
mkdirSync(out, { recursive: true });

function walk(dir: string, acc: string[]): void {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p, acc); else if (e.isFile() && !/\.(ogg|wav|snt|dds|tga|jpg|png|map_cache|ps|fnt|ttf|exe|dll)$/i.test(e.name)) acc.push(p);
  }
}
async function diskFile(path: string): Promise<BlobFile> {
  const f = new File([await openAsBlob(path)], basename(path));
  Object.defineProperty(f, 'webkitRelativePath', { value: `game/${relative(root!, path).replace(/\\/g, '/')}` });
  return f;
}

const paths: string[] = [];
walk(root, paths);
const files = await Promise.all(paths.map(diskFile));
const byRel = new Map(paths.map((p, i) => [relative(root, p).replace(/\\/g, '/').toLowerCase(), files[i]!]));

for (const rel of maps) {
  const name = basename(rel).replace(/\.(map|dae)$/i, '').toLowerCase();
  const t0 = Date.now();
  const s = new ViewerSession(createRegistry([hpl1Engine, hpl2Engine]));
  s.addFolder(files);
  const f = byRel.get(rel.toLowerCase());
  if (!f) { console.log(`${name}: нет файла ${rel}`); continue; }
  const model = await s.loadModel([f]);
  if (!model) { console.log(`${name}: не загрузился`); continue; }
  // треугольники в плановых координатах
  const tris: number[] = [], ups: number[] = [];
  for (const m of model.meshes) {
    if (m.defaultHidden) continue;
    const P = m.pos, N = m.nor, I = m.indices;
    for (let i = 0; i + 2 < I.length; i += 3) {
      let ny = 0;
      for (let k = 0; k < 3; k++) {
        const v = I[i + k]!;
        tris.push(P[v * 3]! * S, -P[v * 3 + 2]! * S, P[v * 3 + 1]! * S);
        ny += N[v * 3 + 1]! / 3;
      }
      ups.push(ny);
    }
  }
  const T = Float64Array.from(tris), nT = ups.length;
  // границы: 0,5–99,5 % вершин по каждой оси (отрезает далёкие служебные объекты) ± 160
  const lo = [0, 0, 0], hi = [0, 0, 0];
  for (let a = 0; a < 3; a++) {
    const v = new Float64Array(nT * 3);
    for (let i = 0; i < nT * 3; i++) v[i] = T[i * 3 + a]!;
    v.sort();
    lo[a] = v[Math.floor(v.length * 0.005)]! - 160; hi[a] = v[Math.min(v.length - 1, Math.floor(v.length * 0.995))]! + 160;
  }
  const span = Math.max(hi[0]! - lo[0]!, hi[1]! - lo[1]!);
  const cell = Math.max(8, Math.ceil(span / 512 / 4) * 4);
  const W = Math.floor((hi[0]! - lo[0]!) / cell) + 1, H = Math.floor((hi[1]! - lo[1]!) / cell) + 1;
  const fc: number[] = [], fz: number[] = [], walls: number[] = []; // walls: n, zmin, zmax, клетки…
  for (let t = 0; t < nT; t++) {
    const o = t * 9;
    const X = [T[o]!, T[o + 3]!, T[o + 6]!], Y = [T[o + 1]!, T[o + 4]!, T[o + 7]!], Z = [T[o + 2]!, T[o + 5]!, T[o + 8]!];
    if (Math.max(...X) < lo[0]! || Math.min(...X) > hi[0]! || Math.max(...Y) < lo[1]! || Math.min(...Y) > hi[1]! || Math.max(...Z) < lo[2]! || Math.min(...Z) > hi[2]!) continue;
    // нормаль по геометрии; знак — по нормалям вершин (порядок обхода в моделях разный)
    const ax = X[1]! - X[0]!, ay = Y[1]! - Y[0]!, az = Z[1]! - Z[0]!, bx = X[2]! - X[0]!, by = Y[2]! - Y[0]!, bz = Z[2]! - Z[0]!;
    const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx, l = Math.hypot(cx, cy, cz);
    if (l < 1e-6) continue;
    let nz = cz / l;
    if (Math.sign(nz) !== Math.sign(ups[t]!) && Math.abs(ups[t]!) > 0.3) nz = -nz;
    const x = X.map((v) => (v - lo[0]!) / cell), y = Y.map((v) => (hi[1]! - v) / cell);
    if (nz > 0.6) {
      const c0 = Math.max(0, Math.floor(Math.min(...x))), c1 = Math.min(W - 1, Math.ceil(Math.max(...x)));
      const r0 = Math.max(0, Math.floor(Math.min(...y))), r1 = Math.min(H - 1, Math.ceil(Math.max(...y)));
      const d = (y[1]! - y[2]!) * (x[0]! - x[2]!) + (x[2]! - x[1]!) * (y[0]! - y[2]!);
      if (Math.abs(d) < 1e-9) continue;
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
        const px = c + 0.5, py = r + 0.5;
        const a = ((y[1]! - y[2]!) * (px - x[2]!) + (x[2]! - x[1]!) * (py - y[2]!)) / d;
        const b = ((y[2]! - y[0]!) * (px - x[2]!) + (x[0]! - x[2]!) * (py - y[2]!)) / d;
        const g = 1 - a - b;
        if (a < -0.01 || b < -0.01 || g < -0.01) continue;
        fc.push(r * W + c); fz.push(a * Z[0]! + b * Z[1]! + g * Z[2]!);
      }
    } else if (Math.abs(nz) < 0.35) {
      const zmin = Math.min(...Z), zmax = Math.max(...Z);
      if (zmax - zmin < 24) continue;
      let i = 0, j = 0;
      const horiz = Math.max(...x) - Math.min(...x) >= Math.max(...y) - Math.min(...y);
      for (let k = 1; k < 3; k++) {
        const kv = horiz ? x[k]! : y[k]!;
        if (kv < (horiz ? x[i]! : y[i]!)) i = k;
        if (kv > (horiz ? x[j]! : y[j]!)) j = k;
      }
      const steps = Math.floor(Math.max(Math.abs(x[j]! - x[i]!), Math.abs(y[j]! - y[i]!)) * 2) + 1;
      const cells = new Set<number>();
      for (let k = 0; k < steps; k++) {
        const tt = steps > 1 ? k / (steps - 1) : 0;
        const px = Math.min(W - 1, Math.max(0, Math.floor(x[i]! + (x[j]! - x[i]!) * tt))), py = Math.min(H - 1, Math.max(0, Math.floor(y[i]! + (y[j]! - y[i]!) * tt)));
        cells.add(py * W + px);
      }
      walls.push(cells.size, zmin, zmax, ...cells);
    }
  }
  const head = JSON.stringify({ name, file: rel, cell, lo, hi, W, H, nf: fc.length, nw: walls.length, tris: nT });
  const hb = new TextEncoder().encode(head + '\n');
  const buf = new Uint8Array(hb.length + fc.length * 8 + walls.length * 4);
  buf.set(hb, 0);
  const dv = new DataView(buf.buffer);
  let p = hb.length;
  for (const v of fc) { dv.setInt32(p, v, true); p += 4; }
  for (const v of fz) { dv.setFloat32(p, v, true); p += 4; }
  for (const v of walls) { dv.setFloat32(p, v, true); p += 4; }
  writeFileSync(join(out, `${name}.plan`), buf);
  console.log(`${name}: треугольников ${nT}, клетка ${cell}, ${W}×${H}, пол ${fc.length}, стен ${walls.length}, ${Date.now() - t0} мс`);
}
