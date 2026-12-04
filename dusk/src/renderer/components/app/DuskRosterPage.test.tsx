import { parseHTML } from 'linkedom';
import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { DuskRosterPage } from './DuskRosterPage';

vi.mock('@/stores/settings', () => ({
  useSettingsStore: (select: (state: { duskRoster: undefined }) => unknown) =>
    select({ duskRoster: undefined }),
}));
vi.mock('@/stores/settings/storage', () => ({ flushElectronPersist: vi.fn() }));
vi.mock('@/stores/modelDirectory/useProviders', () => ({ useUsableProviders: () => [] }));
vi.mock('./WindowChrome', () => ({ WindowControls: () => null }));
vi.mock('./DuskRosterArt', () => ({
  DuskStamp: () => null,
  duskArtwork: () => ({ portrait: 'fixture.png' }),
  useDuskArtLibrary: () => ({}),
}));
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
  vi.unstubAllGlobals();
});

it('设计集群按原型显示四列和横排分组，从角色入口查看弹窗而非页尾', async () => {
  const { window } = parseHTML('<html><body><div id="root"></div></body></html>');
  vi.stubGlobal('window', window);
  vi.stubGlobal('document', window.document);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = window.document.getElementById('root')! as unknown as HTMLElement;
  const root = createRoot(container);
  dispose = async () => {
    await act(async () => root.unmount());
  };
  await act(async () => root.render(<DuskRosterPage chromeKind="mac" onBack={() => {}} />));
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
  const role = container.querySelector<HTMLButtonElement>('[aria-label="查看拾径角色卡"]');
  expect(role).toBeDefined();
  await act(async () => role?.click());
  expect(container.querySelector('[role="dialog"]')?.textContent).toContain('拾径 · 角色档案');
  expect(container.querySelector('[aria-label="普通角色编制"] [role="dialog"]')).toBeNull();
  expect(container.querySelectorAll('tbody tr')).toHaveLength(4);
});
