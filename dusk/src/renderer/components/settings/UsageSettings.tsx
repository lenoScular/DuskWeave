import type { BotUsageRow } from '@shared/usage/botUsage';
import { formatCost, formatDelta, formatDurationMs, formatTokens } from '@shared/usage/format';
import {
  USAGE_RANGE_DAYS,
  type UsageProject,
  type UsageRangeDays,
  type UsageSummary,
  type UsageTotals,
} from '@shared/usage/types';
import { FolderOpen, RefreshCw } from 'lucide-react';
import * as React from 'react';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';
import { useSettingsStore } from '@/stores/settings';
import { DailyTrendChart } from './usage/DailyTrendChart';
import { HourlyHeatmap } from './usage/HourlyHeatmap';
import { RankingTable } from './usage/RankingTable';
import { StatCard } from './usage/StatCard';
import { UsagePricingEditor } from './usage/UsagePricingEditor';

const RANGE_LABEL_KEYS: Record<UsageRangeDays, string> = {
  1: 'Today',
  7: '7D',
  30: '30D',
  90: '90D',
};

/** 用量：本机 pi 会话的 token 统计与按 catalog 估算的费用。只读，不联网。 */
export function UsageSettings({ dashboard = false }: { dashboard?: boolean } = {}) {
  const { t } = useI18n();
  const [days, setDays] = React.useState<UsageRangeDays>(dashboard ? 1 : 7);
  const [projectKey, setProjectKey] = React.useState<string>();
  const [result, setResult] = React.useState<UsageSummary | null>(null);
  const botMode = useSettingsStore((s) => s.botModeEnabled);
  const [botRows, setBotRows] = React.useState<BotUsageRow[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  // 只沿用上一次的项目选项，切换项目 / 周期时绝不把旧结果贴到新条件下。
  const summary =
    !error && result?.days === days && result.projectKey === projectKey ? result : null;
  const requestId = React.useRef(0);

  const load = React.useCallback(
    async (range: UsageRangeDays) => {
      const id = ++requestId.current;
      setLoading(true);
      const api = window.electronAPI.usage;
      const [usage, bots] = await Promise.all([
        (projectKey === undefined ? api.summary(range) : api.summary(range, projectKey)).catch(
          () => ({ ok: false as const, error: '暂时无法读取本地用量，请重试。' })
        ),
        // Bot 独立账本只支持按日全局汇总，不可混入项目明细。
        botMode && projectKey === undefined
          ? window.electronAPI.bots.usageSummary(range).catch(() => null)
          : null,
      ]);
      if (id !== requestId.current) return;
      setLoading(false);
      setBotRows(bots?.ok ? bots.rows : null);
      if (usage.ok) {
        setResult(usage.summary);
        setError(null);
      } else {
        setError(usage.error);
      }
    },
    [botMode, projectKey]
  );

  React.useEffect(() => {
    void load(days);
    return () => {
      requestId.current++;
    };
  }, [days, load]);

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          {dashboard ? <h1>用量统计</h1> : <h3 className="text-lg font-medium">{t('Usage')}</h3>}
          <p className="text-sm text-muted-foreground">
            {dashboard
              ? '仅汇总本机已记录的对话、成员及集群辅助请求。费用按已知模型单价估算，不是账单；没有角色记录的请求归为「未署名」。'
              : t('Token usage across all local sessions; cost is estimated from catalog prices.')}
          </p>
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={() => void load(days)}
          disabled={loading}
          aria-label={t('Refresh')}
        >
          <RefreshCw className={cn(loading && 'animate-spin')} />
        </Button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <ProjectFilter
          projects={result?.projects ?? []}
          value={projectKey}
          onChange={setProjectKey}
        />
        <RangePills value={days} onChange={setDays} />
      </div>
      {loading && (
        <p role="status" className="text-sm text-muted-foreground">
          正在汇总本地记录…
        </p>
      )}

      {error && <p className="text-sm text-destructive">{error}</p>}

      {summary && (
        <>
          {!summary.totals.messages && (
            <p className="text-sm text-muted-foreground">本周期暂无用量记录。</p>
          )}
          <p className="text-xs text-muted-foreground">
            {days === 1 ? '今日 · 较昨日' : `近 ${days} 天 · 较前 ${days} 天`}，按本地自然日统计
          </p>
          <StatGrid totals={summary.totals} previous={summary.previous} />
          <DailyTrendChart days={days} trend={summary.trend} />
          <RankingTable summary={summary} bots={botMode && !projectKey ? botRows : null} />
          {summary.unpricedModels.length > 0 && (
            <p className="text-xs text-muted-foreground">
              {t('No catalog price for: {{models}}. Their cost is not included.', {
                models: summary.unpricedModels.join(', '),
              })}
            </p>
          )}
          <HourlyHeatmap heatmap={summary.heatmap} />
        </>
      )}
      <UsagePricingEditor
        models={summary?.byModel ?? []}
        catalog={summary?.pricing ?? {}}
        onChanged={() => void load(days)}
      />
    </div>
  );
}

