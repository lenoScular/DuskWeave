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
  lower: Rect;
}
/** 上轨按实际输入顺序排布，中轨按原段大小，投影居中落在对应段下方。
 * 三轨同尺；列宽取三者最大值，防止较长的草稿或改写覆盖相邻段。 */
export function layoutProjection(groups: MindGroup[], viewport: number) {
  const min = 84,
    gap = 7;
  const weight = (t: number) => Math.sqrt(Math.max(0, t));
  const columns = groups.map((g) => Math.max(g.tokens, projectedTokens(g), segmentTokens(g)));
  const space = viewport + gap - groups.length * (min + gap);
  const total = columns.reduce((n, t) => n + weight(t), 0);
  const k = total ? space / total : 0;
  const overflow = space < groups.length * 12;
  // 长会话用对数而非硬截断，避免大段原文和缩小后的摘要在图中一样宽。
  const size = (t: number) =>
    min + (overflow ? Math.log1p(Math.max(0, t) / 40) * 20 : weight(t) * k);
  const tracks: Track[] = [];
  let top = 0,
    left = 0;
  for (const [index, g] of groups.entries()) {
    const col = size(columns[index]);
    const centered = (t: number) => {
      const width = size(t);
      return { x: left + (col - width) / 2, width };
    };
    const actual = projectedTokens(g);
    const upper = actual > 0 ? centered(actual) : undefined;
    // 长会话按列对齐，避免滚动时同一段的模型输入与分段投影相隔数屏。
    if (upper && !overflow) {
      upper.x = top;
      top += upper.width + gap;
    }
    tracks.push({ upper, middle: centered(g.tokens), lower: centered(segmentTokens(g)) });
    left += col + gap;
  }
  return { tracks, width: Math.max(viewport, left - gap) };
}
