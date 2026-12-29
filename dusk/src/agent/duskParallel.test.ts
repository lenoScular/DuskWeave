import { portableSchemaIssues } from '@shared/tools/portableSchema';
import type { AgentControlToolResponse } from '@shared/types/agent';
import { expect, it, vi } from 'vitest';
import { createDuskClusterTool, createParentRecall, makeDelegationGuard } from './duskClusterTool';
import { DuskParallel } from './duskParallel';

const id = '80ed2689-a9b3-4a73-9000-d02010000004';
const request = {
  operation: 'delegate',
  clusterId: id,
  task: '核查两个模块',
  background: true,
  jobs: [
    { memberId: '80ed2689-a9b3-4a73-9000-d02010000001', task: '实现独立接口', writes: ['data.ts'] },
  ],
};
const receipt = {
  ok: true as const,
  value: {
    assigned: [{ text: '真实成员证据' }],
    reviewImages: [],
    acceptance: { status: 'accepted' },
  },
};
function setup() {
  const state = new DuskParallel();
  const deferred = Promise.withResolvers<AgentControlToolResponse>();
  const invoke = vi.fn((_v: unknown, _s?: AbortSignal) => deferred.promise);
  const tool = createDuskClusterTool(invoke, state);
  const handlers = new Map<string, (event: unknown, ctx: unknown) => unknown>();
  const root = { type: 'message', id: 'user1', message: { role: 'user', content: '检查' } };
  const ctx = { cwd: process.cwd(), sessionManager: { getBranch: () => [root] } } as never;
  makeDelegationGuard(state).factory({
    on: (key: string, fn: (event: unknown, ctx: unknown) => unknown) => handlers.set(key, fn),
  } as never);
  const call = (toolName: string, input: unknown = {}) =>
    handlers.get('tool_call')!({ toolName, input }, ctx);
  const execute = (input: unknown) => tool.execute('key', input, undefined, undefined, ctx);
  const fire = (type: string) =>
    handlers.get(type)!({ type, entries: [], outcome: 'completed' }, ctx);
  return { state, root, execute, deferred, invoke, call, fire, tool };
}

const writing = {
  operation: 'delegate',
  clusterId: id,
  task: '写两章，各交一个独立文件',
  writing: { chapters: ['第一章', '第二章'], review: '复核人物' },
};

it('多章默认后台执行：主控可以查证，但不能与主笔抢写，汇合只交付一次', async () => {
  const { execute, invoke, deferred, call, fire } = setup();
  const start = execute(writing);
  expect(invoke).toHaveBeenCalledWith(
    expect.objectContaining({
      background: true,
      origin: 'user1',
      runId: expect.any(String),
      writing: writing.writing,
    }),
    expect.any(AbortSignal)
  );
  expect((await start).details).toMatchObject({ status: 'pending' });
  for (const name of ['read', 'ls', 'grep', 'find', 'turn_recall', 'todo'])
    expect(call(name)).toBeUndefined();
  for (const name of [
    'write',
    'edit',
    'apply_patch',
    'bash',
    'codemode',
    'ImageGen',
    'dusk_cluster',
  ])
    expect(
      call(name, {
        path: 'other.md',
        input: '*** Begin Patch\n*** Add File: a.md\n+a\n*** End Patch',
      })
    ).toMatchObject({ block: true });
  expect(call('dusk_cluster', { operation: 'wait' })).toBeUndefined();
  expect(await fire('turn_end')).toBeUndefined();
  const end = fire('agent_before_settle');
  deferred.resolve(receipt);
  expect(await end).toMatchObject({
    continue: true,
    entries: [{ content: expect.stringContaining('真实成员证据') }],
  });
  expect(await fire('agent_before_settle')).toBeUndefined();
  expect(call('write', { path: 'other.md' })).toBeUndefined();
  expect(invoke).toHaveBeenCalledOnce();
});

it('显式同步分章仍直接返回最终回执，不创建待决委托', async () => {
  const { execute, deferred, invoke, fire } = setup();
  const pending = execute({ ...writing, background: 'false' });
  deferred.resolve(receipt);
  expect((await pending).details).toMatchObject({ acceptance: { status: 'accepted' } });
  expect(invoke.mock.calls[0][0]).not.toHaveProperty('runId');
  expect(await fire('agent_before_settle')).toBeUndefined();
});

