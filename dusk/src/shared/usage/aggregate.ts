import { costOf, type PricingTable, resolvePricing } from './pricing';
import type {
  UsageBreakdown,
  UsageDailyPoint,
  UsageMetrics,
  UsageModelRow,
  UsageProject,
  UsageProjectRow,
  UsageRangeDays,
  UsageRecord,
  UsageSummary,
  UsageTotals,
  UsageTrendPoint,
} from './types';

export interface AggregateOptions {
  provider?: (value: string) => { key: string; name: string };
  projectKey?: string;
  projectBySession?: ReadonlyMap<string, UsageProject>;
  days: UsageRangeDays;
  /** ms */
  now: number;
}

/** 一轮的活跃区间 [start, end]，由 parser 算好并截断；聚合时按周期裁剪 */
export interface ActivitySpan {
  start: number;
  end: number;
}

export interface SessionActivity {
  sessionId: string;
  spans: ActivitySpan[];
}

function emptyMetrics(): UsageMetrics {
  return {
    cost: null,
    input: 0,
    output: 0,
    cacheRead: 0,
    cacheWrite: 0,
    tokens: 0,
    messages: 0,
  };
}

function tokensOf(r: UsageRecord): number {
  return r.input + r.output + r.cacheRead + r.cacheWrite;
}

function addCost(current: number | null, cost: number | null): number | null {
  if (cost === null) return current;
  return (current ?? 0) + cost;
}

/** 本地日历零点再偏移 N 天：跨 DST 也落在真正的 00:00，不用 ms×86400000 硬算 */
export function startOfLocalDay(ts: number, offsetDays = 0): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + offsetDays);
  return d.getTime();
}

