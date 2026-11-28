// Catalogue of a folder of Java ME games (e.g. HugeJavaMobileGameDump): one JSON line per .jar, then an HTML report.
//   npm run j2me-catalog -- <folder> [--out catalog] [--list jars.txt] [--deep] [--seconds N]
// Writes <out>.jsonl (appended, so an interrupted run continues where it stopped) and <out>.html.
// --seconds: stop after N seconds (the report is written; run again to continue).
// --list: a file with jar paths relative to <folder> (one per line, e.g. from `find . -iname '*.jar'`) instead of walking.
import { appendFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { catalogHtml, catalogJar, type CatalogEntry } from '../packages/j2me/src/catalog';

const args = process.argv.slice(2);
const opt = (n: string, d = '') => { const i = args.indexOf(n); if (i < 0) return d; const v = args[i + 1] ?? d; args.splice(i, 2); return v; };
const flag = (n: string) => { const i = args.indexOf(n); if (i < 0) return false; args.splice(i, 1); return true; };
const out = opt('--out', 'catalog'), list = opt('--list'), deep = flag('--deep'), seconds = +opt('--seconds', '0');
const root = args[0];
if (!root) { console.error('Usage: npm run j2me-catalog -- <folder> [--out catalog] [--list jars.txt] [--deep] [--seconds N]'); process.exit(2); }

function* walk(d: string): Generator<string> {
  // withFileTypes: no stat per file (much faster on network and VM-shared folders)
  for (const e of readdirSync(d, { withFileTypes: true })) {
    const p = join(d, e.name);
    if (e.isDirectory()) yield* walk(p);
    else if (/\.jar$/i.test(e.name)) yield relative(root!, p).replace(/\\/g, '/');
  }
}

const jsonl = `${out}.jsonl`;
const entries: CatalogEntry[] = existsSync(jsonl) ? readFileSync(jsonl, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as CatalogEntry) : [];
const done = new Set(entries.map((e) => e.path));
const paths = list ? readFileSync(list, 'utf8').split(/\r?\n/).map((l) => l.trim().replace(/^\.\//, '')).filter(Boolean) : walk(root);
let n = 0;
const t0 = Date.now();
let rest = false;
for (const p of paths) {
  if (done.has(p)) continue;
  if (seconds && Date.now() - t0 > seconds * 1000) { rest = true; break; }
  let e: CatalogEntry;
  try { e = await catalogJar(new Uint8Array(readFileSync(join(root, p))), p, deep); }
  catch (err) { e = { path: p, size: 0, sha1: '', name: '', vendor: '', version: '', profile: '', configuration: '', apis: [], d3: '', m3g: 0, mbac: 0, mtra: 0, scrambled: 0, files: 0, error: (err as Error).message }; }
  appendFileSync(jsonl, `${JSON.stringify(e)}\n`);
  entries.push(e); done.add(p);
  if (++n % 200 === 0) console.log(`${n} jars, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
writeFileSync(`${out}.html`, catalogHtml(entries, `Java ME games — ${root.replace(/\\/g, '/').split('/').filter(Boolean).pop()}`));
const d3 = entries.filter((e) => e.d3).length;
console.log(`${entries.length} jars (new ${n}), with 3D ${d3}; ${out}.html${rest ? ' — not finished, run again to continue' : ''}`);
