// Generates deno.json for JSR from each package's package.json: the root workspace and one file per publishable package.
// npm stays the source of truth (name, version, description, exports with the `gmv-source` condition); run after changing them.
//   node scripts/jsr-config.mjs          write the files
//   node scripts/jsr-config.mjs --check  fail if any file is out of date (CI)
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)); // not .pathname: on Windows that gives /C:/…
const check = process.argv.includes('--check');
const stale = [];

function write(file, data) {
  const text = JSON.stringify(data, null, 2) + '\n';
  if (existsSync(file) && readFileSync(file, 'utf8') === text) return;
  if (check) stale.push(file);
  else writeFileSync(file, text);
}

/** package.json exports -> JSR exports: only entries with a TS source (`gmv-source`); `./*` is expanded to every src file. */
function jsrExports(dir, exp) {
  const out = {};
  for (const [key, val] of Object.entries(exp)) {
    const src = typeof val === 'object' ? val['gmv-source'] : undefined;
    if (!src) continue; // e.g. @gmvjs/all/iife: a prebuilt bundle, npm only
    if (key.includes('*')) {
      const [pre, post] = src.split('*');
      // `*` in package.json exports also matches `/`, so walk subfolders too (core: ./codecs/zlib, ./archives/zip).
      const files = readdirSync(join(dir, pre), { recursive: true }).map((f) => String(f).replaceAll('\\', '/')).sort();
      for (const f of files) {
        if (!f.endsWith(post) || f.endsWith('.d.ts') || f === 'index.ts') continue;
        const name = f.slice(0, -post.length);
        out[key.replace('*', name)] = pre + name + post;
      }
    } else out[key] = src;
  }
  return out;
}

const members = [];
for (const name of readdirSync(join(root, 'packages')).sort()) {
  const dir = join(root, 'packages', name);
  const pkgFile = join(dir, 'package.json');
  if (!existsSync(pkgFile)) continue;
  const pkg = JSON.parse(readFileSync(pkgFile, 'utf8'));
  if (pkg.private) continue;
  members.push(`./packages/${name}`);
  const deps = { ...pkg.dependencies, ...pkg.optionalDependencies, ...pkg.peerDependencies };
  const imports = Object.fromEntries(
    Object.entries(deps).filter(([d]) => !d.startsWith('@gmvjs/')).map(([d, v]) => [d, `npm:${d}@${v}`]),
  );
  write(join(dir, 'deno.json'), {
    name: pkg.name,
    version: pkg.version,
    description: pkg.description,
    license: pkg.license,
    exports: jsrExports(dir, pkg.exports),
    ...(Object.keys(imports).length ? { imports } : {}),
    publish: { include: ['src', 'README.md', 'LICENSE'] },
  });
}

write(join(root, 'deno.json'), {
  // Sources import without extensions (as Vite/TS bundler resolution allows); `deno publish` rewrites them to real paths.
  unstable: ['sloppy-imports'],
  compilerOptions: { lib: ['dom', 'dom.iterable', 'esnext', 'deno.ns'] },
  // Resolve @gmvjs/* to workspace sources, not to node_modules links with their built dist.
  nodeModulesDir: 'none',
  workspace: members,
});

if (stale.length) {
  console.error('deno.json is out of date, run `npm run jsr:config`:\n  ' + stale.join('\n  '));
  process.exit(1);
}
console.log(`${check ? 'checked' : 'wrote'} deno.json for ${members.length} packages`);
