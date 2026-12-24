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
    state: emptyMind('p'),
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
          onSegment: vi.fn(),
          onRead: vi.fn(),
          onWindow: vi.fn(),
        })
      )
    );
    await click('[data-mind-no="2"]');
    expect(box.textContent).toContain('结论');
    expect(box.textContent).toContain('未明确引用');
    await click('[data-mind-no="4"]');
    expect(box.textContent).toContain('原话4');
    expect(box.textContent).toContain('原文直达');
    await click('[aria-label="返回上次定位"]');
    expect(box.textContent).toContain('原话2');
    await click('[aria-label="项目历史"]');
    expect(box.textContent).toContain('旧会话');
    expect(box.textContent).toContain('未带入');
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});
