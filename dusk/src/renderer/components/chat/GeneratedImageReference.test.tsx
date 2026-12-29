import { createHash } from 'node:crypto';
import type { ProjectedMessage } from '@shared/types/agent';
import { parseHTML } from 'linkedom';
import { act, createRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildTimeline } from '@/stores/sessions/timeline';
import { Composer } from './Composer';
import { DuskMemberArtifacts } from './DuskMemberArtifacts';
import { GeneratedImageContext, type ReferenceTarget } from './GeneratedImageReference';
import { TimelineRow } from './TimelineRow';

const session = vi.hoisted(() => ({ getState: vi.fn() }));
vi.mock('@/i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock('@/stores/settings', () => ({
  useSettingsStore: (select: (state: object) => unknown) =>
    select({ keybindings: {}, privacyMasking: { enabled: false } }),
}));
vi.mock('@/stores/sessions', () => ({ useSessionsStore: Object.assign(() => null, session) }));
vi.mock('@/hooks/useViewport', () => ({ useIsMobile: () => false }));
vi.mock('@/hooks/useMentionSearch', () => ({
  useMentionSearch: () => [],
  flattenMentionRoot: () => [],
}));
vi.mock('./Markdown', async () => ({
  Markdown: () => null,
  MarkdownLinkContext: (await import('react')).createContext(null),
}));
vi.mock('./EditDiff', () => ({ EditDiff: () => null }));
vi.mock('./ReadFileView', () => ({ ReadFileView: () => null }));
vi.mock('./ZoomableImage', () => ({ ZoomableImage: () => <img alt="缩略图" src="preview.png" /> }));
vi.mock('@/components/ui/dialog', () => ({
  Dialog: () => null,
  DialogContent: () => null,
  DialogHeader: () => null,
  DialogPanel: () => null,
  DialogTitle: () => null,
}));

const first = '/project/output/a.png';
const second = '/project/output/b.png';
const outside = '/home/user/.pi/scratch/pi-a/imagegen-5f6b106a-d547-4ae7-96a2-a04fc6eb6d91.png';
const original =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const dataUrl = `data:image/png;base64,${original}`;
const existing = [{ mimeType: 'image/png', data: 'existing' }];
const initial = '保留我的输入';
const send = vi.fn();
const submit = vi.fn();
const agent = {
  prompt: vi.fn(),
  steer: vi.fn(),
  readParentHistoryTail: vi.fn(),
  readChildRun: vi.fn(),
};
const workspaceFiles = { readImage: vi.fn(), absPath: vi.fn(), duskSessionArtifacts: vi.fn() };
const network = vi.fn();
const dispatch = vi.fn();
const decode = vi.fn();
const target = createRef<ReferenceTarget>();
let root: Root;
let container: HTMLElement;
let conversationId: string;

function result(paths: string[], toolName = 'ImageGen'): ProjectedMessage {
  return {
    role: 'toolResult',
    toolCallId: 'gen',
    toolName,
    generatedImages: paths,
    content: [
      {
        type: 'text',
        text: JSON.stringify({
          items: paths.map((path) => ({ status: 'success', path, mimeType: 'image/png' })),
        }),
      },
      { type: 'image', data: 'not-the-original', mimeType: 'image/png' },
    ],
  };
}

