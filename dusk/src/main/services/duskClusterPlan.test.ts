import { describe, expect, it } from 'vitest';
import { parseDuskClusterPlan, writingPlan } from './duskClusterPlan';

const selected = new Set(['member-a', 'member-b']);
const a = { memberId: 'member-a', task: '设计故事开头' };
const b = { memberId: 'member-b', task: '检查结尾和角色动机' };

describe('集群代表选人', () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
  it('长委托中不相关的否定词和换行不妨碍明确分工，主笔数量不得缩水', () => {
    const text =
      '统一要求：不要提前揭晓秘密。分工：请安排五位主笔各写一章，另设一位统稿/审校统一专名、时间线、能力边界和文风；代表逐项验收后交付。\n' +
      '不要修改其他章节。'.repeat(350);
    expect(writingPlan(text, undefined, ids, 6)).toMatchObject({
      assignments: [
        ...ids.slice(0, 5).map((memberId) => ({ memberId, draft: true })),
        { memberId: 'f', after: ids.slice(0, 5) },
      ],
    });
    expect(writingPlan(text, { chapters: ['一', '二'] }, ids, 6)).toHaveProperty('error');
    for (const s of [
      '不要安排五位主笔各写一章',
      '举例：请安排五位主笔各写一章',
      '同一份文件。安排五位主笔各写一章',
      '续写第十至十四章。请安排五位主笔各写一章',
      '五位主笔各写一章，不需要一位审校',
    ])
      expect(writingPlan(s, undefined, ids, 6)).toBeUndefined();
  });
  it('新工单约束文件冲突和章节重复；人数超出运行时可用并发不启动部分章节', () => {
    expect(
      writingPlan('请写入同一个文件', { chapters: ['第一章', '第二章'] }, ids, 6)
    ).toHaveProperty('error');
    expect(writingPlan('写作', { chapters: ['第一章 雨', '第01章 云'] }, ids, 6)).toHaveProperty(
      'error'
    );
    expect(
      writingPlan('写作', { chapters: ['第一章 雨', '第二章 云'], review: '核对' }, ids, 2)
    ).toHaveProperty('error');
  });
  it('依赖只指向已列出的必要工单，不允许成环、等自己、把建议当成前置条件', () => {
    const parse = (assignments: unknown[]) =>
      parseDuskClusterPlan(JSON.stringify({ assignments }), selected, 2);
    const plan = [
      { ...a, draft: true },
      { ...b, after: [a.memberId] },
    ];
    expect(parse(plan)).toEqual(plan);
    for (const after of [[], [a.memberId, a.memberId], [b.memberId], ['other'], true])
      expect(parse([a, { ...b, after }])).toBeNull();
    expect(parse([{ ...a, optional: true }, plan[1]])).toBeNull();
    expect(parse([{ ...b, optional: true }])).toBeNull();
    expect(parse([a, { ...b, optional: true, draft: true }])).toBeNull();
    expect(parse([a, { ...b, optional: 'true' }])).toBeNull();
  });
  it('代表可独立完成简单任务，也可选择多个独立成员', () => {
    expect(parseDuskClusterPlan('{"assignments":[]}', selected, 2)).toEqual([]);
    expect(parseDuskClusterPlan(JSON.stringify({ assignments: [a, b] }), selected, 2)).toEqual([
      a,
      b,
    ]);
  });

  it('拒绝跨集群、重复、超量或伪造身份权限的计划，不填兜底人员', () => {
    for (const assignments of [
      [{ ...a, memberId: 'outsider' }],
      [a, a],
      [a, b],
      [{ ...a, tools: 'all' }],
      [{ ...a, task: ' ' }],
    ]) {
      expect(parseDuskClusterPlan(JSON.stringify({ assignments }), selected, 1)).toBeNull();
    }
    expect(parseDuskClusterPlan('{"assignments":[],"result":"伪造完成"}', selected, 2)).toBeNull();
  });
});
