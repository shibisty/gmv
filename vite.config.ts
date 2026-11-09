// Общие настройки Vite для репозитория (vite-node в tools/, vitest): пакеты @gmvjs/* берутся из исходников (условие «gmv-source»).
import { defaultClientConditions, defaultServerConditions, defineConfig } from 'vite';

export const GMV_SOURCE = 'gmv-source';

export default defineConfig({
  resolve: { conditions: [GMV_SOURCE, ...defaultClientConditions] },
  ssr: { resolve: { conditions: [GMV_SOURCE, ...defaultServerConditions], externalConditions: [GMV_SOURCE] } },
});
