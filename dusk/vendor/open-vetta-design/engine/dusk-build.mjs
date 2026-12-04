// Dusk host: load only our fixed Vite config. Project source is rendered in the browser.
import { build } from 'vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import config from './vite.config.mjs';

const engine = path.dirname(fileURLToPath(import.meta.url));
const design = process.env.VETD_SRC;
const root = process.argv[2];
if (!design || !root) throw new Error('Missing isolated design build directory');
const upstream = config({ command: 'serve', mode: 'production' });
await build({
  ...upstream,
  root: engine,
  configFile: false,
  envFile: false,
  publicDir: false,
  // Never discover PostCSS or project configs by walking up from the engine directory.
  css: { ...upstream.css, postcss: { plugins: [] } },
  esbuild: { ...upstream.esbuild, tsconfigRaw: '{"compilerOptions":{"jsx":"react-jsx"}}' },
  cacheDir: path.join(root, 'cache'),
  define: { 'import.meta.env.DEV': 'false' },
  build: { ...upstream.build, outDir: path.join(root, 'site'), emptyOutDir: true },
});
