import { aggregateUsage } from '@shared/usage/aggregate';
import type { UsageMetrics, UsageRangeDays, UsageRecord } from '@shared/usage/types';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { UsageSettings } from '../UsageSettings';
import { DailyTrendChart } from './DailyTrendChart';
import { RankingTable, sortUsageRows } from './RankingTable';

vi.mock('@/i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock('@/stores/settings', () => ({ useSettingsStore: () => false }));
vi.mock('./UsagePricingEditor', () => ({ UsagePricingEditor: () => null }));

function sample(days: UsageRangeDays) {
  const ts = new Date(2026, 8, 2, 10, 23).getTime();
  const row = (model: string, input: number, id = model): UsageRecord => ({
    id,
    model,
    ts,
    input,
    output: 0,
    cacheRead: 0,
    cacheWrite: 0,
    reasoning: 0,
    provider: model,
    actor: { id: model, name: model },
    project: model,
    sessionId: model,
  });
  const paid = { input: 1, output: 0, cacheRead: 0, cacheWrite: 0 };
  return aggregateUsage(
    [row('free', 8), row('unknown', 50), row('paid', 3), row('paid', 1, 'paid-2')],
    [],
    { paid, free: { ...paid, input: 0 } },
    { days, now: ts }
  );
}

describe('用量面板', () => {
  it('项目入口在加载前和空数据时仍可见', () => {
    expect(renderToStaticMarkup(<UsageSettings dashboard />)).toContain('按项目筛选');
  });

  it.each([1, 7, 90] as const)('%i 天图表展示对应的比较开关、请求指标和真实时段', (days) => {
    const markup = renderToStaticMarkup(<DailyTrendChart {...sample(days)} />);
    expect(markup).toContain(days === 1 ? '对比昨日' : '对比上期');
    expect(markup).toContain('请求');
    expect(markup).toContain(days === 1 ? '10:00' : days === 7 ? '每日汇总' : '每 3 天汇总');
  });

  it('四个维度都可按请求、Token、费用排序，未定价永远排在明确零价之后，原数组不变', () => {
    const s = sample(7);
    const dimensions: UsageMetrics[][] = [s.byProvider, s.byAgent, s.byModel, s.byProject];
    for (const rows of dimensions) {
      expect(sortUsageRows(rows, 'messages', 'desc')[0].tokens).toBe(4);
      expect(sortUsageRows(rows, 'tokens', 'asc').map((r) => r.tokens)).toEqual([4, 8, 50]);
      expect(sortUsageRows(rows, 'cost', 'desc').map((r) => r.tokens)).toEqual([4, 8, 50]);
      expect(sortUsageRows(rows, 'cost', 'asc').map((r) => r.tokens)).toEqual([8, 4, 50]);
      expect(rows.map((r) => r.tokens)).toEqual([50, 8, 4]);
    }
  });

  it('明细显示模型、服务商、项目、智能体入口，表头支持排序，未知费用不是免费', () => {
    const summary = sample(7);
    const markup = renderToStaticMarkup(<RankingTable summary={summary} />);
    for (const text of [
      '用量明细',
      '按模型',
      '按服务商',
      '按项目',
      '按智能体',
      '请求',
      '总 Token',
      '估算费用',
      '缓存读取',
      'aria-sort="descending"',
      '—',
      '$0.00',
    ]) {
      expect(markup).toContain(text);
    }
  });
});
