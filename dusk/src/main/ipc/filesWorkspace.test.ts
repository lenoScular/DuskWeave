import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { IPC_CHANNELS } from '@shared/types';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  handlers: new Map<string, (event: unknown, request: unknown) => Promise<unknown>>(),
  project: { kind: 'local', state: 'active', canonicalPath: '', sshHost: 'host' },
  conversation: { projectId: 'project', lifecycle: 'active' } as {
    projectId: string;
    lifecycle: string;
    kind?: string;
    sessionFile?: string;
  },
  exec: vi.fn(),
  writeText: vi.fn(),
  showItemInFolder: vi.fn(),
  openPath: vi.fn(),
  busy: vi.fn(() => false),
  readSettings: vi.fn((): Record<string, unknown> | null => null),
  search: vi.fn(
    async (..._args: unknown[]): Promise<unknown> => ({ ok: true, mode: 'names', hits: [] })
  ),
  confirmReveal: vi.fn(async () => false),
  sessionMessages: vi.fn(async (): Promise<unknown[]> => []),
  duskHistory: vi.fn(
    async (): Promise<{ messages: unknown[]; duskEntries: unknown[] }> => ({
      messages: [],
      duskEntries: [],
    })
  ),
}));
vi.mock('node:path', async (importOriginal) => {
  const actual = await importOriginal<{ default: typeof import('node:path') }>();
  return { ...actual, default: { ...actual.default } };
});
vi.mock('electron', () => ({
  app: { getPath: () => '/tmp' },
  clipboard: { writeText: mocks.writeText },
  shell: { showItemInFolder: mocks.showItemInFolder, openPath: mocks.openPath },
  ipcMain: { handle: (key: string, fn: never) => mocks.handlers.set(key, fn) },
}));
vi.mock('./worktree', () => ({ sessionWorktreeBusy: mocks.busy }));
vi.mock('./settings', async () => {
  const { normalizeContextMenuOpen, normalizeFileOpenRules } = await import('@shared/fileOpening');
  return {
    readContextMenuOpen: () => {
      const settings = mocks.readSettings();
      const store = settings?.['enso-settings'] as
        | { state?: { contextMenuOpen?: unknown } }
        | undefined;
      return normalizeContextMenuOpen(store?.state?.contextMenuOpen);
    },
    readFileOpenRules: () => {
      const settings = mocks.readSettings();
      const store = settings?.['enso-settings'] as
        | { state?: { fileOpenRules?: unknown } }
        | undefined;
      return normalizeFileOpenRules(store?.state?.fileOpenRules);
    },
    readSshTimeoutSeconds: () => 30,
    readLocale: () => 'en',
  };
});
vi.mock('./agent', () => ({
  getSourceAuthorityRegistry: () => ({
    conversation: () => mocks.conversation,
    project: () => mocks.project,
  }),
}));
vi.mock('../services/browserFileRoot', () => ({
  resolveLocalCwdForBrowser: () => mocks.project.canonicalPath,
}));
vi.mock('../services/sshConnectionStore', () => ({
  getSshConnectionStore: () => ({ getSecret: () => undefined, ready: async () => {} }),
}));
vi.mock('../../agent/ssh/executor', () => ({ createSshExecutor: () => ({ exec: mocks.exec }) }));
const previewOutside = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('../services/desktopHooks', () => ({
  fileDesktop: () => ({
    previewExternal: previewOutside,
    openPdf: () => {},
    openWorkspacePdf: async () => {},
    confirmRevealExternal: mocks.confirmReveal,
  }),
}));
vi.mock('../services/renderers', () => ({
  isMainRenderer: () => true,
  localMainContents: () => ({ id: 7 }),
}));
vi.mock('../services/bots/sessionMessages', () => ({
  readBotSessionMessages: mocks.sessionMessages,
  readDuskSessionHistory: mocks.duskHistory,
}));
vi.mock('../services/workspaceFileSearch', () => ({
  searchWorkspaceFiles: mocks.search,
}));

import { registerFilesWorkspaceHandlers } from './filesWorkspace';

let root = '';
beforeEach(() => {
  root = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'files-ipc-')));
  mocks.project = { kind: 'local', state: 'active', canonicalPath: root, sshHost: 'host' };
  mocks.conversation = { projectId: 'project', lifecycle: 'active' };
  mocks.exec.mockReset();
  mocks.busy.mockReturnValue(false);
  mocks.readSettings.mockReset().mockReturnValue(null);
  mocks.writeText.mockReset();
  mocks.showItemInFolder.mockReset();
  mocks.openPath.mockReset().mockResolvedValue('');
  mocks.confirmReveal.mockReset().mockResolvedValue(false);
  mocks.sessionMessages.mockReset().mockResolvedValue([]);
  mocks.search.mockReset();
  mocks.search.mockResolvedValue({ ok: true, mode: 'names', hits: [] });
  registerFilesWorkspaceHandlers();
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(root, { recursive: true, force: true });
});
const invoke = (channel: string, request = {}) =>
  mocks.handlers.get(channel)?.(
    { sender: { id: 1 } },
    {
      conversationId: 'conversation',
      projectId: 'project',
      rel: 'file',
      itemId: 'reveal',
      ...request,
    }
  );
const scratchId = 'abe86bb9-4731-485a-a1af-a360c833551f';
const scratchRequest = { conversationId: scratchId, rel: '' };

function scratchFixture() {
  const scratch = path.join(root, 'scratch');
  mkdirSync(scratch);
  mocks.project = { ...mocks.project, kind: 'scratch', canonicalPath: scratch };
  mocks.conversation = { projectId: 'project', lifecycle: 'draft', kind: 'root' };
  return path.join(scratch, scratchId);
}

