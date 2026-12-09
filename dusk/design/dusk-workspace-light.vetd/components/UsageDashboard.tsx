import { type CSSProperties, useId, useState } from 'react';
import { Link } from 'react-router';
import './usageDashboard.css';

const scopes = ['全部项目', 'LostInDeepCloud', '林地视觉', '临时会话'] as const;
const ranges = [1, 7, 30, 90] as const;
const models = [
  { name: 'GPT‑5 mini', provider: 'OpenAI', rates: [.32, 1.52, .08] },
  { name: 'Claude Sonnet 4.5', provider: 'Anthropic', rates: [1.8, 8.2, .34] },
  { name: 'Gemini 2.5 Pro', provider: 'Google', rates: [.92, 3.4, .19] },
  { name: 'GPT‑5.2', provider: 'OpenAI', rates: [1.6, 6.4, .27] },
] as const;
const partners = [
  { name: '云深', kind: '传奇', weight: .33 },
  { name: '开发第一集群', kind: '集群', weight: .30 },
  { name: '设计集群', kind: '集群', weight: .21 },
  { name: '不知', kind: '传奇', weight: .16 },
] as const;

type Usage = { input: number; output: number; cache: number; requests: number; cost: number };
const zero: Usage = { input: 0, output: 0, cache: 0, requests: 0, cost: 0 };
const sum = (a: Usage, b: Usage): Usage => ({
  input: a.input + b.input, output: a.output + b.output,
  cache: a.cache + b.cache, requests: a.requests + b.requests, cost: a.cost + b.cost,
});
const tokens = ({ input, output, cache }: Usage) => input + output + cache;
const count = new Intl.NumberFormat('zh-CN');
const compact = new Intl.NumberFormat('zh-CN', { notation: 'compact', maximumFractionDigits: 1 });
const dateLabel = (d: Date) => `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
const fullDate = (d: Date) => `${d.getUTCMonth() + 1} 月 ${d.getUTCDate()} 日`;
const hourLabel = (d: Date) => `${String(d.getUTCHours()).padStart(2, '0')}:00`;
const money = (value: number) => `$${value.toFixed(2)}`;
const percent = (part: number, whole: number) => whole ? part / whole * 100 : 0;
const cacheShare = (usage: Usage) => percent(usage.cache, usage.input + usage.cache);
const composition = [
  { key: 'input', label: '输入', tone: 'input' },
  { key: 'output', label: '输出', tone: 'output' },
  { key: 'cache', label: '缓存读取', tone: 'cache' },
] as const;
const measures = [
  { key: 'tokens', label: 'Token', value: tokens, format: compact.format },
  { key: 'requests', label: '请求', value: (u: Usage) => u.requests, format: count.format },
  { key: 'cost', label: '费用', value: (u: Usage) => u.cost, format: money },
] as const;
const dimensions = [
  { key: 'model', label: '按模型' },
  { key: 'provider', label: '按服务商' },
  { key: 'project', label: '按项目' },
  { key: 'partner', label: '按伙伴' },
] as const;
type Dimension = (typeof dimensions)[number]['key'];
type Measure = (typeof measures)[number]['key'];
type SortKey = 'tokens' | 'requests' | 'cost';
type Day = { date: Date; until: Date; usage: Usage };

const end = Date.UTC(2026, 11, 7);
const dayMs = 86_400_000;
const rhythm = [.42, .49, .52, .6, .65, .58, .55, .61, .74, .81, .83, .72, .68, .76, .91, 1.02, .93, .83, .75, .7, .73, .85, .91, .84, .78, .9, .96, .87, .84, .94];

// 原型的确定性示例数据。模型费率、分工和项目用量不来自用户或供应商。
const demo = Array.from({ length: 180 }, (_, i) => {
  const date = new Date(end - (179 - i) * dayMs);
  const entries = scopes.slice(1).flatMap((scope, s) => models.flatMap((model, m) => partners.map((partner, p) => {
    const phase = (i + 3 * s + m) % rhythm.length;
    const mix = .88 + .20 * Math.sin(i / (3.6 + m) + s + p * 1.4);
    const volume = rhythm[phase] * mix * (.58 + i / 290) * [1, .46, .21][s] * [1, .73, .42, .26][m] * partner.weight;
    const input = Math.round(volume * (64_000 + m * 2_700));
    const output = Math.round(volume * (11_800 + m * 3_100 + s * 1_230 + p * 430));
    const cache = Math.round(volume * (32_000 + s * 4_700 - m * 1_480));
    const requests = Math.max(1, Math.round(29 * volume + (p === m ? 2 : 0)));
    const cost = (input * model.rates[0] + output * model.rates[1] + cache * model.rates[2]) / 1_000_000;
    return { scope, model, partner, input, output, cache, requests, cost };
  })));
  return { date, entries };
});

// 把示例日总量分配到各小时，保留整数请求数和 Token，并与其他范围共用同一日总量。
function demoHours(date: Date, usage: Usage, offset: number): Day[] {
  const profile = [1.4, 1.1, .8, .6, .6, .9, 1.3, 2.1, 3.8, 5.2, 6.3, 5.5, 4.2, 5.1, 6.8, 7.0, 6.1, 4.9, 4.1, 4.5, 5.2, 4.0, 2.8, 2.0];
  const weights = profile.map((_, hour) => profile[(hour + offset) % profile.length]);
  const weightTotal = weights.reduce((total, weight) => total + weight, 0);
  let consumed = 0;
  return weights.map((weight, hour) => {
    const from = consumed / weightTotal;
    consumed += weight;
    const to = hour === weights.length - 1 ? 1 : consumed / weightTotal;
    const portion = (total: number) => Math.round(total * to) - Math.round(total * from);
    const time = new Date(date.getTime() + hour * 3_600_000);
    return {
      date: time, until: time,
      usage: { input: portion(usage.input), output: portion(usage.output), cache: portion(usage.cache), requests: portion(usage.requests), cost: usage.cost * (to - from) },
    };
  });
}

function Icon({ name }: { name: string }) {
  return <span className={`${name} usage-icon`} aria-hidden="true" />;
}

function Segment<T extends string | number>({ label, items, value, onChange }: {
  label: string; items: readonly { key: T; label: string }[]; value: T; onChange: (value: T) => void;
}) {
  return (
    <div className="usage-segment" role="group" aria-label={label} style={{
      '--segment-count': items.length,
      '--segment-active': items.findIndex((item) => item.key === value),
    } as CSSProperties}>
      <span className="usage-segment-lens" aria-hidden="true" />
      {items.map((item) => <button type="button" key={item.key} aria-pressed={item.key === value} onClick={() => onChange(item.key)}>{item.label}</button>)}
    </div>
  );
}

function Delta({ now, previous, points = false }: { now: number; previous: number; points?: boolean }) {
  const raw = points ? now - previous : previous ? (now / previous - 1) * 100 : 0;
  const change = Math.round(raw * 10) / 10;
  return <strong className="usage-delta" data-direction={change > 0 ? 'up' : change < 0 ? 'down' : undefined}>
    {change > 0 ? '+' : change < 0 ? '−' : ''}{Math.abs(change).toFixed(1)}{points ? ' 个百分点' : '%'}
  </strong>;
}

export function UsageDashboard() {
  const [range, setRange] = useState<(typeof ranges)[number]>(1);
  const [scope, setScope] = useState<(typeof scopes)[number]>(scopes[0]);
  const [measure, setMeasure] = useState<Measure>('tokens');
  const [compare, setCompare] = useState(true);
  const [dimension, setDimension] = useState<Dimension>('model');
  const [sort, setSort] = useState<SortKey>('tokens');

  const byScope = (entry: { scope: string }) => scope === scopes[0] || entry.scope === scope;
  const hourly = range === 1;
  const current = demo.slice(-range);
  const earlier = demo.slice(-range * 2, -range);
  const entries = current.flatMap((day) => day.entries).filter(byScope);
  const total = entries.reduce(sum, zero);
  const previous = earlier.flatMap((day) => day.entries).filter(byScope).reduce(sum, zero);
  const groupDays = (source: typeof demo): Day[] => {
    const size = range === 90 ? 3 : 1;
    return Array.from({ length: range / size }, (_, i) => {
      const chunk = source.slice(i * size, (i + 1) * size);
      return { date: chunk[0].date, until: chunk[chunk.length - 1].date, usage: chunk.flatMap((day) => day.entries).filter(byScope).reduce(sum, zero) };
    });
  };
  const groups = new Map<string, { name: string; detail: string; usage: Usage }>();
  for (const entry of entries) {
    const [name, detail] = dimension === 'model' ? [entry.model.name, entry.model.provider]
      : dimension === 'provider' ? [entry.model.provider, '模型服务商']
      : dimension === 'project' ? [entry.scope, entry.scope === '临时会话' ? '不绑定项目' : '本地项目']
      : [entry.partner.name, entry.partner.kind];
    groups.set(name, { name, detail, usage: sum(groups.get(name)?.usage ?? zero, entry) });
  }
  const sortedValue = (usage: Usage) => sort === 'tokens' ? tokens(usage) : usage[sort];
  const rows = [...groups.values()].sort((a, b) => sortedValue(b.usage) - sortedValue(a.usage));
  const period = hourly ? '今日' : `${dateLabel(current[0].date)} – ${dateLabel(current.at(-1)!.date)}`;
  const trend = hourly ? demoHours(current[0].date, total, 0) : groupDays(current);
  const priorTrend = hourly ? demoHours(earlier[0].date, previous, 1) : groupDays(earlier);

  return (
    <main className="usage-dashboard" aria-labelledby="usage-title">
      <header className="usage-top">
        <nav aria-label="当前位置"><Link to="/models">基础配置</Link><Icon name="icon-[lucide--chevron-right]" /><span aria-current="page">用量统计</span></nav>
        <span className="usage-demo"><i aria-hidden="true" />示例数据</span>
      </header>
      <div className="usage-scroll">
        <div className="usage-content">
          <div className="usage-heading">
            <div><h1 id="usage-title">用量统计</h1><p>看清模型用量、费用和消耗来源。</p></div>
            <div className="usage-filters">
              <label className="usage-select">
                <Icon name="icon-[lucide--folder-open]" />
                <select aria-label="按项目筛选" value={scope} onChange={(event) => setScope(scopes.find((name) => name === event.target.value) ?? scopes[0])}>
                  {scopes.map((name) => <option key={name}>{name}</option>)}
                </select>
                <Icon name="icon-[lucide--chevron-down]" />
              </label>
              <Segment label="统计时段" items={ranges.map((key) => ({ key, label: key === 1 ? '今日' : `近 ${key} 天` }))} value={range} onChange={setRange} />
            </div>
          </div>

          <section className="usage-glass usage-summary" aria-label="用量概览">
            {[
              { label: '总 Token', value: compact.format(tokens(total)), now: tokens(total), before: tokens(previous), icon: 'icon-[lucide--layers-3]' },
              { label: '请求次数', value: count.format(total.requests), now: total.requests, before: previous.requests, icon: 'icon-[lucide--activity]' },
              { label: '估算费用', value: money(total.cost), now: total.cost, before: previous.cost, unit: 'USD', icon: 'icon-[lucide--circle-dollar-sign]' },
              { label: '缓存读取占比', value: `${cacheShare(total).toFixed(1)}%`, now: cacheShare(total), before: cacheShare(previous), points: true, icon: 'icon-[lucide--database]' },
            ].map((metric) => <article className="usage-metric" key={metric.label}>
              <p className="usage-metric-label"><Icon name={metric.icon} />{metric.label}</p>
              <p className="usage-metric-value">{metric.value}{metric.unit && <small>{metric.unit}</small>}</p>
              <p className="usage-metric-note"><Delta now={metric.now} previous={metric.before} points={metric.points} /> <span>{hourly ? '较昨日' : `较前 ${range} 天`}</span></p>
            </article>)}
          </section>

          <div className="usage-analysis">
            <section className="usage-glass usage-trend" aria-labelledby="usage-trend-title">
              <div className="usage-card-heading">
                <div><h2 id="usage-trend-title">用量趋势</h2><p>{period} · {hourly ? '按小时汇总' : range === 90 ? '每 3 天汇总' : '每日汇总'}</p></div>
                <Segment label="趋势指标" items={measures} value={measure} onChange={setMeasure} />
              </div>
              <TrendChart key={`${range}-${scope}-${measure}`} current={trend} previous={priorTrend} measure={measure} compare={compare} hourly={hourly} />
              <div className="usage-chart-footer">
                <span className="usage-legend"><i aria-hidden="true" />{hourly ? '今日' : '本期'}</span>
                <label className="usage-compare"><input type="checkbox" checked={compare} onChange={(event) => setCompare(event.target.checked)} /><i aria-hidden="true" />{hourly ? '对比昨日' : '对比上期'}</label>
              </div>
            </section>

            <section className="usage-glass usage-mix" aria-labelledby="usage-mix-title">
              <div className="usage-card-heading"><div><h2 id="usage-mix-title">Token 构成</h2><p>按输入、输出和缓存读取拆分</p></div><Icon name="icon-[lucide--chart-pie]" /></div>
              <div className="usage-ring" aria-hidden="true" style={{ '--input-stop': `${percent(total.input, tokens(total))}%`, '--output-stop': `${percent(total.input + total.output, tokens(total))}%` } as CSSProperties}>
                <div><strong>{compact.format(tokens(total))}</strong><small>总 Token</small></div>
              </div>
              <ul className="usage-mix-list">
                {composition.map(({ key, label, tone }) => <li key={key}><i data-tone={tone} /><span>{label}</span><strong>{compact.format(total[key])}</strong><small>{percent(total[key], tokens(total)).toFixed(1)}%</small></li>)}
              </ul>
            </section>
          </div>

          <section className="usage-glass usage-breakdown" aria-labelledby="usage-breakdown-title">
            <div className="usage-card-heading">
              <div><h2 id="usage-breakdown-title">用量明细</h2><p>{scope} · {rows.length} 项</p></div>
              <Segment label="统计维度" items={dimensions} value={dimension} onChange={setDimension} />
            </div>
            <div className="usage-table-scroll" role="region" aria-label="用量明细表格" tabIndex={0}>
              <table>
                <thead><tr>
                  <th scope="col">{dimension === 'model' ? '模型 / 服务商' : dimension === 'provider' ? '服务商' : dimension === 'project' ? '项目' : '伙伴 / 类型'}</th>
                  <SortColumn label="请求" column="requests" sort={sort} onSort={setSort} />
                  <SortColumn label="总 Token" column="tokens" sort={sort} onSort={setSort} />
                  <th scope="col">输入 / 输出</th><th scope="col">缓存读取</th>
                  <SortColumn label="估算费用" column="cost" sort={sort} onSort={setSort} />
                </tr></thead>
                <tbody>{rows.map(({ name, detail, usage }) => <tr key={name}>
                  <th scope="row"><strong>{name}</strong><small>{detail}</small></th>
                  <td>{count.format(usage.requests)}</td><td className="usage-row-total">{compact.format(tokens(usage))}</td>
                  <td>{compact.format(usage.input)} <span>/</span> {compact.format(usage.output)}</td>
                  <td>{compact.format(usage.cache)}</td><td>{money(usage.cost)}</td>
                </tr>)}</tbody>
              </table>
            </div>
          </section>
          <p className="usage-footnote"><Icon name="icon-[lucide--info]" />示例数据。费用按示例费率估算，不代表供应商账单。</p>
        </div>
      </div>
    </main>
  );
}

function SortColumn({ label, column, sort, onSort }: { label: string; column: SortKey; sort: SortKey; onSort: (key: SortKey) => void }) {
  return <th scope="col" aria-sort={sort === column ? 'descending' : undefined}>
    <button type="button" onClick={() => onSort(column)} aria-label={`按${label}从高到低排序`}>
      {label}{sort === column && <Icon name="icon-[lucide--arrow-down]" />}
    </button>
  </th>;
}

function TrendChart({ current, previous, measure, compare, hourly }: { current: Day[]; previous: Day[]; measure: Measure; compare: boolean; hourly: boolean }) {
  const fill = useId();
  const [selected, setSelected] = useState(current.length - 1);
  const [hover, setHover] = useState<number>();
  const { label, value, format } = measures.find((item) => item.key === measure)!;
  const upper = Math.max(...current.map((day) => value(day.usage)), ...(compare ? previous.map((day) => value(day.usage)) : []), .001);
  const magnitude = 10 ** Math.floor(Math.log10(upper / 3));
  const step = ([1, 1.5, 2, 2.5, 5, 10].find((n) => n * magnitude * 3 >= upper) ?? 10) * magnitude;
  const width = 700;
  const height = 150;
  const point = (day: Day, i: number) => ({ x: (i + .5) * width / current.length, y: height * (1 - value(day.usage) / (step * 3)) });
  const series = current.map(point);
  const prior = previous.map(point);
  // 平滑但不越过采样值：每段只在相邻点的高低范围内变化。
  const line = (points: typeof series) => points.map((p, i) => {
    if (!i) return `M${p.x},${p.y}`;
    const from = points[i - 1];
    const mid = (from.x + p.x) / 2;
    return `C${mid},${from.y} ${mid},${p.y} ${p.x},${p.y}`;
  }).join(' ');
  const trace = line(series);
  const active = hover ?? selected;
  const inspected = current[active];
  const inspectedPrior = previous[active];
  const tickLabel = hourly ? hourLabel : dateLabel;
  const inspectedLabel = hourly ? `今日 ${hourLabel(inspected.date)}`
    : inspected.date === inspected.until ? fullDate(inspected.date) : `${dateLabel(inspected.date)} – ${dateLabel(inspected.until)}`;

  return <>
    <div className="usage-chart" role="group" aria-label={`${label}趋势图，可用左右方向键查看各时段`} onMouseLeave={() => setHover(undefined)}>
      <div className="usage-axis" aria-hidden="true">{[3, 2, 1, 0].map((n) => <span key={n}>{format(step * n)}</span>)}</div>
      <div className="usage-plot">
        <div className="usage-gridlines" aria-hidden="true"><i /><i /><i /><i /></div>
        <svg className="usage-line-chart" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
          <defs><linearGradient id={fill} x2="0%" y2="100%"><stop offset="0%" className="usage-fill-start" /><stop offset="100%" className="usage-fill-end" /></linearGradient></defs>
          <path fill={`url(#${fill})`} d={`${trace} L${series.at(-1)!.x},${height} L${series[0].x},${height} Z`} />
          {compare && <path className="usage-trace usage-trace-prior" d={line(prior)} vectorEffect="non-scaling-stroke" />}
          <path className="usage-trace usage-trace-current" d={trace} vectorEffect="non-scaling-stroke" />
        </svg>
        <div className="usage-crosshair" aria-hidden="true" style={{ left: `${series[active].x / width * 100}%` }}><i style={{ top: `${series[active].y / height * 100}%` }} /></div>
        <div className="usage-chart-points" style={{ '--point-count': series.length } as CSSProperties}>
          {current.map((day, i) => <button key={day.date.getTime()} type="button" tabIndex={i === selected ? 0 : -1} aria-pressed={i === selected}
            aria-label={`${tickLabel(day.date)}${day.date !== day.until ? ` 至 ${tickLabel(day.until)}` : ''}，${label} ${format(value(day.usage))}`}
            onMouseEnter={() => setHover(i)} onFocus={() => { setSelected(i); setHover(undefined); }} onClick={() => setSelected(i)}
            onKeyDown={(event) => {
              const next = event.key === 'Home' ? 0 : event.key === 'End' ? current.length - 1
                : event.key === 'ArrowLeft' ? Math.max(0, i - 1) : event.key === 'ArrowRight' ? Math.min(current.length - 1, i + 1) : null;
              if (next === null) return;
              event.preventDefault();
              (event.currentTarget.parentElement?.children[next] as HTMLButtonElement | undefined)?.focus();
            }} />)}
        </div>
        <div className="usage-xlabels" aria-hidden="true">
          {Array.from({ length: 4 }, (_, tick) => Math.round(tick * (current.length - 1) / 3)).map((i) => <span key={i}>{tickLabel(current[i].date)}</span>)}
        </div>
      </div>
    </div>
    <div className="usage-inspect" aria-label="所选时段用量">
      <span className="usage-inspect-date">{inspectedLabel}</span>
      <span><strong>{count.format(tokens(inspected.usage))}</strong> Token</span>
      <span><strong>{count.format(inspected.usage.requests)}</strong> 次请求</span>
      <span><strong>{money(inspected.usage.cost)}</strong> 估算费用</span>
      {compare && <span className="usage-inspect-delta">{hourly ? '较昨日同小时' : '较上期'} <Delta now={value(inspected.usage)} previous={value(inspectedPrior.usage)} /></span>}
    </div>
  </>;
}
