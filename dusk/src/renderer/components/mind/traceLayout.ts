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
  lower: Rect;
}
/** 两排使用相同的非线性尺度。整段始终只有一个中间锚点，绝不把草稿当成已压缩。
 * 长历史保持最小点击宽度，超长画布按列对齐，防止滚动后同段两端相隔数屏。 */
export function layoutProjection(groups: MindGroup[], viewport: number) {
  const min = 58,
    gap = 7;
  const weight = (t: number) => Math.sqrt(Math.max(0, t));
  const upper = groups.map(projectedTokens),
    lower = groups.map((g) => g.tokens);
  const budget = (sizes: number[]) => {
    const total = sizes.reduce((n, t) => n + weight(t), 0);
    const count = sizes.filter((t) => t > 0).length;
    return total ? (viewport + gap - count * (min + gap)) / total : Infinity;
  };
  const k = Math.min(budget(upper), budget(lower));
  const overflow = k <= 0 || groups.length * (min + gap + 12) > viewport + gap;
  // 长会话用对数而非硬截断，避免大段原文和缩小后的摘要在图中一样宽。
  const size = (t: number) =>
    min +
    (overflow ? Math.log1p(Math.max(0, t) / 40) * 20 : weight(t) * (Number.isFinite(k) ? k : 0));
  const tracks: Track[] = [];
  let top = 0,
    bottom = 0;
  for (const [index, g] of groups.entries()) {
    const upperWidth = upper[index] > 0 ? size(upper[index]) : 0;
    const lowerWidth = size(g.tokens);
    const col = Math.max(upperWidth, lowerWidth);
    const a = upperWidth
      ? { x: top + (overflow ? (col - upperWidth) / 2 : 0), width: upperWidth }
      : undefined;
    const b = { x: bottom + (overflow ? (col - lowerWidth) / 2 : 0), width: lowerWidth };
    tracks.push({ upper: a, lower: b, middle: { ...b } });
    if (overflow) top = bottom = bottom + col + gap;
    else {
      if (a) top += a.width + gap;
      bottom += b.width + gap;
    }
  }
  return { tracks, width: Math.max(viewport, top - gap, bottom - gap) };
}

/** 仅合并过密的原文点击区，明细和键盘仍逐条可达。 */
export function buckets(rows: MindRow[], width: number) {
  const minWidth = (rows.at(-1)?.no ?? 0) > 99 ? 43 : 29;
  const count = Math.min(rows.length, Math.max(1, Math.floor(width / minWidth)));
  return Array.from({ length: count }, (_, i) =>
    rows.slice(Math.floor((i * rows.length) / count), Math.floor(((i + 1) * rows.length) / count))
  );
}

/** 原文按钮和色带都读同一组坐标，避免间距累积后指向相邻消息。 */
export function unitsFor(lane: Lane, lower: Rect, active: MindRow) {
  const units = buckets(lane.rows, lower.width);
  const gutter = 2;
  const width = (lower.width - 6 - gutter * (units.length - 1)) / units.length;
  const citations = new Set(lane.group.refs);
  return units.map((items, i) => {
    const selected = items.includes(active);
    return {
      items,
      selected,
      row: selected ? active : items[0],
      cited: items.some((r) => citations.has(r.no)),
      rect: { x: lower.x + 3 + i * (width + gutter), width },
    };
  });
}
