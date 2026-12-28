import { describe, expect, it, vi } from 'vitest';
import { createDuskClusterTool } from './duskClusterTool';

const clusterId = '80ed2689-a9b3-4a73-9000-d02010000004';

describe('暮色集群工具', () => {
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
