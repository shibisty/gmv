// HPL2 .ent: the entity's mesh (ModelData > Mesh Filename=".dae") — its .msh with skeleton and animations, otherwise static Collada.
import { boundsOf } from '@gmvjs/core/geometry';
import type { LoadContext } from '@gmvjs/core/plugin';
import type { Model, VFile } from '@gmvjs/core/types';
import { GameFiles, fileBase, findEntry, setExt } from './files';
import { entMeshFile, meshFileParts } from './map';
import { loadMsh } from './model';

/** `stub`: the path of an empty .msh that led here — never load it again (no loop between a stub and its entity). */
export async function loadEnt(main: VFile, ctx: LoadContext, stub?: string): Promise<Model> {
  const mesh = entMeshFile(new TextDecoder().decode(await main.arrayBuffer()));
  if (!mesh) throw new Error(`${main.name}: в сущности нет меша (ModelData > Mesh)`);
  const hit = findEntry(ctx.archives, setExt(mesh, 'msh'));
  if (hit && hit[1].path !== stub) {
    const m = await loadMsh(hit[0].fileOf(hit[1]), ctx);
    m.info.unshift(`HPL2 ent · ${main.name} → ${fileBase(hit[1].path)}`);
    return m;
  }
  const sib = stub ? null : await ctx.sibling(fileBase(setExt(mesh, 'msh')));
  if (sib) {
    const f = { name: fileBase(setExt(mesh, 'msh')), path: setExt(mesh, 'msh'), arrayBuffer: async () => sib } as unknown as VFile;
    return loadMsh(f, ctx);
  }
  // AMFP: some entities point at an .FBX (the engine has an FBX loader) with no compiled .msh — read it with assimp
  if (/\.fbx$/i.test(mesh)) {
    const f = await new GameFiles(ctx).read(mesh);
    if (f) {
      const u8 = f.u8, vf = { name: fileBase(f.path), path: f.path, size: u8.length, arrayBuffer: async () => u8.slice().buffer } as unknown as VFile;
      const m = await (await import('@gmvjs/assimp')).loadWithAssimp([vf], vf);
      m.info.unshift(`HPL2 ent · ${main.name} → ${fileBase(f.path)} (FBX)`);
      return m;
    }
  }
  const parts = await meshFileParts(new GameFiles(ctx), mesh, fileBase(mesh));
  if (!parts?.length) throw new Error(`${main.name}: не найден меш ${mesh} — откройте «Папку игры…»`);
  return { meshes: parts, skeleton: null, motions: [], bounds: boundsOf(parts), defaultZUp: false, cameraYaw: 0, info: [`HPL2 ent · ${main.name} → ${fileBase(mesh)} (Collada)`] };
}
