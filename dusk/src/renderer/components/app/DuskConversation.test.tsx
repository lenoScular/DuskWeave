import { type DuskTeam, resolveDuskRoster } from '@shared/duskRoster';
import { DUSK_BUZHI_ID, DUSK_DESIGN_ID, DUSK_YUNSHEN_ID } from '@shared/duskRosterCatalog';
import { parseHTML } from 'linkedom';
import { act, useContext } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DuskBrowserContext } from './conversationFilePanel';
import { DuskConversation } from './DuskConversation';
import type { PanelMemory } from './duskRecent';

vi.mock('@/components/chat/ModelPicker', () => ({
  resolvePickerCapabilities: () => ({ reasoning: true }),
}));
vi.mock('@/stores/modelDirectory/useProviders', () => ({ useUsableProviders: () => [] }));
vi.mock('@/stores/modelMeta', () => ({ useModelMeta: () => ({}) }));
vi.mock('@/components/chat/Markdown', () => ({ markdownComponents: {} }));

vi.mock('./WindowChrome', () => ({
  WindowControls: () => <div data-window-controls />,
}));
vi.mock('./DuskCanvas', () => ({
  DuskCanvas: ({ onClose }: { onClose: () => void }) => (
    <button type="button" onClick={onClose}>
      返回列表
    </button>
  ),
}));

vi.mock('../../../../vendor/open-vetta-design/DuskVettaHost.jsx', () => ({
  DuskVettaHost: ({ current, onReturn }: { current: string; onReturn: () => void }) => (
    <section aria-label="Vetta 设计画布" data-design={current}>
      <input aria-label="画布预览中的输入" />
      <button type="button" onClick={onReturn}>
        返回列表
      </button>
    </section>
  ),
}));

vi.mock('@/components/sidepanel/BrowserView', () => ({
  BrowserView: ({
    conversationId,
    panelApi,
  }: {
    conversationId: string;
    panelApi: { id: string };
  }) => (
    <input
      aria-label="浏览器地址"
      data-conversation={conversationId}
      data-browser-tab={panelApi.id}
    />
  ),
}));

let revealBrowser: ((event: { conversationId: string; tabId: string }) => void) | undefined;
let closeBrowserTab: typeof revealBrowser;
const design = { id: 'a'.repeat(64), name: '双主题稿', relativePath: '双主题稿.vetd' };
let root: Root;
let container: HTMLElement;
const onInviteOpen = vi.fn();
let memory: PanelMemory | undefined;

beforeEach(() => {
  const { window } = parseHTML('<html><body><div id="root"></div></body></html>');
  vi.stubGlobal('window', window);
  vi.stubGlobal('document', window.document);
  vi.stubGlobal('HTMLElement', window.HTMLElement);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(window, {
    electronAPI: {
      duskCanvas: vi.fn(async () => ({ ok: true, document: { versions: [], notes: [] } })),
      browser: {
        navigate: vi.fn(async () => ({ ok: true })),
        onReveal: (fn: NonNullable<typeof revealBrowser>) => {
          revealBrowser = fn;
          return () => {
            revealBrowser = undefined;
          };
        },
        onTabClosed: (fn: NonNullable<typeof closeBrowserTab>) => {
          closeBrowserTab = fn;
          return () => {
            closeBrowserTab = undefined;
          };
        },
        listSearchableTabs: vi.fn(async () => [
          { conversationId: '浏览器会话', tabId: 'saved-tab', url: 'https://example.test/' },
          { conversationId: '另一场会话', tabId: 'other-tab', url: 'https://example.test/' },
        ]),
      },
      androidEmulator: {
        request: vi.fn(async () => ({
          ok: true,
          kind: 'environment',
          exists: false,
          running: false,
          runtime: 'ready',
          downloadBytes: 0,
        })),
        onEvent: vi.fn(() => () => {}),
      },
      vettaDesign: vi.fn(async () => ({ ok: true, value: [design] })),
      workspaceFiles: {
        listDir: vi.fn(async ({ rel }: { rel: string }) => ({
          ok: true,
          entries: rel ? [{ name: '结果.md', kind: 'file' }] : [{ name: 'docs', kind: 'dir' }],
        })),
        read: vi.fn(async () => ({ ok: true, content: '真实文件正文' })),
        reveal: vi.fn(async () => ({ ok: true })),
        duskSessionArtifacts: vi.fn(async () => ({
          ok: true,
          kind: 'list',
          items: [{ id: 'a'.repeat(64), name: '目录外的原图.png', kind: 'image' }],
        })),
      },
    },
  });
  container = window.document.getElementById('root') as unknown as HTMLElement;
  root = createRoot(container);
  onInviteOpen.mockClear();
  memory = undefined;
});

afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

function ReplyLink() {
  const open = useContext(DuskBrowserContext);
  return (
    <button
      type="button"
      data-reply-link=""
      onClick={() => void open?.('子会话', 'https://example.test/demo')}
    >
      回复链接
    </button>
  );
}

async function render(
  id: string,
  showCover: boolean,
  projectId?: string,
  scratch?: boolean,
  openDesignRequest?: { target: string; sequence: number },
  roster?: { parties: ReturnType<typeof resolveDuskRoster>['parties']; team: DuskTeam },
  entries?: readonly import('@shared/types/agent').AgentSessionCustomEntry[]
) {
  await act(async () =>
    root.render(
      <DuskConversation
        key={id}
        sessionId={id}
        projectId={projectId}
        scratch={scratch}
        openDesignRequest={openDesignRequest}
        working
        title={id}
        showCover={showCover}
        parties={roster?.parties ?? []}
        team={roster?.team ?? { leaderId: null, invitedIds: [] }}
        locked={false}
        inviting={false}
        onInviteOpen={onInviteOpen}
        actions={{
          chromeKind: 'linux',
          onRoster: vi.fn(),
          onModels: vi.fn(),
          panelMemory: memory,
          entries,
        }}
        onTeam={async () => null}
        onRename={vi.fn()}
      >
        <textarea aria-label="聊天输入" defaultValue="还没发送的文字" />
        {id === '母会话' && <ReplyLink />}
      </DuskConversation>
    )
  );
}

const panel = () => container.querySelector<HTMLDivElement>('.dusk-companions');
const toggle = () => container.querySelector<HTMLButtonElement>('button[aria-controls]');
const activityTab = (name: string) =>
  [...container.querySelectorAll<HTMLButtonElement>('[role=tab]')].find(
    (item) => item.textContent === name
  )!;
const designItem = () => container.querySelector<HTMLButtonElement>('.dusk-activity-design-item')!;
const vetta = () => container.querySelector<HTMLElement>('[aria-label="Vetta 设计画布"]');

async function mouse(target: EventTarget, type: string, clientX: number) {
  const event = Object.assign(new window.Event(type, { bubbles: true, cancelable: true }), {
    button: 0,
    clientX,
  });
  await act(async () => target.dispatchEvent(event));
}

