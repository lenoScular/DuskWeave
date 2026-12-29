import type { BotUsageRow } from '@shared/usage/botUsage';
import { formatCost, formatTokens } from '@shared/usage/format';
import type { UsageMetrics, UsageSummary } from '@shared/usage/types';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import * as React from 'react';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';

const DIMENSIONS = [
  ['model', '按模型', '模型 / 服务商'],
  ['provider', '按服务商', '服务商'],
  ['project', '按项目', '项目'],
  ['agent', '按智能体', '智能体'],
  ['bot', '按成员', '成员'],
] as const;
type Dimension = (typeof DIMENSIONS)[number][0];
type SortKey = 'messages' | 'tokens' | 'cost';
type Direction = 'asc' | 'desc';

interface RankingRow extends Pick<UsageMetrics, SortKey> {
  key: string;
  name: string;
  detail?: string;
  // Bot 独立账本没有 Token 拆分，不补假零。
  breakdown?: UsageMetrics;
}

/** 始终在全部行中排序再截取 Top N。无价排在所有已知价之后，包括明确免费。 */
export function sortUsageRows<T extends Pick<UsageMetrics, SortKey>>(
  rows: readonly T[],
  key: SortKey,
  direction: Direction
): T[] {
  return [...rows].sort((a, b) => {
    const left = a[key];
    const right = b[key];
    if (left === null) return right === null ? 0 : 1;
    if (right === null) return -1;
    return direction === 'desc' ? right - left : left - right;
  });
}

function rowsFor(summary: UsageSummary, dimension: Dimension, bots: BotUsageRow[]): RankingRow[] {
  switch (dimension) {
    case 'model':
      return summary.byModel.map((r) => ({
        ...r,
        key: r.model,
        name: r.model,
        detail: r.providers.join('、'),
        breakdown: r,
      }));
    case 'project':
      return summary.byProject.map((r) => ({
        ...r,
        name: r.project || '未绑定项目',
        detail: `${r.sessions} 个会话`,
        breakdown: r,
      }));
    case 'provider':
    case 'agent':
      return (dimension === 'provider' ? summary.byProvider : summary.byAgent).map((r) => ({
        ...r,
        breakdown: r,
      }));
    case 'bot':
      return bots.map((r) => ({
        ...r,
        key: r.botId,
        name: r.name || '已删除成员',
        detail: `${r.sessions} 个会话`,
      }));
  }
}

export function RankingTable({
  summary,
  bots = null,
}: {
  summary: UsageSummary;
  bots?: BotUsageRow[] | null;
}) {
  const { t } = useI18n();
  const [selected, setSelected] = React.useState<Dimension>('model');
  const [sort, setSort] = React.useState<SortKey>('tokens');
  const [direction, setDirection] = React.useState<Direction>('desc');
  const [expanded, setExpanded] = React.useState(false);
  const dimension = selected === 'bot' && !bots ? 'model' : selected;
  const rows = sortUsageRows(rowsFor(summary, dimension, bots ?? []), sort, direction);
  const names = new Map<string, number>();
  for (const { name } of rows) names.set(name, (names.get(name) ?? 0) + 1);
  const total = rows.reduce((sum, row) => sum + row.tokens, 0);
  const limit = 8;
  const overflow = rows.length > limit;
  const visible = overflow && !expanded ? rows.slice(0, limit) : rows;
  function sortColumn(key: SortKey, label: string) {
    const active = sort === key;
    const next = active && direction === 'desc' ? 'asc' : 'desc';
    const Icon = !active ? ArrowUpDown : direction === 'asc' ? ArrowUp : ArrowDown;
    return (
      <th
        scope="col"
        aria-sort={active ? (direction === 'asc' ? 'ascending' : 'descending') : undefined}
      >
        <button
          type="button"
          className={cn(
            'inline-flex items-center gap-1 hover:text-foreground',
            active && 'text-foreground'
          )}
          aria-label={`按${label}${next === 'desc' ? '降' : '升'}序排列`}
          onClick={() => {
            setSort(key);
            setDirection(next);
          }}
        >
          {label}
          <Icon className="size-3" />
        </button>
      </th>
    );
  }
  return (
    <section className="rounded-lg border bg-card p-4" aria-label="用量明细">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm font-medium">
          用量明细 <span className="text-xs text-muted-foreground">· {rows.length} 项</span>
        </div>
        <div className="flex flex-wrap gap-1 rounded-md bg-muted p-0.5">
          {DIMENSIONS.map(
            ([id, label]) =>
              (id !== 'bot' || bots) && (
                <button
                  key={id}
                  type="button"
                  aria-pressed={id === dimension}
                  className={cn(
                    'rounded px-2 py-1 text-xs',
                    id === dimension
                      ? 'bg-background shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                  onClick={() => {
                    setSelected(id);
                    setExpanded(false);
                  }}
                >
                  {label}
                </button>
              )
          )}
        </div>
      </div>
      {visible.length === 0 ? (
        <p className="rounded-md border border-dashed py-6 text-center text-xs text-muted-foreground">
          {t('No usage in this period')}
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table
            className="w-full whitespace-nowrap text-right text-xs tabular-nums"
            aria-label="用量明细表格"
          >
            <thead className="text-muted-foreground [&_th]:px-2 [&_th]:pb-2 [&_th]:font-normal">
              <tr>
                <th scope="col" className="text-left">
                  {DIMENSIONS.find(([id]) => id === dimension)?.[2]}
                </th>
                {sortColumn('messages', '请求')}
                {sortColumn('tokens', '总 Token')}
                {dimension !== 'bot' && (
                  <>
                    <th scope="col">输入 / 输出</th>
                    <th scope="col">缓存读取 / 写入</th>
                  </>
                )}
                {sortColumn('cost', '估算费用')}
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => {
                const name =
                  names.get(row.name) === 1 ? row.name : `${row.name} · ${row.key.slice(-6)}`;
                const b = row.breakdown;
                const share = total > 0 ? row.tokens / total : 0;
                return (
                  <tr
                    key={row.key}
                    className="border-t border-border/60 [&_td]:px-2 [&_td]:font-mono"
                  >
                    <th scope="row" className="max-w-60 px-2 py-2 text-left font-medium">
                      <div className="truncate" title={name}>
                        {name}
                      </div>
                      {row.detail && (
                        <div
                          className="truncate text-[11px] font-normal text-muted-foreground"
                          title={row.detail}
                        >
                          {row.detail}
                        </div>
                      )}
                      <div className="mt-1 h-1 w-full rounded-full bg-foreground/[0.06]">
                        <div
                          className="h-1 rounded-full bg-foreground/70"
                          style={{ width: `${share * 100}%` }}
                        />
                      </div>
                    </th>
                    <td>{row.messages.toLocaleString()}</td>
                    <td title={row.tokens.toLocaleString()}>
                      {formatTokens(row.tokens)}
                      <span className="ml-1 text-muted-foreground">
                        {(share * 100).toFixed(0)}%
                      </span>
                    </td>
                    {b && (
                      <>
                        <td>
                          {formatTokens(b.input)} / {formatTokens(b.output)}
                        </td>
                        <td>
                          {formatTokens(b.cacheRead)} / {formatTokens(b.cacheWrite)}
                        </td>
                      </>
                    )}
                    <td className={cn(row.cost === null && 'text-muted-foreground')}>
                      {formatCost(row.cost)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {overflow && (
        <Button
          variant="ghost"
          size="xs"
          className="mt-2 w-full text-muted-foreground"
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded ? t('Collapse') : t('Show all')}
        </Button>
      )}
    </section>
  );
}
