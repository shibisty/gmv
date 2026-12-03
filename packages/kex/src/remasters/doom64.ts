// KEX remaster: Doom 64 (2020) — subpath `@gmvjs/kex/doom64`. The level and model formats are those of the original engine,
// so this is the preset of `@gmvjs/idtech1/doom64`; `engines` adds the KEX engine itself (.kpf archives).
import type { EnginePlugin, GamePreset } from '@gmvjs/core/plugin';
import base from '@gmvjs/idtech1/doom64';
import { kexEngine } from '../index';

export const engine: EnginePlugin = base.engine;
export const preset: GamePreset = base.preset;
/** The preset's engine and KEX: pass both to createRegistry. */
export const engines: EnginePlugin[] = [base.engine, kexEngine];
export default { engine, preset, engines };
