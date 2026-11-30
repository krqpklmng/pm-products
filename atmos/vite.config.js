import { defineConfig } from 'vite';
import { resolve, basename } from 'node:path';
import { readdirSync } from 'node:fs';

const pagesDir = resolve(__dirname, 'src/pages');
// every src/pages/*.html is a page; its script is src/pages/<name>/main.js
const input = Object.fromEntries(
  readdirSync(pagesDir).filter(f => f.endsWith('.html')).map(f => [basename(f, '.html'), resolve(pagesDir, f)])
);

export default defineConfig({
  root: pagesDir,
  envDir: __dirname,          // .env lives in the project root
  publicDir: resolve(__dirname, 'public'),
  build: {
    outDir: resolve(__dirname, 'dist'),
    emptyOutDir: true,
    target: 'es2020',
    rollupOptions: { input },
  },
  server: { port: 5173 },
});
