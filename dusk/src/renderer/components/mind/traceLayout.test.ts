import type { MindGroup, MindRow } from '@shared/mind';
import { expect, it } from 'vitest';
import { buildTrace, quoteRows, shownRows, splitQuotedText } from './traceLayout';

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
it('长片段和多轮分页，选中的编号在页内且每条只出现一次', () => {
  const pages = buildTrace(groups, rows);
  expect(pages.flatMap((page) => page.flatMap((l) => l.rows.map((r) => r.no)))).toEqual(
    rows.map((r) => r.no)
  );
  expect(pages.every((page) => page.length <= 5 && page.flatMap((l) => l.rows).length <= 72)).toBe(
    true
  );
  expect(pages[1][0].group.key).toBe('large');
  expect(shownRows(rows, '#79–#81').map((r) => r.no)).toEqual([79, 80, 81]);
  expect(shownRows(rows, '#999')).toEqual([]);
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
