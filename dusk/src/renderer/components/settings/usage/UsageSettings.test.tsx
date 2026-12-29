import { aggregateUsage } from '@shared/usage/aggregate';
import type { UsageRangeDays, UsageSummaryResult } from '@shared/usage/types';
import { parseHTML } from 'linkedom';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { UsageSettings } from '../UsageSettings';

vi.mock('@/i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock('@/stores/settings', () => ({ useSettingsStore: () => true }));
vi.mock('./UsagePricingEditor', () => ({ UsagePricingEditor: () => null }));
// 只替换依赖浏览器布局的下拉层，保留项目选项生成、切换和真实加载链路。
vi.mock('@/components/ui/select', () => ({
  Select: ({
    items,
    onValueChange,
  }: {
    items: { label: string; value: string }[];
    onValueChange(value: string): void;
  }) => (
    <>
      {items.map(({ label, value }) => (
        <button type="button" key={value} onClick={() => onValueChange(value)}>
          {label}
        </button>
      ))}
    </>
  ),
  SelectItem: () => null,
  SelectPopup: () => null,
  SelectTrigger: () => null,
  SelectValue: () => null,
}));

it('快速换项目取消迟到响应，读失败后可按原筛选重试；独立成员榜只查全局', async () => {
  const dom = parseHTML('<html><body><div id="root"></div></body></html>');
  vi.stubGlobal('window', dom.window);
  vi.stubGlobal('document', dom.document);
  vi.stubGlobal('HTMLElement', dom.window.HTMLElement);
  vi.stubGlobal('Element', dom.window.Element);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const ts = new Date(2026, 8, 3, 12).getTime();
  const records = ['a', 'b'].map((id) => ({
    id,
    ts,
    model: `model-${id}`,
    sessionId: id,
    project: id,
    provider: id,
    input: id === 'a' ? 2 : 9,
    output: 0,
    reasoning: 0,
    cacheRead: 0,
    cacheWrite: 0,
  }));
  const response = (days: UsageRangeDays, projectKey?: string): UsageSummaryResult => ({
    ok: true,
    summary: aggregateUsage(records, [], {}, { days, now: ts, projectKey }),
  });
  const slow = Promise.withResolvers<UsageSummaryResult>();
  const summary = vi.fn(async (days: UsageRangeDays, projectKey?: string) =>
    response(days, projectKey)
  );
  const bots = vi.fn(async () => ({ ok: true, rows: [] }));
  vi.stubGlobal('electronAPI', { usage: { summary }, bots: { usageSummary: bots } });
  const container = dom.document.getElementById('root')!;
  const root = createRoot(container);
  const click = async (text: string) => {
    const button = [...container.querySelectorAll('button')].find(
      (el) => el.textContent === text || el.getAttribute('aria-label') === text
    );
    if (!button) throw new Error(`Missing ${text}`);
    await act(async () => button.click());
  };
  try {
    await act(async () => root.render(<UsageSettings dashboard />));
    expect(container.textContent).toContain('按成员');
    await click('按项目');
    await click('总 Token');
    expect(container.querySelector('tbody tr th')?.textContent).toContain('a');
    summary.mockReturnValueOnce(slow.promise).mockRejectedValueOnce(new Error('private'));
    await click('a');
    expect(container.querySelector('table')).toBeNull();
    await click('b');
    expect(container.textContent).toContain('请重试');
    expect(container.textContent).not.toContain('private');
    await click('Refresh');
    await act(async () => slow.resolve(response(1, 'a')));
    expect(container.textContent).toContain('model-b');
    expect(container.textContent).not.toContain('model-a');
    expect(container.textContent).not.toContain('按成员');
    expect(bots).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain('今日 12:00 · 9 Token');
    await click('Input');
    expect(container.textContent).toContain('今日 12:00 · 0 Token');
    await click('Cost');
    expect(container.textContent).not.toContain('$0.00');
    expect(container.querySelectorAll('svg circle').length).toBe(0);
    await click('7D');
    expect(container.textContent).toContain('对比上期');
    await click('全部项目');
    expect(container.textContent).toContain('model-a');
    expect(bots).toHaveBeenCalledTimes(2);
    expect(summary.mock.calls).toStrictEqual([[1], [1, 'a'], [1, 'b'], [1, 'b'], [7, 'b'], [7]]);
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});
