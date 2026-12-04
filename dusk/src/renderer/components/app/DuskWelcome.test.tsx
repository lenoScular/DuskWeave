import type { ModelProvider } from '@shared/types';
import { parseHTML } from 'linkedom';
import {
  act,
  cloneElement,
  createContext,
  createElement,
  type ReactElement,
  type ReactNode,
  useContext,
  useState,
} from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DuskWelcome } from './DuskWelcome';

const fakes = vi.hoisted(() => ({
  projects: [] as { id: string; name: string; path: string; kind?: 'scratch' }[],
  activeId: null as string | null,
  conversations: {} as Record<
    string,
    {
      id: string;
      projectId: string;
      title: string;
      archived?: boolean;
      status?: 'running' | 'idle';
    }
  >,
  selectDirectory: vi.fn(),
  listModels: vi.fn(),
  providers: [] as ModelProvider[],
  addLocalProject: vi.fn(),
  newConversation: vi.fn(),
  selectConversation: vi.fn(),
  archivedProjects: [] as string[],
  sidebarListeners: new Set<() => void>(),
  theme: 'dark' as 'dark' | 'light',
  setTheme: vi.fn(),
  setDefaultModel: vi.fn(),
  toggleBuiltinTool: vi.fn(),
}));

vi.mock('@/stores/settings', () => ({
  useSettingsStore: Object.assign(
    (select: (state: unknown) => unknown) =>
      select({
        projects: fakes.projects,
        scratchSessionsEnabled: true,
        defaultModel: null,
        disabledBuiltinTools: ['computer'],
        toggleBuiltinTool: fakes.toggleBuiltinTool,
        setTheme: fakes.setTheme,
        providers: fakes.providers,
      }),
    { getState: () => ({ providers: fakes.providers, setDefaultModel: fakes.setDefaultModel }) }
  ),
}));
vi.mock('@/stores/sessions', () => {
  const state = () => ({ ...fakes, order: Object.keys(fakes.conversations) });
  return {
    useSessionsStore: Object.assign((select: (state: unknown) => unknown) => select(state()), {
      getState: state,
    }),
  };
});
vi.mock('@/hooks/useColorScheme', () => ({ useColorScheme: () => fakes.theme }));
vi.mock('@/lib/importLocalProject', () => ({ addLocalProject: fakes.addLocalProject }));
vi.mock('@/stores/settings/sidebarOrderStorage', () => ({
  ARCHIVED_PROJECTS_KEY: 'archived',
  readSidebarOrder: () => [...fakes.archivedProjects],
  writeSidebarOrder: (_key: string, ids: string[]) => {
    fakes.archivedProjects = [...ids];
    for (const listener of fakes.sidebarListeners) listener();
  },
  subscribeSidebarOrder: (listener: () => void) => {
    fakes.sidebarListeners.add(listener);
    return () => fakes.sidebarListeners.delete(listener);
  },
}));
vi.mock('@/components/ui/context-menu', () => {
  const State = createContext({ open: false, setOpen: (_open: boolean) => {} });
  return {
    ContextMenu: ({ children }: { children: ReactNode }) => {
      const [open, setOpen] = useState(false);
      return <State.Provider value={{ open, setOpen }}>{children}</State.Provider>;
    },
    ContextMenuTrigger: ({ render }: { render: ReactElement<{ onContextMenu?: () => void }> }) => {
      const { setOpen } = useContext(State);
      return cloneElement(render, { onContextMenu: () => setOpen(true) });
    },
    ContextMenuPopup: ({ children }: { children: ReactNode }) =>
      useContext(State).open ? <div>{children}</div> : null,
    ContextMenuItem: ({ children, onClick }: { children: ReactNode; onClick: () => void }) => (
      <button type="button" onClick={onClick}>
        {children}
      </button>
    ),
  };
});
// Linkedom 不实现 Base UI Switch 使用的 PointerEvent；这里断言配置布线。
vi.mock('@/components/ui/switch', () => ({
  Switch: ({
    checked,
    onCheckedChange,
    'aria-label': label,
  }: {
    checked: boolean;
    onCheckedChange: (value: boolean) => void;
    'aria-label': string;
  }) =>
    createElement('button', {
      type: 'button',
      role: 'switch',
      'aria-label': label,
      'aria-checked': checked,
      onClick: () => onCheckedChange(!checked),
    }),
}));
vi.mock('@/stores/settings/storage', () => ({ flushElectronPersist: vi.fn() }));
vi.mock('@/components/chat/ChatView', () => ({ ChatView: () => '原型会话主体' }));
vi.mock('./WindowChrome', () => ({ WindowControls: () => null }));

