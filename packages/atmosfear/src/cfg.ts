// Cryostasis scripts: shaders (Scripts/description/Materials/Default/**/*.cfg — "shader Name { texture_diffusemap … }"),
// entities ("entity name { model … }") and characters ("res.setupcharacter { name … model … }").
import type { Archive } from '@gmvjs/core/types';

export interface Shader { name: string; diffuse: string; normal: string; effect: string; flags: string[] }

/** Default branch of a shader: lines under `if (...)` are variants (bloody, snowy) and are skipped. */
export function parseShaders(text: string, out = new Map<string, Shader>()): Map<string, Shader> {
  const re = /^\s*shader\s+(\S+)\s*\{([\s\S]*?)^\s*\}/gm;
  for (let m; (m = re.exec(text));) {
    const sh: Shader = { name: m[1]!, diffuse: '', normal: '', effect: '', flags: [] };
    let skip = false;
    for (const raw of m[2]!.split(/\r?\n/)) {
      const line = raw.replace(/\/\/.*$/, '').trim();
      if (!line) continue;
      if (/^if\s*\(/i.test(line)) { skip = true; continue; }
      if (skip) { skip = false; continue; }
      const [k, ...rest] = line.split(/\s+/);
      const v = rest.join(' ').replace(/^"|"$/g, '');
      const key = k!.toLowerCase();
      if (key === 'texture_diffusemap' && !sh.diffuse) sh.diffuse = v.replace(/\\/g, '/').toLowerCase();
      else if (key === 'texture_normalmap' && !sh.normal) sh.normal = v.replace(/\\/g, '/').toLowerCase();
      else if (key === 'effect') sh.effect = v.toLowerCase();
      else if (key.startsWith('$') || key.startsWith('material_')) sh.flags.push(key);
    }
    out.set(m[1]!.toLowerCase(), sh);
  }
  return out;
}

/** entity / res.setupcharacter blocks → name (lower case) → model path relative to Data/Models (lower case, '/'). */
export function parseModels(text: string, out = new Map<string, string>()): Map<string, string> {
  const ent = /^\s*entity\s+(\S+)\s*\{([\s\S]*?)^\s*\}/gm;
  for (let m; (m = ent.exec(text));) {
    const model = /^\s*model\s+(\S+)/m.exec(m[2]!);
    if (model) out.set(m[1]!.toLowerCase(), model[1]!.replace(/\\/g, '/').toLowerCase());
  }
  const ch = /^\s*res\.setupcharacter\s*\{([\s\S]*?)^\s*\}/gm;
  for (let m; (m = ch.exec(text));) {
    const name = /^\s*name\s+(\S+)/m.exec(m[1]!), model = /^\s*model\s+(\S+)/m.exec(m[1]!);
    // character models are relative to Models/Characters
    if (name && model && !out.has(name[1]!.toLowerCase())) out.set(name[1]!.toLowerCase(), 'characters/' + model[1]!.replace(/\\/g, '/').toLowerCase());
  }
  return out;
}

const SHADER_DIR = /(^|\/)scripts\/description\/materials\/default\/.*\.cfg$/i;
const MODEL_CFG = /(^|\/)scripts\/description\/(entities|characters)\.cfg$/i;

export interface GameScripts { shaders: Map<string, Shader>; models: Map<string, string>; dataRoot: string }

const cache = new WeakMap<Archive, Promise<GameScripts>>();

/** Shaders and entity models of the opened game folder (cached per folder); empty if the scripts are not there. */
export function gameScripts(archives: readonly Archive[]): Promise<GameScripts> {
  const a = archives.find((x) => x.entries.some((e) => SHADER_DIR.test(e.path)));
  if (!a) return Promise.resolve({ shaders: new Map(), models: new Map(), dataRoot: '' });
  let p = cache.get(a);
  if (!p) {
    p = (async () => {
      const shaders = new Map<string, Shader>(), models = new Map<string, string>();
      const dec = new TextDecoder('windows-1251');
      let dataRoot = '';
      for (const e of a.entries) {
        if (SHADER_DIR.test(e.path)) parseShaders(dec.decode(await a.read(e)), shaders);
        else if (MODEL_CFG.test(e.path)) {
          parseModels(dec.decode(await a.read(e)), models);
          dataRoot = e.path.replace(/scripts\/description\/[^/]+$/i, '');
        }
      }
      return { shaders, models, dataRoot };
    })();
    cache.set(a, p);
  }
  return p;
}
