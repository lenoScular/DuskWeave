import type { ModelPricing, PricingTable } from './pricing';

/** 用量统计跨进程传输类型。数据源为本应用的 pi session jsonl，费用为 Main 侧按 catalog 估算。 */

export const USAGE_RANGE_DAYS = [1, 7, 30, 90] as const;
export type UsageRangeDays = (typeof USAGE_RANGE_DAYS)[number];

export function isUsageRangeDays(value: unknown): value is UsageRangeDays {
  return USAGE_RANGE_DAYS.some((days) => days === value);
}

export interface UsageRecord {
  actor?: { id: string; name: string };
  /** jsonl 行 id；fork 复制同一行时全局只计一次 */
  id: string;
  /** assistant 消息时间戳（ms） */
  ts: number;
  model: string;
  provider: string;
  /** cwd basename；缺失为 '' */
  project: string;
  sessionId: string;
  /** 未命中输入 */
  input: number;
  /** 含 reasoning */
  output: number;
  cacheRead: number;
  cacheWrite: number;
  reasoning: number;
}

export interface UsageMetrics {
  /** 有定价模型的费用之和；一条也定价不到时为 null */
  cost: number | null;
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  /** input + output + cacheRead + cacheWrite */
  tokens: number;
  /** 每条去重后的模型请求计一次，含独立记账的辅助调用 */
  messages: number;
}

export interface UsageTotals extends UsageMetrics {
  sessions: number;
  activeMs: number;
}

export interface UsageDailyPoint {
  /** YYYY-MM-DD，本地时区 */
  day: string;
  input: number;
  output: number;
  /** cacheRead + cacheWrite */
  cache: number;
  cost: number | null;
}

export interface UsageTrendPoint extends UsageMetrics {
  /** 本地日期，首尾均包含；按小时展示时为同一天 */
  day: string;
  until: string;
  hour?: number;
}

export interface UsageModelRow extends UsageMetrics {
  model: string;
  /** 已经 Main 归一的服务商显示名，不能使用原始运行时身份 */
  providers: string[];
  /** tokens 占比 0..1 */
  share: number;
  /** 有效单价 $/M；无价为 null */
  pricing: ModelPricing | null;
}

export interface UsageProject {
  /** Main 下发的不透明标识。筛选时只回传此键，不传显示名或路径。 */
  key: string;
  name: string;
}

export interface UsageProjectRow extends UsageMetrics {
  key: string;
  project: string;
  sessions: number;
}

export interface UsageBreakdown extends UsageMetrics {
  key: string;
  name: string;
}
export interface UsageSummary {
  /** 以所有去重记录建立选项，切换时段或筛选到空集仍可切回。 */
  projects: UsageProject[];
  projectKey?: string;
  byProvider: UsageBreakdown[];
  byAgent: UsageBreakdown[];
  days: UsageRangeDays;
  /** [rangeStart, rangeEnd)，ms */
  rangeStart: number;
  rangeEnd: number;
  totals: UsageTotals;
  /** 紧邻的上一个等长周期 */
  previous: UsageTotals;
  /** 恰好 days 个点，升序，无数据日补零 */
  daily: UsageDailyPoint[];
  /** 1 天按当地钟点，7 / 30 天按日，90 天按连续三日，两期逐项对齐。 */
  trend: { current: UsageTrendPoint[]; previous: UsageTrendPoint[] };
  /** 7×24，[weekday(0=周日)][hour]，值为 tokens */
  heatmap: number[][];
  byModel: UsageModelRow[];
  byProject: UsageProjectRow[];
  /** 周期内有 token 消耗但无定价的模型 id */
  unpricedModels: string[];
  /** 本次估算用的有效单价表（catalog + 覆盖） */
  pricing: PricingTable;
}

export type UsageSummaryResult = { ok: true; summary: UsageSummary } | { ok: false; error: string };
