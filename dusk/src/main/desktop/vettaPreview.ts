import { execFile } from 'node:child_process';
import { constants } from 'node:fs';
import {
  copyFile,
  lstat,
  mkdir,
  open,
  readdir,
  readFile,
  realpath,
  symlink,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { isVettaEntryKey, VETTA_DESIGN_SCHEME } from '@shared/vettaDesign';
import { app } from 'electron';

const execute = promisify(execFile);
export const previewSites = new Map<string, string>();
const sourceFile =
  /\.(?:tsx?|jsx?|css|json|woff2?|ttf|otf|png|avif|gif|webp|jpe?g|svg|ico|mp4|webm|mp3|wav)$/i;
const ignored = new Set([
  'node_modules',
  'dist',
  'out',
  'build',
  'package.json',
  'package-lock.json',
  'tsconfig.json',
  'jsconfig.json',
]);
const buildLimit = 100 * 1024 * 1024;

export function vendorRoot() {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'open-vetta-design')
    : path.join(app.getAppPath(), 'vendor', 'open-vetta-design');
}

export async function buildVettaPreview(source: string, work: string): Promise<string> {
  const staged = path.join(work, 'source');
  const runtime = path.join(await realpath(vendorRoot()), 'engine');
  let size = 0;
  let files = 0;
  async function stage(from: string, to: string) {
    if ((await realpath(from)) !== from) throw new Error('设计稿包含不受支持的目录链接。');
    await mkdir(to, { recursive: true });
    for (const item of await readdir(from, { withFileTypes: true })) {
      if (item.name.startsWith('.') || ignored.has(item.name.toLowerCase())) continue;
      if (!isVettaEntryKey(item.name)) throw new Error('设计条目名称不可用。');
      const file = path.join(from, item.name);
      const destination = path.join(to, item.name);
      if (item.isDirectory()) await stage(file, destination);
      else if (item.isFile() && sourceFile.test(item.name)) {
        const info = await lstat(file);
        if (!info.isFile() || (await realpath(file)) !== file)
          throw new Error('设计包含有不受支持的文件链接。');
        size += info.size;
        if (++files > 4096 || size > buildLimit) throw new Error('设计稿超过预览大小限制。');
        if (path.extname(file).toLowerCase() === '.css') {
          const css = await readFile(file, 'utf8');
          // Plugins/config are Node programs, unlike themes and @fontsource styles.
          const atRules = css
            .replace(/\/\*[\s\S]*?\*\//g, '')
            .replace(/\\([a-f0-9]{1,6})\s?/gi, (_all, hex: string) =>
              String.fromCodePoint(Math.min(0x10ffff, Number.parseInt(hex, 16)))
            )
            .replace(/\\([^\n\r])/g, '$1');
          if (/@\s*(?:plugin|config)\b/i.test(atRules))
            throw new Error('设计稿不能加载自定义编译插件。');
        }
        await copyFile(file, destination, constants.COPYFILE_EXCL);
      }
    }
  }
  if (process.platform !== 'darwin' && process.platform !== 'win32')
    throw new Error('此平台暂无可用的设计预览隔离器。');
  await stage(source, staged);
  if (process.platform === 'win32') {
    // 不执行稿件代码，不加载 Vite 配置或平台原生插件。WASM 仅收到虚拟文件表。
    const site = path.join(work, 'site');
    await mkdir(site);
    await execute(
      process.execPath,
      [
        '--permission',
        `--allow-fs-read=${runtime}`,
        `--allow-fs-read=${staged}`,
        `--allow-fs-write=${site}`,
        path.join(runtime, 'portable.mjs'),
        work,
      ],
      {
        cwd: work,
        env: { ELECTRON_RUN_AS_NODE: '1', SYSTEMROOT: process.env.SYSTEMROOT },
        timeout: 60000,
        maxBuffer: 1024 * 1024,
        windowsHide: true,
      }
    );
    return site;
  }
  await copyFile(path.join(runtime, 'tsconfig.json'), path.join(staged, 'tsconfig.json'));
  await symlink(path.join(runtime, 'node_modules'), path.join(staged, 'node_modules'), 'dir');
  const env = {
    PATH: '/usr/bin:/bin',
    HOME: work,
    TMPDIR: work,
    ELECTRON_RUN_AS_NODE: '1',
    VETD_SRC: staged,
  };
  // The upstream config is fixed; no project configs or package lifecycle code run.
  // Sandbox write/network access independently of Vite's/browser's permissions.
  const profile = `(version 1) (allow default)
    (deny network*)
    (deny file-read-data (subpath (param "USER_HOME")))
    (allow file-read-data (subpath (param "RUNTIME")) (subpath (param "WORK")) (subpath (param "EXEC")))
    (deny file-read-data (subpath (param "APP_ARCHIVE")) (literal (param "MODEL_DEFAULTS")))
    (deny file-write*) (allow file-write* (subpath (param "WORK")))`;
  const exec = await realpath(process.execPath);
  const appRoot = exec.includes('.app/Contents/')
    ? `${exec.split('.app/Contents/')[0]}.app`
    : path.dirname(exec);
  const runner = path.join(runtime, 'dusk-build.mjs');
  await execute(
    '/usr/bin/sandbox-exec',
    [
      '-D',
      `USER_HOME=${os.homedir()}`,
      '-D',
      `RUNTIME=${runtime}`,
      '-D',
      `WORK=${work}`,
      '-D',
      `EXEC=${appRoot}`,
      '-D',
      `APP_ARCHIVE=${path.join(process.resourcesPath, 'app.asar')}`,
      '-D',
      `MODEL_DEFAULTS=${path.join(process.resourcesPath, 'dusk-default-models.json')}`,
      '-p',
      profile,
      exec,
      runner,
      work,
    ],
    { cwd: work, env, timeout: 60_000, maxBuffer: 1024 * 1024 }
  );
  return path.join(work, 'site');
}

const types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.avif': 'image/avif',
  '.gif': 'image/gif',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
};
const csp =
  "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self' data:; connect-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'";

export function isVettaPreviewUrl(input: string): boolean {
  try {
    const url = new URL(input);
    return (
      url.protocol === `${VETTA_DESIGN_SCHEME}:` &&
      !url.username &&
      !url.password &&
      !url.port &&
      previewSites.has(url.hostname)
    );
  } catch {
    return false;
  }
}

export async function serveVettaPreview(request: Request): Promise<Response> {
  if (request.method !== 'GET' || !isVettaPreviewUrl(request.url))
    return new Response(null, { status: 404 });
  try {
    const url = new URL(request.url);
    const root = previewSites.get(url.hostname)!;
    const key = decodeURIComponent(url.pathname.slice(1));
    if (!isVettaEntryKey(key)) return new Response(null, { status: 404 });
    const file = key.startsWith('assets/') ? key : 'index.html';
    const filename = path.join(root, file);
    if ((await realpath(filename)) !== filename) return new Response(null, { status: 404 });
    const contentType = types[path.extname(file)] ?? 'application/octet-stream';
    const handle = await open(
      filename,
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
    );
    try {
      const info = await handle.stat();
      if (!info.isFile() || info.size > buildLimit) return new Response(null, { status: 404 });
      return new Response(new Uint8Array(await handle.readFile()), {
        headers: {
          'Content-Type': contentType,
          'Content-Security-Policy': csp,
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'no-store',
        },
      });
    } finally {
      await handle.close();
    }
  } catch {
    return new Response(null, { status: 404 });
  }
}
