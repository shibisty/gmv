import { describe, expect, it, vi } from 'vitest';
import { createRegistry, defineEngine, MotionOnlyError, ViewerSession, type Model } from '../src/index';
import { file } from '@gmvjs/test-utils/bin';

const model = (name: string, fits: boolean): Model => ({
  meshes: [], skeleton: null, motions: [], bounds: { min: [0, 0, 0], max: [1, 1, 1] }, flipZ: false, info: [name],
  loadMotions: async (f) => { if (!fits) throw new Error('нет анимаций для этого скелета'); return [{ name: f.name, duration: 1, fps: 30 } as never]; },
});

function session(fits: boolean) {
  const fallback = vi.fn(async (o: Readonly<Record<string, string>>) => model(`fallback ${o.k ?? ''}`, true));
  const eng = defineEngine({ id: 't', title: 'T', formats: [{ id: 't-m', title: 'm', engine: 't', extensions: ['tm', 'ta'],
    load: async (main) => { if (main.name.endsWith('.ta')) throw new MotionOnlyError('только анимации', fallback); return model('base', fits); } }],
    games: [{ id: 't', group: 'g', title: 't', engine: 't', formats: ['t-m'] }] });
  return { s: new ViewerSession(createRegistry([eng]), 't'), fallback };
}

describe('MotionOnlyError', () => {
  it('adds the animations to the current model when they fit', async () => {
    const { s, fallback } = session(true);
    await s.loadModel([file(new Uint8Array(4), 'a.tm')]);
    const m = await s.loadModel([file(new Uint8Array(4), 'b.ta')]);
    expect(m?.info).toEqual(['base']);
    expect(s.motions.map((x) => x.name)).toEqual(['b.ta']);
    expect(fallback).not.toHaveBeenCalled();
  });
  it('shows them on the fallback model otherwise, and options reload through it', async () => {
    const { s, fallback } = session(false);
    await s.loadModel([file(new Uint8Array(4), 'a.tm')]);
    expect((await s.loadModel([file(new Uint8Array(4), 'b.ta')]))?.info).toEqual(['fallback ']);
    expect((await s.setModelOption('k', 'v'))?.info).toEqual(['fallback v']);
    expect(fallback).toHaveBeenCalledTimes(2);
  });
});
