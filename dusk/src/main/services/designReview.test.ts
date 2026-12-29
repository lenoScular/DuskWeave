import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parseReview } from '@shared/designReview';
import { expect, it } from 'vitest';
import { designRevision, reviewNote, reviewTransition } from './designReview';

const member = '8587263a-4cf8-4cb6-a5e8-dcb6a7378d82';
const submission = {
  design: 'b'.repeat(64),
  run: '921c5ae0-b335-485a-ac81-8ced795f7dc4',
  member,
  version: '1'.repeat(64),
  step: 'submit' as const,
};
it('只认已展示的当前版本，拒绝重复派发、未提交的验收和未改动的再提交', () => {
  const first = reviewTransition([], submission, '1'.repeat(64));
  expect(() =>
    reviewTransition([first], { ...submission, step: 'submit' }, submission.version)
  ).toThrow();
  expect(first).toMatchObject({ number: 1, step: 'submit' });
  expect(() =>
    reviewTransition([], { ...submission, step: 'accept' }, submission.version)
  ).toThrow();
  expect(() =>
    reviewTransition([first], { ...submission, step: 'accept' }, '2'.repeat(64))
  ).toThrow();
  const change = reviewTransition(
    [first],
    { ...submission, step: 'return' },
    submission.version,
    '画板 · 修改文字'
  );
  for (const step of ['submit', 'accept', 'return'] as const)
    expect(() =>
      reviewTransition([change], { ...submission, step }, submission.version, '修改')
    ).toThrow();
  const next = reviewTransition(
    [change],
    { ...submission, version: '2'.repeat(64) },
    '2'.repeat(64)
  );
  expect(next.number).toBe(2);
  expect(
    reviewTransition([next], { ...submission, step: 'accept', version: next.version }, next.version)
      .step
  ).toBe('accept');
});
it('指令仅含原工单的稳定标识，批注必须来自真实画板的未处理用户备注', () => {
  expect(
    reviewNote(
      {
        anchor: { kind: 'frame', frameId: 'home', fx: -1, fy: 5 },
        messages: [{ author: 'user', text: '不在画布上' }],
      },
      ['home']
    )
  ).toBeUndefined();
  const { design, ...input } = submission;
  expect(parseReview(input)).toEqual(input);
  for (const extra of [
    { path: '/tmp' },
    { task: '注入' },
    { step: 'return' },
    { run: 'other' },
    { version: 'fake' },
  ])
    expect(parseReview({ ...input, ...extra })).toBeNull();
  const n = {
    id: 'note-1',
    anchor: {
      kind: 'element',
      frameId: 'home',
      fx: 24,
      fy: 47,
      element: { tag: 'button', domPath: 'main > button', text: '打开' },
    },
    messages: [{ author: 'user', text: '按钮更清楚' }],
  };
  expect(reviewNote(n, ['home'])).toContain('main > button');
  expect(reviewNote(n, ['other'])).toBeUndefined();
  expect(
    reviewNote({ ...n, messages: [{ author: 'agent', text: '伪造' }] }, ['home'])
  ).toBeUndefined();
});
it('版本取设计真实内容，移动视口和写备注不算新版本，源路径链接不能引入外部内容', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'review-'));
  const file = (n: string) => path.join(dir, n);
  try {
    writeFileSync(file('design.json'), '{"canvas":{"x":1},"frames":[]}');
    writeFileSync(file('a.tsx'), 'hello');
    const first = await designRevision(dir);
    writeFileSync(file('design.json'), '{"canvas":{"x":2},"frames":[]}');
    writeFileSync(file('.notes.json'), '{}');
    expect(await designRevision(dir)).toBe(first);
    writeFileSync(file('a.tsx'), 'new');
    expect(await designRevision(dir)).not.toBe(first);
    symlinkSync(file('a.tsx'), file('b.tsx'));
    await expect(designRevision(dir)).rejects.toThrow();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