async function show({
  id = conversationId,
  paths = [first, second],
  tool = 'ImageGen',
  kind = 'local',
  prefill = false,
  locked = false,
  member = false,
} = {}) {
  const messages: ProjectedMessage[] = [
    { role: 'assistant', content: [{ type: 'toolCall', id: 'gen', name: tool }] },
    result(paths, tool),
  ];
  const child = { sessionId: 'child-a', generation: 'generation-a' };
  const customEntries = member ? [{ kind: 'agent-completed', child, receiptImages: paths }] : [];
  const conversation = { id, projectId: 'p', messages: member ? [] : messages, customEntries };
  session.getState.mockReturnValue({ activeId: id, conversations: { [id]: conversation } });
  const item = buildTimeline(messages, false)[0];
  await act(async () => {
    root.render(
      <GeneratedImageContext.Provider
        value={{ conversationId: id, projectId: 'p', cwd: '/project', kind, target, locked }}
      >
        {member ? <DuskMemberArtifacts images={paths} /> : <TimelineRow key={id} item={item} />}
        <Composer
          dusk
          referenceTarget={target}
          focusKey={id}
          cwd="/project"
          autoFocus={false}
          commands={[]}
          running={false}
          busy={false}
          locked={locked}
          injectedDraft={prefill ? initial : undefined}
          injectedImages={prefill ? existing : undefined}
          onSend={send}
          onSubmitRequest={submit}
          onAbort={vi.fn()}
        />
      </GeneratedImageContext.Provider>
    );
  });
}

function actions() {
  return [...container.querySelectorAll('button')].filter(
    (button) => button.textContent === '引用此图'
  );
}

function attachments() {
  return [...container.querySelectorAll('[data-enso="composer"] img')].map((img) =>
    img.getAttribute('src')
  );
}

const text = () => container.querySelector('[role="combobox"]')?.textContent;
const click = async (index = 0) => {
  const button = actions()[index];
  expect(button).toBeDefined();
  await act(async () => button.click());
};

beforeEach(() => {
  vi.resetAllMocks();
  const { window } = parseHTML('<html><body><div id="root"></div></body></html>');
  vi.stubGlobal('window', window);
  vi.stubGlobal('document', window.document);
  vi.stubGlobal('Node', window.Node);
  vi.stubGlobal('HTMLElement', window.HTMLElement);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', network);
  decode.mockImplementation(async (src) => {
    if (src !== dataUrl) throw new Error('invalid image');
  });
  vi.stubGlobal(
    'Image',
    class {
      src = '';
      async decode() {
        await decode(this.src);
      }
    }
  );
  Object.assign(window, {
    electronAPI: { workspaceFiles, agent, agentDispatch: { dispatch } },
    getSelection: () => null,
  });
  workspaceFiles.absPath.mockImplementation(async ({ rel }) => ({
    ok: true,
    local: true,
    abs: `/project/${rel}`,
  }));
  workspaceFiles.readImage.mockResolvedValue({ ok: true, dataUrl });
  container = window.document.getElementById('root') as unknown as HTMLElement;
  root = createRoot(container);
  conversationId = crypto.randomUUID();
});

afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
  expect(send).not.toHaveBeenCalled();
  expect(submit).not.toHaveBeenCalled();
  expect(agent.prompt).not.toHaveBeenCalled();
  expect(agent.steer).not.toHaveBeenCalled();
  expect(dispatch).not.toHaveBeenCalled();
  expect(network).not.toHaveBeenCalled();
});

