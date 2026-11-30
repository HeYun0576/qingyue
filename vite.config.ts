import { defineConfig } from 'vite';
import path from 'node:path';

const tauriLite=process.env.QINGYUE_RUNTIME==='tauri';
const lite = tauriLite || process.env.QINGYUE_EDITION === 'lite';

export default defineConfig({
  base: './',
  define: { __LITE__: JSON.stringify(lite), __TAURI_LITE__: JSON.stringify(tauriLite) },
  resolve: { alias: lite ? [{ find: /^monaco-editor$/, replacement: path.resolve(__dirname, 'src/lite-editor.ts') }] : [] },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
  },
  build: {
    target: 'es2022',
    outDir: tauriLite ? 'dist-tauri' : lite ? 'dist-lite' : 'dist',
    emptyOutDir: true,
  },
});
