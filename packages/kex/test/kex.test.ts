import { describe, expect, it } from 'vitest';
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { makeZip } from '@gmvjs/test-utils/zip';
import doom64 from '../src/remasters/doom64';
import quake from '../src/remasters/quake';

describe('KEX', () => {
  it('a .kpf opens as a ZIP', async () => {
    const s = new ViewerSession(createRegistry(doom64.engines));
    await s.addArchives([new File([makeZip({ 'gfx/m_logo.png': 'x', 'progs/shader.shader': 'y' }) as Uint8Array<ArrayBuffer>], 'Doom64.kpf')]);
    expect(s.archives.map((a) => a.entries.map((e) => e.path))).toEqual([['gfx/m_logo.png', 'progs/shader.shader']]);
  });

  it('the remaster subpaths are the presets of the original engines, with KEX added', () => {
    expect([doom64.preset.id, doom64.engine.id, quake.preset.id, quake.engine.id]).toEqual(['doom64', 'idtech1', 'quake', 'idtech2']);
    expect(doom64.engines.map((e) => e.id)).toEqual(['idtech1', 'kex']);
  });
});
