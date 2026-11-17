// Publishing to JSR in batches. JSR lets a scope create at most 20 new packages a week, and gmv has more,
// so a run publishes only what can go now:
//   - asks jsr.io which @gmvjs/* packages exist and which versions are published;
//   - takes the packages whose current version is not published yet, in dependency order, so that every dependency is
//     either already on JSR or in the same batch, and no more than --max of them are new (default 20);
//   - temporarily narrows the root deno.json workspace to that batch (already published packages are taken
//     from JSR as jsr:@gmvjs/<pkg>@^<version>), runs `deno publish` and restores deno.json.
// Run it again a week later for the rest. Arguments after `--` go to `deno publish` (--dry-run, --token …).
//   node scripts/jsr-publish.mjs [--max 20] [--offline] [--existing a,b] [-- <deno publish args>]
//   --offline  do not ask jsr.io, treat every package as new (to check the batch with --dry-run)
//   --existing a,b  packages already created on JSR (if api.jsr.io cannot be reached)
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = fileURLToPath(new URL('..', import.meta.url));
const argv = process.argv.slice(2);
const dash = argv.indexOf('--');
const own = dash < 0 ? argv : argv.slice(0, dash);
const denoArgs = dash < 0 ? [] : argv.slice(dash + 1);
const maxIdx = own.indexOf('--max');
const max = maxIdx < 0 ? 20 : Number(own[maxIdx + 1]);
const offline = own.includes('--offline');
const SCOPE = '@gmvjs/';

// Packages and their @gmvjs dependencies.
const pkgs = new Map();
for (const dir of readdirSync(join(root, 'packages')).sort()) {
  const file = join(root, 'packages', dir, 'package.json');
  if (!existsSync(file)) continue;
  const p = JSON.parse(readFileSync(file, 'utf8'));
  if (p.private) continue;
  const deps = Object.keys({ ...p.dependencies, ...p.optionalDependencies, ...p.peerDependencies }).filter((d) => d.startsWith(SCOPE));
  pkgs.set(p.name, { name: p.name, short: p.name.slice(SCOPE.length), dir, version: p.version, deps });
}

// Dependency order.
const order = [];
const seen = new Set();
const visit = (n) => {
  if (seen.has(n)) return;
  seen.add(n);
  for (const d of pkgs.get(n).deps) if (pkgs.has(d)) visit(d);
  order.push(n);
};
// Foundation and the most used engines go first; @gmvjs/all (depends on everything) comes last by itself.
const FIRST = ['core', 'codecs', 'renderer', 'collada', 'assimp', 'xray-v1'].map((s) => SCOPE + s);
for (const n of [...FIRST.filter((n) => pkgs.has(n)), ...pkgs.keys()]) visit(n);

// Packages created on JSR, including empty ones (deno publish creates every missing package before uploading,
// so a run stopped by the limit leaves created packages without versions; meta.json does not show those).
async function createdPackages() {
  const names = new Set();
  const manual = own.indexOf('--existing');
  if (manual >= 0) for (const s of own[manual + 1].split(',')) names.add(SCOPE + s.trim());
  if (offline) return names;
  try {
    for (let page = 1; ; page++) {
      const res = await fetch(`https://api.jsr.io/scopes/${SCOPE.slice(1, -1)}/packages?limit=100&page=${page}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const { items = [], total = 0 } = await res.json();
      for (const it of items) names.add(SCOPE + it.name);
      if (!items.length || page * 100 >= total) break;
    }
  } catch (e) {
    console.warn(`api.jsr.io: ${e.message}; empty packages are not seen, list them with --existing a,b,c`);
  }
  return names;
}
const created = await createdPackages();
console.log(`created on JSR: ${created.size}${created.size ? ' (' + [...created].map((n) => n.slice(SCOPE.length)).sort().join(', ') + ')' : ''}`);

// State on JSR: 'new' (no package), 'exists' (package without this version), 'published'.
async function state(p) {
  if (offline) return created.has(p.name) ? 'exists' : 'new';
  const res = await fetch(`https://jsr.io/${p.name}/meta.json`, { headers: { accept: 'application/json' } });
  if (res.status === 404) return created.has(p.name) ? 'exists' : 'new';
  if (!res.ok) throw new Error(`jsr.io ${p.name}: HTTP ${res.status}`);
  const meta = await res.json();
  return meta.versions && meta.versions[p.version] ? 'published' : 'exists';
}
const st = new Map(await Promise.all(order.map(async (n) => [n, await state(pkgs.get(n))])));

const batch = [];
const waiting = [];
let fresh = 0;
for (const n of order) {
  if (st.get(n) === 'published') continue;
  const p = pkgs.get(n);
  const ready = p.deps.every((d) => st.get(d) === 'published' || batch.includes(d));
  if (ready && (st.get(n) !== 'new' || fresh < max)) {
    batch.push(n);
    if (st.get(n) === 'new') fresh++;
  } else waiting.push(n);
}

const published = order.filter((n) => st.get(n) === 'published');
console.log(`on JSR already: ${published.length}/${order.length}`);
if (!batch.length) {
  console.log(waiting.length ? `nothing can be published now, waiting: ${waiting.join(', ')}` : 'everything is published');
  process.exit(0);
}
console.log(`this batch (${batch.length}, new ${fresh}): ${batch.map((n) => pkgs.get(n).short).join(', ')}`);
if (waiting.length) console.log(`next time (${waiting.length}): ${waiting.map((n) => pkgs.get(n).short).join(', ')}`);

// deno publish refuses a dirty working tree, and the temporary deno.json makes it dirty: check before, then pass --allow-dirty.
if (!denoArgs.includes('--allow-dirty')) {
  const g = spawnSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' });
  if (g.status === 0 && g.stdout.trim()) {
    console.error('uncommitted changes, commit them first (or pass -- --allow-dirty):\n' + g.stdout);
    process.exit(1);
  }
  denoArgs.push('--allow-dirty');
}

// Temporary root deno.json: only the batch in the workspace, the rest from JSR.
const rootFile = join(root, 'deno.json');
const original = readFileSync(rootFile, 'utf8');
const cfg = JSON.parse(original);
cfg.workspace = batch.map((n) => `./packages/${pkgs.get(n).dir}`);
const imports = {};
for (const n of published) {
  const v = pkgs.get(n).version;
  imports[n] = `jsr:${n}@^${v}`;
  imports[n + '/'] = `jsr:/${n}@^${v}/`;
}
if (Object.keys(imports).length) cfg.imports = { ...cfg.imports, ...imports };
writeFileSync(rootFile, JSON.stringify(cfg, null, 2) + '\n');

let code = 1;
try {
  const r = spawnSync('npx', ['deno', 'publish', ...denoArgs], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
  code = r.status ?? 1;
} finally {
  writeFileSync(rootFile, original);
}
if (code === 0 && waiting.length && !denoArgs.includes('--dry-run'))
  console.log(`\nThe rest (${waiting.length}) — after the JSR weekly limit resets: npm run jsr:publish`);
process.exit(code);