function ProjectFilter({
  projects,
  value,
  onChange,
}: {
  projects: UsageProject[];
  value?: string;
  onChange: (value?: string) => void;
}) {
  const counts = new Map<string, number>();
  for (const { name } of projects) counts.set(name, (counts.get(name) ?? 0) + 1);
  const items = [{ value: 'all', label: '全部项目' }];
  for (const { key, name } of projects) {
    const label = name || '未绑定项目';
    items.push({
      value: key,
      label: counts.get(name) === 1 ? label : `${label} · ${key.slice(-6)}`,
    });
  }
  if (value && !projects.some((p) => p.key === value)) {
    items.push({ value, label: '已选项目（暂无记录）' });
  }
  return (
    <Select
      items={items}
      value={value ?? 'all'}
      onValueChange={(key) => {
        if (key !== null) onChange(key === 'all' ? undefined : key);
      }}
    >
      <SelectTrigger size="sm" className="w-56 max-w-full" aria-label="按项目筛选">
        <FolderOpen />
        <SelectValue />
      </SelectTrigger>
      <SelectPopup className="max-w-sm">
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectPopup>
    </Select>
  );
}

function RangePills({
  value,
  onChange,
}: {
  value: UsageRangeDays;
  onChange: (days: UsageRangeDays) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="flex items-center gap-1.5">
      {USAGE_RANGE_DAYS.map((days) => (
        <button
          key={days}
          type="button"
          onClick={() => onChange(days)}
          aria-pressed={value === days}
          className={cn(
            'rounded-full px-3 py-1 font-mono text-xs transition-colors',
            value === days
              ? 'bg-foreground text-background'
              : 'bg-muted text-muted-foreground hover:text-foreground'
          )}
        >
          {t(RANGE_LABEL_KEYS[days])}
        </button>
      ))}
    </div>
  );
}

function StatGrid({ totals, previous }: { totals: UsageTotals; previous: UsageTotals }) {
  const { t } = useI18n();
  const cache = totals.cacheRead + totals.cacheWrite;
  const prevCache = previous.cacheRead + previous.cacheWrite;
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      <StatCard
        label={t('Estimated cost')}
        value={formatCost(totals.cost)}
        delta={formatDelta(previous.cost, totals.cost)}
        tone="success"
      />
      <StatCard
        label={t('Total tokens')}
        value={formatTokens(totals.tokens)}
        delta={formatDelta(previous.tokens, totals.tokens)}
      />
      <StatCard
        label={t('Input tokens')}
        value={formatTokens(totals.input)}
        delta={formatDelta(previous.input, totals.input)}
      />
      <StatCard
        label={t('Output tokens')}
        value={formatTokens(totals.output)}
        delta={formatDelta(previous.output, totals.output)}
      />
      <StatCard
        label={t('Cache tokens')}
        value={formatTokens(cache)}
        delta={formatDelta(prevCache, cache)}
        tone="muted"
      />
      <StatCard
        label={t('Active time')}
        value={formatDurationMs(totals.activeMs)}
        delta={formatDelta(previous.activeMs, totals.activeMs)}
        tone="info"
      />
      <StatCard
        label={t('Sessions')}
        value={String(totals.sessions)}
        delta={formatDelta(previous.sessions, totals.sessions)}
      />
      <StatCard
        label="请求次数"
        value={totals.messages.toLocaleString()}
        delta={formatDelta(previous.messages, totals.messages)}
      />
    </div>
  );
}
