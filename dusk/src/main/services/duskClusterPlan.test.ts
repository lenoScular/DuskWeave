import { describe, expect, it } from 'vitest';
import { parseDuskClusterPlan } from './duskClusterPlan';

const selected = new Set(['member-a', 'member-b']);
const a = { memberId: 'member-a', task: '设计故事开头' };
const b = { memberId: 'member-b', task: '检查结尾和角色动机' };

describe('集群代表选人', () => {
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
