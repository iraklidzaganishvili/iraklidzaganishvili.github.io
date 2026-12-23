import { readFileSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const root = dirname(fileURLToPath(import.meta.url));

/** `<!-- include src/sections/x.html -->` in index.html is replaced by that file, so each part of the page has its own. */
function includes(): Plugin {
  const expand = (html: string): string =>
    html.replace(/^([ \t]*)<!-- include (\S+) -->/gm, (_, indent: string, file: string) =>
      expand(readFileSync(resolve(root, file), 'utf8').trimEnd()).replace(/^(?=.)/gm, indent));
  return {
    name: 'html-includes',
    // before Vite looks at the page, so images and links inside a section are hashed like any other
    transformIndexHtml: { order: 'pre', handler: expand },
    configureServer(server) {
      const sections = resolve(root, 'src/sections') + sep;
      server.watcher.on('change', file => { if (file.startsWith(sections)) server.ws.send({ type: 'full-reload' }); });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [includes()],
  // WinStride's engine.ts imports React hooks for its own dashboard. Nothing here calls them.
  resolve: { alias: { react: resolve(root, 'src/engine/react-stub.ts') } },
  worker: { format: 'es' },
  build: { target: 'es2022', assetsInlineLimit: 0, modulePreload: { polyfill: false } },
});
