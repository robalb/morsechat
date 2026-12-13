import { readdirSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

const __dirname = fileURLToPath(new URL('.', import.meta.url));

const root = resolve(__dirname, 'src/pages');
const outDir = resolve(__dirname, 'dist');
const publicDir = resolve(__dirname, 'public');

function serviceWorker() {
  return {
    name: 'service-worker',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      const publicFiles = readdirSync(publicDir, { recursive: true }).filter((name) =>
        statSync(resolve(publicDir, name)).isFile()
      );
      const files = [...Object.keys(bundle), ...publicFiles].map((name) =>
        name === 'index.html' ? '/' : `/${name}`
      );
      const source = readFileSync(resolve(__dirname, 'src/sw.js'), 'utf8')
        .replace('__VERSION__', JSON.stringify(process.env.VITE_BUILD_ID ?? String(Date.now())))
        .replace('__FILES__', JSON.stringify(files));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

export default defineConfig({
  root,
  publicDir,
  // the config file has to be named explicitly: vite's root is src/pages, and
  // that is where the plugin would look for it otherwise
  plugins: [svelte({ configFile: resolve(__dirname, 'svelte.config.js') }), serviceWorker()],
  resolve: {
    alias: {
      $lib: resolve(__dirname, 'src/lib'),
      $theme: resolve(__dirname, 'src/theme'),
      $assets: resolve(__dirname, 'src/assets'),
    },
  },
  css: {
    preprocessorOptions: {
      scss: {
        // SMUI ships its sass under node_modules; this is what lets
        // `@use '@material/...'` resolve from src/theme/_smui-theme.scss
        includePaths: [resolve(__dirname, 'node_modules')],
      },
    },
  },
  build: {
    outDir,
    assetsDir: 'static',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: resolve(root, 'index.html'),
      },
    },
  },
  server: {
    port: 5173,
    strictPort: true,
  },
  preview: {
    port: 4173,
    strictPort: true,
    proxy: {
      '/api': 'http://localhost:8080',
      '/ws': { target: 'ws://localhost:8080', ws: true },
    },
  },
});
