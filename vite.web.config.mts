// Runs the renderer in a normal browser (no Electron) for quick UI checks and
// automated screenshots. File opening falls back to a browser file picker.
import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  root: resolve(import.meta.dirname, 'src/renderer'),
  plugins: [react()],
  base: './',
  build: { outDir: resolve(import.meta.dirname, 'dist-web'), emptyOutDir: true },
  server: { port: 5199, strictPort: true, fs: { allow: [resolve(import.meta.dirname)] } },
});
