// Bundles scripts/verify.ts for Node, with the same handling of rule files and React as the site.
import { mergeConfig } from 'vite';
import base from './vite.config.ts';

export default mergeConfig(base, {
  publicDir: false,
  logLevel: 'warn',
  build: {
    ssr: true,
    outDir: '.verify',
    emptyOutDir: true,
    rollupOptions: { input: { verify: 'scripts/verify.ts', 'verify-worker': 'scripts/verify-worker.ts' } },
  },
});
