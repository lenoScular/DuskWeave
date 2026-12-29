import { expect, it, vi } from 'vitest';
import { patchQuote, screenDraft } from './duskEditorial';

it('修改建议不覆盖磁盘稿，修订人没有权限重跑写入，手工确认前必须保持未核实', async () => {
  const proof = vi.fn();
  const edit = vi
    .fn()
    .mockResolvedValueOnce('{"quote":"清晨","reason":"错时"}')
    .mockResolvedValueOnce('{"replacement":"正午"}');
  const report = {
    status: 'ready_for_review' as const,
    text: '写完',
    files: ['一.md'],
    written: [{ rel: '一.md', content: '清晨靠岸。' }],
    images: [],
  };
  const result = await screenDraft(report, '作者', '审稿人', '核对时间', edit, proof);
  expect(proof).toHaveBeenCalledWith({
    kind: 'proposal',
    memberId: '作者',
    body: expect.stringContaining('清晨\n→ 正午'),
  });
  expect(result).toEqual({ ...report, status: 'unverified' });
  expect(edit).toHaveBeenCalledTimes(2);
});

it('不接受歧义、超长、空白、未修改或整稿替换，保留美元符和换行原样', () => {
  expect(patchQuote('前。\n旧句。\n后。', '旧句。', '$&新句。')).toBe('前。\n$&新句。\n后。');
  for (const [q, r] of [
    ['甲', '乙'],
    ['甲甲旧句。', '新'],
    ['旧句。', ' '],
    ['旧句。', '旧句。'],
    ['旧句。', '新'.repeat(3000)],
    ['无此句', '改写'],
  ])
    expect(patchQuote('甲甲旧句。', q, r)).toBeUndefined();
});
it('找不到原句就停止，不将整稿发回，不改已写入文件', async () => {
  const edit = vi.fn(async () => '{"quote":"没有这句话","reason":"待改"}');
  const report = { status: 'ready_for_review' as const, text: '正文原句。', images: [] };
  const next = await screenDraft(report, '作者', '编辑', '核对', edit, vi.fn());
  expect(next.status).not.toBe('ready_for_review');
  expect(next.text).toBe(report.text);
  expect(edit).toHaveBeenCalledTimes(1);
});