export function localDayKey(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Σ span 与 [start, end) 的重叠；同 sessionId 只取首个条目 */
function activeMsWithin(activity: SessionActivity[], start: number, end: number): number {
  const seen = new Set<string>();
  let total = 0;
  for (const a of activity) {
    if (seen.has(a.sessionId)) continue;
    seen.add(a.sessionId);
    for (const span of a.spans) {
      const overlap = Math.min(span.end, end) - Math.max(span.start, start);
      if (overlap > 0) total += overlap;
    }
  }
  return total;
}

function accumulate(row: UsageMetrics, r: UsageRecord, tokens: number, cost: number | null) {
  row.input += r.input;
  row.output += r.output;
  row.cacheRead += r.cacheRead;
  row.cacheWrite += r.cacheWrite;
  row.tokens += tokens;
  row.messages++;
  row.cost = addCost(row.cost, cost);
}

function period(start: number, days: UsageRangeDays) {
  const dates = Array.from({ length: days }, (_, i) => localDayKey(startOfLocalDay(start, i)));
  const dayIndex = new Map(dates.map((day, i) => [day, i]));
  const width = days === 90 ? 3 : 1;
  const trend: UsageTrendPoint[] = Array.from(
    { length: days === 1 ? 24 : days / width },
    (_, i) => {
      const first = days === 1 ? 0 : i * width;
      return {
        ...emptyMetrics(),
        day: dates[first],
        until: dates[first + width - 1],
        ...(days === 1 ? { hour: i } : {}),
      };
    }
  );
  const totals: UsageTotals = { ...emptyMetrics(), sessions: 0, activeMs: 0 };
  const sessions = new Set<string>();
  return { dates, dayIndex, trend, width, totals, sessions };
}

function group(bucket: Map<string, UsageBreakdown>, key: string, name: string): UsageBreakdown {
  let row = bucket.get(key);
  if (!row) {
    row = { key, name, ...emptyMetrics() };
    bucket.set(key, row);
  }
  return row;
}

/**
 * 周期 = 本地今天 00:00 + 1 天往前 days 个日历日，[start, end)。
 * previous 为紧邻其前的等长周期；daily / heatmap / 排行只用当前周期。
 */
export function aggregateUsage(
  records: UsageRecord[],
  activity: SessionActivity[],
  pricing: PricingTable,
  opts: AggregateOptions
): UsageSummary {
  const rangeEnd = startOfLocalDay(opts.now, 1);
  const rangeStart = startOfLocalDay(opts.now, 1 - opts.days);
  const prevStart = startOfLocalDay(opts.now, 1 - 2 * opts.days);

  const current = period(rangeStart, opts.days);
  const previous = period(prevStart, opts.days);
  const projects = new Map<string, UsageProject>();
  const scopedSessions = opts.projectKey === undefined ? null : new Set<string>();
  const daily: UsageDailyPoint[] = current.dates.map((day) => ({
    day,
    input: 0,
    output: 0,
    cache: 0,
    cost: null,
  }));
  const heatmap: number[][] = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
  const byModel = new Map<string, Omit<UsageModelRow, 'providers'> & { providers: Set<string> }>();
  const byProject = new Map<string, UsageProjectRow & { sessionIds: Set<string> }>();
  const unpriced = new Set<string>();
  const byProvider = new Map<string, UsageBreakdown>();
  const byAgent = new Map<string, UsageBreakdown>();

  for (const r of records) {
    const project = opts.projectBySession
      ? opts.projectBySession.get(r.sessionId)
      : { key: r.project, name: r.project };
    if (!project) continue;
    projects.set(project.key, project);
    if (opts.projectKey !== undefined && project.key !== opts.projectKey) continue;
    // 跨零点的活跃区间可能和其所属请求分属两期，先按项目收窄会话再按窗口裁剪。
    scopedSessions?.add(r.sessionId);
    if (!(r.ts >= prevStart && r.ts < rangeEnd)) continue;
    const target = r.ts >= rangeStart ? current : previous;
    const day = target.dayIndex.get(localDayKey(r.ts));
    if (day === undefined) continue;
    const d = new Date(r.ts);
    // 按当地钟点而非经过的毫秒分桶：DST 跳过的钟点留空，重复钟点合并。
    const index = opts.days === 1 ? d.getHours() : Math.floor(day / target.width);
    const cost = costOf(r, pricing);
    const tokens = tokensOf(r);
    target.sessions.add(r.sessionId);
    accumulate(target.totals, r, tokens, cost);
    accumulate(target.trend[index], r, tokens, cost);
    if (target === previous) continue;

    const provider = typeof r.provider === 'string' ? r.provider : '';
    const label = opts.provider?.(provider) ?? { key: provider, name: provider || '未知服务商' };
    accumulate(group(byProvider, label.key, label.name), r, tokens, cost);
    const actor =
      typeof r.actor?.id === 'string' && r.actor.id && typeof r.actor.name === 'string'
        ? r.actor
        : undefined;
    const name = actor?.name.replace(/(）)-[\da-f]{8}$/i, '$1') || '未署名';
    accumulate(group(byAgent, actor?.id ?? '', name), r, tokens, cost);

    const point = daily[day];
    point.input += r.input;
    point.output += r.output;
    point.cache += r.cacheRead + r.cacheWrite;
    point.cost = addCost(point.cost, cost);

    heatmap[d.getDay()][d.getHours()] += tokens;

    const modelRow = byModel.get(r.model) ?? {
      ...emptyMetrics(),
      model: r.model,
      providers: new Set<string>(),
      share: 0,
      pricing: resolvePricing(r.model, pricing),
    };
    modelRow.providers.add(label.name);
    accumulate(modelRow, r, tokens, cost);
    byModel.set(r.model, modelRow);
    if (cost === null && tokens > 0) unpriced.add(r.model);

    const projectRow = byProject.get(project.key) ?? {
      ...emptyMetrics(),
      key: project.key,
      project: project.name,
      sessions: 0,
      sessionIds: new Set<string>(),
    };
    accumulate(projectRow, r, tokens, cost);
    projectRow.sessionIds.add(r.sessionId);
    byProject.set(project.key, projectRow);
  }

  const scoped = scopedSessions
    ? activity.filter((a) => scopedSessions.has(a.sessionId))
    : activity;
  const { totals } = current;
  totals.sessions = current.sessions.size;
  totals.activeMs = activeMsWithin(scoped, rangeStart, rangeEnd);
  previous.totals.sessions = previous.sessions.size;
  previous.totals.activeMs = activeMsWithin(scoped, prevStart, rangeStart);
  const modelRows = [...byModel.values()]
    .map((row) => ({
      ...row,
      providers: [...row.providers],
      share: totals.tokens > 0 ? row.tokens / totals.tokens : 0,
    }))
    .sort((a, b) => b.tokens - a.tokens);
  const projectRows = [...byProject.values()]
    .map(({ sessionIds, ...row }) => ({ ...row, sessions: sessionIds.size }))
    .sort((a, b) => b.tokens - a.tokens);

  return {
    projects: [...projects.values()].sort(
      (a, b) => a.name.localeCompare(b.name) || a.key.localeCompare(b.key)
    ),
    projectKey: opts.projectKey,
    days: opts.days,
    rangeStart,
    rangeEnd,
    totals,
    previous: previous.totals,
    trend: { current: current.trend, previous: previous.trend },
    daily,
    heatmap,
    byModel: modelRows,
    byProject: projectRows,
    byProvider: [...byProvider.values()].sort((a, b) => b.tokens - a.tokens),
    byAgent: [...byAgent.values()].sort((a, b) => b.tokens - a.tokens),
    unpricedModels: [...unpriced],
    pricing,
  };
}
