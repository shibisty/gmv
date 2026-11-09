// Publishing @gmvjs/* packages to npm: in dependency order, publishable (non-private) ones only, already published versions
// are skipped, so after a failure the script can simply be run again. Arguments are passed to `npm publish` (--dry-run, --otp=…, --tag …).
// Before running: `npm login`, then `npm run build` (or `npm run release`, which runs the build and checks first).
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2), dry = args.includes('--dry-run');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const pkgs = new Map();
for (const d of readdirSync(join(root, 'packages'))) {
  const f = join(root, 'packages', d, 'package.json');
  if (!existsSync(f)) continue;
  const j = JSON.parse(readFileSync(f, 'utf8'));
  if (j.private) continue;
  pkgs.set(j.name, { dir: join(root, 'packages', d), version: j.version, deps: Object.keys(j.dependencies ?? {}).filter((n) => n.startsWith('@gmvjs/')) });
}
const order = [], seen = new Set();
const visit = (n) => { if (seen.has(n) || !pkgs.has(n)) return; seen.add(n); for (const d of pkgs.get(n).deps) visit(d); order.push(n); };
[...pkgs.keys()].sort().forEach(visit);

const published = (name, version) => {
  const r = spawnSync(npm, ['view', `${name}@${version}`, 'version'], { encoding: 'utf8', shell: process.platform === 'win32' });
  return r.status === 0 && r.stdout.trim() === version;
};
let done = 0, skipped = 0;
for (const name of order) {
  const p = pkgs.get(name);
  if (!existsSync(join(p.dir, 'dist', 'index.js'))) { console.error(`${name}: нет dist — сначала npm run build`); process.exit(1); }
  if (!dry && published(name, p.version)) { console.log(`${name}@${p.version}: уже опубликован — пропуск`); skipped++; continue; }
  console.log(`\n=== ${name}@${p.version}${dry ? ' (пробно)' : ''}`);
  execFileSync(npm, ['publish', ...args], { cwd: p.dir, stdio: 'inherit', shell: process.platform === 'win32' });
  done++;
}
console.log(`\nготово: опубликовано ${done}, пропущено ${skipped}, всего пакетов ${order.length}${dry ? ' (пробный запуск, в реестр ничего не ушло)' : ''}`);
