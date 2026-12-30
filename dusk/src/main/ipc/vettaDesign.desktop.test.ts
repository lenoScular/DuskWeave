import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { registerVettaDesignHandlers } from './vettaDesign.desktop';

const env = vi.hoisted(() => ({
  dir: '',
  pick: vi.fn(),
  projects: new Map<string, string>(),
  handle: vi.fn(),
}));
vi.mock('electron', () => ({
  app: { on: vi.fn(), getPath: () => env.dir },
  BrowserWindow: { fromWebContents: () => ({}) },
  ipcMain: { handle: env.handle },
  protocol: { handle: vi.fn() },
  dialog: { showOpenDialog: env.pick },
}));
vi.mock('../services/renderers', () => ({
  localMainContents: () => ({ id: 1 }),
  isMainRenderer: () => true,
}));
vi.mock('./agent', () => ({
  getSourceAuthorityRegistry: () => ({
    conversation: (id: string) =>
      env.projects.has(id)
        ? { projectId: env.projects.get(id), kind: 'root', lifecycle: 'ready' }
        : undefined,
    project: (projectId: string) => ({ projectId, state: 'active', kind: 'local' }),
  }),
  pluginProjectRoot: (id: string) => path.join(env.dir, env.projects.get(id)!),
  handleDesignReview: () => ({ ok: true }),
}));
const A = randomUUID(),
  B = randomUUID();
const mainFrame = {};
const event = {
  sender: { id: 1, mainFrame, once: vi.fn(), isDestroyed: () => false },
  senderFrame: mainFrame,
};
function request(action: string, extra: Record<string, unknown> = {}) {
  return env.handle.mock.calls.at(-1)![1](event, { action, ...extra });
}
beforeEach(() => {
  env.dir = realpathSync(mkdtempSync(path.join(tmpdir(), 'vetta-ipc-')));
  env.projects.set(A, 'one');
  env.projects.set(B, 'two');
  for (const name of ['one/inner.vetd', 'two', 'empty', 'library/test.vetd']) {
    mkdirSync(path.join(env.dir, name), { recursive: true });
    if (name.endsWith('.vetd'))
      writeFileSync(
        path.join(env.dir, name, 'design.json'),
        JSON.stringify({ version: 1, type: 'vetta-design', frames: [] })
      );
  }
  env.pick.mockResolvedValue({ filePaths: [path.join(env.dir, 'library')] });
  registerVettaDesignHandlers();
});
afterEach(() => {
  env.projects.clear();
  rmSync(env.dir, { recursive: true, force: true });
});
it('选择只对当前项目有效，禁止跨项目打开、会话迁移复用、误派返修及撤销后再用', async () => {
  expect((await request('pick', { sessionId: A })).ok).toBe(true);
  const list = (await request('list', { sessionId: A })).value;
  expect(list.map((x: { name: string }) => x.name)).toEqual(['inner', 'test']);
  const { id: designId, sourceId } = list[1];
  expect(JSON.stringify(list)).not.toContain(env.dir);
  expect((await request('list', { sessionId: B })).value).toEqual([]);
  expect((await request('open', { sessionId: B, designId })).ok).toBe(false);
  const { lease } = (await request('open', { sessionId: A, designId })).value;
  expect((await request('read', { lease, key: 'design.json' })).ok).toBe(true);
  expect((await request('review', { lease })).ok).toBe(false);
  env.projects.set(A, 'two');
  expect((await request('read', { lease, key: 'design.json' })).ok).toBe(false);
  env.projects.set(A, 'one');
  expect((await request('forget', { sessionId: A, sourceId })).ok).toBe(true);
  expect((await request('read', { lease, key: 'design.json' })).ok).toBe(false);
  expect((await request('list', { sessionId: A })).value).toHaveLength(1);
});
it('选择器取消、空目录、前端夹带路径、等待期间会话结束都不登记', async () => {
  expect((await request('pick', { sessionId: A, path: '/tmp' })).ok).toBe(false);
  env.pick.mockResolvedValueOnce({ canceled: true, filePaths: [] });
  expect((await request('pick', { sessionId: A })).value.cancelled).toBe(true);
  env.pick.mockResolvedValueOnce({ filePaths: [path.join(env.dir, 'empty')] });
  expect((await request('pick', { sessionId: A })).ok).toBe(false);
  env.pick.mockImplementationOnce(() => {
    env.projects.delete(A);
    return { filePaths: [path.join(env.dir, 'library')] };
  });
  expect((await request('pick', { sessionId: A })).ok).toBe(false);
  env.projects.set(A, 'one');
  expect((await request('list', { sessionId: A })).value).toHaveLength(1);
});
