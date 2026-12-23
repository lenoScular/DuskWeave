import type { ModelProvider } from '@shared/types';
import { parseHTML } from 'linkedom';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DuskModels } from './DuskModels';

const fakes = vi.hoisted(() => ({
  providers: [] as ModelProvider[],
  defaultModel: null as { providerId: string; modelId: string } | null,
  imageGenerationModel: null as { providerId: string; modelId: string } | null,
  listModels: vi.fn(),
  setDefaultModel: vi.fn(),
  setImageGenerationModel: vi.fn(),
  updateProvider: vi.fn(),
  addProviders: vi.fn(),
}));

function state() {
  return {
    providers: fakes.providers,
    defaultModel: fakes.defaultModel,
    imageGenerationModel: fakes.imageGenerationModel,
    disabledBuiltinTools: ['computer'],
    toggleBuiltinTool: vi.fn(),
    setDefaultModel: (ref: { providerId: string; modelId: string }) => {
      fakes.defaultModel = ref;
      fakes.setDefaultModel(ref);
    },
    setImageGenerationModel: (ref: { providerId: string; modelId: string }) => {
      fakes.imageGenerationModel = ref;
      fakes.setImageGenerationModel(ref);
    },
    updateProvider: (id: string, patch: Partial<ModelProvider>) => {
      fakes.updateProvider(id, patch);
      fakes.providers = fakes.providers.map((p) => (p.id === id ? { ...p, ...patch } : p));
    },
    addProviders: (list: ModelProvider[]) => {
      fakes.addProviders(list);
      fakes.providers = [...fakes.providers, ...list];
    },
  };
}

vi.mock('@/stores/settings', () => ({
  useSettingsStore: Object.assign(
    (select: (s: ReturnType<typeof state>) => unknown) => select(state()),
    { getState: state }
  ),
}));
vi.mock('@/stores/settings/storage', () => ({ flushElectronPersist: vi.fn(async () => {}) }));
vi.mock('@/components/settings/ComputerPermissionSettings', () => ({
  ComputerPermissionSettings: () => null,
}));
vi.mock('@/components/ui/switch', () => ({
  Switch: ({
    checked,
    onCheckedChange,
    disabled,
    'aria-label': label,
  }: {
    checked: boolean;
    onCheckedChange: (next: boolean) => void;
    disabled?: boolean;
    'aria-label'?: string;
  }) =>
    createElement('button', {
      type: 'button',
      role: 'switch',
      'aria-label': label,
      'aria-checked': checked,
      disabled,
      onClick: () => onCheckedChange(!checked),
    }),
}));
vi.mock('./WindowChrome', () => ({ WindowControls: () => null }));

let root: Root;
let container: HTMLElement;

function provider(patch: Partial<ModelProvider> = {}): ModelProvider {
  return {
    id: 'svc',
    name: '聚合服务',
    api: 'openai-completions',
    baseUrl: 'https://api.example.com/v1',
    apiKey: 'secret',
    enabled: true,
    models: [
      { id: 'alpha', label: 'Alpha', enabled: true },
      { id: 'beta', enabled: false },
      { id: 'gamma', enabled: false },
    ],
    ...patch,
  };
}

function region(label: string) {
  const el = container.querySelector(`[aria-label="${label}"]`);
  if (!el) throw new Error(`缺少区域：${label}`);
  return el;
}

function button(selector: string, scope: ParentNode = container) {
  const el = scope.querySelector<HTMLButtonElement>(selector);
  if (!el) throw new Error(`找不到按钮：${selector}`);
  return el;
}

async function click(selector: string, scope: ParentNode = container) {
  await act(async () => button(selector, scope).click());
}

async function press(el: HTMLButtonElement) {
  await act(async () => el.click());
}

