import type { DefaultModelRef } from '@shared/defaultModel';
import type { DuskRosterConfig } from '@shared/duskRoster';
import { parseHTML } from 'linkedom';
import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { DuskRosterPage } from './DuskRosterPage';

const settings: { duskRoster?: DuskRosterConfig; defaultModel: DefaultModelRef | null } = {
  defaultModel: null,
};
vi.mock('@/stores/settings', () => ({
  useSettingsStore: (select: (state: typeof settings) => unknown) => select(settings),
}));
vi.mock('@/stores/settings/storage', () => ({ flushElectronPersist: vi.fn() }));
vi.mock('@/stores/modelDirectory/useProviders', () => ({
  useUsableProviders: () => [
    {
      id: 'fixture',
      name: '测试提供商',
      models: [
        { id: 'workspace-model', label: '工作区测试模型' },
        { id: 'role-model', label: '角色测试模型' },
      ],
    },
  ],
}));
vi.mock('./WindowChrome', () => ({ WindowControls: () => null }));
vi.mock('./DuskRosterArt', async () => {
  const { duskOriginalArt } = await import('@shared/duskRosterCatalog');
  return {
    DuskStamp: () => null,
    duskArtwork: ({ id }: { id: string }) => duskOriginalArt(id) && { portrait: 'fixture.png' },
    useDuskArtLibrary: () => ({}),
  };
});
vi.mock('@/components/ui/dialog', () => {
  const Wrap = ({ children }: { children: ReactNode }) => <div>{children}</div>;
  return {
    Dialog: ({ children }: { children: ReactNode }) => <div role="dialog">{children}</div>,
    DialogPopup: Wrap,
    DialogDescription: Wrap,
    DialogFooter: Wrap,
    DialogHeader: Wrap,
    DialogPanel: Wrap,
    DialogTitle: Wrap,
    DialogClose: Wrap,
  };
});

let dispose: (() => Promise<void>) | undefined;
afterEach(async () => {
  await dispose?.();
  dispose = undefined;
  settings.duskRoster = undefined;
  settings.defaultModel = null;
  vi.unstubAllGlobals();
});

async function renderRoster() {
  const { window } = parseHTML('<html><body><div id="root"></div></body></html>');
  vi.stubGlobal('window', window);
  vi.stubGlobal('document', window.document);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = window.document.getElementById('root')! as unknown as HTMLElement;
  const root = createRoot(container);
  dispose = async () => {
    await act(async () => root.unmount());
  };
  const onBack = vi.fn();
  await act(async () => root.render(<DuskRosterPage chromeKind="mac" onBack={onBack} />));
  return { container, window, onBack };
}

async function clickButton(scope: ParentNode, text: string) {
  const button = [...scope.querySelectorAll<HTMLButtonElement>('button')].find((item) =>
    item.textContent?.startsWith(text)
  );
  if (!button) throw new Error(`找不到按钮：${text}`);
  await act(async () => button.click());
}

it('打开独立成员角色卡时隐藏名册，编辑和返回保留当前视图及筛选', async () => {
  const { container, window } = await renderRoster();
  const design = [
    ...container.querySelectorAll<HTMLButtonElement>('[aria-label="集群列表"] button'),
  ].find((b) => b.textContent?.startsWith('设计集群'));
  expect(design).toBeDefined();
  await act(async () => design?.click());
  expect([...container.querySelectorAll('th[scope="col"]')].map((th) => th.textContent)).toEqual([
    '角色档案',
    '岗位与专长',
    '职责',
    '操作',
  ]);
  const groups = [
    ...container.querySelectorAll<HTMLButtonElement>('[aria-label="工作分组"] button'),
  ];
  expect(groups.map((button) => button.textContent)).toEqual([
    '全部 9',
    '设计统筹 1',
    '交互 4',
    '视觉 4',
  ]);
  await act(async () => groups[2].click());
  expect(container.querySelectorAll('tbody tr')).toHaveLength(4);
  expect(container.querySelector('tbody')?.textContent).toContain(
    '从入口到完成画出能独立试用的主流程。'
  );
  const search = container.querySelector<HTMLInputElement>('[aria-label="搜索集群成员"]')!;
  search.setAttribute('type', 'text');
  Object.assign(search, { attachEvent: vi.fn(), detachEvent: vi.fn() });
  await act(async () => {
    // react-dom 在无 window 时加载，需走 focusin/keyup 的输入值变更检测。
    search.dispatchEvent(new window.Event('focusin', { bubbles: true }));
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(search), 'value')?.set?.call(
      search,
      '拾径'
    );
    search.dispatchEvent(new window.Event('keyup', { bubbles: true }));
    search.dispatchEvent(new window.Event('focusout', { bubbles: true }));
  });
  expect(container.querySelectorAll('tbody tr')).toHaveLength(1);
  const role = container.querySelector<HTMLButtonElement>('[aria-label="查看拾径角色卡"]');
  expect(role).toBeDefined();
  await act(async () => role?.click());
  const profile = container.querySelector('[aria-label="成员角色卡"]');
  expect(profile?.querySelector('h1')?.textContent).toBe('拾径');
  expect(container.querySelector('.dusk-roster > header[hidden]')).not.toBeNull();
  expect(container.querySelector('.dusk-roster-content[hidden]')).not.toBeNull();
  const breadcrumb = profile!.querySelector('[aria-label="角色卡位置"]');
  expect([...breadcrumb!.querySelectorAll('button')].map((item) => item.textContent)).toEqual([
    '智能体名册',
    '设计集群',
  ]);
  expect(breadcrumb?.querySelector('[aria-current="page"]')?.textContent).toBe('角色卡');
  expect(container.querySelector('[role="dialog"]')).toBeNull();
  expect(profile?.querySelector('[aria-label="工作卡内容"]')?.textContent).toContain('交接约定');
  expect(profile?.querySelector('figure img')?.getAttribute('src')).toBe('fixture.png');
  const person = [...profile!.querySelectorAll<HTMLButtonElement>('button')].find(
    (b) => b.textContent === '人物档案'
  );
  await act(async () => person?.click());
  expect(profile?.querySelector('[aria-label="人物档案内容"]')?.textContent).toContain('林间爱好');
  expect(profile?.querySelector('[aria-label="工作卡内容"]')).toBeNull();
  await clickButton(profile!, '编辑角色卡');
  const editor = container.querySelector('[role="dialog"]')!;
  expect(editor.textContent).toContain('编辑普通角色');
  expect(editor.querySelector('input')?.value).toBe('拾径');
  await clickButton(editor, '取消');
  expect(container.querySelector('[role="dialog"]')).toBeNull();
  expect(container.querySelector('[aria-label="成员角色卡"]')).toBe(profile);
  expect(person?.getAttribute('aria-pressed')).toBe('true');
  const back = [...profile!.querySelectorAll<HTMLButtonElement>('button')].find(
    (b) => b.textContent === '返回设计集群'
  );
  await act(async () => back?.click());
  expect(container.querySelector('[aria-label="成员角色卡"]')).toBeNull();
  expect(container.querySelector('.dusk-roster > [hidden]')).toBeNull();
  expect(groups[2].getAttribute('aria-pressed')).toBe('true');
  expect(search.value).toBe('拾径');
  expect(container.querySelectorAll('tbody tr')).toHaveLength(1);
});