let root: Root;
let container: HTMLElement;

async function click(label: string, scope = 'main') {
  const target = [...container.querySelectorAll<HTMLButtonElement>(`${scope} button`)].find(
    (button) => button.textContent?.trim() === label
  );
  if (!target) throw new Error(`找不到按钮：${label}`);
  await act(async () => target.click());
}

beforeEach(async () => {
  vi.resetAllMocks();
  fakes.projects.length = 0;
  fakes.providers.length = 0;
  fakes.activeId = null;
  fakes.archivedProjects = [];
  fakes.theme = 'dark';
  fakes.setTheme.mockImplementation((theme: 'dark' | 'light') => {
    fakes.theme = theme;
  });
  fakes.conversations = {};
  const { window } = parseHTML('<html><body><div id="root"></div></body></html>');
  vi.stubGlobal('window', window);
  vi.stubGlobal('document', window.document);
  vi.stubGlobal('HTMLElement', window.HTMLElement);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(window, {
    electronAPI: {
      dialog: { selectDirectory: fakes.selectDirectory },
      providers: { listModels: fakes.listModels },
      computer: { capabilities: vi.fn(async () => ({ ok: false })) },
    },
  });
  container = window.document.getElementById('root') as unknown as HTMLElement;
  root = createRoot(container);
  await act(async () => root.render(createElement(DuskWelcome, { chromeKind: 'mac' })));
});

afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

