// All-in-one build for use via <script>: the global GMV object.
//   <script src="gmv.iife.js"></script>
//   const v = GMV.mount(canvas); await v.session.addFiles(input.files);
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { allEngines } from './index';
import { ModelViewer, type ModelViewerOptions } from '@gmvjs/renderer';

export * from '@gmvjs/core';
export * from './index';
export * from '@gmvjs/renderer';
export { configureAssimp } from '@gmvjs/assimp';

/** Viewer + session with all engines, wired together. */
export function mount(canvas: HTMLCanvasElement, opts: ModelViewerOptions & { preset?: string } = {}) {
  const viewer = new ModelViewer(canvas, opts);
  const session = new ViewerSession(createRegistry(allEngines), opts.preset);
  const applyTextures = async () => {
    const m = session.model;
    if (!m) return;
    await Promise.all(m.meshes.map(async (_, i) => { const r = await session.resolveTexture(i); if (r.image) viewer.setTexture(i, r.image); }));
  };
  session.on('model', ({ model }) => { viewer.setModel(model); void applyTextures(); });
  session.on('textures', () => void applyTextures());
  viewer.start();
  return { viewer, session, applyTextures };
}
