// Сборка «всё в одном» для <script>: dist/gmv.iife.js с глобальным объектом GMV (всё из исходников пакетов).
import { resolve } from 'node:path';
import { defaultClientConditions, defineConfig } from 'vite';

export default defineConfig({
  resolve: { conditions: ['@gmv/source', ...defaultClientConditions] },
  build: {
    outDir: 'dist',
    emptyOutDir: false,
    target: 'es2022',
    sourcemap: true,
    lib: {
      entry: resolve(__dirname, 'src/standalone.ts'),
      name: 'GMV',
      formats: ['iife'],
      fileName: () => 'gmv.iife.js',
    },
  },
});
