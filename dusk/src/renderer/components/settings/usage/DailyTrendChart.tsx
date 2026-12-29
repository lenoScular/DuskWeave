import { formatCost, formatDelta, formatTokens } from '@shared/usage/format';
import type { UsageSummary, UsageTrendPoint } from '@shared/usage/types';
import * as React from 'react';
import { Checkbox } from '@/components/ui/checkbox';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';

type Metric = 'tokens' | 'messages' | 'cost';
type SeriesId = 'output' | 'input' | 'cache';

const W = 640;
const H = 180;
const PAD_TOP = 8;
const BASE = H - 4;
/** 非零段至少 2px，避免输出相对缓存小两个数量级时被线性坐标压没 */
const MIN_SEG_PX = 2;

function dayLabel(day: string): string {
  const [, m, d] = day.split('-');
  return `${Number(m)}/${Number(d)}`;
}

function label(p: UsageTrendPoint): string {
  if (p.hour !== undefined) return `${String(p.hour).padStart(2, '0')}:00`;
  return p.day === p.until ? dayLabel(p.day) : `${dayLabel(p.day)}–${dayLabel(p.until)}`;
}

const TOKEN_SERIES: Array<{ id: SeriesId; cls: string }> = [
  { id: 'cache', cls: 'fill-foreground/15' },
  { id: 'input', cls: 'fill-foreground/45' },
  { id: 'output', cls: 'fill-foreground' },
];

