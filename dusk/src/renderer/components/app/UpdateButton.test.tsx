import type { UpdateStatus } from '@shared/types/updater';
import { parseHTML } from 'linkedom';
import {
  act,
  cloneElement,
  createContext,
  type ReactElement,
  type ReactNode,
  useContext,
} from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { UpdateButton } from './UpdateButton';

vi.mock('@/i18n', () => ({
  useI18n: () => ({
    locale: 'zh',
    t: (s: string, args?: Record<string, string | number>) =>
      s.replace(/\{\{(\w+)\}\}/g, (_match, name) => String(args?.[name] ?? '')),
  }),
}));
vi.mock('@/components/ui/button', () => ({
  Button: ({
    children,
    render,
    onClick,
  }: {
    children: ReactNode;
    render?: ReactElement<{ children?: ReactNode }>;
    onClick?: () => void;
  }) =>
    render ? (
      cloneElement(render, {}, children)
    ) : (
      <button type="button" onClick={onClick}>
        {children}
      </button>
    ),
}));
vi.mock('@/components/ui/dialog', () => {
  const State = createContext({ open: false, onOpenChange: (_open: boolean) => {} });
  const Section = ({ children }: { children: ReactNode }) => <div>{children}</div>;
  return {
    Dialog: ({
      children,
      open,
      onOpenChange,
    }: {
      children: ReactNode;
      open: boolean;
      onOpenChange: (open: boolean) => void;
    }) => <State.Provider value={{ open, onOpenChange }}>{children}</State.Provider>,
    DialogTrigger: ({ children, ...props }: React.ComponentProps<'button'>) => {
      const { onOpenChange } = useContext(State);
      return (
        <button {...props} type="button" onClick={() => onOpenChange(true)}>
          {children}
        </button>
      );
    },
    DialogClose: ({
      children,
      render,
    }: {
      children: ReactNode;
      render: ReactElement<{ onClick?: () => void }>;
    }) => {
      const { onOpenChange } = useContext(State);
      return cloneElement(render, { onClick: () => onOpenChange(false) }, children);
    },
    DialogPopup: ({ children }: { children: ReactNode }) =>
      useContext(State).open ? <div role="dialog">{children}</div> : null,
    DialogHeader: Section,
    DialogPanel: Section,
    DialogFooter: Section,
    DialogDescription: Section,
    DialogTitle: Section,
  };
});
vi.mock('./ReleaseNotesDialog', () => ({
  ReleaseNotesContent: ({ notes }: { notes?: string }) => <p>{notes}</p>,
}));
vi.mock('./restartToUpdate', () => ({ restartToUpdate: vi.fn() }));

const info = {
  version: '0.3.42',
  releaseNotes: 'Real notes from the updater',
  downloadSize: 8_000_000,
};
const check = vi.fn();
const download = vi.fn();
let publish: (status: UpdateStatus) => void;
let root: Root;
let container: HTMLElement;

beforeEach(() => {
  const { window, document } = parseHTML('<html><body><main></main></body></html>');
  const updater = {
    getState: async () => ({ host: 'desktop', status: null }),
    onStatus: (listener: typeof publish) => {
      publish = listener;
      return () => {};
    },
    checkForUpdates: check,
    downloadUpdate: download,
  };
  Object.assign(window, { electronAPI: { updater } });
  vi.stubGlobal('window', window);
  vi.stubGlobal('document', document);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  container = document.querySelector('main')!;
  root = createRoot(container);
  check.mockReset();
  download.mockReset();
});

afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

async function click(target: string) {
  const button = [...container.querySelectorAll('button')].find(
    (node) => node.textContent?.trim() === target || node.getAttribute('aria-label') === target
  );
  expect(button, target).toBeDefined();
  await act(async () => button?.click());
}

it('发现新版时直接写出有更新，点击只看更新说明', async () => {
  await act(async () => root.render(<UpdateButton />));
  await act(async () => publish({ status: 'available', info }));
  const trigger = container.querySelector('[data-enso="update-button"]');
  expect(trigger?.textContent).toBe('Update available');
  await click('Update available');
  expect(container.querySelector('[role="dialog"]')?.textContent).toContain(info.releaseNotes);
  expect(check).not.toHaveBeenCalled();
  expect(download).not.toHaveBeenCalled();
});

it('确认已是最新后显示勾和文字，按钮仍能重新检查', async () => {
  const latest = { status: 'not-available' as const, info };
  check.mockImplementation(async () => publish(latest));
  await act(async () => root.render(<UpdateButton />));
  await act(async () => publish(latest));
  const trigger = container.querySelector('[data-enso="update-button"]');
  expect(trigger?.textContent).toBe('Up to date');
  expect(trigger?.querySelector('svg.lucide-circle-check')).not.toBeNull();
  await click('Up to date');
  expect(check).toHaveBeenCalledOnce();
  expect(download).not.toHaveBeenCalled();
});

it('打开入口只检查，确认后显示真实下载数据，收起再打开不重复请求', async () => {
  check.mockImplementation(async () => publish({ status: 'available', info }));
  download.mockImplementation(async () =>
    publish({
      status: 'downloading',
      info,
      progress: {
        transferred: 2_000_000,
        total: 8_000_000,
        percent: 25,
        bytesPerSecond: 1_000_000,
      },
    })
  );
  await act(async () => root.render(<UpdateButton />));
  await click('Software update');
  expect(container.querySelector('[role="dialog"]')?.textContent).toContain(info.releaseNotes);
  expect(container.textContent).toContain('Package size: 8.0 MB');
  expect(download).not.toHaveBeenCalled();

  await click('Download update');
  expect(container.querySelector('progress')?.getAttribute('value')).toBe('25');
  expect(container.textContent).toContain('2.0 MB / 8.0 MB');
  expect(container.textContent).toContain('1.0 MB/s');
  expect(container.textContent).toContain(info.releaseNotes);
  await click('Minimize to background');
  expect(container.querySelector('[role="dialog"]')).toBeNull();
  await act(async () => publish({ status: 'downloaded', info }));
  await click('Software update');
  expect(container.textContent).toContain('Restart and install');
  expect(check).toHaveBeenCalledOnce();
  expect(download).toHaveBeenCalledOnce();
});

it('签名失败时左下角不是外链，外链只在打开的弹窗内', async () => {
  const releaseUrl = 'https://github.com/lenoScular/DuskWeave/releases/tag/v0.3.42';
  await act(async () => root.render(<UpdateButton />));
  await act(async () =>
    publish({ status: 'error', info, manualInstall: { version: info.version, releaseUrl } })
  );
  expect(container.querySelector('a')).toBeNull();
  await click('Software update');
  expect(container.querySelector('[role="dialog"]')?.textContent).toContain(
    'Manual installation required'
  );
  expect(container.querySelector('[role="dialog"] a')?.getAttribute('href')).toBe(releaseUrl);
  expect(check).not.toHaveBeenCalled();
  expect(download).not.toHaveBeenCalled();
});
