import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { DuskCanvasResponse } from '@shared/duskCanvas';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  root: '',
  handle: vi.fn(),
  conversation: vi.fn(),
  project: vi.fn(),
  complete: vi.fn(),
  model: vi.fn(),
}));
vi.mock('electron', () => ({
  app: { getPath: () => mocks.root },
  ipcMain: { handle: mocks.handle },
}));
vi.mock('./agent', () => ({
  getSourceAuthorityRegistry: () => ({ conversation: mocks.conversation, project: mocks.project }),
}));
vi.mock('../services/renderers', () => ({ isMainRenderer: (id: number) => id === 42 }));
vi.mock('../services/oauthProviders', () => ({
  readStoredOauthCredentialKeys: async () => new Set<string>(),
}));
vi.mock('../services/agentHost', () => ({
  completeText: mocks.complete,
  resolveModelSelection: mocks.model,
}));

import { DuskCanvasStore } from '../services/duskCanvas';
import { registerDuskCanvasHandlers } from './duskCanvas';

const sessionId = '80000000-0000-4000-8000-000000000001';
const preview = {
  title: '设计验收',
  description: '确认反馈',
  layout: 'stack',
  sections: [{ heading: '操作', body: '这是正文。', action: { label: '确认', result: '已确认' } }],
};
const generate = {
  action: 'generate',
  sessionId,
  base: 0,
  brief: '生成一份设计',
  model: { providerId: 'configured', modelId: 'actual' },
};
const data = () => new DuskCanvasStore(path.join(mocks.root, 'agent', 'sessions'));

function invoke(request: unknown, sender = 42): Promise<DuskCanvasResponse> {
  const handler = mocks.handle.mock.calls[0]?.[1];
  return handler({ sender: { id: sender, isDestroyed: () => false } }, request);
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.root = mkdtempSync(path.join(tmpdir(), 'dusk-canvas-ipc-'));
  mocks.conversation.mockImplementation((id) =>
    id === sessionId ? { projectId: 'local', lifecycle: 'draft' } : null
  );
  mocks.project.mockReturnValue({ state: 'active' });
  mocks.model.mockReturnValue({
    ok: true,
    selection: { config: { settingsProviderId: 'configured', modelId: 'actual' } },
  });
  mocks.complete.mockResolvedValue(JSON.stringify(preview));
  registerDuskCanvasHandlers();
});
afterEach(() => rmSync(mocks.root, { recursive: true, force: true }));

describe('画布 IPC', () => {
  it('拒绝其他窗口、未知会话和渲染层注入文件路径', async () => {
    await expect(invoke(generate, 7)).resolves.toMatchObject({ ok: false });
    await expect(
      invoke({ ...generate, sessionId: '80000000-0000-4000-8000-000000000002' })
    ).resolves.toMatchObject({ ok: false });
    await expect(invoke({ ...generate, file: '/private/test' })).resolves.toMatchObject({
      ok: false,
    });
    expect(mocks.complete).not.toHaveBeenCalled();
  });

  it('使用指定模型生成并保存版本，坏输出不覆盖原稿', async () => {
    await expect(invoke(generate)).resolves.toMatchObject({
      ok: true,
      document: { versions: [{ number: 1, board: preview }] },
    });
    expect(mocks.model).toHaveBeenCalledWith('configured', 'actual', expect.any(Set));
    mocks.complete.mockResolvedValueOnce('<script>坏输出</script>');
    await expect(invoke({ ...generate, base: 1 })).resolves.toMatchObject({ ok: false });
    expect(data().read(sessionId).versions).toHaveLength(1);
  });

  it('生成期间会话被删除，结束后不会重新创建画板', async () => {
    const inFlight = Promise.withResolvers<string>();
    mocks.complete.mockReturnValueOnce(inFlight.promise);
    const result = invoke(generate);
    await vi.waitFor(() => expect(mocks.complete).toHaveBeenCalledOnce());
    mocks.conversation.mockReturnValue({ projectId: 'local', lifecycle: 'ended' });
    inFlight.resolve(JSON.stringify(preview));
    await expect(result).resolves.toMatchObject({ ok: false });
    expect(data().read(sessionId).versions).toHaveLength(0);
  });
});
