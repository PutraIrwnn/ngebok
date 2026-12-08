import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const pkgJson = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, 'package.json'), 'utf8')
) as { version?: string };
const appVersion = pkgJson.version ?? '1.0.0';
const appBuildId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
const appBuiltAt = new Date().toISOString();

function ngebokVersionManifestPlugin(): Plugin {
  const payload = JSON.stringify(
    {
      version: appVersion,
      buildId: appBuildId,
      builtAt: appBuiltAt,
    },
    null,
    2
  );

  return {
    name: 'ngebok-version-manifest',
    configureServer(server) {
      server.middlewares.use('/version.json', (_req, res) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.end(payload);
      });
    },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: payload,
      });
    },
  };
}

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
    __APP_BUILD_ID__: JSON.stringify(appBuildId),
  },
  plugins: [react(), tailwindcss(), ngebokVersionManifestPlugin()],
  server: {
    proxy: {
      '/ws': {
        target: 'ws://127.0.0.1:3001',
        ws: true,
      },
      '/health': {
        target: 'http://127.0.0.1:3001',
      },
    },
  },
});
