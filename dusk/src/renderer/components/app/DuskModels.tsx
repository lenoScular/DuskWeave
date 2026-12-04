import {
  DUSK_IMAGE_PROVIDER_PREFIX,
  imageEndpointUsesSecureTransport,
  isDuskImageProvider,
  resolveImageGenerationConfig,
} from '@shared/imageGeneration';
import { providerDedupeKey } from '@shared/providerIdentity';
import type { ModelEntry, ModelProvider, ProviderApiConfig } from '@shared/types';
import { ArrowRight, Download, Search } from 'lucide-react';
import { useState } from 'react';
import { ComputerPermissionSettings } from '@/components/settings/ComputerPermissionSettings';
import { Switch } from '@/components/ui/switch';
import { useSettingsStore } from '@/stores/settings';
import { flushElectronPersist } from '@/stores/settings/storage';
import { type WindowChromeKind, WindowControls } from './WindowChrome';
import './duskModels.css';

const EMPTY = {
  id: '',
  name: '',
  baseUrl: '',
  api: 'openai-completions',
  apiKey: '',
  enabled: true,
  models: [],
} satisfies ModelProvider;

const CONFIG_TABS = [
  ['chat', '对话模型'],
  ['image', '生图模型'],
  ['computer', '电脑操控'],
] as const;
export type DuskConfigTab = (typeof CONFIG_TABS)[number][0];
interface ConfigProps {
  chromeKind: WindowChromeKind;
  onBack: () => void;
  mode: DuskConfigTab;
  onTabChange: (mode: DuskConfigTab) => void;
}

export function DuskModels(props: ConfigProps) {
  return props.mode === 'computer' ? (
    <DuskComputerConfig {...props} />
  ) : (
    <ModelConfiguration {...props} />
  );
}

function ConfigTabs({
  mode,
  onTabChange,
  disabled,
}: Pick<ConfigProps, 'mode' | 'onTabChange'> & { disabled?: boolean }) {
  return (
    <nav className="dusk-models-tabs" aria-label="基础配置分类">
      {CONFIG_TABS.map(([id, label]) => (
        <button
          key={id}
          type="button"
          aria-current={mode === id ? 'page' : undefined}
          disabled={disabled}
          onClick={() => onTabChange(id)}
        >
          {label}
        </button>
      ))}
    </nav>
  );
}