it('临时会话只列自己的文件，空目录可在文件管理器打开，拒绝逃逸与符号链接根', async () => {
  const own = scratchFixture();
  writeFileSync(path.join(path.dirname(own), '不属于会话.txt'), '不应显示');
  expect(await invoke(IPC_CHANNELS.FILES_LIST_DIR, scratchRequest)).toEqual({
    ok: true,
    entries: [],
  });
  expect(existsSync(own)).toBe(false);
  expect(await invoke(IPC_CHANNELS.FILES_REVEAL, scratchRequest)).toEqual({ ok: true });
  expect(mocks.openPath).toHaveBeenCalledWith(own);
  mkdirSync(path.join(own, '稿件'));
  writeFileSync(path.join(own, '稿件', '结果.txt'), '实际写入');
  expect(await invoke(IPC_CHANNELS.FILES_LIST_DIR, scratchRequest)).toEqual({
    ok: true,
    entries: [{ name: '稿件', kind: 'dir' }],
  });
  expect(
    await invoke(IPC_CHANNELS.FILES_READ_REL, { ...scratchRequest, rel: '稿件/结果.txt' })
  ).toEqual({ ok: true, content: '实际写入' });
  expect(await invoke(IPC_CHANNELS.FILES_LIST_DIR, { ...scratchRequest, rel: '..' })).toMatchObject(
    { ok: false }
  );
  expect(
    await invoke(IPC_CHANNELS.FILES_LIST_DIR, { ...scratchRequest, projectId: 'other' })
  ).toMatchObject({ ok: false });
  rmSync(own, { recursive: true });
  symlinkSync(root, own, 'dir');
  expect(await invoke(IPC_CHANNELS.FILES_LIST_DIR, scratchRequest)).toMatchObject({ ok: false });
  expect(await invoke(IPC_CHANNELS.FILES_REVEAL, scratchRequest)).toMatchObject({ ok: false });
  expect(mocks.openPath).toHaveBeenCalledTimes(1);
});

it('临时会话产物只来自本场成功回执和真实磁盘文件，打开只接受产物 ID', async () => {
  vi.spyOn(os, 'homedir').mockReturnValue(root);
  const own = scratchFixture();
  mkdirSync(own);
  mocks.conversation.sessionFile = 'authority.jsonl';
  const inside = path.join(own, '里面.md');
  const outside = path.join(root, '外部结果.md');
  const failed = path.join(root, '失败.md');
  const secret = path.join(root, '.env');
  const imageDir = path.join(root, '.pi/scratch', scratchId);
  mkdirSync(imageDir, { recursive: true });
  const imageName = 'imagegen-abe86bb9-4731-485a-a1af-a360c833551f.png';
  const image = path.join(imageDir, imageName);
  for (const p of [inside, outside, failed, secret]) writeFileSync(p, 'fixture');
  writeFileSync(
    image,
    Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAIAAAUAAQYF/5sAAAAASUVORK5CYII=',
      'base64'
    )
  );
  const written = [inside, outside, failed, secret].flatMap((file) => [
    {
      role: 'assistant',
      content: [{ type: 'toolCall', name: 'write', id: file, arguments: { path: file } }],
    },
    {
      role: 'toolResult',
      toolName: 'write',
      toolCallId: file,
      isError: file === failed,
      content: [],
    },
  ]);
  mocks.duskHistory.mockResolvedValue({
    messages: [
      ...written,
      { role: 'assistant', content: [{ type: 'text', text: failed }] },
      { role: 'toolResult', toolName: 'ImageGen', generatedImages: [image, outside], content: [] },
    ],
    duskEntries: [],
  });
  const channel = 'files:dusk-session-artifacts';
  const list = (await invoke(channel, { ...scratchRequest, operation: 'list' })) as {
    items: { id: string; name: string; kind: string }[];
  };
  expect(list).toMatchObject({ ok: true, kind: 'list' });
  expect(list.items.map(({ name, kind }) => [name, kind])).toEqual([
    [imageName, 'image'],
    ['外部结果.md', 'file'],
  ]);
  expect(JSON.stringify(list)).not.toContain(root);
  expect(
    await invoke(channel, { ...scratchRequest, operation: 'read-image', id: list.items[0].id })
  ).toMatchObject({
    ok: true,
    kind: 'image',
    dataUrl: expect.stringMatching(/^data:image\/png;base64,/),
  });
  expect(
    await invoke(channel, { ...scratchRequest, operation: 'reveal', id: list.items[1].id })
  ).toMatchObject({ ok: true, kind: 'revealed' });
  expect(mocks.showItemInFolder).toHaveBeenCalledWith(outside);
  const project = mocks.project;
  mocks.project = { ...project, kind: 'local', canonicalPath: own };
  mocks.duskHistory.mockResolvedValue({
    messages: [{ role: 'toolResult', toolName: 'codemode', generatedImages: [image], content: [] }],
    duskEntries: [],
  });
  const scoped = { ...scratchRequest, id: list.items[0].id };
  expect(await invoke(channel, { ...scoped, operation: 'read-image' })).toMatchObject({
    ok: true,
    kind: 'image',
  });
  for (const operation of ['list', 'reveal'])
    expect(await invoke(channel, { ...scoped, operation })).toMatchObject({ ok: false });
  mocks.duskHistory.mockResolvedValue({ messages: [], duskEntries: [] });
  expect(await invoke(channel, { ...scoped, operation: 'read-image' })).toMatchObject({
    ok: false,
  });
  mocks.project = project;
  expect(
    await invoke(channel, { ...scratchRequest, operation: 'reveal', id: outside })
  ).toMatchObject({ ok: false });
  expect(
    await invoke(channel, {
      ...scratchRequest,
      projectId: 'other',
      operation: 'reveal',
      id: list.items[1].id,
    })
  ).toMatchObject({ ok: false });
  const alias = path.join(root, 'alias');
  symlinkSync(root, alias, 'dir');
  const throughAlias = path.join(alias, path.basename(outside));
  mocks.duskHistory.mockResolvedValue({
    messages: [
      {
        role: 'assistant',
        content: [
          { type: 'toolCall', name: 'write', id: 'alias-write', arguments: { path: throughAlias } },
        ],
      },
      { role: 'toolResult', toolName: 'write', toolCallId: 'alias-write', content: [] },
    ],
    duskEntries: [],
  });
  expect(await invoke(channel, { ...scratchRequest, operation: 'list' })).toEqual({
    ok: true,
    kind: 'list',
    items: [],
  });
  rmSync(outside);
  symlinkSync(inside, outside);
  mocks.duskHistory.mockResolvedValue({ messages: written, duskEntries: [] });
  expect(
    await invoke(channel, { ...scratchRequest, operation: 'reveal', id: list.items[1].id })
  ).toMatchObject({ ok: false });
});

