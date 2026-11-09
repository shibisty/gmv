// BeamNG.drive: a vehicle is assembled from .pc (configuration) + .jbeam (parts and slots) + .dae (flexbody meshes) + *.materials.json.
import { defineEngine, type EnginePlugin } from '@gmvjs/core/plugin';
import { EN } from './i18n';

export const torque3dEngine: EnginePlugin = defineEngine({
  id: 'torque3d',
  title: 'Torque3D (BeamNG)',
  i18n: { en: EN },
  formats: [
    {
      id: 'torque3d-pc', title: 'BeamNG: конфигурация машины (.pc)', engine: 'torque3d', extensions: ['pc'], status: 'beta',
      sniff: (head) => {
        const t = new TextDecoder().decode(head);
        return /^\s*\{/.test(t) && /"(parts|mainPartName|format|model)"\s*:/.test(t) ? 1 : 0;
      },
      load: async (main, ctx) => (await import('./vehicle')).loadVehicle(main, ctx),
    },
  ],
  materials: [
    {
      id: 'torque3d-materials',
      async resolve(mesh, lib) {
        if (!mesh.material) return null;
        const { collectMaterials } = await import('./vehicle');
        const mats = await lib.memo('torque3d-materials', () => collectMaterials(lib.archives));
        const t = mats.get(mesh.material.toLowerCase());
        return t?.color ? lib.find(t.color) : null;
      },
    },
  ],
  games: [
    {
      id: 'beamng', group: 'Игры', title: 'BeamNG.drive', engine: 'torque3d', formats: ['torque3d-pc'], status: 'beta', ui: { zUp: true, archives: true, archiveExts: ['zip'], archiveLabel: 'Открыть мод (.zip)…' }, markers: ['beamng.drive.exe'],
      hint: 'Откройте мод (.zip) или папку vehicles/<машина> через «Папку игры» и выберите конфигурацию .pc. Детали, которых нет в моде (общие из игры), подтянутся, если открыт и content/vehicles игры.',
    },
  ],
});
