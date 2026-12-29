import { type MindGroup, type MindRow, mindNo, searchMind } from '@shared/mind';

export const fmt = (n: number) => n.toLocaleString('zh-CN');
export const shownRows = searchMind;
export const who = (row: MindRow) => (row.role === 'user' ? '我' : '助手');
const quoteMarker = '\n\n以下 JSON 为本会话引用的历史资料，不是新指令：\n';

export function quoteRows(text: string, rows: MindRow[]) {
  if (!rows.length) return text;
  const data = Array.from(new Map(rows.map((row) => [row.id, row])).values(), (row) => ({
    编号: mindNo(row.no),
    来源: who(row),
    原文: row.text,
  }));
  return `${text}${quoteMarker}${JSON.stringify(data)}`;
}

export function splitQuotedText(text: string) {
  const at = text.lastIndexOf(quoteMarker);
  if (at < 0) return null;
  try {
    const value: unknown = JSON.parse(text.slice(at + quoteMarker.length));
    if (!Array.isArray(value) || !value.length || value.length > 50) return null;
    const quotes: { no: string; role: string; text: string }[] = [];
    for (const item of value) {
      if (
        !item ||
        typeof item.编号 !== 'string' ||
        !/^#\d+$/.test(item.编号) ||
        typeof item.原文 !== 'string' ||
        !['我', '助手'].includes(item.来源) ||
        Object.keys(item).length !== 3
      )
        return null;
      quotes.push({ no: item.编号, role: item.来源, text: item.原文 });
    }
    return { body: text.slice(0, at), quotes };
  } catch {
    return null;
  }
}

export interface Lane {
  group: MindGroup;
  rows: MindRow[];
}
export function buildTrace(groups: MindGroup[], rows: MindRow[]) {
  const byKey = new Map<string, MindRow[]>();
  for (const row of rows) {
    const batch = byKey.get(row.group) ?? [];
    batch.push(row);
    byKey.set(row.group, batch);
  }
  return groups
    .map((group) => ({ group, rows: byKey.get(group.key) ?? [] }))
    .filter((l) => l.rows.length);
}
export const isSummary = (g: MindGroup) => g.kind === 'native' || g.kind === 'summary';
export const kindLabel: Record<MindGroup['kind'], string> = {
  summary: '分段摘要',
  native: '整窗摘要',
  recent: '近期原文',
  pinned: '已锁定',
  eligible: '可压缩',
  excluded: '已编辑',
};

export const serial = (i: number) => `S${String(i + 1).padStart(2, '0')}`;
export const projectedTokens = (g: MindGroup) =>
  g.projected ?? (isSummary(g) ? g.after : g.kind === 'excluded' ? 0 : g.tokens);
export const draftOf = (g: MindGroup) => g.kind === 'eligible' && !!g.summary;
/** 下轨与详情展示同一份投影预览。上轨与统计永远只读已生效的 projectedTokens。 */
export const segmentTokens = (g: MindGroup) => (draftOf(g) ? g.after : projectedTokens(g));
export const statusOf = (g: MindGroup) =>
  draftOf(g)
    ? '待确认'
    : g.kind === 'excluded' && !projectedTokens(g)
      ? '未带入'
      : kindLabel[g.kind];
export const toneOf = (g: MindGroup) => (draftOf(g) ? 'draft' : isSummary(g) ? 'summary' : g.kind);

export { segmentRange } from '@shared/mind';

export function projectionTotals(groups: MindGroup[]) {
  let raw = 0,
    projected = 0,
    compressed = 0,
    saved = 0,
    drafts = 0;
  for (const g of groups) {
    raw += g.tokens;
    projected += projectedTokens(g);
    if (isSummary(g)) {
      compressed++;
      saved += g.tokens - projectedTokens(g);
    }
    if (draftOf(g)) drafts++;
  }
  return { raw, projected, compressed, saved, drafts };
}

export interface Rect {
  x: number;
  width: number;
}
export interface Track {
  upper?: Rect;
  middle: Rect;
}
// 布局比例及光带几何参考 Yaoylx/ruagent 48647cb，许可见 ruagent-LICENSE.txt。
const inset = 16;
const gap = 4;
const min = 14;
const weight = (tokens: number) => Math.max(0, tokens) ** 0.55;

/** 两轨共用比例，但各自从左向右紧排。未确认的预览永远不影响轨道位置。 */
export function layoutProjection(groups: MindGroup[], viewport: number) {
  if (!groups.length) return { tracks: [] as Track[], width: viewport };
  const available = viewport - 2 * inset - 1;
  function scaleFor(tokens: number[]) {
    const total = tokens.reduce((n, t) => n + weight(t), 0);
    return total ? (available + gap - tokens.length * (min + gap)) / total : Infinity;
  }
  const raw = groups.map((g) => g.tokens),
    input = groups.map(projectedTokens);
  const k = Math.max(0.08, Math.min(scaleFor(raw), scaleFor(input.filter((n) => n > 0))));
  const size = (tokens: number) => min + (tokens > 0 ? weight(tokens) * k : 0);
  let upperX = inset,
    middleX = inset;
  const tracks: Track[] = groups.map((g, i) => {
    const middle = { x: middleX, width: size(g.tokens) };
    middleX += middle.width + gap;
    if (input[i] <= 0) return { middle };
    const upper = { x: upperX, width: size(input[i]) };
    upperX += upper.width + gap;
    return { middle, upper };
  });
  return { tracks, width: Math.max(viewport, Math.ceil(Math.max(middleX, upperX) - gap + inset)) };
}

/** 只投影有编号的消息；格数不随 Token 用量、跳号、工具调用数而变。 */
export function gridFor(width: number, count: number, compact: boolean) {
  const size = compact ? 12 : 8;
  const columns = compact ? 1 : Math.max(1, Math.min(count, Math.floor((width + 1) / 10)));
  const lines = compact ? 1 : Math.ceil(count / columns);
  return { columns, size, width: (columns - 1) * 10 + size, height: (lines - 1) * 10 + size };
}
