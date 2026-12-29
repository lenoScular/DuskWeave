import { parseHTML } from 'linkedom';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DuskMarkdownPreview } from './DuskMarkdownPreview';

const { headings } = vi.hoisted(() => ({ headings: vi.fn() }));
vi.mock('@/components/chat/Markdown', () => ({
  markdownComponents: {
    h2: ({ children }: { children: string }) => {
      headings(children);
      return <h2>{children}</h2>;
    },
  },
}));
let host: HTMLElement;
let root: Root;
beforeEach(() => {
  const { window } = parseHTML('<html><body><main></main></body></html>');
  vi.stubGlobal('window', window);
  vi.stubGlobal('document', window.document);
  vi.stubGlobal('HTMLElement', window.HTMLElement);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) =>
    setTimeout(() => fn(performance.now()), 16)
  );
  vi.stubGlobal('cancelAnimationFrame', clearTimeout);
  host = window.document.querySelector('main')! as unknown as HTMLElement;
  root = createRoot(host);
  headings.mockClear();
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('调整字号、父组件重新渲染时不再次构建正文，换内容后立即刷新', async () => {
  const render = async (text: string) =>
    act(async () =>
      root.render(<DuskMarkdownPreview source={text} name="a.md" onClose={() => {}} />)
    );
  await render('## 标题');
  await act(async () => host.querySelector<HTMLButtonElement>('[aria-label=放大正文]')!.click());
  await render('## 标题');
  expect(host.querySelector<HTMLElement>('.dusk-markdown-preview')?.style.fontSize).toBe('16px');
  expect(headings).toHaveBeenCalledTimes(1);
  await render('## 新内容');
  expect(host.querySelector('h2')?.textContent).toBe('新内容');
});

it('长表先显示开头，空出首帧；补齐后保留首屏 DOM，切换文件取消旧任务', async () => {
  const text = Array.from(
    { length: 80 },
    (_, i) => `## 第${i}段\n\n|a|b|\n|--|--|\n${'|测试|长文档|\n'.repeat(30)}\n`
  ).join('');
  const render = async (s: string) =>
    act(async () => root.render(<DuskMarkdownPreview name="test.md" source={s} />));
  await render(text);
  const first = host.querySelector('h2');
  expect(first?.textContent).toBe('第0段');
  expect(host.textContent).not.toContain('第79段');
  for (let i = 0; i < 80 && !host.textContent?.includes('第79段'); i++)
    await act(async () => vi.advanceTimersByTime(32));
  expect(host.querySelectorAll('table')).toHaveLength(80);
  expect(host.querySelector('h2')).toBe(first);
  expect(headings).toHaveBeenCalledTimes(80);
  await render(`## 旧文件\n\n${text}`);
  await render('## 新文件');
  await act(async () => vi.runAllTimers());
  expect(host.querySelectorAll('h2')).toHaveLength(1);
  expect(host.querySelector('h2')?.textContent).toBe('新文件');
});

it('分批呈现不能用首屏滚动上限覆盖会话记住的深阅读位置', async () => {
  const memory = { reader: { rel: 'sample.md', top: 8400, size: 18 } };
  const text = `## 首屏\n\n${'表格后正文。\n\n'.repeat(2100)}`;
  await act(async () =>
    root.render(<DuskMarkdownPreview name="sample.md" source={text} memory={memory} />)
  );
  const pane = host.querySelector<HTMLElement>('.dusk-markdown-preview')!;
  expect(pane.getAttribute('aria-busy')).toBe('true');
  pane.scrollTop = 80;
  await act(async () => {
    pane.dispatchEvent(new window.Event('scroll'));
  });
  expect(memory.reader.top).toBe(8400);
  for (let i = 0; i < 20 && pane.getAttribute('aria-busy') === 'true'; i++)
    await act(async () => vi.advanceTimersByTime(32));
  expect(pane.scrollTop).toBe(8400);
});