it('传奇将说明、模型与默认主控放在简介照左侧，编辑后仍可返回会话', async () => {
  const { container, onBack } = await renderRoster();
  await clickButton(container.querySelector('[aria-label="名册类型"]')!, '传奇');
  const detail = container.querySelector('[aria-label="智能体详情"]')!;
  expect(detail.querySelector('h2')?.textContent).toBe('云深');
  const column = [...detail.querySelectorAll('h3')].find(
    (heading) => heading.textContent === '角色设定'
  )?.parentElement;
  const portrait = detail.querySelector('img[alt="云深的简介照"]');
  expect(column?.textContent).toContain('总想看看桥的另一端');
  expect(column?.textContent).toContain('接手未点名的指令');
  expect(column?.textContent).toContain('角色用模：工作区默认（待配置）');
  expect(column?.textContent).toContain('已设为新会话默认主控');
  expect(column?.querySelector('button')?.textContent).toBe('取消默认');
  expect(portrait?.getAttribute('src')).toBe('fixture.png');
  expect(portrait?.closest('figure')?.parentElement).toBe(column?.parentElement);
  expect(detail.textContent).toContain('内置传奇不可从名册删除');
  expect(detail.textContent).not.toContain('删除传奇');

  await clickButton(detail, '编辑档案');
  const editor = container.querySelector('[role="dialog"]')!;
  expect(editor.textContent).toContain('编辑传奇');
  expect(editor.querySelector('input')?.value).toBe('云深');
  await clickButton(editor, '取消');
  expect(container.querySelector('[role="dialog"]')).toBeNull();
  expect(detail.querySelector('h2')?.textContent).toBe('云深');
  await clickButton(container.querySelector('[aria-label="传奇列表"]')!, '返回会话');
  expect(onBack).toHaveBeenCalledOnce();
});

it('传奇区分工作区默认与指定模型，且无简介照或说明读取失败时仍可切换查看', async () => {
  settings.defaultModel = { providerId: 'fixture', modelId: 'workspace-model' };
  settings.duskRoster = {
    defaultLegendId: null,
    entries: [
      {
        id: 'a17a7aed-4125-4b85-958b-e80c1d3555a0',
        name: '巡林人',
        kind: 'legend',
        role: '记录林间变化',
        note: '',
        members: [],
        model: { providerId: 'fixture', modelId: 'role-model' },
        promptId: 'a17a7aed-4125-4b85-958b-e80c1d3555a1',
      },
    ],
  };
  const { container } = await renderRoster();
  const pending = Promise.withResolvers<{ ok: boolean; content: string }>();
  vi.stubGlobal('electronAPI', {
    presets: {
      readSystemPrompt: vi.fn().mockReturnValueOnce(pending.promise).mockResolvedValueOnce({
        ok: true,
        content: '查看记录。\n标记变化。',
      }),
    },
  });
  await clickButton(container.querySelector('[aria-label="名册类型"]')!, '传奇');
  const detail = container.querySelector('[aria-label="智能体详情"]')!;
  const list = container.querySelector('[aria-label="传奇列表"]')!;
  expect(detail.textContent).toContain('角色用模：工作区默认 · 工作区测试模型');
  await clickButton(list, '巡林人');
  expect(detail.textContent).toContain('以自己的身份参与会话。');
  expect(detail.textContent).toContain('角色用模：角色测试模型');
  expect(detail.querySelector('figure')).toBeNull();
  expect(detail.textContent).toContain('正在读取行为说明…');
  await act(async () => pending.resolve({ ok: false, content: '' }));
  expect(detail.querySelector('[role="alert"]')?.textContent).toBe('行为说明无法读取。');
  await clickButton(list, '云深');
  expect(detail.querySelector('[role="alert"]')).toBeNull();
  await clickButton(list, '巡林人');
  expect(detail.textContent).toContain('查看记录。\n标记变化。');
});