describe('对话内引用生图结果', () => {
  it.each(['ImageGen', 'codemode'])(
    '%s 只取点中的第二张原图，保留正文与原附件，可单独移除',
    async (tool) => {
      await show({ tool, prefill: true });
      expect(text()).toBe(initial);
      expect(actions()).toHaveLength(2);
      await click(1);
      expect(workspaceFiles.readImage.mock.calls).toEqual([
        [{ conversationId, projectId: 'p', rel: 'output/b.png' }],
      ]);
      expect(attachments()).toEqual(['data:image/png;base64,existing', dataUrl]);
      const remove = container.querySelectorAll<HTMLButtonElement>('[aria-label="移除图片附件"]');
      await act(async () => remove[1].click());
      expect(attachments()).toEqual(['data:image/png;base64,existing']);
      expect(text()).toBe(initial);
    }
  );

  it.each([
    { ok: false, error: 'invalid-path' },
    { ok: true, dataUrl: 'data:image/png;base64,' },
    { ok: true, dataUrl: 'data:image/svg+xml;base64,PHN2Zz4=' },
    { ok: true, dataUrl: 'data:image/png;base64,%%%%' },
    { ok: true, dataUrl: 'data:image/png;base64,iVBORw0KGgo=' },
    { ok: true, dataUrl: 'https://example.invalid/a.png' },
  ])('原图拒绝或损坏时不改草稿、不走预览后门，允许重试：%j', async (failure) => {
    workspaceFiles.readImage.mockResolvedValueOnce(failure);
    await show({ prefill: true });
    await click();
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
    expect(attachments()).toEqual(['data:image/png;base64,existing']);
    expect(text()).toBe(initial);
    expect(agent.readParentHistoryTail).not.toHaveBeenCalled();
    expect(workspaceFiles.duskSessionArtifacts).not.toHaveBeenCalled();
    await click();
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(attachments()).toEqual(['data:image/png;base64,existing', dataUrl]);
  });

  it('切换会话后只在原会话恢复参考图与文字', async () => {
    await show({ prefill: true });
    await click(1);
    await show({ id: 'other' });
    expect(attachments()).toEqual([]);
    expect(text()).toBe('');
    await show();
    expect(attachments()).toEqual(['data:image/png;base64,existing', dataUrl]);
    expect(text()).toBe(initial);
  });

  it.each([false, true])('读取期间切换会话，过期结果不能进入新草稿（切回：%s）', async (back) => {
    const pending = Promise.withResolvers<unknown>();
    workspaceFiles.readImage.mockReturnValueOnce(pending.promise);
    await show({ prefill: true });
    await click(1);
    expect(container.querySelector('button[aria-busy="true"]')?.hasAttribute('disabled')).toBe(
      true
    );
    await show({ id: 'other' });
    if (back) await show();
    await act(async () => pending.resolve({ ok: true, dataUrl }));
    expect(attachments()).toEqual(back ? ['data:image/png;base64,existing'] : []);
    if (!back) await show();
    expect(attachments()).toEqual(['data:image/png;base64,existing']);
  });

  it('输入被锁定时不读取原图', async () => {
    await show({ locked: true });
    await act(async () => actions()[0]?.click());
    expect(workspaceFiles.readImage).not.toHaveBeenCalled();
    expect(attachments()).toEqual([]);
  });

  it('MIME 声明与实际字节不一致，即使浏览器可以解码也不能引用', async () => {
    decode.mockResolvedValueOnce(undefined);
    workspaceFiles.readImage.mockResolvedValueOnce({
      ok: true,
      dataUrl: 'data:image/png;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==',
    });
    await show();
    await click();
    expect(attachments()).toEqual([]);
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
  });

  it('消息已被替换，即便路径相同也不能从旧行读图', async () => {
    await show();
    session.getState().conversations[conversationId].messages = [result([first, second])];
    await click();
    expect(workspaceFiles.readImage).not.toHaveBeenCalled();
    expect(attachments()).toEqual([]);
  });

  it('旧成员代际的回执不能借同名新会话获取原图', async () => {
    await show({ member: true, paths: [outside] });
    session.getState().conversations['child-a'] = {
      id: 'child-a',
      parentId: conversationId,
      generation: 'later',
    };
    await click();
    expect(agent.readChildRun).not.toHaveBeenCalled();
    expect(attachments()).toEqual([]);
  });

  it('临时会话从成员回执准确定位同名的第二张产物；只提交会话、项目和产物标识', async () => {
    const secondPath = outside.replace('pi-a', 'pi-b');
    const loaded = Promise.withResolvers<void>();
    workspaceFiles.duskSessionArtifacts.mockImplementation(async () => {
      loaded.resolve();
      return { ok: true, kind: 'image', dataUrl };
    });
    await show({ kind: 'scratch', paths: [outside, secondPath], member: true });
    expect(actions()).toHaveLength(2);
    await act(async () => {
      actions()[1].click();
      await loaded.promise;
    });
    const id = createHash('sha256').update(`${conversationId}\0${secondPath}`).digest('hex');
    expect(workspaceFiles.duskSessionArtifacts.mock.calls).toEqual([
      [{ conversationId, projectId: 'p', operation: 'read-image', id }],
    ]);
    expect(attachments()).toEqual([dataUrl]);
  });

  it('项目会话在工作区外的 ImageGen 原图按成功回执精确配对，不能用第一张或预览', async () => {
    const another = outside.replace('pi-a', 'pi-b');
    const paths = [outside, another];
    const generated = result(paths);
    generated.content[0] = {
      type: 'text',
      text: JSON.stringify({
        items: [
          { status: 'success', path: outside, mimeType: 'image/png' },
          { status: 'error', path: null, mimeType: null },
          { status: 'success', path: another, mimeType: 'image/png' },
        ],
      }),
    };
    generated.content.push({ type: 'image', data: original, mimeType: 'image/png' });
    agent.readParentHistoryTail.mockResolvedValue({
      ok: true,
      baseIndex: 1,
      messages: [generated],
    });
    await show({ paths });
    await click(1);
    expect(agent.readParentHistoryTail).toHaveBeenCalledWith(conversationId, 2);
    expect(attachments()).toEqual([dataUrl]);
  });

  it('工作区外的回执与原始附件无法一一对应时不按下标猜图', async () => {
    const paths = [outside, outside.replace('pi-a', 'pi-b')];
    const generated = result(paths);
    generated.content[1] = { type: 'image', data: original, mimeType: 'image/png' };
    agent.readParentHistoryTail.mockResolvedValue({
      ok: true,
      baseIndex: 1,
      messages: [generated],
    });
    await show({ paths });
    await click();
    expect(attachments()).toEqual([]);
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
  });

  it('成员回执只能从本场登记的成员历史获取原图，跨尾窗按路径核对', async () => {
    const generated = result([outside]);
    generated.content[1] = { type: 'image', data: original, mimeType: 'image/png' };
    agent.readChildRun
      .mockResolvedValueOnce({
        ok: true,
        baseIndex: 2,
        messages: [{ role: 'assistant', content: [] }],
      })
      .mockResolvedValueOnce({ ok: true, baseIndex: 1, messages: [generated] });
    await show({ member: true, paths: [outside] });
    await click();
    expect(attachments()).toEqual([dataUrl]);
    expect(agent.readChildRun).toHaveBeenLastCalledWith(conversationId, 'child-a', 2);
    expect(agent.readParentHistoryTail).not.toHaveBeenCalled();
  });

  it('工作区切换后即使相对路径相同也拒绝取用其他原图', async () => {
    workspaceFiles.absPath.mockResolvedValue({ ok: true, abs: '/other/output/a.png', local: true });
    await show();
    await click();
    expect(workspaceFiles.readImage).not.toHaveBeenCalled();
    expect(attachments()).toEqual([]);
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
  });

  it('加载中会话失去访问资格，不把回包放进尚未卸载的输入框', async () => {
    const pending = Promise.withResolvers<unknown>();
    workspaceFiles.readImage.mockReturnValueOnce(pending.promise);
    await show();
    await click();
    session.getState().conversations[conversationId].ended = true;
    await act(async () => pending.resolve({ ok: true, dataUrl }));
    expect(attachments()).toEqual([]);
  });

  it('产物接口拒绝时不会改读历史、预览或原始路径', async () => {
    const denied = Promise.withResolvers<void>();
    workspaceFiles.duskSessionArtifacts.mockImplementation(async () => {
      denied.resolve();
      return { ok: false, error: 'unavailable' };
    });
    await show({ kind: 'scratch', paths: [outside] });
    expect(actions()).toHaveLength(1);
    await act(async () => {
      actions()[0].click();
      await denied.promise;
    });
    expect(attachments()).toEqual([]);
    expect(agent.readParentHistoryTail).not.toHaveBeenCalled();
    expect(workspaceFiles.readImage).not.toHaveBeenCalled();
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
  });
});
