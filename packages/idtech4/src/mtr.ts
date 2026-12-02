// Doom 3 / Quake 4 materials (.mtr/.mat): material name -> diffusemap. A simplified token scanner.
export function parseMtr(text: string, map: Map<string, string> = new Map()): Map<string, string> {
  const clean = text.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/.*$/gm, ' ');
  const re = /"([^"]*)"|\{|\}|[^\s{}"]+/g;
  let depth = 0, name = '', last = '', cur: { diffuse: string; editor: string; anyMap: string } | null = null, diffuseStage = false, m: RegExpExecArray | null;
  const toks: string[] = [];
  while ((m = re.exec(clean))) toks.push(m[1] !== undefined ? m[1] : m[0]);
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i]!, l = t.toLowerCase();
    if (t === '{') {
      if (depth === 0) { name = last.toLowerCase().replace(/\.(tga|jpg|png|dds)$/, ''); cur = { diffuse: '', editor: '', anyMap: '' }; }
      depth++;
      diffuseStage = depth > 1 ? false : diffuseStage;
    } else if (t === '}') {
      depth--;
      if (depth === 0 && cur) { const p = cur.diffuse || cur.editor || cur.anyMap; /* effects (blend add/filter): the first map of the stage */ if (p && name && !map.has(name)) map.set(name, p); cur = null; }
      diffuseStage = false;
    } else if (depth === 0) { if (l !== 'table' && l !== 'material' && l !== 'skin' && l !== 'particle') last = t; }
    else if (cur) {
      if (l === 'diffusemap' && (toks[i - 1] ?? '').toLowerCase() !== 'blend' && toks[i + 1] && toks[i + 1] !== '{') { if (!cur.diffuse) cur.diffuse = toks[i + 1]!; }
      else if (l === 'qer_editorimage') { if (!cur.editor) cur.editor = toks[i + 1] ?? ''; }
      else if (l === 'blend' && (toks[i + 1] ?? '').toLowerCase() === 'diffusemap') diffuseStage = true;
      else if (l === 'map') {
        let k = i + 1;
        while (/^(clamp|zeroclamp|alphazeroclamp)$/i.test(toks[k] ?? '')) k++;
        const m = toks[k] ?? '';
        if (diffuseStage && !cur.diffuse) cur.diffuse = m;
        else if (!cur.anyMap && m && m !== '{' && m !== '}') cur.anyMap = m;
      }
    }
  }
  return map;
}

export interface MtrClass { hide: boolean; alpha: boolean }
/**
 * How a material is drawn, enough for a static view: skies / portal skies and purely additive effects (light shafts,
 * stars, glows) are hidden; alpha-tested and translucent ones are alpha-tested.
 */
export function classifyMtr(text: string, out: Map<string, MtrClass> = new Map()): Map<string, MtrClass> {
  const clean = text.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/.*$/gm, ' ');
  const re = /"([^"]*)"|\{|\}|[^\s{}"]+/g;
  let depth = 0, last = '', name = '', body: string[] = [], m: RegExpExecArray | null;
  while ((m = re.exec(clean))) {
    const t = m[1] !== undefined ? m[1] : m[0];
    if (t === '{') { if (depth === 0) { name = last.toLowerCase().replace(/\.(tga|jpg|png|dds)$/, ''); body = []; } else body.push('{'); depth++; continue; }
    if (t === '}') {
      depth--;
      if (depth === 0) {
        if (name && !out.has(name)) {
          const b = body.join(' ').toLowerCase();
          const sky = /\b(skybox|wobblesky|portalsky)\b|\bsort\s+(sky|portalsky)\b/.test(b);
          const stages = b.split('{').slice(1);
          const additive = !/\bdiffusemap\b/.test(b) && stages.length > 0 && stages.every((st) => /\bblend\s+(add|gl_one\s*,\s*gl_one\b)/.test(st) || !/\bmap\b/.test(st));
          out.set(name, { hide: sky || (additive && /\bblend\s+(add|gl_one\s*,\s*gl_one\b)/.test(b)), alpha: /\b(alphatest|translucent)\b/.test(b) });
        }
      } else body.push('}');
      continue;
    }
    if (depth === 0) { if (!/^(table|material|skin|particle|guide)$/i.test(t)) last = t; } else body.push(t);
  }
  return out;
}
