// id Tech 3 shader scripts (scripts/*.shader): per shader the texture to show and how it is drawn.
// Used by the BSP loader (sky / nodraw / blending) and as a material resolver for MD3 / MDC skins.

export interface Q3Shader {
  name: string;
  /** Texture of the first drawn stage (not $lightmap / $whiteimage), or qer_editorimage. */
  map: string;
  /** surfaceparm values (nodraw, sky, trans, nolightmap, …). */
  parms: Set<string>;
  sky: boolean;
  /** Every drawn stage is additive (glows, light beams, flares): not representable without blending. */
  additive: boolean;
  /** Alpha-tested (alphaFunc) or alpha-blended first stage. */
  alpha: boolean;
  /** Uses the lightmap stage. */
  lightmap: boolean;
}

const strip = (s: string) => s.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');

/** Parse one or more shader files into the map (later definitions do not override earlier ones, like the engine). */
export function parseShaders(text: string, out: Map<string, Q3Shader> = new Map()): Map<string, Q3Shader> {
  const src = strip(text);
  let i = 0;
  const n = src.length;
  const skipWs = () => { while (i < n && /\s/.test(src[i]!)) i++; };
  while (i < n) {
    skipWs();
    // shader name
    let name = '';
    while (i < n && !/[\s{]/.test(src[i]!)) name += src[i++];
    skipWs();
    if (src[i] !== '{') { if (!name) i++; continue; }
    // body with nested stages
    let depth = 0, start = i;
    for (; i < n; i++) { if (src[i] === '{') depth++; else if (src[i] === '}' && --depth === 0) { i++; break; } }
    const body = src.slice(start + 1, i - 1);
    const key = name.toLowerCase().replace(/\\/g, '/');
    if (!key || out.has(key)) continue;
    const top = body.replace(/\{[^{}]*\}/g, ' ');
    const stages = [...body.matchAll(/\{([^{}]*)\}/g)].map((m) => m[1]!);
    const parms = new Set([...top.matchAll(/surfaceparm\s+(\S+)/gi)].map((m) => m[1]!.toLowerCase()));
    let map = '', additive = stages.length > 0, alpha = false, lightmap = false;
    for (const st of stages) {
      const tex = /\b(?:clampmap|map)\s+(\S+)/i.exec(st)?.[1] ?? /\banimmap\s+\S+\s+(\S+)/i.exec(st)?.[1] ?? '';
      if (/^\$lightmap$/i.test(tex)) { lightmap = true; continue; }
      const blend = /\bblendfunc\s+(\S+)(?:\s+(\S+))?/i.exec(st);
      const add = !!blend && (/^add$/i.test(blend[1]!) || (/^gl_one$/i.test(blend[1]!) && /^gl_one$/i.test(blend[2] ?? '')));
      if (!add) additive = false;
      if (!tex || /^\$/.test(tex)) continue;
      if (!map) {
        map = tex;
        alpha = /\balphafunc\b/i.test(st) || (!!blend && (/^blend$/i.test(blend[1]!) || /gl_src_alpha/i.test(blend[1]!)));
      }
    }
    if (!map) map = /qer_editorimage\s+(\S+)/i.exec(top)?.[1] ?? '';
    out.set(key, { name: key, map: map.replace(/\\/g, '/').replace(/\.(tga|jpg|png)$/i, '').toLowerCase(), parms, sky: parms.has('sky') || /\bskyparms\b/i.test(top), additive, alpha, lightmap });
  }
  return out;
}