describe('会话面板', () => {
  it('从文件树打开 HTML 走同会话浏览器，安装包仅定位，.vetd 进设计画布', async () => {
    const api = window.electronAPI.workspaceFiles;
    vi.mocked(api.listDir).mockResolvedValue({
      ok: true,
      entries: [
        { kind: 'file', name: 'preview.html' },
        { kind: 'file', name: 'update.dmg' },
        { kind: 'dir', name: '双主题稿.vetd' },
      ],
    });
    Object.assign(api, {
      absPath: vi.fn(async () => ({ ok: true, local: true, fileUrl: 'file:///demo/preview.html' })),
    });
    await render('会话', false, 'p');
    await act(async () => toggle()!.click());
    await act(async () => activityTab('文件').click());
    const open = async (name: string) =>
      act(async () =>
        container.querySelector<HTMLButtonElement>(`button[title="${name}"]`)!.click()
      );
    await open('update.dmg');
    expect(api.reveal).toHaveBeenCalledWith({
      conversationId: '会话',
      projectId: 'p',
      rel: 'update.dmg',
    });
    await open('preview.html');
    expect(window.electronAPI.browser.navigate).toHaveBeenCalledWith(
      'dusk-links:会话',
      '会话',
      'file:///demo/preview.html'
    );
    expect(api.read).not.toHaveBeenCalled();
    await act(async () => activityTab('文件').click());
    await open('双主题稿.vetd');
    expect(container.querySelector('[data-design]')?.getAttribute('data-design')).toBe(design.id);
  });
  it('回复打开实际浏览器标签，子会话导航与显示使用同一所有者，不影响聊天输入', async () => {
    await render('母会话', false, 'p');
    const link = container.querySelector<HTMLButtonElement>('[data-reply-link]')!;
    const draft = container.querySelector('textarea');
    await act(async () => link.click());
    const browser = container.querySelector('[data-browser-tab]');
    expect(browser?.getAttribute('data-conversation')).toBe('子会话');
    expect(window.electronAPI.browser.navigate).toHaveBeenCalledWith(
      browser?.getAttribute('data-browser-tab'),
      '子会话',
      'https://example.test/demo'
    );
    expect(container.querySelector('textarea')).toBe(draft);
    await act(async () =>
      closeBrowserTab?.({
        conversationId: '子会话',
        tabId: browser!.getAttribute('data-browser-tab')!,
      })
    );
    expect(container.querySelector('[data-browser-tab]')?.getAttribute('data-conversation')).toBe(
      '母会话'
    );
  });
  it('外部目录失败不遮挡项目列表；重新选择、移除只传会话和来源标识', async () => {
    const api = vi.mocked(window.electronAPI.vettaDesign);
    const sourceId = 'd'.repeat(64);
    let chosen = false;
    api.mockImplementation(async (command) => {
      if (command.action === 'pick') {
        chosen = true;
        return { ok: true };
      }
      if (command.action === 'forget') chosen = false;
      const extra = {
        ...design,
        id: 'b'.repeat(64),
        name: '画册',
        relativePath: '外部目录 / 画册.vetd',
        source: 'external',
        sourceId,
      };
      return { ok: true, value: chosen ? [design, extra] : [design] };
    });
    await render('当前', false, 'p');
    await act(async () => toggle()!.click());
    await act(async () => activityTab('设计画布').click());
    const pick = () =>
      [...container.querySelectorAll('button')].find((b) => b.textContent?.includes('加载项目外'))!;
    api.mockResolvedValueOnce({ ok: false, error: '没有可用设计稿' });
    await act(async () => pick().click());
    expect(container.textContent).toContain('没有可用设计稿');
    expect(designItem().textContent).toContain(design.name);
    await act(async () => pick().click());
    expect(container.textContent).toContain('画册');
    const remove = container.querySelector<HTMLButtonElement>('button[aria-label^="移除外部"]')!;
    await act(async () => remove.click());
    expect(api).toHaveBeenCalledWith({ action: 'forget', sourceId, sessionId: '当前' });
    expect(container.textContent).not.toContain('画册');
    expect(designItem().textContent).toContain(design.name);
  });
  it('顶部切出后恢复文件、阅读位置和字号，不把正文存在面板里；关闭后返回仍收起', async () => {
    const saved: PanelMemory = {};
    memory = saved;
    await render('原稿', false, 'p');
    await act(async () => toggle()!.click());
    await act(async () => activityTab('文件').click());
    const click = async (selector: string) =>
      act(async () => container.querySelector<HTMLButtonElement>(selector)!.click());
    await click('[title=docs]');
    await click('[title="docs/结果.md"]');
    const body = () => container.querySelector<HTMLElement>('.dusk-markdown-preview');
    const reader = body()!;
    reader.scrollTop = 125;
    await act(async () => {
      reader.dispatchEvent(new window.Event('scroll'));
    });
    memory = {};
    await render('另一个', false, 'p');
    expect(body()).toBeNull();
    memory = saved;
    await render('原稿', false, 'p');
    expect(body()?.scrollTop).toBe(125);
    expect(JSON.stringify(saved)).not.toContain('真实文件正文');
    await click('[aria-label="放大正文"]');
    const size = body()!.style.fontSize;
    await act(async () => toggle()!.click());
    memory = {};
    await render('另一个', false, 'p');
    memory = saved;
    await render('原稿', false, 'p');
    expect(toggle()?.getAttribute('aria-expanded')).toBe('false');
    await act(async () => toggle()!.click());
    expect(body()?.style.fontSize).toBe(size);
    expect(size).toBeTruthy();
  });
  it('缓存的 Vetta 稿件重开前重新核对目录，缺失时回到列表', async () => {
    const saved: PanelMemory = {};
    memory = saved;
    await render('图', false, 'p', false, { target: '', sequence: 1 });
    memory = {};
    await render('文', false, 'p');
    memory = saved;
    await render('图', false, 'p');
    expect(vetta()?.dataset.design).toBe(design.id);
    memory = {};
    await render('文', false, 'p');
    vi.mocked(window.electronAPI.vettaDesign).mockResolvedValueOnce({ ok: true, value: [] });
    memory = saved;
    await render('图', false, 'p');
    expect(vetta()).toBeNull();
    expect(container.textContent).toContain('没有 .vetd');
  });
  it('回到已收起设计的标签，不在后台重新构建画布，直到用户重新展开', async () => {
    memory = { last: 'design', view: null, designView: 'vetta', design: design.id };
    await render('隐藏画布', false, 'p');
    expect(vetta()).toBeNull();
    expect(window.electronAPI.vettaDesign).not.toHaveBeenCalled();
    await act(async () => toggle()!.click());
    expect(vetta()?.dataset.design).toBe(design.id);
  });
  it('在设计列表切走后返回，不为已退出的画布重建隐藏租约', async () => {
    memory = { last: 'design', view: 'design', designView: 'list', design: design.id };
    await render('列表', false, 'project');
    expect(designItem()).not.toBeNull();
    expect(vetta()).toBeNull();
  });
  it('已关闭的浏览器页不会回退为其他页，切换后不恢复其他会话的页面', async () => {
    memory = { view: 'browser', browserTab: 'other-tab' };
    await render('浏览器会话', false, 'p');
    expect(container.querySelector('[data-browser-tab]')?.getAttribute('data-browser-tab')).toBe(
      'dusk-browser:浏览器会话'
    );
  });
  it('会话主控只能选在场的传奇，集群和未受邀传奇不出现在选项里', async () => {
    const { parties } = resolveDuskRoster({});
    await render('主控会话', false, undefined, false, undefined, {
      parties,
      team: { leaderId: DUSK_YUNSHEN_ID, invitedIds: [DUSK_YUNSHEN_ID, DUSK_DESIGN_ID] },
    });
    await act(async () => toggle()!.click());
    const select = container.querySelector<HTMLSelectElement>('select[aria-label="本会话主控"]')!;
    expect([...select.options].map((option) => option.textContent)).toEqual(['未指定', '云深']);
    expect([...select.options].map((option) => option.value)).not.toContain(DUSK_BUZHI_ID);
    expect([...select.options].map((option) => option.value)).not.toContain(DUSK_DESIGN_ID);
  });

  it('没有在场传奇时主控下拉只剩未指定，并提示先邀请', async () => {
    const { parties } = resolveDuskRoster({});
    await render('集群会话', false, undefined, false, undefined, {
      parties,
      team: { leaderId: null, invitedIds: [DUSK_DESIGN_ID] },
    });
    await act(async () => toggle()!.click());
    const select = container.querySelector<HTMLSelectElement>('select[aria-label="本会话主控"]')!;
    expect([...select.options].map((option) => option.textContent)).toEqual(['未指定']);
    expect(select.disabled).toBe(true);
    expect(container.querySelector('.dusk-conversation-leader')?.textContent).toContain(
      '先邀请一位传奇'
    );
  });

  it('选中在场传奇只设主控，不会顺带把人加进会话', async () => {
    const { parties } = resolveDuskRoster({});
    const changes: unknown[] = [];
    await act(async () =>
      root.render(
        <DuskConversation
          key="切换主控"
          sessionId="切换主控"
          parties={parties}
          team={{ leaderId: DUSK_YUNSHEN_ID, invitedIds: [DUSK_YUNSHEN_ID, DUSK_BUZHI_ID] }}
          locked={false}
          inviting={false}
          title="切换主控"
          showCover={false}
          onInviteOpen={onInviteOpen}
          actions={{ chromeKind: 'linux', onRoster: vi.fn(), onModels: vi.fn() }}
          onTeam={async (next) => {
            changes.push(next);
            return null;
          }}
          onRename={vi.fn()}
        >
          <textarea aria-label="聊天输入" />
        </DuskConversation>
      )
    );
    await act(async () => toggle()!.click());
    const select = container.querySelector<HTMLSelectElement>('select[aria-label="本会话主控"]')!;
    await act(async () => {
      // linkedom 的 select.value 只有 getter，按 option.selected 模拟用户选择。
      for (const option of select.options) option.selected = option.value === DUSK_BUZHI_ID;
      select.dispatchEvent(new window.Event('change', { bubbles: true }));
    });
    expect(changes.at(-1)).toEqual({
      leaderId: DUSK_BUZHI_ID,
      invitedIds: [DUSK_YUNSHEN_ID, DUSK_BUZHI_ID],
    });
  });

  it('分界线拖动右侧宽度，标签切换、收起重开均保留，双击恢复默认', async () => {
    await render('拖动会话', false);
    const conversation = container.querySelector<HTMLElement>('.dusk-conversation')!;
    const aside = container.querySelector('aside')!;
    const handle = () => container.querySelector<HTMLElement>('.dusk-activity-resize > div');
    const width = () => conversation.style.getPropertyValue('--dusk-activity-custom-width');
    Object.defineProperty(conversation, 'clientWidth', { value: 1000 });
    vi.spyOn(aside, 'getBoundingClientRect').mockReturnValue({ width: 356 } as DOMRect);
    expect(handle()).toBeNull();
    await act(async () => toggle()?.click());
    expect(handle()).not.toBeNull();
    await mouse(handle()!, 'mousedown', 644);
    expect(container.querySelector('.dusk-activity-resize [data-enso-float]')).not.toBeNull();
    await mouse(document, 'mousemove', 544);
    expect(width()).toBe('456px');
    await mouse(document, 'mousemove', 100);
    expect(width()).toBe('800px');
    await mouse(document, 'mousemove', 900);
    expect(width()).toBe('260px');
    await mouse(document, 'mouseup', 900);
    await mouse(document, 'mousemove', 400);
    expect(width()).toBe('260px');

    const tab = [...container.querySelectorAll<HTMLButtonElement>('[role=tab]')].find(
      (item) => item.textContent === '浏览器'
    );
    await act(async () => tab?.click());
    expect(width()).toBe('260px');
    await mouse(handle()!, 'mousedown', 740);
    await act(async () => toggle()?.click());
    expect(handle()).toBeNull();
    await mouse(document, 'mousemove', 600);
    expect(width()).toBe('260px');
    await act(async () => toggle()?.click());
    expect(width()).toBe('260px');
    await mouse(handle()!, 'dblclick', 740);
    expect(width() || '').toBe('');
  });

  it('设计稿在右侧分栏打开，可拖动分界线，返回列表不影响聊天', async () => {
    await render('当前会话', false);
    const button = toggle()!;
    const conversation = container.querySelector<HTMLElement>('.dusk-conversation')!;
    const aside = container.querySelector('aside')!;
    const chat = container.querySelector<HTMLElement>('[aria-label="会话"]')!;
    const composer = container.querySelector('textarea');
    await act(async () => button.click());
    const tabs = [...container.querySelectorAll<HTMLButtonElement>('[role=tab]')];
    expect(tabs.map((item) => item.textContent)).toEqual([
      '在场伙伴',
      '工作状态',
      '文件',
      '设计画布',
      '浏览器',
      '模拟器',
    ]);
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    const designTab = tabs.find((item) => item.textContent === '设计画布')!;
    await act(async () => designTab.click());
    expect(designTab.getAttribute('aria-selected')).toBe('true');
    expect(panel()?.hidden).toBe(true);
    expect(container.querySelector('[aria-label="会话"]')?.hasAttribute('hidden')).toBe(false);
    const openCanvas = [
      ...container.querySelectorAll<HTMLButtonElement>('[role=tabpanel] button'),
    ].find((item) => item.textContent?.includes(design.relativePath));
    expect(openCanvas).toBeDefined();
    await act(async () => openCanvas?.click());
    expect(chat.hidden).toBe(false);
    expect(aside.contains(vetta())).toBe(true);
    expect(designTab.getAttribute('aria-selected')).toBe('true');
    expect(conversation.hasAttribute('data-activity-open')).toBe(true);
    const handle = container.querySelector<HTMLElement>('.dusk-activity-resize > div')!;
    expect(handle).not.toBeNull();
    Object.defineProperty(conversation, 'clientWidth', { value: 1000 });
    vi.spyOn(aside, 'getBoundingClientRect').mockReturnValue({ width: 580 } as DOMRect);
    await mouse(handle, 'mousedown', 420);
    await mouse(document, 'mousemove', 180);
    await mouse(document, 'mouseup', 180);
    expect(conversation.style.getPropertyValue('--dusk-activity-custom-width')).toBe('800px');

    await act(async () => vetta()!.querySelector('button')!.click());
    expect(container.querySelector('[role=tab][aria-selected=true]')?.textContent).toBe('设计画布');
    expect(designItem().closest('[hidden]')).toBeNull();
    expect(container.querySelector('textarea')).toBe(composer);
  });

  it('按名称打开画布时也使用可拖动的右侧分栏', async () => {
    await render('指令打开设计会话', false, 'project-id', false, {
      target: design.relativePath,
      sequence: 1,
    });
    expect(container.querySelector('aside')?.contains(vetta())).toBe(true);
    expect(activityTab('设计画布').getAttribute('aria-selected')).toBe('true');
    expect(container.querySelector('.dusk-activity-resize')).not.toBeNull();
    expect(container.querySelector('[aria-label="会话"]')?.hasAttribute('hidden')).toBe(false);
  });

  it('切换标签、收起重开均保留画布和预览，换会话才释放', async () => {
    await render('设计会话', false, 'project-id');
    await act(async () => toggle()!.click());
    await act(async () => activityTab('设计画布').click());
    await act(async () => designItem().click());
    const canvas = vetta()!;
    const preview = canvas.querySelector('input')!;
    preview.value = '原型里的操作';
    expect(canvas.dataset.design).toBe(design.id);
    const wrapper = canvas.parentElement!;
    expect(wrapper.hasAttribute('hidden')).toBe(false);

    await act(async () => activityTab('文件').click());
    expect(wrapper.hasAttribute('hidden')).toBe(true);
    await act(async () => activityTab('设计画布').click());
    expect(wrapper.hasAttribute('hidden')).toBe(false);
    expect(vetta()).toBe(canvas);
    await act(async () =>
      container.querySelector<HTMLButtonElement>('.dusk-activity-close')!.click()
    );
    expect(toggle()!.getAttribute('aria-expanded')).toBe('false');
    expect(vetta()).toBe(canvas);
    expect(wrapper.hasAttribute('hidden')).toBe(true);
    expect(container.querySelector('[aria-label="会话"]')?.hasAttribute('hidden')).toBe(false);
    await act(async () => toggle()!.click());
    expect(toggle()!.getAttribute('aria-controls')).toBe(container.querySelector('aside')?.id);
    expect(wrapper.hasAttribute('hidden')).toBe(false);
    expect(vetta()?.querySelector('input')).toBe(preview);
    expect(preview.value).toBe('原型里的操作');
    expect(window.electronAPI.vettaDesign).toHaveBeenCalledTimes(1);

    await act(async () => canvas.querySelector('button')!.click());
    expect(activityTab('设计画布').getAttribute('aria-selected')).toBe('true');
    await act(async () => activityTab('文件').click());
    expect(wrapper.hasAttribute('hidden')).toBe(true);
    await act(async () => activityTab('设计画布').click());
    await act(async () => designItem().click());
    expect(vetta()).toBe(canvas);
    expect(preview.value).toBe('原型里的操作');

    await render('另一个会话', false, 'project-id');
    expect(vetta()).toBeNull();
    expect(toggle()!.getAttribute('aria-expanded')).toBe('false');
  });
  it('只在模拟器标签打开时读取该会话环境，切换标签释放本场画面', async () => {
    await render('当前模拟器会话', false);
    const api = window.electronAPI.androidEmulator;
    expect(api.request).not.toHaveBeenCalled();
    await act(async () => toggle()?.click());
    const tabs = [...container.querySelectorAll<HTMLButtonElement>('[role=tab]')];
    await act(async () => tabs.find((item) => item.textContent === '模拟器')?.click());
    const list = vi.mocked(api.request).mock.calls[0]?.[0];
    expect(list).toMatchObject({ sessionId: '当前模拟器会话', op: 'list' });
    expect(container.querySelector('[aria-label="Android 模拟器"]')?.textContent).toContain(
      '这个会话还没有安卓环境'
    );
    await act(async () => tabs.find((item) => item.textContent === '文件')?.click());
    expect(api.request).toHaveBeenCalledWith({ ...list, op: 'close' });
  });

  it.each(['工具栏按钮', '关闭按钮', 'Escape'])(
    '浏览器只跟随当前会话；用%s收起后，重开直接恢复浏览器标签和地址',
    async (method) => {
      await render('浏览器会话', false);
      const browser = () => container.querySelector('[aria-label="浏览器地址"]');
      await act(async () => revealBrowser?.({ conversationId: '另一场会话', tabId: 'other-tab' }));
      expect(browser()).toBeNull();
      await act(async () => toggle()?.click());
      const tab = [...container.querySelectorAll<HTMLButtonElement>('[role=tab]')].find(
        (item) => item.textContent === '浏览器'
      );
      await act(async () => tab?.click());
      expect(browser()?.getAttribute('data-browser-tab')).toBe('saved-tab');
      await act(async () =>
        revealBrowser?.({ conversationId: '浏览器会话', tabId: 'active-agent-tab' })
      );
      expect(browser()?.getAttribute('data-browser-tab')).toBe('active-agent-tab');
      await act(async () => {
        if (method === '关闭按钮') {
          container.querySelector<HTMLButtonElement>('.dusk-activity-close')!.click();
        } else if (method === 'Escape') {
          browser()!.dispatchEvent(
            Object.assign(new window.Event('keydown', { bubbles: true }), { key: 'Escape' })
          );
        } else {
          toggle()!.click();
        }
      });
      expect(toggle()?.getAttribute('aria-expanded')).toBe('false');
      expect(browser()).toBeNull();
      await act(async () => toggle()?.click());
      expect(container.querySelector('[role=tab][aria-selected=true]')?.textContent).toBe('浏览器');
      expect(browser()?.getAttribute('data-browser-tab')).toBe('active-agent-tab');
    }
  );

  it('切到文件才读取目录，展开子目录使用当前会话和项目身份', async () => {
    await render('当前会话', false, 'project-id');
    expect(container.querySelector('header [aria-label="工作中"]')).not.toBeNull();
    const api = window.electronAPI.workspaceFiles;
    expect(api.listDir).not.toHaveBeenCalled();
    await act(async () => toggle()?.click());
    const tab = [...container.querySelectorAll<HTMLButtonElement>('[role=tab]')].find(
      (item) => item.textContent === '文件'
    );
    await act(async () => tab?.click());
    expect(api.listDir).toHaveBeenCalledWith({
      conversationId: '当前会话',
      projectId: 'project-id',
      rel: '',
    });
    await act(async () =>
      container.querySelector<HTMLButtonElement>('button[title="docs"]')?.click()
    );
    expect(api.listDir).toHaveBeenCalledWith({
      conversationId: '当前会话',
      projectId: 'project-id',
      rel: 'docs',
    });
    expect(container.querySelector('button[title="docs/结果.md"]')).not.toBeNull();
  });

  it('临时会话的真实目录和目录外产物分开，打开文件夹只传本场标识', async () => {
    await render('临时会话', false, 'scratch-project', true);
    const files = window.electronAPI.workspaceFiles;
    await act(async () => toggle()?.click());
    const tab = [...container.querySelectorAll<HTMLButtonElement>('[role=tab]')].find(
      (item) => item.textContent === '文件'
    );
    await act(async () => tab?.click());
    expect(container.querySelector('[aria-label="会话文件"]')?.textContent).toContain('docs');
    expect(container.querySelector('[aria-label="会话产物"]')?.textContent).toContain(
      '目录外的原图.png'
    );
    expect(container.querySelector('[aria-label="会话文件"]')?.textContent).not.toContain(
      '目录外的原图.png'
    );
    await act(async () =>
      container.querySelector<HTMLButtonElement>('button[aria-label="打开会话文件夹"]')?.click()
    );
    expect(files.reveal).toHaveBeenCalledWith({
      conversationId: '临时会话',
      projectId: 'scratch-project',
      rel: '',
    });
    expect(files.duskSessionArtifacts).toHaveBeenCalledWith({
      conversationId: '临时会话',
      projectId: 'scratch-project',
      operation: 'list',
    });
  });

  it('打开空会话或历史会话默认收起，但不影响原有封面和窗体控件', async () => {
    await render('历史会话', false);
    expect(toggle()?.getAttribute('aria-expanded')).toBe('false');
    expect(panel()?.hidden).toBe(true);
    expect(container.querySelector('header [data-window-controls]')).not.toBeNull();
    await render('空会话', true);
    expect(panel()?.hidden).toBe(true);
    expect(container.querySelector('[aria-label="会话封面"]')).not.toBeNull();
  });

  it('同一个按钮开关右栏，保留输入与邀请；切换会话恢复默认收起', async () => {
    await render('当前会话', false);
    const control = toggle()!;
    const composer = container.querySelector('textarea');
    expect(control.getAttribute('aria-controls')).toBe(container.querySelector('aside')?.id);
    await act(async () => control.click());
    expect(control.getAttribute('aria-expanded')).toBe('true');
    expect(panel()?.hidden).toBe(false);
    await act(async () =>
      panel()?.querySelector<HTMLButtonElement>('.dusk-companion-invite')?.click()
    );
    expect(onInviteOpen).toHaveBeenCalledWith(true);
    await act(async () => control.click());
    expect(panel()?.hidden).toBe(true);
    expect(container.querySelector('textarea')).toBe(composer);
    await act(async () => control.click());
    await act(async () =>
      [...container.querySelectorAll<HTMLButtonElement>('[role=tab]')]
        .find((item) => item.textContent === '浏览器')
        ?.click()
    );
    await render('另一个会话', false);
    expect(panel()?.hidden).toBe(true);
    await act(async () => toggle()?.click());
    expect(container.querySelector('[role=tab][aria-selected=true]')?.textContent).toBe('在场伙伴');
  });
});