function DuskComputerConfig({ chromeKind, onBack, mode, onTabChange }: ConfigProps) {
  const enabled = useSettingsStore((state) => !state.disabledBuiltinTools.includes('computer'));
  const toggle = useSettingsStore((state) => state.toggleBuiltinTool);
  const [guideOpen, setGuideOpen] = useState(false);
  return (
    <div className="dusk-models" data-dusk="models" data-model-mode="computer">
      <header className="dusk-start-header drag-region" data-enso="title-bar">
        <span>基础配置 / 电脑操控</span>
        <WindowControls kind={chromeKind} />
      </header>
      <div className="dusk-models-content">
        <h1>电脑操控</h1>
        <p className="dusk-models-summary">
          管理智能体操作本机应用的权限。此设置不影响内置浏览器。
        </p>
        <ConfigTabs mode={mode} onTabChange={onTabChange} />
        <section className="dusk-models-form max-w-2xl" aria-label="电脑操控设置">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="font-semibold">启用电脑操控</h2>
              <p className="dusk-models-summary text-xs">
                默认关闭。开启后仍须按系统和应用要求授权。
              </p>
            </div>
            <Switch
              aria-label="启用电脑操控"
              checked={enabled}
              onCheckedChange={(checked) => {
                toggle('computer', checked);
                setGuideOpen(checked);
              }}
            />
          </div>
          <div className={enabled ? 'dusk-models-section' : undefined}>
            <ComputerPermissionSettings
              computerEnabled={enabled}
              guideOpen={guideOpen}
              setGuideOpen={setGuideOpen}
              dusk
            />
          </div>
        </section>
        <button type="button" className="dusk-models-back" onClick={onBack}>
          返回会话 <ArrowRight size={14} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

function ModelConfiguration({ chromeKind, onBack, mode, onTabChange }: ConfigProps) {
  const image = mode === 'image';
  const allProviders = useSettingsStore((s) => s.providers);
  const providers = allProviders.filter((provider) => isDuskImageProvider(provider.id) === image);
  const defaultModel = useSettingsStore((s) => (image ? s.imageGenerationModel : s.defaultModel));
  const defaultService = providers.find((entry) => entry.id === defaultModel?.providerId);
  const defaultLabel =
    defaultService?.models.find((entry) => entry.id === defaultModel?.modelId)?.label ??
    defaultModel?.modelId;
  const [draft, setDraft] = useState<ModelProvider>(() => {
    const initial =
      providers.find((provider) => provider.id === defaultModel?.providerId) ?? providers[0];
    return initial ? { ...initial, apiKey: '' } : EMPTY;
  });
  const [primaryModel, setPrimaryModel] = useState(defaultModel?.modelId ?? '');
  const [query, setQuery] = useState('');
  const [manual, setManual] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string }>();
  const [pending, setPending] = useState(false);
  const saved = providers.find((p) => p.id === draft.id);
  const supported =
    !draft.oauthAccountKey &&
    (draft.api === 'openai-completions' ||
      (image
        ? draft.api === 'google-generative-ai' || draft.api === 'openai-responses'
        : draft.api === 'ollama'));
  const sameEndpoint = saved?.baseUrl === draft.baseUrl.trim() && saved.api === draft.api;
  const enabled = draft.models.filter((model) => model.enabled !== false);
  const modelId = enabled.some((model) => model.id === primaryModel)
    ? primaryModel
    : (enabled[0]?.id ?? '');
  const imageUsesRemoteHttp =
    image &&
    /^http:\/\//i.test(draft.baseUrl.trim()) &&
    URL.canParse(draft.baseUrl.trim()) &&
    !imageEndpointUsesSecureTransport(new URL(draft.baseUrl.trim()));
  const term = query.trim().toLocaleLowerCase();
  const rows = draft.models.filter((model) =>
    `${model.label ?? ''} ${model.id}`.toLocaleLowerCase().includes(term)
  );

  function pick(provider?: ModelProvider) {
    setDraft(provider ? { ...provider, apiKey: '' } : EMPTY);
    setPrimaryModel(provider?.id === defaultModel?.providerId ? (defaultModel?.modelId ?? '') : '');
    setQuery('');
    setManual('');
    setFeedback(undefined);
  }

  function change(patch: Partial<ModelProvider>) {
    setDraft((current) => ({ ...current, ...patch }));
    setFeedback(undefined);
  }

  function connection(): ProviderApiConfig {
    const baseUrl = draft.baseUrl.trim();
    const endpoint = new URL(baseUrl);
    if (
      !['http:', 'https:'].includes(endpoint.protocol) ||
      endpoint.username ||
      endpoint.password ||
      endpoint.search ||
      endpoint.hash
    ) {
      throw new Error('请填写有效的服务地址，不要把凭据写入地址。');
    }
    const apiKey =
      draft.apiKey.trim() ||
      (sameEndpoint ? saved?.apiKey : '') ||
      (draft.api === 'ollama' ? 'ollama' : '');
    if (!apiKey) throw new Error('请填写 API 密钥。');
    return {
      api: draft.api,
      apiKey,
      baseUrl,
      ...(sameEndpoint && saved?.headers ? { headers: saved.headers } : {}),
    };
  }

  async function perform(action: () => Promise<void>) {
    setPending(true);
    setFeedback(undefined);
    try {
      await action();
    } catch (cause) {
      setFeedback({
        ok: false,
        text:
          cause instanceof TypeError
            ? '请填写有效的服务地址。'
            : cause instanceof Error
              ? cause.message
              : '暂时无法完成操作。',
      });
    } finally {
      setPending(false);
    }
  }

  function setChatDefault(model: ModelEntry) {
    void perform(async () => {
      const settings = useSettingsStore.getState();
      const provider = settings.providers.find((entry) => entry.id === draft.id && entry.enabled);
      if (!provider?.models.some((entry) => entry.id === model.id && entry.enabled !== false))
        throw new Error('请先启用这个模型并保存。');
      settings.setDefaultModel({ providerId: provider.id, modelId: model.id });
      await flushElectronPersist();
      setFeedback({ ok: true, text: `新会话将默认使用 ${model.label ?? model.id}。` });
    });
  }

  function discover() {
    void perform(async () => {
      const result = await window.electronAPI.providers.listModels(connection());
      if (!result.ok) throw new Error('未能获取上游模型，请检查地址和凭据。');
      setDraft((current) => {
        const seen = new Set(current.models.map((entry) => entry.id));
        const added: ModelEntry[] = [];
        for (const entry of result.models) {
          if (!entry.id || seen.has(entry.id)) continue;
          seen.add(entry.id);
          added.push({
            id: entry.id,
            enabled: false,
            contextWindow: entry.contextWindow,
            maxTokens: entry.maxTokens,
          });
        }
        return { ...current, models: [...current.models, ...added] };
      });
      setQuery('');
      setFeedback({ ok: true, text: `已获取 ${result.models.length} 个模型。` });
    });
  }

  function save() {
    void perform(async () => {
      const config = connection();
      const settings = useSettingsStore.getState();
      const id = draft.id || `${image ? DUSK_IMAGE_PROVIDER_PREFIX : ''}${crypto.randomUUID()}`;
      const { id: _old, ...value } = draft;
      const attributes = {
        ...value,
        ...config,
        name: draft.name.trim(),
        catalogId: saved?.catalogId ?? '__custom',
        headers: config.headers,
        ...(image
          ? {
              enabled: true,
              models: draft.models.map((model) => ({ ...model, imageGeneration: true })),
            }
          : {}),
      };
      if (
        image &&
        (!modelId ||
          !resolveImageGenerationConfig({ providerId: id, modelId }, [{ id, ...attributes }])
            .config)
      ) {
        throw new Error('请先选择实际支持生图的模型。');
      }
      const key = providerDedupeKey(attributes);
      if (
        settings.providers.some(
          (provider) => provider.id !== id && providerDedupeKey(provider) === key
        )
      ) {
        throw new Error('此服务已存在，请在左侧选择后编辑。');
      }
      if (saved) settings.updateProvider(id, attributes);
      else settings.addProviders([{ id, ...attributes }]);
      if (image && !settings.imageGenerationModel)
        settings.setImageGenerationModel({ providerId: id, modelId });
      if (!image && !settings.defaultModel && modelId)
        settings.setDefaultModel({ providerId: id, modelId });
      await flushElectronPersist();
      setDraft((entry) => ({ ...entry, id, apiKey: '', baseUrl: config.baseUrl }));
      setFeedback({
        ok: true,
        text: image
          ? `已保存 ${enabled.length} 个生图模型。`
          : `已保存。此服务有 ${enabled.length} 个模型出现在会话选择器中。`,
      });
    });
  }

  return (
    <div className="dusk-models" data-dusk="models" data-model-mode={mode}>
      <header className="dusk-start-header drag-region" data-enso="title-bar">
        <span>基础配置 / {image ? '生图模型' : '对话模型'}</span>
        <WindowControls kind={chromeKind} />
      </header>
      <div className="dusk-models-content">
        <h1>{image ? '生图模型' : '基础配置'}</h1>
        <p className="dusk-models-summary">
          {image
            ? '生图与对话分开配置。请选择支持生成图像的模型。'
            : '在已启用的模型旁点「设为默认」，新会话会自动选用。'}
        </p>
        {!image && (
          <p className="dusk-models-summary">
            新会话默认：
            {defaultLabel && defaultService ? `${defaultLabel} · ${defaultService.name}` : '未设置'}
          </p>
        )}
        <ConfigTabs mode={mode} onTabChange={onTabChange} disabled={pending} />
        <div className="dusk-models-grid">
          <section aria-label={image ? '图像服务' : '对话服务'}>
            <div className="dusk-models-row">
              <h2>{image ? '图像服务' : '对话服务'}</h2>
              <button
                type="button"
                className="dusk-models-outline"
                disabled={pending}
                onClick={() => pick()}
              >
                添加服务
              </button>
            </div>
            <ul className="dusk-models-services">
              {providers.map((entry) => (
                <li key={entry.id}>
                  <button
                    type="button"
                    aria-pressed={draft.id === entry.id}
                    disabled={pending}
                    onClick={() => pick(entry)}
                  >
                    <strong>{entry.name}</strong>
                    {defaultModel?.providerId === entry.id && <span>工作区默认</span>}
                    <small>
                      {entry.enabled
                        ? `${entry.models.filter((model) => model.enabled !== false).length} 个模型已启用`
                        : '未启用'}
                    </small>
                  </button>
                </li>
              ))}
            </ul>
            {!providers.length && <p className="dusk-models-summary">还没有配置服务。</p>}
            <button type="button" className="dusk-models-back" onClick={onBack}>
              返回会话 <ArrowRight size={14} aria-hidden="true" />
            </button>
          </section>
          <form
            className="dusk-models-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (supported && !pending) save();
            }}
          >
            <h2>{saved?.name ?? (image ? '新图像服务' : '新对话服务')}</h2>
            {image && (
              <p className="dusk-models-summary">
                支持 HTTP 和 HTTPS。只启用服务商明确支持生图的模型。
              </p>
            )}
            {imageUsesRemoteHttp && (
              <p role="status" className="dusk-start-error">
                当前使用 HTTP，API 密钥和请求将以明文传输。请只连接你信任的服务。
              </p>
            )}
            <fieldset disabled={pending || !supported}>
              <div className="dusk-models-fields">
                <label>
                  服务名称
                  <input
                    required
                    maxLength={30}
                    value={draft.name}
                    onChange={(event) => change({ name: event.target.value })}
                  />
                </label>
                <label>
                  服务地址
                  <input
                    required
                    type="url"
                    value={draft.baseUrl}
                    onChange={(event) => change({ baseUrl: event.target.value, apiKey: '' })}
                  />
                </label>
                <label>
                  接入方式
                  <select
                    value={supported ? draft.api : 'fixed'}
                    onChange={(event) =>
                      change({
                        api:
                          event.target.value === 'ollama' && !image
                            ? 'ollama'
                            : event.target.value === 'google-generative-ai' && image
                              ? 'google-generative-ai'
                              : 'openai-completions',
                        apiKey: '',
                        models: [],
                      })
                    }
                  >
                    {!supported && <option value="fixed">已有服务</option>}
                    <option value="openai-completions">兼容服务</option>
                    {image ? (
                      <option value="google-generative-ai">Gemini</option>
                    ) : (
                      <option value="ollama">本地服务</option>
                    )}
                    {image && draft.api === 'openai-responses' && (
                      <option value="openai-responses">兼容服务（已配置）</option>
                    )}
                  </select>
                </label>
              </div>
              {supported && draft.api !== 'ollama' && (
                <label className="dusk-models-key">
                  API 密钥
                  <input
                    type="password"
                    autoComplete="off"
                    value={draft.apiKey}
                    placeholder={sameEndpoint && saved?.apiKey ? '已保存 · 不填则保留' : ''}
                    onChange={(event) => change({ apiKey: event.target.value })}
                  />
                </label>
              )}
            </fieldset>
            <section className="dusk-models-section" aria-label="上游模型">
              <div className="dusk-models-row">
                <div>
                  <h3>上游模型</h3>
                  <p>
                    {image
                      ? '目录可能包含对话模型，请只勾选可生图的模型。'
                      : '可勾选多项，保存后在会话中可用。'}
                  </p>
                </div>
                <button
                  type="button"
                  className="dusk-models-outline"
                  disabled={!supported || pending}
                  onClick={discover}
                >
                  <Download size={16} aria-hidden="true" />
                  从上游获取模型
                </button>
              </div>
              {draft.models.length > 0 && (
                <div className="dusk-models-catalog">
                  <label className="dusk-models-search">
                    <Search size={16} aria-hidden="true" />
                    <input
                      type="search"
                      aria-label="搜索上游模型"
                      placeholder="按名称或标识搜索"
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                    />
                    <small>已勾选 {enabled.length} 项</small>
                  </label>
                  <ul>
                    {rows.map((model) => (
                      <li className="dusk-model-catalog-row" key={model.id}>
                        <label>
                          <input
                            type="checkbox"
                            disabled={!supported || pending}
                            checked={model.enabled !== false}
                            onChange={(event) =>
                              change({
                                models: draft.models.map((entry) =>
                                  entry.id === model.id
                                    ? { ...entry, enabled: event.target.checked }
                                    : entry
                                ),
                              })
                            }
                          />
                          <span>{model.label ?? model.id}</span>
                        </label>
                        {!image &&
                          (defaultModel?.providerId === draft.id &&
                          defaultModel.modelId === model.id ? (
                            <span className="dusk-model-default-tag">默认模型</span>
                          ) : (
                            <button
                              type="button"
                              className="dusk-model-default-action"
                              disabled={
                                pending ||
                                model.enabled === false ||
                                !saved?.enabled ||
                                !saved.models.some(
                                  (entry) => entry.id === model.id && entry.enabled !== false
                                )
                              }
                              aria-label={`将${model.label ?? model.id}设为默认模型`}
                              onClick={() => setChatDefault(model)}
                            >
                              设为默认
                            </button>
                          ))}
                      </li>
                    ))}
                    {rows.length === 0 && <li>未找到匹配模型。</li>}
                  </ul>
                </div>
              )}
              {supported && (
                <details>
                  <summary>手工添加模型</summary>
                  <div className="dusk-models-row">
                    <label>
                      模型标识
                      <input
                        maxLength={100}
                        value={manual}
                        onChange={(event) => setManual(event.target.value)}
                      />
                    </label>
                    <button
                      type="button"
                      className="dusk-models-outline"
                      disabled={
                        pending ||
                        !manual.trim() ||
                        draft.models.some((item) => item.id === manual.trim())
                      }
                      onClick={() => {
                        change({ models: [...draft.models, { id: manual.trim(), enabled: true }] });
                        setManual('');
                      }}
                    >
                      添加到启用项
                    </button>
                  </div>
                </details>
              )}
            </section>
            <div className="dusk-models-section dusk-models-row">
              {image && (
                <label>
                  生图模型
                  <select value={modelId} onChange={(event) => setPrimaryModel(event.target.value)}>
                    {!enabled.length && <option value="">先勾选模型</option>}
                    {enabled.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.label ?? item.id}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <div className="dusk-models-actions">
                {image && (
                  <button
                    type="button"
                    className="dusk-models-outline"
                    disabled={
                      pending ||
                      !saved?.enabled ||
                      !saved.models.some(
                        (item) =>
                          item.id === modelId &&
                          item.enabled !== false &&
                          (!image || item.imageGeneration)
                      ) ||
                      (image &&
                        !resolveImageGenerationConfig({ providerId: saved.id, modelId }, [saved])
                          .config)
                    }
                    onClick={() => {
                      void perform(async () => {
                        const state = useSettingsStore.getState();
                        const ref = { providerId: draft.id, modelId };
                        state.setImageGenerationModel(ref);
                        await flushElectronPersist();
                        setFeedback({ ok: true, text: '已设为工作区默认模型。' });
                      });
                    }}
                  >
                    设为工作区默认
                  </button>
                )}
                <button
                  type="submit"
                  className="dusk-welcome-primary"
                  disabled={
                    !supported ||
                    pending ||
                    !draft.name.trim() ||
                    !draft.baseUrl.trim() ||
                    (image && !modelId)
                  }
                >
                  保存已启用模型
                </button>
              </div>
            </div>
            {feedback && (
              <p role="status" className={feedback.ok ? 'dusk-models-summary' : 'dusk-start-error'}>
                {feedback.text}
              </p>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}