/** 两期共用一条纵轴，虚线只连接有值的相邻时段；未定价不是零费用。 */
export function DailyTrendChart({ trend, days }: Pick<UsageSummary, 'trend' | 'days'>) {
  const { t } = useI18n();
  const { current, previous } = trend;
  const [compare, setCompare] = React.useState(true);
  const [metric, setMetric] = React.useState<Metric>('tokens');
  const [selected, setSelected] = React.useState<number>();
  const [on, setOn] = React.useState<Record<SeriesId, boolean>>({
    output: true,
    input: true,
    cache: true,
  });

  const toggle = (id: SeriesId) => {
    setOn((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      if (!next.output && !next.input && !next.cache) return prev;
      return next;
    });
  };

  const segments = (p: UsageTrendPoint) => {
    if (metric !== 'tokens') return [{ v: p[metric], cls: 'fill-foreground' }];
    return TOKEN_SERIES.filter((s) => on[s.id]).map((s) => ({
      v: s.id === 'cache' ? p.cacheRead + p.cacheWrite : p[s.id],
      cls: s.cls,
    }));
  };
  const visibleTokens = (p: UsageTrendPoint) =>
    metric === 'tokens' ? segments(p).reduce((sum, s) => sum + (s.v ?? 0), 0) : p.tokens;
  const value = (p: UsageTrendPoint) => (metric === 'tokens' ? visibleTokens(p) : p[metric]);
  const values = current.map(value);
  const prior = compare ? previous.map(value) : [];
  const known = [...values, ...prior].filter((v) => v !== null);
  const max = Math.max(0, ...known);
  const n = current.length;
  const slot = W / n;
  const barW = Math.min(slot * 0.7, 64);
  const plotH = BASE - PAD_TOP;
  const scale = (v: number) => (max > 0 ? (v / max) * plotH : 0);
  const active =
    selected !== undefined && selected < n
      ? selected
      : Math.max(
          0,
          current.findLastIndex((p) => p.messages > 0)
        );
  const delta = compare ? formatDelta(prior[active], values[active]) : null;
  const inspect = (p: UsageTrendPoint) =>
    `${label(p)} · ${visibleTokens(p).toLocaleString()} Token · ${p.messages.toLocaleString()} 次请求 · ${formatCost(p.cost)}`;
  const currentLabel = days === 1 ? '今日' : '本期';
  const previousLabel = days === 1 ? '昨日' : '上期';
  const grid = { gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` };

  return (
    <div className="rounded-lg border bg-card p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm font-medium">
          用量趋势{' '}
          <span className="text-xs text-muted-foreground">
            · {days === 1 ? '按小时汇总' : days === 90 ? '每 3 天汇总' : '每日汇总'}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {metric === 'tokens' && (
            <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
              <Legend
                className="bg-foreground"
                label={t('Output')}
                pressed={on.output}
                onClick={() => toggle('output')}
              />
              <Legend
                className="bg-foreground/45"
                label={t('Input')}
                pressed={on.input}
                onClick={() => toggle('input')}
              />
              <Legend
                className="bg-foreground/15"
                label={t('Cache')}
                pressed={on.cache}
                onClick={() => toggle('cache')}
              />
            </div>
          )}
          <MetricToggle value={metric} onChange={setMetric} />
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          {metric === 'cost'
            ? formatCost(known.length ? max : null)
            : metric === 'messages'
              ? `${max} 次`
              : `${formatTokens(max)} Token`}
        </span>
        <label className="flex items-center gap-2">
          <Checkbox checked={compare} onCheckedChange={setCompare} />
          <span className="w-5 border-t-2 border-dashed border-info" />
          {days === 1 ? '对比昨日' : '对比上期'}
        </label>
      </div>
      <div className="relative">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          className="block h-[180px] w-full"
          aria-hidden="true"
        >
          {current.map((p, i) => {
            const x = i * slot + (slot - barW) / 2;
            let y = BASE;
            return (
              <g key={label(p)}>
                {segments(p).map((s) => {
                  if (s.v === null) return null;
                  const h = s.v > 0 ? Math.max(MIN_SEG_PX, scale(s.v)) : 0;
                  y -= h;
                  return (
                    <rect
                      key={s.cls}
                      x={x}
                      y={y}
                      width={barW}
                      height={h}
                      rx={1}
                      className={s.cls}
                    />
                  );
                })}
              </g>
            );
          })}
          {prior.map((v, i) => {
            if (v === null) return null;
            const before = prior[i - 1];
            const x = (i + 0.5) * slot;
            const y = BASE - scale(v);
            return (
              <g key={label(previous[i])}>
                {before != null && (
                  <line
                    x1={x - slot}
                    y1={BASE - scale(before)}
                    x2={x}
                    y2={y}
                    strokeDasharray="4 3"
                    strokeWidth={1.5}
                    className="stroke-info"
                  />
                )}
                <circle cx={x} cy={y} r={2.5} className="fill-info" />
              </g>
            );
          })}
        </svg>
        <div className="absolute inset-0 grid" style={grid}>
          {current.map((p, i) => (
            <button
              type="button"
              key={label(p)}
              aria-pressed={active === i}
              tabIndex={active === i ? 0 : -1}
              className="aria-pressed:bg-foreground/5 focus-visible:outline-ring"
              aria-label={`${currentLabel} ${inspect(p)}${compare ? `，${previousLabel} ${inspect(previous[i])}` : ''}`}
              onMouseEnter={() => setSelected(i)}
              onClick={() => setSelected(i)}
              onFocus={() => setSelected(i)}
              onKeyDown={(event) => {
                const next =
                  event.key === 'ArrowLeft'
                    ? i - 1
                    : event.key === 'ArrowRight'
                      ? i + 1
                      : event.key === 'Home'
                        ? 0
                        : event.key === 'End'
                          ? n - 1
                          : null;
                if (next === null) return;
                event.preventDefault();
                const button = event.currentTarget.parentElement?.children[next];
                if (button instanceof HTMLButtonElement) button.focus();
              }}
            />
          ))}
        </div>
      </div>
      <div
        className="grid text-center font-mono text-[10px] text-muted-foreground"
        style={grid}
        aria-hidden="true"
      >
        {current.map((p, i) => (
          <span key={label(p)}>
            {i % Math.ceil(n / 7) === 0 ? (p.hour ?? dayLabel(p.day)) : ''}
          </span>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
        <span>
          {currentLabel} {inspect(current[active])}
        </span>
        {compare && (
          <span className="text-muted-foreground">
            {previousLabel} {inspect(previous[active])}{' '}
            {delta &&
              `· ${metric === 'tokens' ? 'Token' : metric === 'cost' ? '费用' : '请求'} ${delta}`}
          </span>
        )}
      </div>
    </div>
  );
}

function Legend({
  className,
  label,
  pressed,
  onClick,
}: {
  className: string;
  label: string;
  pressed: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        'flex items-center gap-1 rounded px-0.5 transition-opacity',
        pressed ? 'opacity-100' : 'opacity-40'
      )}
    >
      <span className={cn('inline-block h-2.5 w-2.5 rounded-sm', className)} />
      {label}
    </button>
  );
}

export function MetricToggle({
  value,
  onChange,
}: {
  value: Metric;
  onChange: (m: Metric) => void;
}) {
  const { t } = useI18n();
  const items: Array<{ id: Metric; label: string }> = [
    { id: 'tokens', label: t('Token') },
    { id: 'messages', label: '请求' },
    { id: 'cost', label: t('Cost') },
  ];
  return (
    <div className="flex rounded-md bg-muted p-0.5">
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          aria-pressed={value === item.id}
          onClick={() => onChange(item.id)}
          className={cn(
            'rounded px-2 py-0.5 text-[11px] transition-colors',
            value === item.id
              ? 'bg-background text-foreground shadow-sm'
              : 'text-muted-foreground hover:text-foreground'
          )}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}
