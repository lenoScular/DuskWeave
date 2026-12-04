import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parseDuskBoard } from '@shared/duskCanvas';
import { describe, expect, it } from 'vitest';
import { DuskCanvasStore } from './duskCanvas';

const board = {
  title: '项目启动',
  description: '选择工作方式',
  layout: 'split',
  sections: [
    { heading: '打开目录', body: '选择本机文件夹。', action: { label: '继续', result: '已选择' } },
  ],
} as const;
const a = '80000000-0000-4000-8000-000000000001';
const b = '80000000-0000-4000-8000-000000000002';

function withStore(run: (store: DuskCanvasStore, root: string) => void) {
  const root = mkdtempSync(path.join(tmpdir(), 'dusk-canvas-'));
  try {
    run(new DuskCanvasStore(root), root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

describe('会话画布', () => {
  it('只接受可渲染的结构化数据，不接收脚本、任意链接、超大内容或失效布局', () => {
    expect(parseDuskBoard(JSON.stringify(board))).toEqual(board);
    expect(parseDuskBoard(JSON.stringify({ ...board, html: '<script>bad</script>' }))).toBeNull();
    expect(
      parseDuskBoard(
        JSON.stringify({
          ...board,
          sections: [
            {
              ...board.sections[0],
              action: { ...board.sections[0].action, href: 'file:///private' },
            },
          ],
        })
      )
    ).toBeNull();
    expect(parseDuskBoard(JSON.stringify({ ...board, layout: 'absolute' }))).toBeNull();
    expect(parseDuskBoard(JSON.stringify({ ...board, title: 'x'.repeat(30000) }))).toBeNull();
  });

  it('独立保存稿件和版本批注；恢复旧版会新增一版，删除不波及其他会话', () =>
    withStore((store, root) => {
      store.append(a, 0, '制作首页', board);
      store.annotate(a, 1, 'section:0', '重试入口更明显');
      store.append(a, 1, '修订标题', { ...board, title: '新版' });
      store.restore(a, 2, 1);
      const state = new DuskCanvasStore(root).read(a);
      expect(state.versions.map((version) => version.board.title)).toEqual([
        '项目启动',
        '新版',
        '项目启动',
      ]);
      expect(state.notes).toEqual([
        expect.objectContaining({ version: 1, target: 'section:0', text: '重试入口更明显' }),
      ]);
      expect(store.read(b)).toEqual({ versions: [], notes: [] });
      store.append(b, 0, '另一个会话', board);
      store.remove(a);
      expect(store.read(a).versions).toHaveLength(0);
      expect(store.read(b).versions).toHaveLength(1);
    }));

  it('拒绝旧基线、无效批注位置和越界会话标识', () =>
    withStore((store) => {
      store.append(a, 0, '制作首页', board);
      expect(() => store.append(a, 0, '旧请求', board)).toThrow();
      expect(() => store.annotate(a, 1, 'section:99', '无效')).toThrow();
      expect(() => store.annotate(a, 2, 'board', '无效')).toThrow();
      expect(() => store.read('../escape')).toThrow();
      expect(store.read(a).versions).toHaveLength(1);
    }));
});
