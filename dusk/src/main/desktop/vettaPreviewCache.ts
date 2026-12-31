import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import {
  lstat,
  mkdir,
  mkdtemp,
  open,
  readdir,
  realpath,
  rename,
  rm,
  utimes,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { isVettaEntryKey } from '@shared/vettaDesign';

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
const maxBytes = 100 * 1024 * 1024;
const sha = () => createHash('sha256');

async function bytesOf(name: string, limit: number) {
  if ((await realpath(name)) !== name) throw Error('设计稿文件链接不可用。');
  const file = await open(name, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const info = await file.stat();
    if (!info.isFile() || info.nlink !== 1 || info.size > limit)
      throw Error('设计稿文件不可用或过大。');
    const data = Buffer.alloc(info.size + 1);
    let offset = 0;
    while (offset < data.length) {
      const { bytesRead } = await file.read(data, offset, data.length - offset, offset);
      if (!bytesRead) break;
      offset += bytesRead;
    }
    if (offset !== info.size || (await file.stat()).mtimeMs !== info.mtimeMs)
      throw Error('读取时设计稿已变化。');
    return data.subarray(0, offset);
  } finally {
    await file.close();
  }
}

function validateCss(css: string) {
  const atRules = css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\\([a-f0-9]{1,6})\s?/gi, (_all, hex: string) =>
      String.fromCodePoint(Math.min(0x10ffff, Number.parseInt(hex, 16)))
    )
    .replace(/\\([^\n\r])/g, '$1');
  if (/@\s*(?:plugin|config)\b/i.test(atRules)) throw Error('设计稿不能加载自定义编译插件。');
}

/** 一次有界读取同时生成暂存稿和指纹。编译器不再回到原目录二次取材。 */
async function digestTree(
  root: string,
  options: { stage?: string; ignoreRoot?: string; site?: boolean } = {}
) {
  const { stage, ignoreRoot, site } = options;
  let remaining = site ? 2 * maxBytes : maxBytes;
  let files = 0,
    seen = 0,
    hasIndex = false,
    importsManifest = false;
  const hash = sha();
  let manifest: Buffer | undefined;
  async function visit(dir: string, prefix: string) {
    if ((await realpath(dir)) !== dir) throw Error('设计目录链接不可用。');
    if (stage) await mkdir(path.join(stage, prefix), { recursive: true, mode: 0o700 });
    const entries = await readdir(dir, { withFileTypes: true });
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const item of entries) {
      if (!site && (item.name.startsWith('.') || ignored.has(item.name.toLowerCase()))) continue;
      const key = prefix + item.name;
      const file = path.join(dir, item.name);
      if (file === ignoreRoot) continue;
      if (++seen > 16384 || !isVettaEntryKey(key) || item.isSymbolicLink())
        throw Error('设计条目不可用。');
      if (item.isDirectory()) {
        await visit(file, `${key}/`);
        continue;
      }
      if (!site && !sourceFile.test(key)) continue;
      if (!item.isFile() || ++files > (site ? 8192 : 4096)) throw Error('设计稿超过预览大小限制。');
      const bytes = await bytesOf(
        file,
        key === 'design.json' ? Math.min(512 * 1024, remaining) : remaining
      );
      remaining -= bytes.length;
      if (site && key === 'index.html') hasIndex = bytes.length > 0;
      if (!site && /\.css$/i.test(key)) validateCss(bytes.toString());
      if (stage) await writeFile(path.join(stage, key), bytes, { flag: 'wx', mode: 0o600 });
      if (!site && key === 'design.json') {
        manifest = bytes;
        continue;
      }
      if (!site && /\.[jt]sx?$/i.test(key) && bytes.includes('design.json')) importsManifest = true;
      hash.update(JSON.stringify([key, bytes.length])).update(bytes);
    }
  }
  await visit(root, '');
  if (site && !hasIndex) throw Error('预览站点不完整。');
  if (!site) {
    if (!manifest) throw Error('缺少设计清单。');
    // 画板元数据仍参与验收；显式导入清单的自定义画板需要原始字节。
    const data = JSON.parse(manifest.toString());
    delete data.canvas;
    delete data.updatedAt;
    hash.update(importsManifest ? manifest : JSON.stringify(data));
  }
  return hash.digest('hex');
}