it('文件链接右键只采信 Main 配置，身份、远程与边界校验先于本机打开', async () => {
  const abs = path.join(root, 'readme.md');
  writeFileSync(abs, 'fixture');
  expect(await invoke(IPC_CHANNELS.FILES_OPEN_CONTEXT, { rel: 'readme.md' })).toEqual({
    ok: false,
    error: 'unavailable',
  });
  const configured = {
    'enso-settings': {
      state: { contextMenuOpen: [{ id: 'reveal', target: 'reveal', enabled: true }] },
    },
  };
  mocks.readSettings.mockReturnValue(configured);
  expect(
    await invoke(IPC_CHANNELS.FILES_OPEN_CONTEXT, {
      rel: 'readme.md',
      target: 'application',
      applicationPath: '/bad/editor',
    })
  ).toEqual({ ok: true });
  expect(mocks.showItemInFolder).toHaveBeenCalledWith(abs);
  mocks.showItemInFolder.mockClear();
  expect(
    await invoke(IPC_CHANNELS.FILES_OPEN_CONTEXT, { rel: 'readme.md', itemId: 'unknown' })
  ).toEqual({ ok: false, error: 'unavailable' });
  mocks.readSettings.mockReturnValue({
    'enso-settings': {
      state: { contextMenuOpen: [{ id: 'reveal', target: 'reveal', enabled: false }] },
    },
  });
  expect(await invoke(IPC_CHANNELS.FILES_OPEN_CONTEXT, { rel: 'readme.md' })).toEqual({
    ok: false,
    error: 'unavailable',
  });
  mocks.readSettings.mockReturnValue(configured);
  expect(await invoke(IPC_CHANNELS.FILES_OPEN_CONTEXT, { rel: '../escape.md' })).toEqual({
    ok: false,
    error: 'invalid-path',
  });
  mocks.project.kind = 'ssh';
  expect(await invoke(IPC_CHANNELS.FILES_OPEN_CONTEXT)).toEqual({
    ok: false,
    error: 'unsupported',
  });
  mocks.project.kind = 'local';
  mocks.conversation.projectId = 'other';
  expect(await invoke(IPC_CHANNELS.FILES_OPEN_CONTEXT)).toEqual({
    ok: false,
    error: 'unavailable',
  });
  expect(mocks.showItemInFolder).not.toHaveBeenCalled();
  expect(mocks.openPath).not.toHaveBeenCalled();
});
it.each([
  ['readme.md', 'markdown'],
  ['source.ts', 'text'],
  ['picture.png', 'image'],
])('按默认类型返回内部查看器 %s', async (rel, viewer) => {
  writeFileSync(path.join(root, rel), 'fixture');
  expect(await invoke('files:open', { rel })).toEqual({
    ok: true,
    target: 'internal',
    viewer,
    rel,
  });
  expect(mocks.openPath).not.toHaveBeenCalled();
});
it('新打开通道只采信 Main 设置，不采信 renderer 的动作和应用路径', async () => {
  writeFileSync(path.join(root, 'readme.md'), 'fixture');
  mocks.readSettings.mockReturnValue({
    'enso-settings': { state: { fileOpenRules: [{ extension: 'md', target: 'reveal' }] } },
  });
  expect(
    await invoke('files:open', {
      rel: 'readme.md',
      target: 'application',
      applicationPath: '/malicious/editor',
    })
  ).toEqual({ ok: true, target: 'handled' });
  expect(mocks.showItemInFolder).toHaveBeenCalledWith(path.join(root, 'readme.md'));
  expect(mocks.openPath).not.toHaveBeenCalled();
});
it.each(['../outside.md', '/absolute.md', 'C:\\absolute.md', 'nested\\bad.md', 'bad\0.md'])(
  '新打开通道拒绝恶意路径 %s',
  async (rel) => {
    expect(await invoke('files:open', { rel })).toEqual({ ok: false, error: 'invalid-path' });
    expect(mocks.showItemInFolder).not.toHaveBeenCalled();
    expect(mocks.openPath).not.toHaveBeenCalled();
  }
);
it('新打开通道拒绝缺失目标与越界软链接', async () => {
  expect(await invoke('files:open', { rel: 'missing.md' })).toEqual({
    ok: false,
    error: 'unavailable',
  });
  symlinkSync(os.tmpdir(), path.join(root, 'escape'), 'junction');
  expect(await invoke('files:open', { rel: 'escape/outside.md' })).toEqual({
    ok: false,
    error: 'invalid-path',
  });
  expect(mocks.openPath).not.toHaveBeenCalled();
});
it('新打开通道拒绝错误身份、迁移中工作区和非字符串 rel', async () => {
  writeFileSync(path.join(root, 'file'), 'fixture');
  mocks.conversation.projectId = 'other';
  expect(await invoke('files:open')).toEqual({ ok: false, error: 'unavailable' });
  mocks.conversation.projectId = 'project';
  mocks.busy.mockReturnValue(true);
  expect(await invoke('files:open')).toEqual({ ok: false, error: 'unavailable' });
  mocks.busy.mockReturnValue(false);
  expect(await invoke('files:open', { rel: 12 })).toEqual({ ok: false, error: 'unavailable' });
  expect(mocks.openPath).not.toHaveBeenCalled();
});
it('新打开通道 SSH 明确不支持且不执行本机打开', async () => {
  mocks.project.kind = 'ssh';
  expect(await invoke('files:open', { rel: 'readme.md' })).toEqual({
    ok: false,
    error: 'unsupported',
  });
  expect(mocks.exec).not.toHaveBeenCalled();
  expect(mocks.openPath).not.toHaveBeenCalled();
});
it('新打开通道报告目录定位错误', async () => {
  mkdirSync(path.join(root, 'dir'));
  mocks.openPath.mockResolvedValue('Explorer failed');
  expect(await invoke('files:open', { rel: 'dir' })).toEqual({
    ok: false,
    error: 'Explorer failed',
  });
});
it.each([
  IPC_CHANNELS.FILES_WRITE,
  IPC_CHANNELS.FILES_CREATE,
  IPC_CHANNELS.FILES_MKDIR,
  IPC_CHANNELS.FILES_RENAME,
  IPC_CHANNELS.FILES_REMOVE,
])('blocks local mutation %s while the shared workspace is switching', async (channel) => {
  writeFileSync(path.join(root, 'file'), 'original');
  mocks.busy.mockReturnValue(true);
  expect(await invoke(channel, { content: 'changed', name: 'new' })).toEqual({
    ok: false,
    error: 'unavailable',
  });
  expect(readFileSync(path.join(root, 'file'), 'utf8')).toBe('original');
  expect(existsSync(path.join(root, 'new'))).toBe(false);
});
it('拒绝不匹配的会话项目且不写剪贴板', async () => {
  mocks.conversation.projectId = 'other';
  expect(await invoke(IPC_CHANNELS.FILES_COPY_PATH, { mode: 'relative' })).toEqual({
    ok: false,
    error: 'unavailable',
  });
  expect(mocks.writeText).not.toHaveBeenCalled();
});
it('已结束 SSH 会话拒绝访问', async () => {
  mocks.conversation.lifecycle = 'ended';
  remote();
  expect(await invoke(IPC_CHANNELS.FILES_ABS)).toEqual({ ok: false, error: 'unavailable' });
  expect(mocks.exec).not.toHaveBeenCalled();
});
it('失效 SSH 项目不能回退本地', async () => {
  mocks.project.kind = 'ssh';
  mocks.project.sshHost = '';
  expect(await invoke(IPC_CHANNELS.FILES_ABS)).toEqual({ ok: false, error: 'unavailable' });
});
it.each(['.', './', 'nested/../'])('拒绝根目录重命名 %s', async (rel) => {
  expect(await invoke(IPC_CHANNELS.FILES_RENAME, { rel, name: 'renamed' })).toEqual({
    ok: false,
    error: 'invalid-path',
  });
});
it('拒绝工作区内部绝对路径', async () => {
  expect(await invoke(IPC_CHANNELS.FILES_ABS, { rel: path.join(root, 'file') })).toEqual({
    ok: false,
    error: 'invalid-path',
  });
});
it('本地文件链接定位并选中文件，不执行 exe', async () => {
  const exe = path.join(root, 'EnsoCode-Setup-0.1.32.exe');
  writeFileSync(exe, 'not an executable in test');
  expect(await invoke(IPC_CHANNELS.FILES_REVEAL, { rel: 'EnsoCode-Setup-0.1.32.exe' })).toEqual({
    ok: true,
  });
  expect(mocks.showItemInFolder).toHaveBeenCalledWith(exe);
  expect(mocks.openPath).not.toHaveBeenCalled();
});
it('默认应用只允许显式选择的文档类型，拒绝软链接指向的可执行文件', async () => {
  writeFileSync(path.join(root, 'report.txt'), 'hi');
  writeFileSync(path.join(root, 'setup.exe'), 'mock');
  symlinkSync('setup.exe', path.join(root, 'hidden.txt'));
  const choose = (rel: string) =>
    mocks.handlers.get(IPC_CHANNELS.FILES_OPEN_CONTEXT)?.(
      { sender: { id: 7 } },
      { conversationId: 'conversation', projectId: 'project', rel, itemId: 'dusk:default' }
    );
  expect(await choose('report.txt')).toMatchObject({ ok: true });
  expect(mocks.openPath).toHaveBeenCalledWith(path.join(root, 'report.txt'));
  await choose('setup.exe');
  await choose('hidden.txt');
  expect(mocks.openPath).toHaveBeenCalledTimes(1);
});
it('本地目录链接打开目录', async () => {
  const dir = path.join(root, '中文 空格');
  mkdirSync(dir);
  expect(await invoke(IPC_CHANNELS.FILES_REVEAL, { rel: '中文 空格' })).toEqual({ ok: true });
  expect(mocks.openPath).toHaveBeenCalledWith(dir);
  expect(mocks.showItemInFolder).not.toHaveBeenCalled();
});
// 审计 J1：克隆来的仓库带 tools/Helper.app，文件树「在访达中显示」走目录分支 openPath，macOS 会直接启动应用包
it('应用包目录只定位，不交给 openPath 启动', async () => {
  const bundle = path.join(root, 'tools', 'Helper.app');
  mkdirSync(path.join(bundle, 'Contents'), { recursive: true });
  expect(await invoke(IPC_CHANNELS.FILES_REVEAL, { rel: 'tools/Helper.app' })).toEqual({
    ok: true,
  });
  expect(mocks.showItemInFolder).toHaveBeenCalledWith(bundle);
  expect(mocks.openPath).not.toHaveBeenCalled();
});
// 审计 J1：rel 看不出应用包（软链接、尾斜杠）时，要按真实路径判定
it('指向应用包的软链接与带尾斜杠的路径按真实路径判定，同样只定位', async () => {
  const bundle = path.join(root, 'tools', 'Helper.app');
  mkdirSync(path.join(bundle, 'Contents'), { recursive: true });
  symlinkSync(bundle, path.join(root, 'tools', 'Helper'));
  for (const rel of ['tools/Helper', 'tools/Helper.app/']) {
    expect(await invoke(IPC_CHANNELS.FILES_REVEAL, { rel })).toEqual({ ok: true });
  }
  expect(mocks.showItemInFolder.mock.calls).toEqual([[bundle], [bundle]]);
  expect(mocks.openPath).not.toHaveBeenCalled();
});
it('本地文件链接目标不存在时明确失败', async () => {
  expect(await invoke(IPC_CHANNELS.FILES_REVEAL, { rel: 'missing.md' })).toEqual({
    ok: false,
    error: 'unavailable',
  });
  expect(mocks.showItemInFolder).not.toHaveBeenCalled();
  expect(mocks.openPath).not.toHaveBeenCalled();
});
it('本地文件链接越出工作区时拒绝', async () => {
  expect(await invoke(IPC_CHANNELS.FILES_REVEAL, { rel: '../outside.md' })).toEqual({
    ok: false,
    error: 'invalid-path',
  });
  expect(mocks.showItemInFolder).not.toHaveBeenCalled();
  expect(mocks.openPath).not.toHaveBeenCalled();
});
it('目录打开失败时返回系统错误', async () => {
  mkdirSync(path.join(root, 'broken-open'));
  mocks.openPath.mockResolvedValue('Explorer failed');
  expect(await invoke(IPC_CHANNELS.FILES_REVEAL, { rel: 'broken-open' })).toEqual({
    ok: false,
    error: 'Explorer failed',
  });
});
it('SSH 工作区不误开本机路径', async () => {
  remote();
  expect(await invoke(IPC_CHANNELS.FILES_REVEAL, { rel: 'remote/file.md' })).toEqual({
    ok: false,
    error: 'unsupported',
  });
  expect(mocks.showItemInFolder).not.toHaveBeenCalled();
  expect(mocks.openPath).not.toHaveBeenCalled();
});
it('拒绝软链接指向工作区外的新建路径', async () => {
  symlinkSync(os.tmpdir(), path.join(root, 'escape'));
  expect(await invoke(IPC_CHANNELS.FILES_CREATE, { rel: 'escape', name: 'never-create' })).toEqual({
    ok: false,
    error: 'invalid-path',
  });
});
it('相对路径复制也必须验证路径', async () => {
  expect(
    await invoke(IPC_CHANNELS.FILES_COPY_PATH, { mode: 'relative', rel: '../escape' })
  ).toEqual({ ok: false, error: 'invalid-path' });
});
function remote() {
  mocks.project.kind = 'ssh';
  mocks.exec.mockImplementation(async (args: string[]) => {
    const result = spawnSync(args[0], args.slice(1), {
      encoding: 'utf8',
      env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', LC_ALL: 'C' },
      timeout: 10_000,
    });
    return { code: result.status, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
  });
}
it('SSH 创建同名文件报告冲突且不覆盖', { timeout: 20_000 }, async () => {
  remote();
  writeFileSync(path.join(root, 'file'), 'keep');
  expect(await invoke(IPC_CHANNELS.FILES_CREATE, { rel: '', name: 'file' })).toEqual({
    ok: false,
    error: 'exists',
  });
  expect(readFileSync(path.join(root, 'file'), 'utf8')).toBe('keep');
});
it('Windows 客户端也拒绝删除 SSH 根目录', async () => {
  remote();
  const remoteRoot = root;
  const original = path.resolve;
  const spy = vi
    .spyOn(path, 'resolve')
    .mockImplementation((...parts) =>
      parts.length === 1 && parts[0] === remoteRoot
        ? path.win32.resolve(...parts)
        : original(...parts)
    );
  mocks.exec.mockResolvedValue({ code: 0, stdout: '', stderr: '' });
  try {
    expect(await invoke(IPC_CHANNELS.FILES_REMOVE, { rel: '.' })).toEqual({
      ok: false,
      error: 'invalid-path',
    });
    expect(mocks.exec.mock.calls.some(([args]) => args[0] === 'rm')).toBe(false);
  } finally {
    spy.mockRestore();
  }
});
it('SSH 在本机 shell 支持成功重命名', { timeout: 20_000 }, async () => {
  remote();
  writeFileSync(path.join(root, 'file'), 'keep');
  expect(await invoke(IPC_CHANNELS.FILES_RENAME, { name: 'renamed' })).toEqual({
    ok: true,
    rel: 'renamed',
  });
  expect(readFileSync(path.join(root, 'renamed'), 'utf8')).toBe('keep');
  expect(existsSync(path.join(root, 'file'))).toBe(false);
});
it('SSH 重命名不将源移动到已有目录内', { timeout: 20_000 }, async () => {
  remote();
  writeFileSync(path.join(root, 'file'), 'keep');
  mkdirSync(path.join(root, 'taken'));
  expect(await invoke(IPC_CHANNELS.FILES_RENAME, { name: 'taken' })).toEqual({
    ok: false,
    error: 'exists',
  });
  expect(existsSync(path.join(root, 'file'))).toBe(true);
  expect(existsSync(path.join(root, 'taken/file'))).toBe(false);
});
it('SSH 拒绝软链接逃逸', { timeout: 20_000 }, async () => {
  remote();
  symlinkSync(os.tmpdir(), path.join(root, 'escape'));
  expect(await invoke(IPC_CHANNELS.FILES_ABS, { rel: 'escape' })).toEqual({
    ok: false,
    error: 'invalid-path',
  });
});
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG_MAGIC = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);

