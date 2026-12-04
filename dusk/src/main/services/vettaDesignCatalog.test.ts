import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { scanVettaDesigns } from './vettaDesignCatalog';

let root: string;
const manifest = { version: 1, type: 'vetta-design', canvas: { x: 0, y: 0, zoom: 1 }, frames: [] };

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'vetta-design-catalog-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function bundle(relative: string, content: unknown = manifest) {
  const directory = path.join(root, relative);
  mkdirSync(directory, { recursive: true });
  writeFileSync(path.join(directory, 'design.json'), JSON.stringify(content));
  return directory;
}

describe('项目中的 Vetta 设计稿', () => {
  it('识别工作态目录，不把导出包、普通文件或无关 JSON 当成画布', async () => {
    bundle('dusk/design/原稿.vetd');
    bundle('浅色版.vetd');
    bundle('坏设计.vetd', { versions: [] });
    writeFileSync(path.join(root, '分享.vetdz'), 'PK');
    writeFileSync(path.join(root, '旧格式.vetd'), JSON.stringify(manifest));
    const entries = await scanVettaDesigns(root);
    expect(entries.map(({ relativePath }) => relativePath).sort()).toEqual(
      ['dusk/design/原稿.vetd', '浅色版.vetd'].sort()
    );
    expect(new Set(entries.map(({ id }) => id)).size).toBe(2);
  });

  it('不跟随符号链接、不扫描隐藏目录或设计包内部', async () => {
    const original = bundle('正确.vetd');
    bundle('正确.vetd/assets/不是独立稿.vetd');
    bundle('.git/不要读取.vetd');
    bundle('node_modules/也不要读取.vetd');
    symlinkSync(original, path.join(root, '别名.vetd'));
    mkdirSync(path.join(root, '伪造.vetd'));
    symlinkSync(path.join(original, 'design.json'), path.join(root, '伪造.vetd', 'design.json'));
    expect((await scanVettaDesigns(root)).map(({ relativePath }) => relativePath)).toEqual([
      '正确.vetd',
    ]);
  });
});
