import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const vendor = fileURLToPath(new URL('../vendor/open-vetta-design/', import.meta.url));
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
for (const dir of [vendor, path.join(vendor, 'engine')]) {
  const result = spawnSync(npm, ['ci', '--ignore-scripts', '--no-audit', '--no-fund'], {
    cwd: dir,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (result.status !== 0)
    throw new Error(`无法准备内置设计引擎：${result.error ?? result.status}`);
}
const require = createRequire(import.meta.url);
const esbuild = createRequire(require.resolve('vite'))('esbuild');
const dist = path.join(vendor, 'history-runner', 'dist');
mkdirSync(dist, { recursive: true });
await esbuild.build({
  entryPoints: [path.join(vendor, 'history-runner', 'src', 'runner-entry.ts')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  banner: {
    js: "import {createRequire as _createRequire} from 'node:module'; const require = _createRequire(import.meta.url);",
  },
  outfile: path.join(dist, 'runner.mjs'),
});
