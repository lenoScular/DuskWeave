import { chmod, copyFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findArchMismatches } from '../src/tooling/packagedArch.mjs';
import stripPackagedNatives from '../src/tooling/stripPackagedNatives.mjs';
import { copyRtkDistribution } from './rtk.mjs';

const ARCH_NAME = ['ia32', 'x64', 'armv7l', 'arm64', 'universal'];
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function archName(arch) {
  if (typeof arch === 'string') return arch;
  return ARCH_NAME[arch] ?? String(arch);
}

function packagedResourcesDir(context) {
  if (context.electronPlatformName === 'darwin') {
    return path.join(
      context.appOutDir,
      `${context.packager.appInfo.productFilename}.app`,
      'Contents',
      'Resources'
    );
  }
  return path.join(context.appOutDir, 'resources');
}

export default async function afterPack(context) {
  await stripPackagedNatives(context);
  const resources = packagedResourcesDir(context);
  if (['darwin', 'win32'].includes(context.electronPlatformName)) {
    const engine = path.join(resources, 'open-vetta-design');
    for (const file of [
      ...(context.electronPlatformName === 'win32'
        ? [
            'engine/portable.mjs',
            'engine/node_modules/esbuild-wasm/lib/browser.js',
            'engine/node_modules/esbuild-wasm/esbuild.wasm',
          ]
        : []),
      'engine/dusk-build.mjs',
      'engine/node_modules/vite/package.json',
      'history-runner/dist/runner.mjs',
    ]) {
      const exists = await stat(path.join(engine, file)).then(
        (info) => info.isFile(),
        () => false
      );
      if (!exists) throw new Error('安装包缺少内置 Vetta 引擎，请先运行 pnpm vetta:prepare。');
    }
  }
  const privateDefaults = process.env.DUSK_BUNDLE_MODEL_DEFAULTS;
  if (privateDefaults) {
    const info = await stat(privateDefaults);
    if (!info.isFile() || info.size > 64 * 1024)
      throw new Error('Invalid private model defaults file');
    const dest = path.join(resources, 'dusk-default-models.json');
    await copyFile(privateDefaults, dest);
    if (process.platform !== 'win32') await chmod(dest, 0o600);
  }
  await copyRtkDistribution(
    root,
    path.join(resources, 'rtk'),
    context.electronPlatformName,
    archName(context.arch)
  );
  // mac 会在 Apple 芯片上交叉打 x64：签名前拦住混进包里的别架构二进制
  if (context.electronPlatformName === 'darwin') {
    const arch = archName(context.arch);
    const mismatches = findArchMismatches(context.appOutDir, arch);
    if (mismatches.length) {
      const list = mismatches.map(({ file, archs }) => `  ${file} (${archs.join(', ')})`);
      throw new Error(`packaged app has binaries without ${arch}:\n${list.join('\n')}`);
    }
  }
}