async function input(label: string, value: string) {
  const el = container.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);
  if (!el) throw new Error(`找不到输入框：${label}`);
  await act(async () => {
    // linkedom 不支持 React 的文本输入事件检测，调用节点上的受控 onChange。
    const key = Object.keys(el).find((name) => name.startsWith('__reactProps'));
    const props = key
      ? (
          el as unknown as Record<
            string,
            { onChange?: (event: { target: { value: string } }) => void }
          >
        )[key]
      : undefined;
    props?.onChange?.({ target: { value } });
  });
}

beforeEach(async () => {
  fakes.providers = [provider()];
  fakes.defaultModel = null;
  fakes.imageGenerationModel = null;
  vi.clearAllMocks();
  const dom = parseHTML('<html><body><div id="root"></div></body></html>');
  vi.stubGlobal('window', dom.window);
  vi.stubGlobal('document', dom.document);
  vi.stubGlobal('HTMLElement', dom.window.HTMLElement);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(dom.window, {
    electronAPI: { providers: { listModels: fakes.listModels } },
  });
  container = dom.document.getElementById('root') as unknown as HTMLElement;
  root = createRoot(container);
  await act(async () =>
    root.render(
      createElement(DuskModels, {
        chromeKind: 'mac',
        onBack: () => {},
        mode: 'chat',
        onTabChange: () => {},
      })
    )
  );
});

afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

