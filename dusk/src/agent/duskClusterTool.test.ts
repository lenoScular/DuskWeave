import { portableSchemaIssues } from '@shared/tools/portableSchema';
import { parseAgentControlToolRequest } from '@shared/types/agent';
import { describe, expect, it, vi } from 'vitest';
import * as cluster from './duskClusterTool';
import { createDuskClusterTool } from './duskClusterTool';

const clusterId = '80ed2689-a9b3-4a73-9000-d02010000004';

describe('暮色集群工具', () => {
  it('分章可请求后台执行，先归一化再校验；普通委托和混合协议仍不允许', () => {
    const writing = { chapters: ['雨夜', '清晨'], review: '时间线' };
    const tool = createDuskClusterTool(vi.fn());
    const request = {
      operation: 'dusk-cluster-delegate',
      clusterId,
      task: '分章',
      background: true,
    };
    const raw = { ...request, background: 'true', writing: JSON.stringify(writing) };
    expect(parseAgentControlToolRequest(tool.prepareArguments?.(raw))).toEqual({
      ...request,
      writing,
    });
    expect(parseAgentControlToolRequest(request)).toBeNull();
    expect(parseAgentControlToolRequest({ ...request, writing: { chapters: [] } })).toBeNull();
    expect(
      parseAgentControlToolRequest({
        ...request,
        writing,
        jobs: [{ memberId: clusterId, task: '其他' }],
      })
    ).toBeNull();
    expect(
      parseAgentControlToolRequest({ ...request, writing, background: false, runId: clusterId })
    ).toBeNull();
    expect(portableSchemaIssues(tool.parameters, tool.name)).toEqual([]);
  });
  it('部分兼容模型把开关和嵌套数组字符串化，schema 前恢复，非法串和越权仍不接收', () => {
    const tool = createDuskClusterTool(vi.fn());
    const job = { memberId: clusterId, task: '只读核对' };
    expect(
      tool.prepareArguments?.({ background: 'true', jobs: [{ ...job, writes: '[]', after: [] }] })
    ).toEqual({ background: true, jobs: [{ ...job, writes: [] }] });
    expect(tool.prepareArguments?.({ background: 'false' })).toEqual({ background: false });
    expect(tool.prepareArguments?.({ background: 'sometimes' })).toEqual({
      background: 'sometimes',
    });
  });
  it('主控只能由 worker 附加当前用户记录标识，模型不能伪造原始请求', async () => {
    const invoke = vi.fn(async () => ({ ok: true as const, value: {} }));
    const tool = createDuskClusterTool(invoke);
    const row = { type: 'message', id: 'abc123', message: { role: 'user', content: '只改渲染层' } };
    const ctx = { sessionManager: { getBranch: () => [row] } } as never;
    const request = { operation: 'delegate', task: '优化显示', clusterId };
    await tool.execute('id', request, undefined, undefined, ctx);
    expect(invoke).toHaveBeenCalledWith(expect.objectContaining({ origin: 'abc123' }), undefined);
    await expect(
      tool.execute('id', { ...request, origin: 'other' }, undefined, undefined, ctx)
    ).rejects.toThrow();
    expect(invoke).toHaveBeenCalledOnce();
  });
  it('通用工单先还原字符串数组，不混用分章协议，主控可直接交付单人辅助任务', async () => {
    const invoke = vi.fn(async () => ({ ok: true as const, value: {} }));
    const tool = createDuskClusterTool(invoke);
    const jobs = [{ memberId: clusterId, task: '核对接口', writes: ['src/api.ts'] }];
    const request = { operation: 'delegate', clusterId, task: '核对', jobs: JSON.stringify(jobs) };
    expect(tool.prepareArguments?.(request)).toEqual({ ...request, jobs });
    expect(portableSchemaIssues(tool.parameters, tool.name)).toEqual([]);
    await tool.execute('id', request, undefined, undefined, {} as never);
    expect(invoke).toHaveBeenCalledWith(
      { ...request, operation: 'dusk-cluster-delegate', jobs },
      undefined
    );
  });
  it('委托失败后本轮不能静默代写、执行命令或反复委托，仍可查证；新用户消息解除限制', async () => {
    const handlers = new Map<string, (e: unknown, ctx: unknown) => unknown>();
    const branch = [{ type: 'message', id: 'one', message: { role: 'user' } }];
    const ctx = { sessionManager: { getBranch: () => branch } };
    const hook = cluster.duskDelegationGuard;
    expect(hook).toBeDefined();
    await hook.factory({
      on: (type: string, handler: (e: unknown, ctx: unknown) => unknown) =>
        handlers.set(type, handler),
    } as never);
    const fail = (operation: string, isError: boolean) =>
      handlers.get('tool_result')!(
        { toolName: 'dusk_cluster', input: { operation }, isError },
        ctx
      );
    const call = (toolName: string) => handlers.get('tool_call')!({ toolName }, ctx);
    fail('list', true);
    fail('delegate', false);
    expect(call('write')).toBeUndefined();
    fail('delegate', true);
    for (const name of [
      'apply_patch',
      'write',
      'edit',
      'bash',
      'dusk_cluster',
      'codemode',
      'mcp-other',
    ])
      expect(call(name)).toMatchObject({ block: true });
    expect(call('read')).toBeUndefined();
    expect(call('ask_user')).toBeUndefined();
    branch.push({ type: 'message', id: 'two', message: { role: 'user' } });
    expect(call('write')).toBeUndefined();
    // 工具调用成功但成员失败、验收没过，也不是主控接管的授权。
    const review = (status: string) =>
      handlers.get('tool_result')!(
        {
          toolName: 'dusk_cluster',
          input: { operation: 'delegate' },
          isError: false,
          details: { acceptance: { status } },
        },
        ctx
      );
    review('accepted');
    expect(call('apply_patch')).toBeUndefined();
    review('needs_revision');
    expect(call('apply_patch')).toMatchObject({ block: true });
  });
  it('工具校验前解析结构化分章并传给 Main；拒绝越界、伪造工具、重复和错误人数', async () => {
    const invoke = vi.fn(async () => ({ ok: true as const, value: {} }));
    const tool = createDuskClusterTool(invoke);
    const writing = { chapters: ['开篇', '入城'], review: '对照人物' };
    const fields = {
      operation: 'delegate',
      clusterId,
      task: '写两章',
      writing: JSON.stringify({ chapters: [' 开篇 ', '入城'], review: ' 对照人物 ' }),
    };
    expect(tool.prepareArguments?.(fields)).toEqual({ ...fields, writing });
    expect(portableSchemaIssues(tool.parameters, tool.name)).toEqual([]);
    await tool.execute('id', fields, undefined, undefined, {} as never);
    const request = { operation: 'dusk-cluster-delegate', clusterId, task: '写两章', writing };
    expect(invoke).toHaveBeenCalledWith(request, undefined);
    for (const value of [
      null,
      {},
      { chapters: ['a', ' a'] },
      { chapters: [''] },
      { chapters: [2] },
      { chapters: ['x'], memberIds: ['bad'] },
      { ...writing, memberIds: [clusterId] },
      { ...writing, tools: 'all' },
      { ...writing, review: ' ' },
      { chapters: Array.from({ length: 10 }, (_, i) => String(i)), review: '核对' },
    ])
      expect(parseAgentControlToolRequest({ ...request, writing: value })).toBeNull();
    expect(parseAgentControlToolRequest({ operation: 'dusk-cluster-list', writing })).toBeNull();
  });
  it('直接写只约束当前用户消息，阻止主控误派单，不沿用旧轮次偏好', async () => {
    const invoke = vi.fn(async () => ({ ok: true as const, value: {} }));
    const tool = createDuskClusterTool(invoke);
    const request = { operation: 'delegate', clusterId, task: '润色开篇' };
    const branch = [
      {
        type: 'message',
        message: {
          role: 'user',
          content: [{ type: 'text', text: '【本条：主控直接写，不委托集群】\n润色开篇' }],
        },
      },
      { type: 'message', message: { role: 'assistant', content: [] } },
    ];
    const ctx = { sessionManager: { getBranch: () => branch } } as never;
    await expect(tool.execute('id', request, undefined, undefined, ctx)).rejects.toThrow('直接写');
    expect(invoke).not.toHaveBeenCalled();
    branch.push({
      type: 'message',
      message: { role: 'user', content: [{ type: 'text', text: '请交给集群' }] },
    });
    await tool.execute('next', request, undefined, undefined, ctx);
    expect(invoke).toHaveBeenCalledOnce();
  });
  it('归一化后向 Main 传明确的集群标识和任务', async () => {
    const invoke = vi.fn(async () => ({ ok: true as const, value: { summary: '完成' } }));
    const tool = createDuskClusterTool(invoke);
    const input = { operation: ' delegate ', clusterId: ` ${clusterId} `, task: ' 构思一个故事 ' };
    expect(tool.prepareArguments?.(input)).toEqual({
      operation: 'delegate',
      clusterId,
      task: '构思一个故事',
    });
    await tool.execute('tool-id', input, undefined, undefined, {} as never);
    expect(invoke).toHaveBeenCalledWith(
      { operation: 'dusk-cluster-delegate', clusterId, task: '构思一个故事' },
      undefined
    );
    await tool.execute('tool-id', { operation: 'list' }, undefined, undefined, {} as never);
    expect(invoke).toHaveBeenLastCalledWith({ operation: 'dusk-cluster-list' }, undefined);
  });

  it('把验收预览作为真正的图像块交给传奇，不把 Base64 写进回执正文', async () => {
    const image = { data: 'AQID', mimeType: 'image/png' };
    const tool = createDuskClusterTool(async () => ({
      ok: true,
      value: { acceptance: { status: 'accepted' }, reviewImages: [image] },
    }));
    const output = await tool.execute(
      'tool-id',
      { operation: 'delegate', clusterId, task: '画图' },
      undefined,
      undefined,
      {} as never
    );
    expect(output.content).toEqual([
      { type: 'text', text: '{"acceptance":{"status":"accepted"}}' },
      { type: 'image', ...image },
    ]);
  });

  it('拒绝伪造身份、权限、多余字段与空任务', async () => {
    const invoke = vi.fn();
    const tool = createDuskClusterTool(invoke);
    for (const input of [
      { operation: 'list', clusterId },
      { operation: 'delegate', clusterId: 'fake', task: '任务' },
      { operation: 'delegate', clusterId, task: ' ', tools: 'all' },
    ]) {
      await expect(
        tool.execute('tool-id', input, undefined, undefined, {} as never)
      ).rejects.toThrow();
    }
    expect(invoke).not.toHaveBeenCalled();
  });
});
