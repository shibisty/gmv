// Shared Vite settings for the repository (vite-node in tools/, vitest): @gmvjs/* packages are taken from sources (the "gmv-source" condition).
import { defaultClientConditions, defaultServerConditions, defineConfig } from 'vite';

export const GMV_SOURCE = 'gmv-source';

export default defineConfig({
  resolve: { conditions: [GMV_SOURCE, ...defaultClientConditions] },
  ssr: { resolve: { conditions: [GMV_SOURCE, ...defaultServerConditions], externalConditions: [GMV_SOURCE] } },
});