describe('基础配置模型重排', () => {
  it('拉取失败时显示脱敏后的原因，不把失败误报为成功', async () => {
    fakes.listModels.mockResolvedValueOnce({
      ok: false,
      models: [],
      error: 'HTTP 401 Unauthorized',
    });
    await press(
      Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === '从上游获取模型'
      )!
    );
    expect(container.querySelector('[role="status"]')?.textContent).toContain('HTTP 401');
    expect(container.textContent).not.toContain('有未保存的更改');
  });

  it('可选与已选分开展示、互不移位，搜索互不影响', async () => {
    const optional = () => region('可选模型');
    const selected = () => region('已选模型');
    expect(optional().textContent).toContain('beta');
    expect(optional().textContent).toContain('gamma');
    expect(optional().textContent).not.toContain('Alpha');
    expect(selected().textContent).toContain('Alpha');
    expect(selected().textContent).not.toContain('beta');
    await input('搜索可选模型', 'gamma');
    expect(optional().textContent).toContain('gamma');
    expect(optional().textContent).not.toContain('beta');
    await input('搜索可选模型', '');

    await click('button[aria-label="添加模型 beta"]', optional());
    expect(selected().textContent).toContain('beta');
    expect(optional().textContent).not.toContain('beta');
    expect(container.textContent).toContain('未保存');

    await click('button[aria-label="将Alpha移出已选"]', selected());
    expect(optional().textContent).toContain('Alpha');
    expect(selected().textContent).not.toContain('Alpha');
    expect(selected().textContent).toContain('beta');

    await input('搜索可选模型', 'gamma');
    expect(optional().textContent).toContain('gamma');
    expect(optional().textContent).not.toContain('beta');
    expect(selected().textContent).not.toContain('gamma');
  });

  it('上游新模型只进入可选区，可筛选批量添加；手工添加直接进入已选', async () => {
    fakes.listModels.mockResolvedValueOnce({
      ok: true,
      models: [{ id: 'alpha' }, { id: 'delta-pro' }, { id: 'delta-lite' }, { id: 'omega' }],
    });
    await input('搜索可选模型', '不会匹配');
    await press(
      Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === '从上游获取模型'
      )!
    );
    const optional = region('可选模型');
    expect(optional.textContent).toContain('delta-pro');
    expect(optional.textContent).toContain('delta-lite');
    expect(region('已选模型').textContent).not.toContain('delta-pro');

    await input('搜索可选模型', 'delta-');
    await click('button[aria-label="添加当前筛选的可选模型"]');
    expect(region('已选模型').textContent).toContain('delta-pro');
    expect(region('已选模型').textContent).toContain('delta-lite');
    expect(region('可选模型').textContent).toContain('omega');
    expect(region('可选模型').textContent).not.toContain('delta-pro');

    await input('手动模型标识', 'my-custom');
    await click('button[aria-label="手动添加模型"]');
    expect(region('已选模型').textContent).toContain('my-custom');
    expect(region('可选模型').textContent).not.toContain('my-custom');
  });

  it('Anthropic 服务可获取上游模型、编辑已选并保存原协议', async () => {
    fakes.providers = [
      provider({ api: 'anthropic-messages', baseUrl: 'https://api.anthropic.com' }),
    ];
    fakes.listModels.mockResolvedValueOnce({ ok: true, models: [{ id: 'claude-next' }] });
    await act(async () =>
      root.render(
        createElement(DuskModels, {
          chromeKind: 'mac',
          onBack: () => {},
          mode: 'chat',
          onTabChange: () => {},
          key: 'anthropic',
        })
      )
    );
    await press(
      Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === '从上游获取模型'
      )!
    );
    expect(fakes.listModels).toHaveBeenCalledWith(
      expect.objectContaining({ api: 'anthropic-messages', apiKey: 'secret' })
    );
    expect(region('可选模型').textContent).toContain('claude-next');
    expect(button('button[aria-label="添加模型 claude-next"]', region('可选模型')).disabled).toBe(
      false
    );

    await click('button[aria-label="添加模型 claude-next"]');
    const save = Array.from(
      container.querySelectorAll<HTMLButtonElement>('button[type="submit"]')
    )[0];
    expect(save.disabled).toBe(false);
    await act(async () => {
      container
        .querySelector('form')
        ?.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(fakes.updateProvider).toHaveBeenCalledWith(
      'svc',
      expect.objectContaining({
        api: 'anthropic-messages',
        models: expect.arrayContaining([
          expect.objectContaining({ id: 'claude-next', enabled: true }),
        ]),
      })
    );
  });

  it('默认模型只在已保存且已启用的模型上立即可设，保存后可设置新加入的模型', async () => {
    await click('button[aria-label="将Alpha设为默认模型"]');
    expect(fakes.setDefaultModel).toHaveBeenCalledWith({ providerId: 'svc', modelId: 'alpha' });

    await click('button[aria-label="添加模型 beta"]');
    expect(button('button[aria-label="将beta设为默认模型"]', region('已选模型')).disabled).toBe(
      true
    );

    const form = container.querySelector('form')!;
    await act(async () => {
      form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
      await Promise.resolve();
    });
    expect(fakes.updateProvider).toHaveBeenCalled();
    expect(button('button[aria-label="将beta设为默认模型"]', region('已选模型')).disabled).toBe(
      false
    );
    expect(container.textContent).not.toContain('未保存');
  });

  it('生图默认在已选行内统一设置；移除当前默认并保存后改选剩余已选模型', async () => {
    fakes.providers = [
      provider({
        id: 'dusk-image-a',
        models: [
          { id: 'img-a', enabled: true, imageGeneration: true },
          { id: 'img-b', enabled: true, imageGeneration: true },
        ],
      }),
    ];
    fakes.imageGenerationModel = { providerId: 'dusk-image-a', modelId: 'img-a' };
    await act(async () =>
      root.render(
        createElement(DuskModels, {
          chromeKind: 'mac',
          onBack: () => {},
          mode: 'image',
          onTabChange: () => {},
          key: 'image',
        })
      )
    );
    await click('button[aria-label="将img-b设为默认模型"]', region('已选模型'));
    expect(fakes.setImageGenerationModel).toHaveBeenCalledWith({
      providerId: 'dusk-image-a',
      modelId: 'img-b',
    });

    await click('button[aria-label="将img-b移出已选"]', region('已选模型'));
    expect(fakes.imageGenerationModel?.modelId).toBe('img-b');
    await act(async () => {
      container
        .querySelector('form')
        ?.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(fakes.updateProvider).toHaveBeenCalled();
    expect(fakes.imageGenerationModel).toEqual({ providerId: 'dusk-image-a', modelId: 'img-a' });
  });
});
