import { emptyMind, type MindSnapshot } from '@shared/mind';
import { parseHTML } from 'linkedom';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { MindTrace } from './MindTrace';

it('点原话反查压缩区间，摘要不能冒充原文，未带入的会话不显示为模型可见', async () => {
  const dom = parseHTML('<html><body><div id="root"></div></body></html>');
  vi.stubGlobal('document', dom.document);
  vi.stubGlobal('window', dom.window);
  vi.stubGlobal('HTMLElement', dom.window.HTMLElement);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const box = dom.document.getElementById('root')!;
  const root = createRoot(box);
  const data: MindSnapshot = {
    busy: false,
    pending: false,
    state: {
      ...emptyMind('p'),
      knowledge: {
        version: 4,
        rules: [{ id: 'rule1', text: '始终注明版本', source: 'b', title: '规则来源', refs: [1] }],
      },
    },
    library: { versions: [], drafts: [], inbox: [] },
    sessions: [
      { id: 'a', title: '本会话' },
      { id: 'b', title: '旧会话' },
    ],
    groups: [
      {
        key: 'A',
        kind: 'summary',
        title: '归档',
        first: 1,
        last: 2,
        tokens: 250,
        after: 40,
        summary: '结论',
        refs: [1],
      },
      {
        key: 'B',
        kind: 'recent',
        title: '新话题',
        first: 4,
        last: 4,
        tokens: 80,
        after: 80,
        refs: [],
      },
    ],
    rows: [1, 2, 4].map((no) => ({
      id: String(no),
      role: 'user',
      no,
      text: `原话${no}`,
      time: 0,
      tokens: 45,
      group: no === 4 ? 'B' : 'A',
    })),
  };
  const click = async (s: string) =>
    act(async () => {
      box.querySelector<HTMLButtonElement>(s)!.click();
    });
  try {
    await act(async () =>
      root.render(
        createElement(MindTrace, {
          data,
          id: 'a',
          onQuote: vi.fn(),
          run: vi.fn(),
          waiting: false,
          onRead: vi.fn(),
          onWindow: vi.fn(),
        })
      )
    );
    await click('[data-mind-no="2"]');
    expect([...box.querySelectorAll('[data-lane-title]')].map((el) => el.textContent)).toEqual([
      '投影历史',
      '分段',
      '原始历史',
    ]);
    expect(box.querySelectorAll('[data-segment-key]')).toHaveLength(2);
    expect(box.querySelector('[data-segment-key="A"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(box.querySelector('[data-input-key="A"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(box.textContent).toContain('恢复原文并锁定');
    expect(box.textContent).toContain('结论');
    expect(box.textContent).toContain('未明确引用');
    await click('[data-mind-no="4"]');
    expect(box.textContent).toContain('原话4');
    expect(box.textContent).toContain('原文直达');
    await click('[aria-label="返回上次定位"]');
    expect(box.textContent).toContain('原话2');
    await click('[data-input-key="B"]');
    expect(box.querySelector('[data-mind-no="4"]')?.getAttribute('aria-pressed')).toBe('true');
    await click('[data-segment-key="A"]');
    expect(box.textContent).toContain('摘要明确引用');
    await click('[aria-label="项目历史"]');
    expect(box.textContent).toContain('旧会话');
    expect(box.textContent).toContain('未带入');
    expect(box.querySelectorAll('[data-rule-source]')).toHaveLength(1);
    expect(box.querySelector('[data-rule-source=b]')?.textContent).toContain('始终注明版本');
    await click('[data-session-source=a]');
    expect(box.querySelector('[data-session-source=a]')?.getAttribute('aria-pressed')).toBe('true');
    expect(box.querySelector('[data-rule-source=a]')).toBeNull();
    await click('[data-rule-source=b]');
    expect(box.querySelector('[data-session-source=b]')?.getAttribute('aria-pressed')).toBe('true');
    expect(box.querySelector('.dm-rule')?.textContent).toContain('始终注明版本');
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});

it('在同一页执行预览、确认、恢复并保留消息定位；部分移除没有假上轨', async () => {
  const dom = parseHTML('<html><body><div id="root"></div></body></html>');
  vi.stubGlobal('document', dom.document);
  vi.stubGlobal('window', dom.window);
  vi.stubGlobal('HTMLElement', dom.window.HTMLElement);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const box = dom.document.getElementById('root')!;
  const root = createRoot(box);
  const snapshot: MindSnapshot = {
    busy: false,
    pending: false,
    state: emptyMind('p'),
    sessions: [],
    model: 'test-model',
    groups: [
      {
        key: 'a',
        kind: 'eligible',
        tokens: 1234,
        after: 1234,
        first: 1,
        last: 2,
        title: '原需求',
        refs: [],
      },
      {
        key: 'b',
        kind: 'excluded',
        tokens: 200,
        after: 0,
        projected: 0,
        first: 3,
        last: 3,
        title: '删除',
        refs: [],
      },
    ],
    rows: [1, 2, 3].map((no) => ({
      no,
      id: String(no),
      text: `正文${no}`,
      tokens: 55,
      time: 0,
      role: 'user',
      group: no === 3 ? 'b' : 'a',
    })),
  };
  const run = vi.fn(async () => snapshot);
  const quote = vi.fn();
  const paint = () =>
    act(async () =>
      root.render(
        createElement(MindTrace, {
          id: 'p',
          data: { ...snapshot, groups: snapshot.groups.map((g) => ({ ...g })) },
          onRead: vi.fn(),
          onQuote: quote,
          onWindow: vi.fn(),
          waiting: false,
          run,
        })
      )
    );
  const click = async (s: string) =>
    act(async () => box.querySelector<HTMLButtonElement>(s)!.click());
  try {
    await paint();
    expect(box.querySelector('[data-input-key=b]')).toBeNull();
    expect(box.querySelector('.sg-heading')?.textContent).toContain('建议压缩');
    await click('[data-mind-no="2"]');
    await click('[data-op=preview]');
    expect(run).toHaveBeenCalledWith({ op: 'preview', key: 'a' });
    Object.assign(snapshot.groups[0], { summary: '仅预览', after: 123, refs: [2] });
    await paint();
    expect(box.querySelector('[data-input-key=a]')?.getAttribute('title')).toContain('原文');
    expect(box.querySelector('[data-current-row]')?.textContent).toContain('正文2');
    expect(box.querySelector('.sg-upper')?.textContent).toContain('原文');
    await click('[data-op=apply]');
    expect(run).toHaveBeenLastCalledWith({ op: 'apply', key: 'a' });
    snapshot.groups[0].kind = 'summary';
    await paint();
    expect(box.querySelector('[data-input-key=a]')?.getAttribute('title')).toContain('摘要');
    expect(box.querySelector('.sg-upper')?.textContent).toContain('摘要');
    expect(box.querySelectorAll('path[data-raw-band]')).toHaveLength(3);
    await act(async () => {
      box
        .querySelector('[data-raw-band="1"]')!
        .dispatchEvent(new dom.window.Event('click', { bubbles: true }));
    });
    expect(box.querySelector('[data-current-row]')?.textContent).toContain('正文1');
    await click('.sg-refs button');
    await click('[data-op=quote]');
    expect(quote).toHaveBeenCalledWith([snapshot.rows[1]]);
    await click('[data-op=expand]');
    expect(run).toHaveBeenLastCalledWith({ op: 'expand', key: 'a' });
    await click('[data-segment-key=b]');
    expect(box.textContent).toContain('未带入');
    expect(box.querySelector('[data-op=preview]')).toBeNull();
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});
