import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { existsSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { kitAliases } from './kits.config.js';

function privateDemoDataGuard() {
  const includeDemoData = process.env.VITE_INCLUDE_DEMO_DATA === 'true';
  const includeLegacyClassic = process.env.VITE_INCLUDE_LEGACY_CLASSIC === 'true';
  return {
    name: 'private-demo-data-guard',
    closeBundle() {
      const privateDemoPaths = includeDemoData ? [] : [
        'dist/family-data.json',
        'dist/headshots',
      ];
      const legacyPaths = includeLegacyClassic ? [] : [
        'dist/classic.html',
        'dist/static',
      ];
      for (const path of [...privateDemoPaths, ...legacyPaths]) {
        const target = resolve(path);
        if (existsSync(target)) rmSync(target, { recursive: true, force: true });
      }
    },
  };
}

// What the service worker stores so that every page opens without a network,
// including pages this person has not visited yet.
function offlineFileList() {
  return {
    name: 'offline-file-list',
    generateBundle(_options, bundle) {
      const files = Object.keys(bundle).filter((name) => /\.(js|css|woff2|geojson)$/.test(name));
      this.emitFile({
        type: 'asset',
        fileName: 'offline.json',
        source: JSON.stringify([...files, 'sql-wasm.js', 'sql-wasm.wasm'].sort()),
      });
    },
  };
}

// Vite's dev server reserves `?url` as an internal import query, so a bare
// `GET /?url=…` deep link (the remote-dataset import flow in main.jsx) is
// rejected with "403 Restricted". Rewriting to /index.html serves the SPA
// shell while window.location keeps the original query for the loader.
function urlQueryDeepLinkDevFix() {
  return {
    name: 'url-query-deep-link-dev-fix',
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        if (req.url?.startsWith('/?') && new URLSearchParams(req.url.slice(2)).has('url')) {
          req.url = '/index.html' + req.url.slice(1);
        }
        next();
      });
    },
  };
}

export default defineConfig({
  resolve: { alias: kitAliases },
  test: {
    include: ['src/**/*.test.{js,jsx}'],
    setupFiles: ['./src/test/setup.js'],
  },
  plugins: [react(), tailwindcss(), privateDemoDataGuard(), offlineFileList(), urlQueryDeepLinkDevFix()],
  server: {
    port: Number(process.env.PORT) || 3000,
    open: true,
  },
  build: {
    outDir: 'dist',
    // MapLibre/Three and the immersive HeritageTree route are intentionally
    // lazy-loaded heavy chunks. Keep Vite's size warning aligned with that
    // explicit budget so real regressions still show up above this line.
    chunkSizeWarningLimit: 1200,
    rolldownOptions: {
      input: {
        main: 'index.html',
      },
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/maplibre-gl')) return 'vendor-maplibre';
          if (id.includes('node_modules/three')) return 'vendor-three';
          if (id.includes('node_modules/jszip')) return 'vendor-jszip';
          if (id.includes('node_modules/sql.js')) return 'vendor-sql';
          if (id.includes('node_modules/react') || id.includes('node_modules/react-dom') || id.includes('node_modules/react-router')) return 'vendor-react';
        },
      },
    },
  },
  optimizeDeps: {
    exclude: ['better-sqlite3', 'sql.js'],
  },
});