describe('暮色正式工作台', () => {
  it('左侧切浅色后展示磨砂主页，未开会话不能进入画布', async () => {
    await click('浅色', '[aria-label="界面主题"]');
    await act(async () => root.render(createElement(DuskWelcome, { chromeKind: 'mac' })));
    expect(container.querySelector('.dusk-start')?.getAttribute('data-theme')).toBe('light');
    expect(container.querySelector('.dusk-mist-window img')).not.toBeNull();
    expect(container.querySelector('.dusk-start-brand')).toBeNull();
    expect(container.querySelector<HTMLButtonElement>('.dusk-activity-toggle')?.disabled).toBe(
      true
    );
  });
  it('保留原图的文案与两个入口，不自行加入传奇选择或演示历史', () => {
    expect(container.querySelector('#dusk-welcome-title')?.textContent).toBe('欢迎来到暮色');
    expect(container.textContent).toContain('传奇与集群可以在你需要时加入。');
    expect(container.textContent).toContain('还没有临时会话');
    expect(container.textContent).toContain('还没有打开项目');
    expect(container.querySelector('input[type="radio"]')).toBeNull();
  });

  it('恢复已有会话仍显示暮色布局和会话操作菜单', async () => {
    fakes.projects.push({ id: 'scratch', name: '临时会话', path: '/scratch', kind: 'scratch' });
    fakes.activeId = 'saved';
    fakes.conversations = { saved: { id: 'saved', projectId: 'scratch', title: '已保存的会话' } };
    await act(async () => root.render(createElement(DuskWelcome, { chromeKind: 'mac' })));
    expect(container.textContent).toContain('原型会话主体');
    expect(container.querySelector('[aria-label="会话操作：已保存的会话"]')).not.toBeNull();
    expect(container.querySelector('.dusk-start-sidebar')?.textContent).toContain('基础配置');
    expect(container.querySelector('#dusk-welcome-title')).toBeNull();
  });

  it('已归档历史不从界面消失，并保留可访问的会话操作', async () => {
    fakes.conversations = {
      archived: { id: 'archived', projectId: 'scratch', title: '旧会话', archived: true },
    };
    await act(async () => root.render(createElement(DuskWelcome, { chromeKind: 'mac' })));
    expect(
      container.querySelector('[aria-label="已归档"] [aria-label="会话操作：旧会话"]')
    ).not.toBeNull();
    expect(container.querySelector('[aria-label="临时会话"]')?.textContent).not.toContain('旧会话');
  });

  it('只在右键菜单提供移除，移除后没有单独的栏目且保留原会话', async () => {
    fakes.projects.push({ id: 'local', name: '林地', path: '/workspace/林地' });
    fakes.conversations.saved = {
      id: 'saved',
      projectId: 'local',
      title: '林地会话',
      status: 'running',
    };
    fakes.activeId = 'saved';
    await act(async () => root.render(createElement(DuskWelcome, { chromeKind: 'mac' })));
    const row = container.querySelector('.dusk-project-item');
    expect(row?.querySelectorAll('button')).toHaveLength(2);
    expect(container.querySelector('.dusk-session-entry [aria-label="工作中"]')).not.toBeNull();
    expect(container.textContent).not.toContain('移除项目');
    await act(async () => row?.dispatchEvent(new window.Event('contextmenu', { bubbles: true })));
    await click('移除项目', '.dusk-start-sidebar');
    expect(fakes.archivedProjects).toEqual(['local']);
    expect(container.querySelector('[aria-label="项目列表"]')?.textContent).not.toContain('林地');
    expect(container.textContent).not.toContain('已移除的项目');
    expect(container.textContent).not.toContain('原型会话主体');
    expect(fakes.conversations.saved).toBeDefined();
    expect(fakes.projects.map((p) => p.id)).toEqual(['local']);
  });

  it('新目录只加入项目树并显示空态，不自动建立会话', async () => {
    const project = { id: 'local', name: '林地', path: '/workspace/林地' };
    fakes.selectDirectory.mockResolvedValue(project.path);
    fakes.addLocalProject.mockImplementation(async () => {
      fakes.projects.push(project);
      return { project, focus: { kind: 'new' } };
    });
    await click('打开项目目录');
    expect(container.querySelector('.dusk-folder-hero h1')?.textContent).toBe('林地');
    expect(container.textContent).toContain('这里还没有会话');
    expect(fakes.newConversation).not.toHaveBeenCalled();
  });

  it('重新打开有历史的目录时恢复原会话，取消不会写入', async () => {
    const project = { id: 'local', name: '林地', path: '/workspace/林地' };
    fakes.selectDirectory.mockResolvedValueOnce(undefined).mockResolvedValueOnce(project.path);
    fakes.addLocalProject.mockResolvedValue({
      project,
      focus: { kind: 'select', conversationId: 'saved' },
    });
    await click('打开项目目录');
    expect(fakes.addLocalProject).not.toHaveBeenCalled();
    await click('打开项目目录');
    expect(fakes.selectConversation).toHaveBeenCalledExactlyOnceWith('saved');
    expect(fakes.newConversation).not.toHaveBeenCalled();
  });

  it('基础配置保留对话和生图入口，单独提供默认关闭的电脑操控配置', async () => {
    await click('基础配置', '.dusk-start-nav');
    expect(container.querySelector('[aria-label="基础配置分类"]')?.textContent).toBe(
      '对话模型生图模型电脑操控'
    );
    await click('电脑操控');
    const control = container.querySelector<HTMLButtonElement>(
      '[role=switch][aria-label="启用电脑操控"]'
    );
    expect(control?.getAttribute('aria-checked')).toBe('false');
    await act(async () => control?.click());
    expect(fakes.toggleBuiltinTool).toHaveBeenCalledWith('computer', true);
  });
  it('可从对话模型行直接设为新会话默认，不需要保存服务或重新填写密钥', async () => {
    fakes.providers.push({
      id: 'saved',
      name: '已保存服务',
      api: 'openai-completions',
      apiKey: 'fixture',
      baseUrl: 'https://model.example/v1',
      enabled: true,
      models: [{ id: '甲' }, { id: '乙' }],
    });
    await click('基础配置', '.dusk-start-nav');
    await act(async () =>
      container.querySelector<HTMLButtonElement>('button[aria-label="将乙设为默认模型"]')?.click()
    );
    expect(fakes.setDefaultModel).toHaveBeenCalledWith({ providerId: 'saved', modelId: '乙' });
    expect(container.textContent).toContain('新会话');
    expect(fakes.listModels).not.toHaveBeenCalled();
  });

  it('生图与对话隔离，HTTP 提示风险但可用已保存密钥获取模型', async () => {
    fakes.listModels.mockResolvedValueOnce({ ok: true, models: [{ id: 'actual-image' }] });
    fakes.providers.push(
      {
        id: 'dusk-bundled-chat',
        name: '本机对话服务',
        api: 'openai-completions',
        apiKey: 'test-chat-key',
        baseUrl: 'http://127.0.0.1:3425/v1',
        enabled: true,
        models: [{ id: 'actual-chat' }],
      },
      {
        id: 'dusk-bundled-image',
        name: '生图服务',
        api: 'openai-completions',
        apiKey: 'test-image-key',
        baseUrl: 'http://192.0.2.4:8310/v1',
        enabled: false,
        models: [],
      }
    );
    await click('基础配置', '.dusk-start-nav');
    expect(container.textContent).toContain('actual-chat');
    expect(container.textContent).not.toContain('生图服务');
    await click('生图模型');
    expect(container.textContent).toContain('生图服务');
    expect(container.textContent).not.toContain('actual-chat');
    expect(container.textContent).toContain('API 密钥和请求将以明文传输');
    expect(fakes.listModels).not.toHaveBeenCalled();
    expect(container.querySelector<HTMLInputElement>('input[type="password"]')?.value).toBe('');
    const discover = [...container.querySelectorAll<HTMLButtonElement>('main button')].find(
      (button) => button.textContent?.trim() === '从上游获取模型'
    );
    expect(discover?.disabled).toBe(false);
    await click('从上游获取模型');
    expect(fakes.listModels).toHaveBeenCalledExactlyOnceWith({
      api: 'openai-completions',
      baseUrl: 'http://192.0.2.4:8310/v1',
      apiKey: 'test-image-key',
    });
    expect(container.textContent).toContain('actual-image');
  });

  it('名册入口实际呈现两支预置集群，不加载演示页面', async () => {
    await click('智能体名册', '.dusk-start-nav');
    expect(container.querySelector('[data-dusk=roster] h1')?.textContent).toBe('智能体名册');
    expect(container.textContent).toContain('开发第一集群');
    expect(container.textContent).toContain('开发第二集群');
    expect(container.textContent).toContain('设计集群');
    expect(container.querySelector('iframe')).toBeNull();
  });

  it('只保留真实入口，生图设置在正式工作台内显示', async () => {
    expect(container.textContent).not.toMatch(/桥边初会|桌面原型/);
    expect(container.querySelector<HTMLButtonElement>('.dusk-activity-toggle')?.disabled).toBe(
      true
    );
    await click('基础配置', '.dusk-start-nav');
    await click('生图模型');
    expect(container.querySelector('iframe')).toBeNull();
    expect(container.querySelector('h1')?.textContent).toBe('生图模型');
    expect(container.textContent).toContain('还没有配置服务。');
    expect(fakes.newConversation).not.toHaveBeenCalled();
  });
});
