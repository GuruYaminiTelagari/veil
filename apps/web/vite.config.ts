import { defineConfig } from 'vite';
import path from 'path';

export default defineConfig({
  root: '.',
  resolve: {
    alias: {
      '@veil/engine': path.resolve(__dirname, '../../packages/engine/src'),
      '../../packages/engine/src': path.resolve(__dirname, '../../packages/engine/src'),
      '../../../packages/engine/src': path.resolve(__dirname, '../../packages/engine/src')
    }
  },
  server: {
    port: 5173,
    host: true,
    fs: {
      allow: [path.resolve(__dirname, '../../')]
    }
  },
  build: {
    target: 'es2022',
    outDir: 'dist',
    sourcemap: true
  }
});
