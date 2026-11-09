// Building one @gmvjs/* package: per-file ES modules (Vite, preserveModules; other @gmvjs/* are external) and type declarations (tsc).
// Entry points come from the exports field (the "gmv-source" condition), the "./*" pattern means all src files. Run from the package folder.
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, relative, resolve } from 'node:path';
import { build } from 'vite';

const dir = resolve(process.argv[2] ?? process.cwd());
const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
const src = join(dir, 'src');
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : e.name.endsWith('.ts') ? [join(d, e.name)] : []));
const entries = {};
for (const v of Object.values(pkg.exports)) {
  const s = typeof v === 'object' ? v['gmv-source'] : null;
  if (!s) continue;
  if (s.includes('*')) for (const f of walk(src)) entries[relative(src, f).slice(0, -3)] = f;
  else entries[relative(src, join(dir, s)).slice(0, -3)] = join(dir, s);
}
rmSync(join(dir, 'dist'), { recursive: true, force: true });
await build({
  configFile: false,
  logLevel: 'warn',
  build: {
    outDir: join(dir, 'dist'),
    emptyOutDir: false,
    target: 'es2022',
    sourcemap: true,
    minify: false,
    lib: { formats: ['es'], entry: entries },
    rollupOptions: {
      external: (id) => id.startsWith('@gmvjs/') || id.startsWith('node:') || id === 'assimpjs',
      output: { preserveModules: true, preserveModulesRoot: src, entryFileNames: '[name].js' },
    },
  },
});
const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc');
execFileSync(process.execPath, [tsc, '-p', join(dir, 'tsconfig.build.json')], { stdio: 'inherit' });
console.log(`${pkg.name}: точек входа ${Object.keys(entries).length}`);
