import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { VettaDesignSources } from './vettaDesignSources';

const manifest = {
  version: 1,
  type: 'vetta-design',
  canvas: { x: 0, y: 0, zoom: 1 },
  frames: [],
};
const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function bundle(root: string, name: string, valid = true) {
  const directory = path.join(root, `${name}.vetd`);
  mkdirSync(directory, { recursive: true });
  writeFileSync(
    path.join(directory, 'design.json'),
    JSON.stringify(valid ? manifest : { nope: true })
  );
  return directory;
}

describe('外部 Vetta 设计稿登记', () => {
  it('只登记真实设计包，重启后按不透明 id 恢复，缺失目录会被清掉', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'vetta-sources-'));
    roots.push(root);
    const file = path.join(root, 'vetta-design-sources.json');
    const outside = bundle(root, '外部原稿');
    const invalid = bundle(root, '坏稿', false);
    const store = new VettaDesignSources(file, path.join(root, 'project'));

    const [entry] = await store.register([outside, invalid]);
    expect(entry).toMatchObject({ name: '外部原稿', source: 'external' });
    expect(entry.id).toMatch(/^[a-f0-9]{64}$/);
    expect(entry.relativePath).toBe('外部目录 / 外部原稿.vetd');
    expect(await store.resolve(entry.id)).toBe(realpathSync(outside));

    const reopened = new VettaDesignSources(file, path.join(root, 'project'));
    await reopened.load();
    expect(await reopened.entries()).toEqual([entry]);
    rmSync(outside, { recursive: true, force: true });
    expect(await reopened.entries()).toEqual([]);
    expect(await reopened.resolve(entry.id)).toBeUndefined();
  });

  it('拒绝符号链接和重复路径，不把外部路径当成 renderer 的打开参数', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'vetta-sources-'));
    roots.push(root);
    const outside = bundle(root, '唯一稿');
    const alias = path.join(root, 'alias.vetd');
    symlinkSync(outside, alias);
    const store = new VettaDesignSources(
      path.join(root, 'sources.json'),
      path.join(root, 'project')
    );
    const entries = await store.register([outside, outside, alias]);
    expect(entries).toHaveLength(1);
    expect(await store.resolve('/tmp/arbitrary-design.vetd')).toBeUndefined();
  });

  it('选择外部父目录时登记其中的多个 .vetd，而不是把父目录本身当作设计稿', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'vetta-sources-'));
    roots.push(root);
    const parent = path.join(root, 'design-library');
    mkdirSync(parent, { recursive: true });
    bundle(parent, '第一稿');
    bundle(parent, '第二稿');
    const store = new VettaDesignSources(
      path.join(root, 'sources.json'),
      path.join(root, 'project')
    );
    expect((await store.register([parent])).map((item) => item.name).sort()).toEqual([
      '第一稿',
      '第二稿',
    ]);
    bundle(parent, '新稿');
    expect((await store.entries()).map((x) => x.name)).toContain('新稿');
  });

  it('并发登记不丢失；项目内不重复，同名外部来源可区分，解除登记不删文件', async () => {
    const root = realpathSync(mkdtempSync(path.join(tmpdir(), 'vetta-sources-')));
    roots.push(root);
    const local = path.join(root, 'work');
    const inside = bundle(local, '同名');
    const a = bundle(path.join(root, 'a'), '同名');
    const b = bundle(path.join(root, 'b'), '同名');
    const file = path.join(root, 'state.json');
    const store = new VettaDesignSources(file, local);
    expect(await store.register([inside])).toEqual([]);
    await Promise.all([store.register([a]), store.register([b])]);
    const restarted = new VettaDesignSources(file, local);
    const entries = await restarted.entries();
    expect(entries).toHaveLength(2);
    expect(new Set(entries.map((x) => x.relativePath)).size).toBe(2);
    const first = entries[0];
    const selected = await restarted.resolve(first.id);
    expect(await restarted.forget(first.sourceId!)).toBe(true);
    expect(await restarted.resolve(first.id)).toBeUndefined();
    expect(await new VettaDesignSources(file, local).entries()).toHaveLength(1);
    expect(realpathSync(selected!)).toBe(selected);
  });
});
