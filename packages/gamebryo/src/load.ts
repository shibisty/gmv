// NIF loading with skeleton lookup, shared by Gamebryo (Fallout 3/NV) and Creation (Skyrim LE/SE, @gmvjs/creation1).
import type { LoadContext } from '@gmvjs/core/plugin';
import type { Model, VFile } from '@gmvjs/core/types';

/** Known character skeletons (armor and clothing are stored separately from them). */
const KNOWN_SKELETONS = ['meshes/characters/_male/skeleton.nif', 'meshes/actors/character/character assets/skeleton.nif'];

/** skeleton.nif for a skinned model: next to it, up the folders, then known character paths. */
async function findSkeleton(path: string, ctx: LoadContext): Promise<{ skeleton: ArrayBuffer; skeletonName: string } | null> {
  const ab = (u: Uint8Array) => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;
  const near = await ctx.sibling('skeleton.nif');
  if (near) return { skeleton: near, skeletonName: 'skeleton.nif' };
  const parts = path.toLowerCase().replace(/\\/g, '/').split('/').slice(0, -1), tried = new Set<string>();
  for (let k = parts.length - 1; k >= 1; k--) tried.add([...parts.slice(0, k), 'skeleton.nif'].join('/'));
  for (const p of [...tried, ...KNOWN_SKELETONS]) {
    const u = await ctx.readPath(p).catch(() => null);
    if (u) return { skeleton: ab(u), skeletonName: p };
  }
  return null;
}

/** NIF 20.2.0.7 → model; a skinned model gets a matching skeleton.nif. */
export async function loadNif(main: VFile, ctx: LoadContext): Promise<Model> {
  const { convertNif, hasSkin } = await import('./nif'), buf = await main.arrayBuffer();
  const skel = hasSkin(buf) && !/^skeleton/i.test(main.name) ? await findSkeleton(main.path ?? '', ctx) : null;
  return convertNif(buf, skel ?? {});
}