it('Markdown 预览读图片：本地位图返回 data URL', async () => {
  writeFileSync(path.join(root, 'a.png'), PNG_MAGIC);
  expect(await invoke(IPC_CHANNELS.FILES_READ_IMAGE, { rel: 'a.png' })).toEqual({
    ok: true,
    dataUrl: `data:image/png;base64,${PNG_MAGIC.toString('base64')}`,
  });
});
it('Markdown 预览读图片：内容魔数与扩展名不符时拒绝（改后缀伪装）', async () => {
  writeFileSync(path.join(root, 'fake.png'), '<svg onload="alert(1)"></svg>');
  expect(await invoke(IPC_CHANNELS.FILES_READ_IMAGE, { rel: 'fake.png' })).toEqual({
    ok: false,
    error: 'unsupported',
  });
});
it('Markdown 预览读图片：svg 支持（只通过 <img> 标签渲染，浏览器按图片上下文禁脚本）', async () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>';
  writeFileSync(path.join(root, 'a.svg'), svg);
  expect(await invoke(IPC_CHANNELS.FILES_READ_IMAGE, { rel: 'a.svg' })).toEqual({
    ok: true,
    dataUrl: `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`,
  });
});
it('Markdown 预览读图片：未知扩展名不支持', async () => {
  writeFileSync(path.join(root, 'a.txt'), 'plain text');
  expect(await invoke(IPC_CHANNELS.FILES_READ_IMAGE, { rel: 'a.txt' })).toEqual({
    ok: false,
    error: 'unsupported',
  });
});
it('Markdown 预览读图片：越权路径拒绝', async () => {
  expect(await invoke(IPC_CHANNELS.FILES_READ_IMAGE, { rel: '../escape.png' })).toEqual({
    ok: false,
    error: 'invalid-path',
  });
});
it('Markdown 预览读图片：SSH 走 base64 命令解析', { timeout: 20_000 }, async () => {
  remote();
  writeFileSync(path.join(root, 'a.jpg'), JPEG_MAGIC);
  expect(await invoke(IPC_CHANNELS.FILES_READ_IMAGE, { rel: 'a.jpg' })).toEqual({
    ok: true,
    dataUrl: `data:image/jpeg;base64,${JPEG_MAGIC.toString('base64')}`,
  });
});
it('Markdown 预览读图片：SSH 内容魔数与声明 mime 不符时拒绝', { timeout: 20_000 }, async () => {
  remote();
  writeFileSync(path.join(root, 'fake.jpg'), '<svg onload="alert(1)"></svg>');
  expect(await invoke(IPC_CHANNELS.FILES_READ_IMAGE, { rel: 'fake.jpg' })).toEqual({
    ok: false,
    error: 'unsupported',
  });
});
it('剪贴板异常返回结果', async () => {
  writeFileSync(path.join(root, 'file'), '');
  mocks.writeText.mockImplementation(() => {
    throw new Error('clipboard');
  });
  expect(await invoke(IPC_CHANNELS.FILES_COPY_PATH, { mode: 'relative' })).toEqual({
    ok: false,
    error: 'unavailable',
  });
});
it('聊天链接批量判定：按会话 cwd 校验存在性，SSH 与错会话一律判断不了', async () => {
  mkdirSync(path.join(root, 'src'));
  writeFileSync(path.join(root, 'src/a.ts'), '');
  expect(
    await invoke(IPC_CHANNELS.FILES_RESOLVE_LINKS, { rels: ['src/a.ts', 'src', 'x.ts', '../y'] })
  ).toEqual({
    ok: true,
    items: [{ rel: 'src/a.ts', kind: 'file' }, { rel: 'src', kind: 'dir' }, null, null],
  });
  expect(await invoke(IPC_CHANNELS.FILES_RESOLVE_LINKS, { rels: 'src/a.ts' })).toEqual({
    ok: false,
    error: 'unavailable',
  });
  remote();
  expect(await invoke(IPC_CHANNELS.FILES_RESOLVE_LINKS, { rels: ['src/a.ts'] })).toEqual({
    ok: false,
    error: 'unsupported',
  });
  mocks.project.kind = 'local';
  mocks.conversation.projectId = 'other';
  expect(await invoke(IPC_CHANNELS.FILES_RESOLVE_LINKS, { rels: ['src/a.ts'] })).toEqual({
    ok: false,
    error: 'unavailable',
  });
});
it('工作区搜索拒绝不匹配的会话且不跑 rg', async () => {
  mocks.conversation.projectId = 'other';
  expect(
    await invoke(IPC_CHANNELS.FILES_SEARCH_WORKSPACE, { query: 'chat', mode: 'names' })
  ).toEqual({ ok: false, error: 'unavailable' });
  expect(mocks.search).not.toHaveBeenCalled();
});
it('SSH 工作区搜索不跑本地 rg', async () => {
  remote();
  expect(
    await invoke(IPC_CHANNELS.FILES_SEARCH_WORKSPACE, { query: 'chat', mode: 'names' })
  ).toEqual({ ok: false, error: 'unsupported' });
  expect(mocks.search).not.toHaveBeenCalled();
});
it('本地搜索 cwd 来自会话而不是请求路径', async () => {
  await invoke(IPC_CHANNELS.FILES_SEARCH_WORKSPACE, {
    query: 'chat',
    mode: 'names',
    cwd: '/etc',
    rootPath: '/etc',
  });
  expect(mocks.search).toHaveBeenCalledWith(
    root,
    expect.objectContaining({
      conversationId: 'conversation',
      projectId: 'project',
      query: 'chat',
      mode: 'names',
    }),
    undefined,
    expect.any(AbortSignal)
  );
});
// 审计 F6：同一会话每次按键（150ms 防抖）都发新搜索，Main 要取消上一个 rg；别的会话、别的窗口互不影响
it('同一窗口同一会话的新搜索取消上一个，其他会话与窗口的搜索不受影响', async () => {
  const finishAll: Array<() => void> = [];
  mocks.search.mockImplementation(
    (_cwd, _request, _run, signal) =>
      new Promise((resolve) => {
        finishAll.push(() => resolve({ ok: true, mode: 'content', hits: [], truncated: false }));
        (signal as AbortSignal | undefined)?.addEventListener('abort', () =>
          resolve({ ok: false, error: 'cancelled' })
        );
      })
  );
  const search = (sender: number, request: Record<string, unknown>) =>
    mocks.handlers.get(IPC_CHANNELS.FILES_SEARCH_WORKSPACE)?.(
      { sender: { id: sender } },
      { conversationId: 'conversation', projectId: 'project', mode: 'content', ...request }
    );
  const settled = (promise: Promise<unknown> | undefined) =>
    Promise.race([promise, new Promise((resolve) => setTimeout(() => resolve('pending'), 50))]);
  const first = search(1, { query: 'a' });
  const otherConversation = search(1, { conversationId: 'other', query: 'a' });
  const otherWindow = search(2, { query: 'a' });
  const latest = search(1, { query: 'ab' });
  expect(await settled(first)).toEqual({ ok: false, error: 'cancelled' });
  expect(await settled(otherConversation)).toBe('pending');
  expect(await settled(otherWindow)).toBe('pending');
  expect(await settled(latest)).toBe('pending');
  for (const finish of finishAll) finish();
  await Promise.all([otherConversation, otherWindow, latest]);
});

