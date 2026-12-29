import type { MindGroup, MindRow } from '@shared/mind';
import { expect, it } from 'vitest';
import {
  buildTrace,
  gridFor,
  layoutProjection,
  projectionTotals,
  quoteRows,
  segmentRange,
  shownRows,
  splitQuotedText,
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
it('长片段只有一个分段投影，详情仍可按实际编号定位，所有消息恰好一次', () => {
  const lanes = buildTrace(groups, rows);
  expect(lanes.flatMap((l) => l.rows.map((r) => r.no))).toEqual(rows.map((r) => r.no));
  expect(lanes).toHaveLength(groups.length);
  expect(lanes[0].rows).toHaveLength(80);
  expect(layoutProjection([lanes[0].group], 159).tracks).toHaveLength(1);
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
  expect(tracks[0].upper!.width).toBeCloseTo(tracks[1].middle.width);
  expect(tracks[0].upper!.width).toBeLessThan(tracks[0].middle.width);
  expect(tracks[0].upper!.x).toBe(16);
  expect(tracks[0].middle.x).toBe(16);
  expect(tracks[1].upper!.x).toBeCloseTo(20 + tracks[0].upper!.width);
  expect(tracks[1].middle.x).toBeCloseTo(20 + tracks[0].middle.width);
  expect(tracks[1].upper!.width).toBeCloseTo(tracks[1].middle.width);
  expect(tracks[2].upper).toBeUndefined();
  expect(tracks[3].upper!.x).toBeCloseTo(tracks[1].upper!.x + tracks[1].upper!.width + 4);
  expect(projectionTotals(input)).toMatchObject({
    projected: 320,
    raw: 5220,
    saved: 3900,
    compressed: 1,
    drafts: 1,
  });
  expect(layoutProjection([], 123)).toEqual({ tracks: [], width: 123 });
});
it('窄屏时共用下限比例且按各轨顺序排，不能强制上下各段对齐', () => {
  const { tracks, width } = layoutProjection(groups, 440);
  expect(width).toBeGreaterThan(440);
  for (const [i, t] of tracks.entries()) {
    expect(t.middle.width).toBeCloseTo(14 + 0.08 * 8000 ** 0.55);
    expect(t.middle.x + t.middle.width).toBeLessThanOrEqual(width - 16);
    if (i)
      for (const key of ['middle', 'upper'] as const) {
        const prior = tracks[i - 1][key]!;
        expect(t[key]!.x).toBeGreaterThan(prior.x + prior.width);
      }
  }
});
it('编辑后的投影按实际带入量绘制；超长预览不侵入相邻段或冒充模型输入', () => {
  const edited = { ...groups[0], kind: 'excluded' as const, projected: 120, after: 0 };
  const draft = {
    ...groups[1],
    kind: 'eligible' as const,
    tokens: 80,
    after: 900,
    summary: '草稿',
  };
  for (const viewport of [152, 950]) {
    const {
      tracks: [a, b],
      width,
    } = layoutProjection([edited, draft], viewport);
    expect(a.upper!.width).toBeLessThan(a.middle.width);
    expect(b.upper!.width).toBeCloseTo(b.middle.width);
    expect(a.middle.x + a.middle.width).toBeLessThan(b.middle.x);
    expect(b.middle.x + b.middle.width).toBeLessThanOrEqual(width - 16);
    expect(layoutProjection([edited, { ...draft, after: 1 }], viewport).tracks).toEqual([a, b]);
  }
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
it('窄视口仍按原段与投影用量缩放，极大的原文与摘要不能截成等宽', () => {
  const first = { ...groups[0], tokens: 850000, after: 13000 };
  const layout = layoutProjection([first], 590);
  expect(layout.width).toBeCloseTo(590);
  expect(layout.tracks[0].middle.width).toBeCloseTo(557);
  const many = layoutProjection([first, ...groups], 440);
  expect(many.tracks[0].upper!.width).toBeLessThan(many.tracks[0].middle.width);
});
it('按段铺格：66 条在 134px 段内每排 13 格，窄段不越界，一格模式保留中心', () => {
  expect(gridFor(134, 66, false)).toEqual({ columns: 13, width: 128, height: 58, size: 8 });
  expect(gridFor(14, 3, false)).toEqual({ columns: 1, width: 8, height: 28, size: 8 });
  expect(gridFor(134, 66, true)).toEqual({ columns: 1, width: 12, height: 12, size: 12 });
  expect(gridFor(90, 2, false).width).toBe(18);
});