it('分章显式 wait 收到拒绝后本条不能代写或重派，取消后的迟到结果不交付', async () => {
  const { execute, deferred, call, fire, root } = setup();
  const req = { ...writing, background: true };
  await execute(req);
  const done = execute({ operation: 'wait' });
  deferred.resolve({ ok: true, value: { acceptance: { status: 'needs_revision' } } });
  expect((await done).details).toMatchObject({ acceptance: { status: 'needs_revision' } });
  expect(call('write', { path: 'extra.md' })).toMatchObject({ block: true });
  expect(call('dusk_cluster', req)).toMatchObject({ block: true });
  expect(await fire('turn_end')).toBeUndefined();
  root.id = 'user2';
  expect(call('write', { path: 'extra.md' })).toBeUndefined();
  const next = setup();
  await next.execute(req);
  const waiting = next.fire('agent_before_settle');
  next.state.abort();
  next.deferred.resolve(receipt);
  expect(next.invoke.mock.calls[0][1]?.aborted).toBe(true);
  expect(await waiting).toBeUndefined();
});

it('后台统稿收到修订要求后由原主笔通过复验，最终通过才解除临时保护', async () => {
  const { execute, deferred, state, call } = setup();
  const ack = await execute({ ...writing, background: true });
  const { runId } = ack.details as { runId: string };
  state.observe({
    kind: 'dusk-cluster-note',
    id: 'note',
    stage: 'progress',
    at: 1,
    cluster: '组',
    speaker: '代表',
    text: '待返修',
    flow: { runId, jobs: [], phase: 'checking' },
    proof: { kind: 'needs_revision', memberId: request.jobs[0].memberId, body: '局部修改' },
  });
  // 返修期间查阅资料不能把临时否决缓存成本轮永久拒绝。
  expect(call('read', { path: '人物表.md' })).toBeUndefined();
  expect(call('write', { path: 'a.md' })).toMatchObject({ block: true });
  deferred.resolve(receipt);
  await execute({ operation: 'wait' });
  expect(call('write', { path: 'a.md' })).toBeUndefined();
});

it.each(['wait', 'auto'])(
  '后台回执 %s 的附图按图片交付，不能把 Base64 写进正文或工具详情',
  async (mode) => {
    const { execute, deferred, fire } = setup();
    await execute(request);
    const image = { mimeType: 'image/png', data: 'AQID' };
    deferred.resolve({ ok: true, value: { ...receipt.value, reviewImages: [image] } });
    const expected = [
      { type: 'text', text: expect.not.stringContaining(image.data) },
      { type: 'image', ...image },
    ];
    if (mode === 'wait') {
      const result = await execute({ operation: 'wait' });
      expect(result.content).toEqual(expected);
      expect(result.details).not.toHaveProperty('reviewImages');
    } else {
      expect(await fire('agent_before_settle')).toMatchObject({ entries: [{ content: expected }] });
    }
  }
);

