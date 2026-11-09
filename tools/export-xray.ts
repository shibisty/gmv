// Export a model or level into X-Ray SDK sources from the command line (the same code as the "X-Ray SDK (.zip)" button).
//   npx tsx tools/export-xray.ts <archives or files…> --load <path in an archive or a file> --name <name> --out <file.zip>
//        [--textures <gamedata/textures>] [--cell 64] [--scale 1] [--keep-textures] [--merge-objects]
// Archives (.vfi + .vfs, .db, .bsa…) are passed as one set. If --load is a path to a file on disk (for example
// gamedata/levels/<level>/level), it and the neighbouring files of its folder are opened.
//   --keep-textures: the source is X-Ray itself; game texture, shader and material names, textures are not copied.
//   --merge-objects: merge level objects (Metro level.bin) into the cell geometry instead of referencing an .object per model.
//   --textures: for X-Ray, take DDS files directly at <folder>/<texture name>.dds (without walking the whole folder).
import { existsSync, openAsBlob, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { createRegistry, ViewerSession, writeZip, type BlobFile } from '../packages/core/src/index';
import { allEngines } from '../packages/all/src/index';
import { exportXraySdk } from '../packages/xray-v1/src/export';

const args = process.argv.slice(2);
const flag = (n: string) => { const i = args.indexOf(n); if (i < 0) return false; args.splice(i, 1); return true; };
const opt = (n: string, d = '') => { const i = args.indexOf(n); if (i < 0) return d; const v = args[i + 1] ?? d; args.splice(i, 2); return v; };
const keep = flag('--keep-textures'), merge = flag('--merge-objects');
const name = opt('--name'), out = opt('--out'), texDir = opt('--textures'), cell = opt('--cell'), scale = +opt('--scale', '1'), preset = opt('--preset') || null, load = opt('--load');
if (!name || !out || (!load && !args.length)) { console.error('Использование: export-xray <архивы…> --load <путь> --name <имя> --out <zip> [--textures dir] [--cell м] [--scale k] [--keep-textures]'); process.exit(2); }

const s = new ViewerSession(createRegistry(allEngines), preset);
const t0 = Date.now();
let main;
if (load && existsSync(load) && statSync(load).isFile()) {
  // a file on disk: it and the neighbouring files of its folder (level.geom, .omf, skeleton.nif…), non-recursive
  const dir = dirname(load), files: BlobFile[] = [];
  for (const n of readdirSync(dir)) { const p = join(dir, n); if (!statSync(p).isFile()) continue; const f = new File([await openAsBlob(p)], n); Object.defineProperty(f, 'webkitRelativePath', { value: `${basename(dir)}/${n}` }); files.push(f); }
  s.addFolder(files);
  main = s.archives[0]!.fileOf(s.archives[0]!.entries.find((e) => e.path.endsWith('/' + basename(load).toLowerCase()))!);
} else {
  await s.addArchives(await Promise.all(args.map(async (p) => new File([await openAsBlob(p)], basename(p)))));
  const want = load.toLowerCase().replace(/\\/g, '/');
  const hit = s.archives.flatMap((a) => a.entries.map((e) => [a, e] as const)).find(([, e]) => e.path === want || e.path.endsWith(want));
  if (!hit) { console.error(`Не найдено в архивах: ${load}`); process.exit(1); }
  main = hit[0].fileOf(hit[1]);
}
const m = await s.loadModel([main]);
if (!m) { console.error('Ошибка:', s.lastFailure?.error); process.exit(1); }
console.log(m.info.join('\n'));
const { files, report } = await exportXraySdk(m, {
  name, cell: cell ? +cell : undefined, scale, xraySource: keep, instances: !merge,
  texture: async (i) => {
    const t = m.meshes[i]!.texture;
    if (texDir && t) {
      const p = join(texDir, t.replace(/\\/g, '/') + (/\.dds$/i.test(t) ? '' : '.dds'));
      if (existsSync(p)) return { name: basename(p), dds: new Uint8Array(readFileSync(p)) };
    }
    const src = await s.textureSource(i);
    if (src && /\.dds$/i.test(src.name)) return { name: src.name, dds: new Uint8Array(await src.arrayBuffer()) };
    const r = await s.resolveTexture(i);
    return r.image?.rgba ? { name: t, image: r.image } : null;
  },
});
const zip = writeZip(files);
writeFileSync(out, zip);
console.log(report.join('\n'), `\nФайлов: ${files.size}, ZIP ${(zip.length / 1048576).toFixed(1)} МБ, ${Date.now() - t0} мс -> ${out}`);