export interface VettaPreviewBuildResult {
  site: string;
  work: string;
  key: string;
  cacheHit: boolean;
}
type Build = (work: string) => Promise<string>;

export class VettaPreviewCache {
  private readonly inFlight = new Map<string, Promise<VettaPreviewBuildResult>>();
  private readonly retained = new Map<string, number>();
  private cleaning = Promise.resolve();
  constructor(
    private readonly root: string,
    private readonly engineSignature: string,
    private readonly maxEntries = 4
  ) {}

  release(key: string) {
    const count = (this.retained.get(key) ?? 0) - 1;
    if (count > 0) this.retained.set(key, count);
    else this.retained.delete(key);
  }

  private async valid(dir: string, key: string, digest: string) {
    try {
      const marker = (await bytesOf(path.join(dir, 'cache-key'), 160)).toString();
      if (!marker.startsWith(`${key}:`)) return false;
      const [source, site] = await Promise.all([
        digestTree(path.join(dir, 'source')),
        digestTree(path.join(dir, 'site'), { site: true }),
      ]);
      return source === digest && marker === `${key}:${site}`;
    } catch {
      return false;
    }
  }

  private async prune(root: string, current: string) {
    const rows: { key: string; time: number }[] = [];
    for (const key of await readdir(root)) {
      if (key === current) continue;
      const dir = path.join(root, key);
      const info = await lstat(dir).catch(() => null);
      if (!info?.isDirectory()) continue;
      if (/^build-[A-Za-z0-9]{6}$/.test(key) && Date.now() - info.mtimeMs > 3600000)
        await rm(dir, { recursive: true, force: true });
      if (/^[a-f0-9]{64}$/.test(key)) rows.push({ key, time: info.mtimeMs });
    }
    rows.sort((a, b) => b.time - a.time);
    for (const { key } of rows.slice(Math.max(0, this.maxEntries - 1))) {
      if (!this.retained.has(key)) await rm(path.join(root, key), { recursive: true, force: true });
    }
  }

  async getOrBuild(source: string, build: Build): Promise<VettaPreviewBuildResult> {
    await mkdir(this.root, { recursive: true, mode: 0o700 });
    if (!(await lstat(this.root)).isDirectory()) throw Error('预览缓存目录无效。');
    const root = await realpath(this.root);
    const temp = await mkdtemp(path.join(root, 'build-'));
    try {
      const digest = await digestTree(source, {
        stage: path.join(temp, 'source'),
        ignoreRoot: root,
      });
      // v2 站点内嵌会吞掉缺图错误的旧 bridge。换键同时使该稿件的旧位图和封面失效。
      const key = sha().update(`v3:${this.engineSignature}:${digest}`).digest('hex');
      const work = path.join(root, key),
        site = path.join(work, 'site');
      const previous = this.retained.get(key) ?? 0;
      // 读缓存前先为每个调用方占一份引用。已开始的淘汰完成后再验证。
      this.retained.set(key, previous + 1);
      try {
        const running = this.inFlight.get(key);
        if (running) return { ...(await running), cacheHit: true };
        const task = (async () => {
          await this.cleaning;
          const cacheHit = await this.valid(work, key, digest);
          if (!cacheHit) {
            if (previous) throw Error('当前预览已损坏，请关闭后重试。');
            const built = await build(temp);
            if (built !== path.join(temp, 'site')) throw Error('预览位置错误。');
            const output = await digestTree(built, { site: true });
            await writeFile(path.join(temp, 'cache-key'), `${key}:${output}`, {
              mode: 0o600,
              flag: 'wx',
            });
            await rm(work, { recursive: true, force: true });
            await rename(temp, work);
          } else {
            const now = new Date();
            await utimes(work, now, now).catch(() => undefined);
          }
          this.cleaning = this.cleaning.then(() => this.prune(root, key)).catch(() => undefined);
          await this.cleaning;
          return { key, work, site, cacheHit };
        })();
        this.inFlight.set(key, task);
        try {
          return await task;
        } finally {
          this.inFlight.delete(key);
        }
      } catch (error) {
        this.release(key);
        throw error;
      }
    } finally {
      await rm(temp, { recursive: true, force: true }).catch(() => undefined);
    }
  }
}
