// HPL materials (.mat, XML; the same in HPL1 and HPL2): <Main Type=… BlendMode=…/> and <TextureUnits> with
// <Diffuse File=…/>, <NMap File=…/>, <Specular File=…/>. File names are relative to the .mat folder (the engine finds
// resources by file name anywhere in its folders, so a bare name is enough as well).
import { at, xmlFirst } from './xml';

export interface HplMat {
  type: string; blend: string; diffuse: string; normal: string; specular: string; alpha: boolean;
  /** Additive / multiplicative decals and translucent effects (light rays, dirt): no blending modes here, hidden by default. */
  hide: boolean;
}

export function matDiffuse(xml: string): string {
  const m = /<\s*Diffuse\b[^>]*?\bFile\s*=\s*"([^"]*)"/i.exec(xml);
  return m ? m[1]! : '';
}

/** Parse a .mat; texture paths are joined with the .mat folder when they are bare names. */
export function parseMat(xml: string, matPath = ''): HplMat {
  const dir = matPath.replace(/\\/g, '/').replace(/[^/]*$/, '');
  const main = xmlFirst(xml, 'Main'), units = xmlFirst(xml, 'TextureUnits')?.body ?? '';
  const file = (tag: string) => {
    const f = (at(xmlFirst(units, tag), 'File') ?? '').replace(/\\/g, '/');
    return f && !f.includes('/') ? dir + f : f;
  };
  const type = (at(main, 'Type') ?? '').toLowerCase(), blend = (at(main, 'BlendMode') ?? '').toLowerCase();
  return {
    type, blend, diffuse: file('Diffuse'), normal: file('NMap'), specular: file('Specular'),
    // HPL1 types Modulative / ModulativeX2 / Additive; HPL2 decal or translucent with BlendMode Add / Mul / MulX2
    hide: /^(modulative|modulativex2|additive)$/.test(type) || ((type === 'decal' || type === 'translucent') && /^(add|mul|mulx2)$/.test(blend)),
    alpha: type === 'decal' || type === 'translucent' || type === 'alpha' || (at(main, 'UseAlpha') ?? '').toLowerCase() === 'true',
  };
}