describe('工作区外文件只定位（#157）', () => {
  let outsideDir = '';
  beforeEach(() => {
    outsideDir = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'files-outside-')));
  });
  afterEach(() => rmSync(outsideDir, { recursive: true, force: true }));
  const revealExternal = (file: unknown) =>
    mocks.handlers.get(IPC_CHANNELS.FILES_REVEAL_EXTERNAL)?.(
      { sender: { id: 7 } },
      { conversationId: 'conversation', projectId: 'project', path: file }
    );

  const externalLink = (file: string, intent: string) =>
    mocks.handlers.get(IPC_CHANNELS.FILES_REVEAL_EXTERNAL)?.(
      { sender: { id: 7 } },
      { conversationId: 'conversation', projectId: 'project', path: file, intent }
    );
  it('外部目录需确认，应用包和安装文件绝不执行', async () => {
    expect(await externalLink(outsideDir, 'locate')).toMatchObject({
      ok: false,
      error: 'cancelled',
    });
    mocks.confirmReveal.mockResolvedValue(true);
    mocks.openPath.mockResolvedValue('');
    expect(await externalLink(outsideDir, 'locate')).toMatchObject({ ok: true });
    expect(mocks.openPath).toHaveBeenCalledWith(outsideDir);
    const app = path.join(outsideDir, 'test.app');
    mkdirSync(app);
    expect(await externalLink(app, 'locate')).toMatchObject({ ok: true });
    expect(mocks.showItemInFolder).toHaveBeenCalledWith(app);
    expect(mocks.openPath).toHaveBeenCalledTimes(1);
  });
  it('外部受限预览仅限确认过的普通 HTML，取消、替换、身份失效均拒绝', async () => {
    const page = path.join(outsideDir, 'demo.html');
    writeFileSync(page, 'example');
    expect(await externalLink(page, 'preview')).toMatchObject({ ok: false, error: 'cancelled' });
    expect(previewOutside).not.toHaveBeenCalled();
    mocks.confirmReveal.mockResolvedValue(true);
    expect(await externalLink(page, 'preview')).toMatchObject({ ok: true });
    expect(previewOutside).toHaveBeenCalledTimes(1);
    const exe = path.join(outsideDir, 'app.exe');
    writeFileSync(exe, 'mock');
    expect(await externalLink(exe, 'preview')).toMatchObject({ ok: false });
    mocks.confirmReveal.mockImplementationOnce(async () => {
      rmSync(page);
      symlinkSync(exe, page);
      return true;
    });
    expect(await externalLink(page, 'preview')).toMatchObject({ ok: false });
    rmSync(page);
    writeFileSync(page, 'x');
    mocks.confirmReveal.mockImplementationOnce(async () => {
      mocks.conversation.lifecycle = 'ended';
      return true;
    });
    expect(await externalLink(page, 'preview')).toMatchObject({ ok: false });
    expect(previewOutside).toHaveBeenCalledTimes(1);
    expect(mocks.openPath).not.toHaveBeenCalled();
    expect(mocks.showItemInFolder).not.toHaveBeenCalled();
  });

  it('本会话写入工具写过的文件直接定位，不弹确认、不打开', async () => {
    const file = path.join(outsideDir, 'report.md');
    writeFileSync(file, 'x');
    mocks.sessionMessages.mockResolvedValue([
      {
        role: 'assistant',
        content: [{ type: 'toolCall', id: 'w', name: 'write', arguments: { path: file } }],
      },
      { role: 'toolResult', toolName: 'write', toolCallId: 'w', content: [] },
    ]);
    expect(await revealExternal(file)).toEqual({ ok: true });
    expect(mocks.showItemInFolder).toHaveBeenCalledWith(file);
    expect(mocks.confirmReveal).not.toHaveBeenCalled();
    expect(mocks.openPath).not.toHaveBeenCalled();
  });

  it('未被本会话写过：Main 先弹确认框显示真实路径，取消则不定位', async () => {
    const file = path.join(outsideDir, 'unknown.md');
    writeFileSync(file, 'x');
    expect(await revealExternal(file)).toEqual({ ok: false, error: 'cancelled' });
    expect(mocks.confirmReveal).toHaveBeenCalledWith(7, file, expect.any(String));
    expect(mocks.showItemInFolder).not.toHaveBeenCalled();
    mocks.confirmReveal.mockResolvedValue(true);
    expect(await revealExternal(file)).toEqual({ ok: true });
    expect(mocks.showItemInFolder).toHaveBeenCalledWith(file);
    expect(mocks.openPath).not.toHaveBeenCalled();
  });

  it('会话记录读取失败按未写过处理', async () => {
    const file = path.join(outsideDir, 'x.md');
    writeFileSync(file, 'x');
    mocks.sessionMessages.mockRejectedValue(new Error('broken'));
    expect(await revealExternal(file)).toEqual({ ok: false, error: 'cancelled' });
    expect(mocks.confirmReveal).toHaveBeenCalled();
  });

  it('不存在、目录、相对路径：invalid-path，不弹确认、不定位', async () => {
    for (const input of [path.join(outsideDir, 'missing.md'), outsideDir, 'x.md', 1]) {
      expect(await revealExternal(input)).toEqual({ ok: false, error: 'invalid-path' });
    }
    expect(mocks.confirmReveal).not.toHaveBeenCalled();
    expect(mocks.showItemInFolder).not.toHaveBeenCalled();
    expect(mocks.openPath).not.toHaveBeenCalled();
  });

  it('身份不符或 SSH 项目不定位本机路径', async () => {
    const file = path.join(outsideDir, 'x.md');
    writeFileSync(file, 'x');
    mocks.conversation = { projectId: 'other', lifecycle: 'active' };
    expect(await revealExternal(file)).toEqual({ ok: false, error: 'unavailable' });
    mocks.conversation = { projectId: 'project', lifecycle: 'active' };
    mocks.project = { ...mocks.project, kind: 'ssh' };
    expect(await revealExternal(file)).toEqual({ ok: false, error: 'unsupported' });
    expect(mocks.showItemInFolder).not.toHaveBeenCalled();
  });
});

