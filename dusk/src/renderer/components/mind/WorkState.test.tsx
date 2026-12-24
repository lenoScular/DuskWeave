import { emptyMind, type MindSnapshot } from '@shared/mind';
import { parseHTML } from 'linkedom';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { WorkState } from './WorkState';

it('目标锁定，勾选待办只更新本会话；不自动采纳建议或写入记忆库', async () => {
  const dom = parseHTML('<html><body><div id="root"></div></body></html>');
  vi.stubGlobal('document', dom.document);
  vi.stubGlobal('window', dom.window);
  vi.stubGlobal('HTMLElement', dom.window.HTMLElement);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const box = dom.document.getElementById('root')!;
  const root = createRoot(box);
  const state = emptyMind('p');
  state.work = {
    goal: '只画图',
    locked: true,
    todos: [{ text: '核对设计', done: false }],
    note: '旧笔记',
  };
  state.suggestion = '新建议';
  const data: MindSnapshot = {
    rows: [],
    groups: [],
    state,
    sessions: [],
    busy: false,
    pending: false,
  };
  const mind = vi.fn(async () => ({ ok: true, value: data }));
  vi.stubGlobal('window', Object.assign(dom.window, { electronAPI: { agent: { mind } } }));
  try {
    await act(async () => root.render(createElement(WorkState, { id: 'one' })));
    expect(box.querySelector('textarea[aria-label="当前目标"]')?.hasAttribute('disabled')).toBe(
      true
    );
    expect(box.textContent).toContain('新建议');
    await act(async () => box.querySelector<HTMLButtonElement>('[role=checkbox]')!.click());
    await act(async () =>
      box.querySelector<HTMLButtonElement>('button[aria-label="保存工作状态"]')!.click()
    );
    expect(mind).toHaveBeenLastCalledWith({
      id: 'one',
      op: 'work',
      work: { ...state.work, todos: [{ text: '核对设计', done: true }] },
    });
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});