it('Markdown 在右侧预览区打开并支持搜索，不再弹窗', async () => {
  await render('当前会话', false, 'project-id');
  const api = window.electronAPI.workspaceFiles;
  vi.mocked(api.read).mockResolvedValue({
    ok: true,
    content: '# 交付说明\n\n先跑 pnpm test，再看结果。\n\npnpm test 通过后提交。',
  } as never);
  await act(async () => toggle()!.click());
  await act(async () =>
    [...container.querySelectorAll<HTMLButtonElement>('[role=tab]')]
      .find((item) => item.textContent === '文件')
      ?.click()
  );
  await act(async () =>
    container.querySelector<HTMLButtonElement>('button[title="docs"]')?.click()
  );
  await act(async () =>
    container.querySelector<HTMLButtonElement>('button[title="docs/结果.md"]')?.click()
  );
  expect(container.querySelector('[role=dialog]')).toBeNull();
  const measure = container.querySelector('.dusk-markdown-preview');
  expect(measure?.textContent).toContain('交付说明');
  expect(container.querySelector('.dusk-activity-resize')).not.toBeNull();
  expect(api.read).toHaveBeenCalledWith({
    conversationId: '当前会话',
    projectId: 'project-id',
    rel: 'docs/结果.md',
  });

  // 受控输入框在 linkedom 里不触发 React 更新，搜索交互放到真机 CDP 验证。
  expect(container.querySelector('input[aria-label="在文件中搜索"]')).not.toBeNull();
  await act(async () =>
    container.querySelector<HTMLButtonElement>('button[aria-label="关闭预览"]')?.click()
  );
  expect(container.querySelector('button[title="docs/结果.md"]')).not.toBeNull();
});