it('异步委托先给待验收凭证，主控可独立工作，终态前只注入一次结果', async () => {
  const { execute, deferred, call, fire, tool } = setup();
  expect(portableSchemaIssues(tool.parameters, tool.name)).toEqual([]);
  const ack = await execute(request);
  expect(ack.details).toMatchObject({ status: 'pending' });
  expect(ack.details).not.toHaveProperty('acceptance');
  expect(call('read')).toBeUndefined();
  expect(call('write', { path: 'independent.ts' })).toBeUndefined();
  for (const [name, input] of [
    ['write', { path: 'data.ts' }],
    ['bash', {}],
    ['dusk_cluster', request],
  ] as const)
    expect(call(name, input)).toMatchObject({ block: true });
  expect(await fire('turn_end')).toBeUndefined();
  let delivered = false;
  const pending = Promise.resolve(fire('agent_before_settle')).then((r) => {
    delivered = true;
    return r;
  });
  await Promise.resolve();
  expect(delivered).toBe(false);
  deferred.resolve(receipt);
  const event = await pending;
  expect(event).toMatchObject({
    continue: true,
    entries: [
      { type: 'custom_message', display: false, content: expect.stringContaining('真实成员证据') },
    ],
  });
  expect(await fire('agent_before_settle')).toBeUndefined();
  expect(call('bash')).toBeUndefined();
});
it('本批先到的否决在慢单还没结束时就立刻生效，其他 run 的迟到事件不能影响当前批次', async () => {
  const { state, call, execute, deferred } = setup();
  const ack = await execute(request);
  const pending = ack.details as { runId: string };
  expect(pending.runId).toMatch(/^[a-f0-9-]{36}$/);
  const reject = (runId: string) =>
    state.observe({
      kind: 'dusk-cluster-note',
      id: 'note',
      stage: 'progress',
      at: 1,
      cluster: '组',
      speaker: '代表',
      text: '未通过',
      flow: { runId, jobs: [], phase: 'working' },
      proof: { kind: 'needs_revision', memberId: request.jobs[0].memberId, body: '缺少证据' },
    });
  reject('other');
  expect(call('write', { path: 'independent.ts' })).toBeUndefined();
  reject(pending.runId);
  expect(call('write', { path: 'independent.ts' })).toMatchObject({ block: true });
  expect(call('dusk_cluster', { operation: 'wait' })).toBeUndefined();
  deferred.resolve({ ok: false, code: 'forbidden', error: '未通过' });
  await execute({ operation: 'wait' });
  expect(call('write', { path: 'independent.ts' })).toMatchObject({ block: true });
});
it('简单短改不启动代表或成员；点名、要求分工和独立审查不被误拦截', async () => {
  const invoke = vi.fn(async () => receipt);
  const tool = createDuskClusterTool(invoke);
  const delegate = (content: string) =>
    tool.execute(
      'test',
      { operation: 'delegate', task: '润色', clusterId: id },
      undefined,
      undefined,
      {
        sessionManager: {
          getBranch: () => [{ type: 'message', id: 'one', message: { role: 'user', content } }],
        },
      } as never
    );
  for (const t of ['润色这句话：明天下午见。', '把按钮文案从确定改成继续']) {
    const response = await delegate(t);
    expect(response.details).toMatchObject({ status: 'direct' });
  }
  expect(invoke).not.toHaveBeenCalled();
  for (const t of [
    '@开发第一集群：润色这一句',
    '请分工润色三段文字',
    '请找人独立审查这句文案',
    '把按钮文案改好并验证',
  ])
    await delegate(t);
  expect(invoke).toHaveBeenCalledTimes(4);
});
it('模型不能伪造异步 runId', async () => {
  const { tool, execute, invoke } = setup();
  expect(tool.executionMode).toBe('sequential');
  await expect(execute({ ...request, runId: id })).rejects.toThrow();
  expect(invoke).not.toHaveBeenCalled();
});
it('最先到达的异步验收随工具轮次自动交付，失败不可接管，也不能把一次 wait 转成重复派发', async () => {
  const { execute, deferred, call, fire, root, invoke } = setup();
  await execute(request);
  deferred.resolve({ ok: true, value: { acceptance: { status: 'needs_revision' }, assigned: [] } });
  await Promise.resolve();
  await Promise.resolve();
  expect(call('apply_patch')).toMatchObject({ block: true });
  expect(await fire('turn_end')).toMatchObject({
    entries: [{ content: expect.stringContaining('不得') }],
  });
  expect(call('write', { path: 'independent.ts' })).toMatchObject({ block: true });
  expect(call('read')).toBeUndefined();
  root.id = 'user2';
  expect(call('write', { path: 'independent.ts' })).toBeUndefined();
  expect(invoke).toHaveBeenCalledOnce();
});
it('主动汇合不轮询，不丢失回执；拒绝越权、重复与取消后的迟到结果', async () => {
  const { execute, deferred, fire, invoke } = setup();
  await execute(request);
  const waiting = execute({ operation: 'wait' });
  await expect(execute(request)).rejects.toThrow();
  deferred.resolve(receipt);
  expect((await waiting).details).toMatchObject({ acceptance: { status: 'accepted' } });
  expect(await fire('agent_before_settle')).toBeUndefined();
  expect(invoke).toHaveBeenCalledOnce();
  const x = setup();
  await x.execute(request);
  const blocked = x.fire('agent_before_settle');
  x.state.abort();
  expect(x.invoke.mock.calls[0][1]?.aborted).toBe(true);
  x.deferred.resolve(receipt);
  expect(await blocked).toBeUndefined();
});
it('子工具只向绑定父会话请求编号，不接收外部会话、路径或多余字段', async () => {
  const invoke = vi.fn(async () => ({ ok: true as const, value: '已核实' }));
  const tool = createParentRecall(invoke);
  expect(portableSchemaIssues(tool.parameters, tool.name)).toEqual([]);
  for (const params of [
    { id: '#12', sessionId: 'other' },
    { id: '/tmp/file' },
    { id: '#1', origin: 'x' },
  ])
    await expect(
      tool.execute('child', params, undefined, undefined, {} as never)
    ).rejects.toThrow();
  await tool.execute('child', { id: '#0012' }, undefined, undefined, {} as never);
  expect(invoke).toHaveBeenCalledOnce();
});
