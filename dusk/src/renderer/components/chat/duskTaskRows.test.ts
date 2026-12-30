import type { DuskFlow, DuskJob } from '@shared/duskFlow';
import type { AgentSessionCustomEntry, SafeChildRef } from '@shared/types/agent';
import { expect, it } from 'vitest';
import { taskRows } from './duskTaskRows';

const member = 'writer';
const job: DuskJob = {
  memberId: member,
  name: '主笔',
  task: '写作',
  status: 'running',
  after: [],
  optional: false,
};
function note(
  runId: string,
  stage: 'request' | 'plan' | 'review' | 'error',
  phase: DuskFlow['phase'],
  jobs: DuskJob[] = []
): AgentSessionCustomEntry {
  return {
    kind: 'dusk-cluster-note',
    id: runId + stage,
    cluster: '文稿组',
    speaker: '代表',
    stage,
    text: '回执',
    at: 1,
    flow: { runId, phase, jobs },
  };
}
const ref: SafeChildRef = {
  sessionId: 'child',
  generation: 'new',
  typeKey: 'dusk:writer',
  instanceName: '主笔',
  instanceId: 'child-instance',
};
const dispatch: AgentSessionCustomEntry = { kind: 'agent-dispatch', child: ref, at: 2 };
it('顶部在同一批完成且确有主控复核记录时才显示复核通过', () => {
  const receipt: AgentSessionCustomEntry = {
    kind: 'dusk-cluster-note',
    stage: 'progress',
    flow: { runId: 'x', phase: 'checking', jobs: [job] },
    id: 'x1',
    text: '核对',
    at: 1,
    speaker: '代表',
    cluster: '文稿组',
    proof: { memberId: 'x', kind: 'lead_pass', body: '稿件核对通过' },
  };
  const state = (...entries: AgentSessionCustomEntry[]) =>
    taskRows('root', entries, [], new Set())[0].label;
  expect(state(receipt)).toBe('代表验收中');
  expect(state(receipt, note('x', 'review', 'accepted', [job]))).toBe('主控复核通过');
  expect(state(receipt, note('y', 'review', 'accepted', [job]))).toBe('代表已验收');
});
it('回收后按真实派发记录只读回看本批次，等待和失败未启动的成员不虚构子会话', () => {
  const plan = note('x', 'plan', 'working', [job]);
  const final = note('x', 'review', 'accepted', [{ ...job, status: 'ready_for_review' }]);
  const rows = taskRows('root', [plan, dispatch, final], [], new Set());
  expect(rows[1]).toMatchObject({ history: 'child', live: false });
  expect(
    taskRows(
      'root',
      [plan, dispatch, final, note('y', 'plan', 'working', [job])],
      [],
      new Set()
    ).find((r) => r.member)?.history
  ).toBeUndefined();
  expect(
    taskRows('root', [plan, dispatch, note('y', 'plan', 'working', [job])], [], new Set()).filter(
      (row) => row.run === 'x' && row.live
    )
  ).toEqual([]);
});
const child = {
  id: 'child',
  generation: 'new',
  parentId: 'root',
  status: 'running' as const,
  coworkerName: '主笔-01234567',
  started: true,
};
it('规划时就显示代表；无派单失败仍有入口，关闭只隐藏本次任务，不改变会话', () => {
  const start = note('a', 'request', 'planning');
  const failed = note('a', 'error', 'error');
  expect(taskRows('root', [start], [], new Set())).toMatchObject([
    { name: '代表', run: 'a', live: true, label: '代表分工中' },
  ]);
  const rows = taskRows('root', [start, failed], [], new Set());
  expect(rows).toMatchObject([{ run: 'a', live: false, label: '分工失败' }]);
  expect(taskRows('root', [start, failed], [], new Set([rows[0].key]))).toEqual([]);
  expect(
    taskRows('root', [start, failed, note('b', 'request', 'planning')], [], new Set([rows[0].key]))
  ).toMatchObject([{ run: 'b' }]);
});
it('同一成员按运行与会话代际精确匹配，不重复标签，不把等待工单当成在跑的会话', () => {
  const end = note('a', 'review', 'accepted', [{ ...job, status: 'ready_for_review' }]);
  const plan = note('b', 'plan', 'working', [
    job,
    { ...job, memberId: 'second', name: '审校', status: 'waiting', after: [member] },
  ]);
  const rows = taskRows(
    'root',
    [end, plan, dispatch],
    [child, { ...child, id: 'x', parentId: 'other' }],
    new Set()
  );
  expect(rows.filter((r) => r.child)).toHaveLength(1);
  expect(rows.find((r) => r.child)).toMatchObject({
    name: '主笔',
    run: 'b',
    child: 'child',
    member,
    live: true,
  });
  expect(rows.find((r) => r.name === '审校')).toMatchObject({ label: '等待前置', live: false });
  expect(rows.some((r) => r.child === 'x')).toBe(false);
  const stale = taskRows('root', [plan, dispatch], [{ ...child, generation: 'old' }], new Set());
  expect(stale.find((r) => r.member === member)?.child).toBeUndefined();
});
it('失败和完成后保留真实子会话供查看；独立的非集群子任务也可见', () => {
  const plan = note('c', 'plan', 'working', [job]);
  const end = note('c', 'review', 'needs_revision', [{ ...job, status: 'failed' }]);
  const rows = taskRows(
    'root',
    [plan, dispatch, end],
    [
      { ...child, ended: true },
      { ...child, id: 'ordinary', coworkerName: '普通任务', spawning: true },
    ],
    new Set()
  );
  expect(rows.find((r) => r.member === member)).toMatchObject({
    child: 'child',
    live: false,
    label: '失败',
    closable: true,
  });
  expect(rows.find((r) => r.child === 'ordinary')).toMatchObject({
    name: '普通任务',
    live: true,
    closable: false,
  });
});

it('收起旧批次后不遮住同一成员的新批次', () => {
  const old = note('old', 'review', 'accepted', [{ ...job, status: 'ready_for_review' }]);
  const next = note('next', 'plan', 'working', [job]);
  const rows = taskRows('root', [old, next], [], new Set(['old/writer']));
  expect(rows.some((row) => row.run === 'old')).toBe(false);
  expect(rows.find((row) => row.run === 'next' && row.member === member)).toMatchObject({
    name: '主笔',
    live: true,
  });
});