it('重开预览时只渲染新读取的正文，不重复挂载上一次的长文档', async () => {
  await render('文档', false, 'project-id');
  const read = vi.mocked(window.electronAPI.workspaceFiles.read);
  read
    .mockResolvedValueOnce({ ok: true, content: '## 第一稿' } as never)
    .mockResolvedValueOnce({ ok: true, content: '## 第二稿' } as never);
  const click = async (selector: string) =>
    act(async () => container.querySelector<HTMLButtonElement>(selector)!.click());
  await act(async () => toggle()!.click());
  await act(async () => activityTab('文件').click());
  await click('[title=docs]');
  await click('[title="docs/结果.md"]');
  expect(container.querySelector('.dusk-markdown-preview h2')?.textContent).toBe('第一稿');
  await click('[aria-label=关闭预览]');
  const mounted: string[] = [];
  const observer = new window.MutationObserver((records) => {
    for (const r of records)
      for (const node of r.addedNodes)
        if (node.textContent?.includes('第一稿')) mounted.push(node.textContent);
  });
  observer.observe(container, { childList: true, subtree: true });
  await click('[title="docs/结果.md"]');
  observer.disconnect();
  expect(container.querySelector('.dusk-markdown-preview h2')?.textContent).toBe('第二稿');
  expect(mounted).toEqual([]);
});

