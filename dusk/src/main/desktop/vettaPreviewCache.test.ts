import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { VettaPreviewCache } from './vettaPreviewCache';

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

async function sourceRoot() {
  const root = await realpath(await mkdtemp(path.join(tmpdir(), 'vetta-cache-source-')));
  roots.push(root);
  await writeFile(path.join(root, 'design.json'), '{"type":"vetta-design"}');
  await writeFile(path.join(root, 'frame.tsx'), 'export default 1');
  return root;
}

describe('Vetta 预览构建缓存', () => {
  async function compile(work: string) {
    const site = path.join(work, 'site');
    await mkdir(path.join(site, 'assets'), { recursive: true });
    await writeFile(path.join(site, 'index.html'), '<script src="assets/frame.js"></script>');
    await writeFile(
      path.join(site, 'assets/frame.js'),
      await readFile(path.join(work, 'source/frame.tsx'))
    );
    return site;
  }

  it('不复用旧截图引擎的站点和位图键，同一稿件重新打开仍可命中', async () => {
    const src = await sourceRoot();
    const dir = path.join(src, 'cache');
    // v2 对 sourceRoot() 的实测构建键，同时是 IndexedDB 画板与封面的版本。
    const legacy = 'f5cfcec13deee7c95810401641f3917d65b3ba0e02fca3470affe5c32260b0ad';
    const cache = new VettaPreviewCache(dir, 'v1');
    const first = await cache.getOrBuild(src, compile);
    expect(first.key).not.toBe(legacy);
    cache.release(first.key);
    const reopened = await new VettaPreviewCache(dir, 'v1').getOrBuild(src, compile);
    expect(reopened).toMatchObject({ key: first.key, cacheHit: true });
  });

  it('重启和视口、时间、批注变化命中，画板定义、样式、资源变化重建', async () => {
    const src = await sourceRoot();
    const dir = path.join(src, 'cache');
    const build = async () => {
      const instance = new VettaPreviewCache(dir, 'v1');
      const r = await instance.getOrBuild(src, compile);
      instance.release(r.key);
      return r.cacheHit;
    };
    const manifest = (zoom: number, width = 100) =>
      JSON.stringify({ canvas: { zoom }, updatedAt: zoom, frames: [{ width }] });
    await writeFile(path.join(src, 'design.json'), manifest(1));
    expect(await build()).toBe(false);
    await writeFile(path.join(src, 'design.json'), manifest(0.8));
    await writeFile(path.join(src, '.notes.json'), '{}');
    expect(await build()).toBe(true);
    await writeFile(path.join(src, 'design.json'), manifest(0.8, 200));
    expect(await build()).toBe(false);
    for (const name of ['theme.css', 'pic.png', 'component.tsx']) {
      await writeFile(path.join(src, name), 'new');
      expect(await build()).toBe(false);
    }
  });

  it('编译只读指纹所用的暂存字节，磁盘并发保存不会把另一版写到原键', async () => {
    const src = await sourceRoot();
    const cache = new VettaPreviewCache(path.join(src, 'cache'), 'v1');
    const a = await cache.getOrBuild(src, async (work) => {
      await writeFile(path.join(src, 'frame.tsx'), 'new');
      return compile(work);
    });
    expect(await readFile(path.join(a.site, 'assets/frame.js'), 'utf8')).toBe('export default 1');
    const b = await cache.getOrBuild(src, compile);
    expect(b.key).not.toBe(a.key);
    expect(await readFile(path.join(b.site, 'assets/frame.js'), 'utf8')).toBe('new');
  });

  it('丢失 JS、损坏站点或验收源码均不允许假命中', async () => {
    const src = await sourceRoot();
    const cache = new VettaPreviewCache(path.join(src, 'cache'), 'v1');
    const first = await cache.getOrBuild(src, compile);
    cache.release(first.key);
    for (const file of ['site/assets/frame.js', 'site/index.html', 'source/frame.tsx']) {
      if (file.endsWith('.js')) await rm(path.join(first.work, file));
      else await writeFile(path.join(first.work, file), 'bad');
      const fixed = await cache.getOrBuild(src, compile);
      expect(fixed.cacheHit).toBe(false);
      expect(await readFile(path.join(fixed.site, 'assets/frame.js'), 'utf8')).toBe(
        'export default 1'
      );
      cache.release(fixed.key);
    }
  });

  it('一份引用关闭后仍保护共享站点，最后释放才允许淘汰，忽略非托管目录', async () => {
    const src = await sourceRoot();
    const dir = path.join(src, 'cache');
    const cache = new VettaPreviewCache(dir, 'v1', 1);
    await mkdir(path.join(dir, 'unrelated'), { recursive: true });
    await writeFile(path.join(dir, 'unrelated/keep'), 'user');
    const [a, b] = await Promise.all([
      cache.getOrBuild(src, compile),
      cache.getOrBuild(src, compile),
    ]);
    cache.release(a.key);
    await writeFile(path.join(src, 'frame.tsx'), 'changed');
    const c = await cache.getOrBuild(src, compile);
    expect(await readFile(path.join(b.site, 'assets/frame.js'), 'utf8')).toBe('export default 1');
    cache.release(b.key);
    cache.release(c.key);
    await cache.getOrBuild(src, compile);
    await expect(readFile(path.join(b.site, 'assets/frame.js'))).rejects.toMatchObject({
      code: 'ENOENT',
    });
    expect(await readFile(path.join(dir, 'unrelated/keep'), 'utf8')).toBe('user');
  });

  it('相同内容命中缓存，源文件变更或引擎签名变更才重建', async () => {
    const source = await sourceRoot();
    const cache = new VettaPreviewCache(path.join(source, 'cache'), 'engine-a');
    let builds = 0;
    const build = async (work: string) => {
      builds += 1;
      const site = path.join(work, 'site');
      await mkdir(site, { recursive: true });
      await writeFile(path.join(site, 'index.html'), `build-${builds}`);
      return site;
    };

    const first = await cache.getOrBuild(source, build);
    expect(first.cacheHit).toBe(false);
    expect(await readFile(path.join(first.site, 'index.html'), 'utf8')).toBe('build-1');
    const second = await cache.getOrBuild(source, build);
    expect(second.cacheHit).toBe(true);
    expect(builds).toBe(1);

    await writeFile(path.join(source, 'frame.tsx'), 'export default 2');
    const third = await cache.getOrBuild(source, build);
    expect(third.cacheHit).toBe(false);
    expect(builds).toBe(2);

    const otherEngine = new VettaPreviewCache(path.join(source, 'cache'), 'engine-b');
    expect((await otherEngine.getOrBuild(source, build)).cacheHit).toBe(false);
    expect(builds).toBe(3);
  });

  it('并发打开同一份设计只允许一个构建者，坏的半成品不会命中', async () => {
    const source = await sourceRoot();
    const cache = new VettaPreviewCache(path.join(source, 'cache'), 'engine-a');
    let builds = 0;
    const build = async (work: string) => {
      builds += 1;
      await new Promise((resolve) => setTimeout(resolve, 10));
      const site = path.join(work, 'site');
      await mkdir(site, { recursive: true });
      await writeFile(path.join(site, 'index.html'), 'ready');
      return site;
    };
    const results = await Promise.all([
      cache.getOrBuild(source, build),
      cache.getOrBuild(source, build),
      cache.getOrBuild(source, build),
    ]);
    expect(builds).toBe(1);
    expect(new Set(results.map((result) => result.site)).size).toBe(1);
    expect(results.filter((result) => result.cacheHit)).toHaveLength(2);
  });
});
