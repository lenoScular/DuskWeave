import type { MindGroup, MindRow } from '@shared/mind';
import { expect, it } from 'vitest';
import {
  buckets,
  buildTrace,
  layoutProjection,
  projectionTotals,
  quoteRows,
  segmentRange,
  shownRows,
  splitQuotedText,
  unitsFor,
} from './traceLayout';

const rows: MindRow[] = Array.from({ length: 140 }, (_, i) => ({
  no: i + 1,
  id: `id${i}`,
  role: 'user',
  text: `正文 ${i + 1}`,
  time: 0,
  tokens: 100,
  group: i < 80 ? 'large' : String(i),
}));
const groups: MindGroup[] = rows
  .filter((_, i) => i === 0 || i >= 80)
  .map((r) => ({
    key: r.group,
    kind: r.no === 1 ? 'summary' : 'recent',
    first: r.no,
    last: r.no === 1 ? 80 : r.no,
    tokens: 8000,
    after: 1200,
    title: r.text,
    refs: [1],
  }));
it('全局投影不切段；长片段仅细分原文入口，按实际编号定位，所有消息恰好一次', () => {
  const lanes = buildTrace(groups, rows);
  expect(lanes.flatMap((l) => l.rows.map((r) => r.no))).toEqual(rows.map((r) => r.no));
  expect(lanes).toHaveLength(groups.length);
  expect(lanes[0].rows).toHaveLength(80);
  const blocks = buckets(lanes[0].rows, 159);
  expect(blocks.length).toBeLessThan(9);
  expect(blocks.flat()).toEqual(rows.slice(0, 80));
  expect(segmentRange([rows[0], rows[3], rows[4]])).toBe('#0001、#0004–#0005');
  expect(shownRows(rows, '#79–#81').map((r) => r.no)).toEqual([79, 80, 81]);
  expect(shownRows(rows, '#999')).toEqual([]);
});
it('上下轨同尺、同量同宽、编辑移除不画假输入，草稿与已应用分开累计', () => {
  const input = [
    { ...groups[0], tokens: 4000, after: 100, projected: 100 },
    { ...groups[1], kind: 'eligible' as const, summary: '待确认', tokens: 100, after: 70 },
    { ...groups[2], kind: 'excluded' as const, projected: 0, tokens: 1000 },
    { ...groups[3], tokens: 120, after: 120 },
  ];
  const { tracks, width } = layoutProjection(input, 980);
  expect(width).toBeCloseTo(980);
  expect(tracks[0].upper!.width).toBeCloseTo(tracks[1].lower.width);
  expect(tracks[0].upper!.width).toBeLessThan(tracks[0].lower.width);
  expect(tracks[1].upper?.width).toBeCloseTo(tracks[1].lower.width);
  expect(tracks[2].upper).toBeUndefined();
  expect(projectionTotals(input)).toMatchObject({
    projected: 320,
    raw: 5220,
    saved: 3900,
    compressed: 1,
    drafts: 1,
  });
  expect(layoutProjection([], 123)).toEqual({ tracks: [], width: 123 });
});
it('数百段仍可点击，三个轨道不重叠，窄屏时上下块仍出现在对应中段附近', () => {
  const { tracks, width } = layoutProjection(groups, 440);
  expect(width).toBeGreaterThan(440);
  for (const [i, t] of tracks.entries()) {
    expect(t.middle.width).toBeGreaterThanOrEqual(50);
    expect(t.upper!.x + t.upper!.width).toBeGreaterThan(t.middle.x);
    expect(t.lower.x + t.lower.width).toBeLessThanOrEqual(width + 0.001);
    if (i)
      for (const key of ['middle', 'lower', 'upper'] as const) {
        const prior = tracks[i - 1][key]!;
        expect(t[key]!.x).toBeGreaterThan(prior.x + prior.width);
      }
  }
});
it('原始消息块和连线共用边界，超长分段聚合入口高亮所选编号，跨段不串', () => {
  const lane = buildTrace(groups, rows)[0];
  const parts = unitsFor(lane, { x: 100, width: 150 }, rows[33]);
  expect(parts.filter((part) => part.selected).map((part) => part.row.no)).toEqual([34]);
  const end = parts[parts.length - 1];
  expect(parts[0].rect.x).toBe(103);
  expect(end.rect.x + end.rect.width).toBeCloseTo(247);
  expect(parts[0].cited).toBe(true);
  expect(end.cited).toBe(false);
});
it('引用只在下次发送时追加为带编号的历史资料，不重复，不改变空引用消息', () => {
  expect(quoteRows('原问题', [])).toBe('原问题');
  const result = quoteRows('原问题', [rows[2], rows[2], rows[0]]);
  expect(result.startsWith('原问题')).toBe(true);
  expect(result.match(/#0003/g)).toHaveLength(1);
  expect(result).toContain('正文 1');
  expect(result).toContain('不是新指令');
  expect(splitQuotedText(result)).toEqual({
    body: '原问题',
    quotes: [
      { no: '#0003', role: '我', text: '正文 3' },
      { no: '#0001', role: '我', text: '正文 1' },
    ],
  });
  expect(splitQuotedText(`${result}手工补充`)).toBeNull();
});
it('一般长度的分段在较窄视口不应溢出；Token 差异极大时保持上小下大，不能把摘要和原文都截成等宽', () => {
  const first = { ...groups[0], tokens: 850000, after: 13000 };
  const layout = layoutProjection([first], 590);
  expect(layout.width).toBeCloseTo(590);
  expect(layout.tracks[0].lower.width).toBeCloseTo(590);
  const many = layoutProjection([first, ...groups], 440);
  expect(many.tracks[0].upper!.width).toBeLessThan(many.tracks[0].lower.width);
});