it('当前文件随同一份分工验收变更，正文已改即使空白差异也不冒充定稿', async () => {
  const flow = {
    runId: 'task',
    phase: 'checking' as const,
    jobs: [
      {
        memberId: 'author',
        task: '写正文',
        status: 'ready_for_review' as const,
        name: '主笔',
        after: [],
        optional: false,
      },
    ],
  };
  const note = {
    kind: 'dusk-cluster-note' as const,
    stage: 'progress' as const,
    flow,
    id: 'draft',
    speaker: '代表',
    cluster: '团队',
    text: '审核中',
    at: 1,
    proof: {
      memberId: 'author',
      kind: 'draft' as const,
      body: 'docs/结果.md\n# 标题',
      files: ['docs/结果.md'],
    },
  };
  const approved = {
    ...note,
    id: 'done',
    stage: 'review' as const,
    flow: { ...flow, phase: 'accepted' as const },
    proof: { memberId: 'task', kind: 'lead_pass' as const, body: '已核对' },
  };
  const show = async (done: boolean) =>
    render('阅读', false, 'pid', false, undefined, undefined, done ? [note, approved] : [note]);
  const click = async (selector: string) =>
    act(async () => container.querySelector<HTMLButtonElement>(selector)!.click());
  await show(false);
  const reader = vi.mocked(window.electronAPI.workspaceFiles.read);
  reader
    .mockResolvedValueOnce({ ok: true, content: '# 标题' } as never)
    .mockResolvedValueOnce({ ok: true, content: '    # 标题' } as never);
  await act(async () => toggle()!.click());
  await act(async () => activityTab('文件').click());
  await click('[title=docs]');
  await click('[title="docs/结果.md"]');
  expect(container.textContent).toContain('主笔 · 代表验收中');
  await show(true);
  expect(container.textContent).toContain('主笔 · 定稿');
  await click('[aria-label=关闭预览]');
  await click('[title="docs/结果.md"]');
  expect(container.textContent).toContain('当前文件未核对');
});

it('普通文本文件也进入右侧预览，用等宽字体显示', async () => {
  await render('文本会话', false, 'project-id');
  const api = window.electronAPI.workspaceFiles;
  vi.mocked(api.listDir).mockImplementation(
    async ({ rel }: { rel?: string }) =>
      ({
        ok: true,
        entries: rel ? [] : [{ name: 'notes.txt', kind: 'file' }],
      }) as never
  );
  vi.mocked(api.read).mockResolvedValue({ ok: true, content: 'plain notes\nsecond line' } as never);
  await act(async () => toggle()!.click());
  await act(async () =>
    [...container.querySelectorAll<HTMLButtonElement>('[role=tab]')]
      .find((item) => item.textContent === '文件')
      ?.click()
  );
  await act(async () =>
    container.querySelector<HTMLButtonElement>('button[title="notes.txt"]')?.click()
  );
  expect(container.querySelector('[role=dialog]')).toBeNull();
  expect(container.querySelector('.dusk-markdown-preview pre')?.textContent).toBe(
    'plain notes\nsecond line'
  );
});
