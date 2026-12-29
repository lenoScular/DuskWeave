import { expect, it } from 'vitest';
import { searchProject, versionDiff } from './mindReview';

it('版本按稳定 ID 比较，恢复旧版反向显示修订，新增和删除不丢失', () => {
  const prev = [
    { id: 'a', text: '旧' },
    { id: 'b', text: '删' },
  ];
  const next = [
    { id: 'c', prior: 'a', text: '新' },
    { id: 'd', text: '增' },
  ];
  expect(versionDiff(prev, next)).toEqual([
    { type: '修订', before: '旧', after: '新' },
    { type: '新增', after: '增' },
    { type: '移除', before: '删' },
  ]);
  expect(versionDiff(next, prev)[0]).toEqual({ type: '修订', before: '新', after: '旧' });
});
it('跨会话相同编号保留来源，失败可见且不截断其他来源，取消后不再读取', async () => {
  const sessions = ['a', 'b', 'c'].map((id) => ({ id, title: id }));
  const controller = new AbortController();
  const result = await searchProject(
    sessions,
    '#0012',
    async (id) => {
      if (id === 'b') throw Error();
      return [{ id, no: 12, text: '测试', time: 1, role: 'user', group: 'a', tokens: 1 }];
    },
    controller.signal
  );
  expect(result.matches.map((m) => m.source)).toEqual(['a', 'c']);
  expect(result.unavailable).toBe(1);
  controller.abort();
  expect(
    (
      await searchProject(
        sessions,
        '测试',
        async () => {
          throw Error();
        },
        controller.signal
      )
    ).unavailable
  ).toBe(0);
});
