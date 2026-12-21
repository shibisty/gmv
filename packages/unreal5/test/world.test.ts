import { describe, expect, it } from 'vitest';
import { StalkerWorld, type WorldSource } from '../src/world';

// a world without terrain packages: only the planning of content cells around the camera is checked
function fake(existing: string[]) {
  const asked: string[] = [];
  const src = {
    packageNames: () => [],
    package: async (n: string) => { asked.push(n.split('/').pop()!); return null; },
    adopt: () => {},
    exists: (n: string) => existing.includes(n.split('/').pop()!),
    terrainColor: async () => null,
    trimCaches: () => {},
  } as unknown as WorldSource;
  return { src, asked };
}
const idle = async (w: StalkerWorld) => { for (let i = 0; i < 200 && w.busy; i++) await new Promise((r) => setTimeout(r, 1)); };
// one grid with 100 m cells at the origin; UE y = −model y
const grids = [{ name: 'MainGrid', origin: [0, 0, 0], cellSize: 10000 }];

describe('StalkerWorld streaming', () => {
  it('has the home view and bounds of the landscape square', () => {
    const w = new StalkerWorld(fake([]).src, '/w/', grids, 100);
    expect(w.bounds).toEqual({ min: [0, -10000, -5000], max: [10000, 0, 15000] });
    expect(w.home.eye).toEqual([5000, -5000, 25000]);
  });
  it('loads content cells only in fly mode, near and ahead first', async () => {
    const names = ['MainGrid_L0_X0Y0', 'MainGrid_L0_X1Y0', 'MainGrid_L0_X-1Y0', 'MainGrid_L0_X5Y0', 'MainGrid_L1_X0Y0'];
    const { src, asked } = fake(names);
    const w = new StalkerWorld(src, '/w/', grids, 100);
    const removed: string[] = [];
    w.start({ add: () => {}, remove: (id) => removed.push(id) });
    w.update({ eye: [5000, -5000, 1000], dir: [1, 0, 0], fovY: 1, aspect: 1, fly: false });
    await idle(w);
    expect(asked).toEqual([]);
    w.update({ eye: [5000, -5000, 1000], dir: [1, 0, 0], fovY: 1, aspect: 1, fly: true });
    await idle(w);
    // X5 (450 m away) is outside the 160 m radius; the cell under the camera first, the one ahead before the one behind
    expect(asked.indexOf('MainGrid_L0_X1Y0')).toBeLessThan(asked.indexOf('MainGrid_L0_X-1Y0'));
    expect(asked.indexOf('MainGrid_L0_X0Y0')).toBeLessThan(asked.indexOf('MainGrid_L0_X1Y0'));
    expect([...asked].sort()).toEqual(['MainGrid_L0_X-1Y0', 'MainGrid_L0_X0Y0', 'MainGrid_L0_X1Y0', 'MainGrid_L1_X0Y0']);
    expect(w.stats().cells).toBe(0);
    // far away: the cells are forgotten
    w.update({ eye: [200000, -5000, 1000], dir: [1, 0, 0], fovY: 1, aspect: 1, fly: true });
    await idle(w);
    expect(removed.length).toBe(4);
    w.dispose();
  });
});
