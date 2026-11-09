// CryEngine material (.mtl, XML): the Diffuse texture of every submaterial (index = submesh MatID).
import { decodeText, normPath } from '@gmvjs/core/binary';
import type { TextureLibrary, TextureSource } from '@gmvjs/core/textures';
import type { Mesh, Model } from '@gmvjs/core/types';
export function parseCryMtl(xml: string): string[] {
  const attrs = (tag: string) => { const o: Record<string, string> = {}; tag.replace(/([\w:.-]+)\s*=\s*"([^"]*)"/g, (_, k: string, v: string) => { o[k.toLowerCase()] = v; return ''; }); return o; };
  const diffuseOf = (block: string) => {
    let first = '';
    for (const m of block.matchAll(/<Texture\b[^>]*>/gi)) {
      const a = attrs(m[0]);
      if (!a.file) continue;
      if (/^diffuse$/i.test(a.map ?? '')) return a.file;
      if (!first) first = a.file;
    }
    return first;
  };
  const sub = /<SubMaterials>([\s\S]*?)<\/SubMaterials>/i.exec(xml);
  if (sub) {
    const out: string[] = [], re = /<Material\b[^>]*?(?:\/>|>[\s\S]*?<\/Material>)/gi;
    let m: RegExpExecArray | null;
    while ((m = re.exec(sub[1]!))) out.push(diffuseOf(m[0]));
    return out;
  }
  return [diffuseOf(xml)];
}

/** CryEngine .mtl (XML): submaterial (MatID) -> Diffuse. Shared by CryEngine 1 and 3 (@gmvjs/cryengine3). */
export async function resolveCryMtl(mesh: Mesh, model: Model, lib: TextureLibrary): Promise<TextureSource | null> {
  if (mesh.matId === undefined) return null;
  const cands: string[] = [], mtlName = model.meta?.mtlName as string | undefined, src = model.meta?.sourcePath as string | undefined;
  if (mtlName) cands.push(normPath(mtlName).replace(/^\//, '') + '.mtl');
  if (src) cands.push(src.replace(/\.[^./]+$/, '.mtl'));
  for (const p of cands) {
    const hit = lib.findEntry(p);
    if (!hit) continue;
    const list = await lib.memo('cry:mtl:' + p, async () => parseCryMtl(decodeText(await hit[0].read(hit[1]))));
    const tex = list[mesh.matId] !== undefined ? list[mesh.matId] : list[0];
    if (!tex) continue;
    const f = lib.find(tex);
    if (f) return f;
  }
  return null;
}