describe('SSH 文件监听', () => {
  function watchSender(id: number) {
    const sender = {
      id,
      destroyed: false,
      once: vi.fn(),
      send: vi.fn(),
      isDestroyed: () => sender.destroyed,
    };
    return sender;
  }
  const watch = (channel: string, sender: ReturnType<typeof watchSender>) =>
    mocks.handlers.get(channel)?.(
      { sender },
      { conversationId: 'conversation', projectId: 'project', rel: 'file' }
    );
  const cksumCalls = () => mocks.exec.mock.calls.filter(([args]) => args[0] === 'cksum');
  /** 远端路径校验（bash realpath 脚本）挂起，由测试决定何时放行；cksum 照常返回 */
  function holdPathCheck(): () => void {
    let pass = () => {};
    mocks.exec.mockImplementation((args: string[]) =>
      args[0] === 'bash'
        ? new Promise((resolve) => {
            pass = () => resolve({ code: 0, stdout: '', stderr: '' });
          })
        : Promise.resolve({ code: 0, stdout: '1 2 file\n', stderr: '' })
    );
    return () => pass();
  }

  beforeEach(() => {
    mocks.project.kind = 'ssh';
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  // 审计 J4：exec 超时或 ssh 起不来会 reject；轮询没兜底就成了未处理 rejection，无界面服务端（Node ≥22）默认直接退出
  it('轮询时 ssh 失败不产生未处理的 rejection', async () => {
    const rejections: unknown[] = [];
    const record = (reason: unknown) => rejections.push(reason);
    process.on('unhandledRejection', record);
    const sender = watchSender(201);
    mocks.exec.mockImplementation(async (args: string[]) => {
      if (args[0] === 'cksum') throw new Error('ssh command timed out after 10000ms');
      return { code: 0, stdout: '', stderr: '' };
    });
    try {
      expect(await watch(IPC_CHANNELS.FILES_WATCH_START, sender)).toEqual({ ok: true });
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(cksumCalls()).toHaveLength(1);
      expect(rejections).toEqual([]);
    } finally {
      await watch(IPC_CHANNELS.FILES_WATCH_STOP, sender);
      process.off('unhandledRejection', record);
    }
  });

  // 审计 J4：远端卡住时一轮要等 10s 才超时，轮询每 2s 一轮，没有在途标记会叠出一串 ssh 进程
  it('上一轮还没回来时不叠加新的 ssh 轮询', async () => {
    vi.useFakeTimers();
    const sender = watchSender(202);
    mocks.exec.mockImplementation((args: string[]) =>
      args[0] === 'cksum'
        ? new Promise(() => {})
        : Promise.resolve({ code: 0, stdout: '', stderr: '' })
    );
    try {
      expect(await watch(IPC_CHANNELS.FILES_WATCH_START, sender)).toEqual({ ok: true });
      await vi.advanceTimersByTimeAsync(6_000);
      expect(cksumCalls()).toHaveLength(1);
    } finally {
      await watch(IPC_CHANNELS.FILES_WATCH_STOP, sender);
    }
  });

  // 审计 J4：路径校验是一次 ssh 往返，期间关掉标签时 stop 先到、释放的是空，之后建立的轮询再也没人释放
  it('路径校验期间到达的 stop 作废这次监听，不留下轮询', async () => {
    vi.useFakeTimers();
    const sender = watchSender(203);
    const passCheck = holdPathCheck();
    try {
      const started = watch(IPC_CHANNELS.FILES_WATCH_START, sender);
      expect(await watch(IPC_CHANNELS.FILES_WATCH_STOP, sender)).toEqual({ ok: true });
      passCheck();
      await started;
      await vi.advanceTimersByTimeAsync(6_000);
      expect(cksumCalls()).toEqual([]);
    } finally {
      await watch(IPC_CHANNELS.FILES_WATCH_STOP, sender);
    }
  });

  // 同一隐患的另一条路：路径校验期间窗口销毁，destroyed 钩子只清得到已建立的监听
  it('路径校验期间窗口销毁，不再建立轮询', async () => {
    vi.useFakeTimers();
    const sender = watchSender(204);
    const passCheck = holdPathCheck();
    try {
      const started = watch(IPC_CHANNELS.FILES_WATCH_START, sender);
      sender.destroyed = true;
      passCheck();
      await started;
      await vi.advanceTimersByTimeAsync(6_000);
      expect(cksumCalls()).toEqual([]);
    } finally {
      await watch(IPC_CHANNELS.FILES_WATCH_STOP, sender);
    }
  });

  it('路径校验通过后照常轮询，内容变化时推送 change，stop 后停止', async () => {
    vi.useFakeTimers();
    const sender = watchSender(205);
    let sum = '1 2 file\n';
    mocks.exec.mockImplementation(async (args: string[]) =>
      args[0] === 'cksum'
        ? { code: 0, stdout: sum, stderr: '' }
        : { code: 0, stdout: '', stderr: '' }
    );
    expect(await watch(IPC_CHANNELS.FILES_WATCH_START, sender)).toEqual({ ok: true });
    await vi.advanceTimersByTimeAsync(0);
    sum = '3 4 file\n';
    await vi.advanceTimersByTimeAsync(2_000);
    expect(sender.send).toHaveBeenCalledWith(IPC_CHANNELS.FILES_WATCH_EVENT, {
      conversationId: 'conversation',
      rel: 'file',
      type: 'change',
    });
    expect(await watch(IPC_CHANNELS.FILES_WATCH_STOP, sender)).toEqual({ ok: true });
    const calls = cksumCalls().length;
    await vi.advanceTimersByTimeAsync(6_000);
    expect(cksumCalls()).toHaveLength(calls);
  });
});
