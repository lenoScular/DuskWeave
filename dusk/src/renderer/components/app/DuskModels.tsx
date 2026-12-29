import {
  DUSK_IMAGE_PROVIDER_PREFIX,
  imageEndpointUsesSecureTransport,
  isDuskImageProvider,
  resolveImageGenerationConfig,
} from '@shared/imageGeneration';
import { providerDedupeKey } from '@shared/providerIdentity';
import type { ModelEntry, ModelProvider, ProviderApiConfig } from '@shared/types';
import { ArrowRight, Download, Plus, Server, Sparkles } from 'lucide-react';
import { useRef, useState } from 'react';
import { ComputerPermissionSettings } from '@/components/settings/ComputerPermissionSettings';
import { UsageSettings } from '@/components/settings/UsageSettings';
import { Switch } from '@/components/ui/switch';
import { useSettingsStore } from '@/stores/settings';
import { flushElectronPersist } from '@/stores/settings/storage';
import { DreamPanel } from '../mind/DreamPanel';
import { DuskModelCatalogEditor } from './DuskModelCatalogEditor';
import { mergeDiscoveredModels, modelEndpointLabel } from './duskModelCatalog';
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
  ['memory', '记忆整理'],
] as const;
export type DuskConfigTab = (typeof CONFIG_TABS)[number][0];
interface ConfigProps {
  conversationId?: string;
  chromeKind: WindowChromeKind;
  onBack: () => void;
  mode: DuskConfigTab;
  onTabChange: (mode: DuskConfigTab) => void;
}

const PROTOCOL_LABELS: Record<string, string> = {
  'anthropic-messages': 'Anthropic Messages',
  'openai-responses': 'OpenAI Responses',
  'google-generative-ai': 'Gemini',
  'openai-completions': 'OpenAI 兼容服务',
  ollama: '本地服务（Ollama）',
  'typesafe-system-one': '分类服务',
};

export function DuskModels(props: ConfigProps | (Omit<ConfigProps, 'mode'> & { mode: 'usage' })) {
  if (props.mode === 'usage')
    return (
      <section className="dusk-models" data-dusk="usage" aria-label="用量统计">
        <header className="dusk-start-header drag-region" data-enso="title-bar">
          <span>用量统计</span>
          <WindowControls kind={props.chromeKind} />
        </header>
        <div className="dusk-models-content">
          <div className="mx-auto max-w-6xl">
            <UsageSettings dashboard />
            <button type="button" className="dusk-model-link mt-5" onClick={props.onBack}>
              返回会话
            </button>
          </div>
        </div>
      </section>
    );
  if (props.mode === 'memory')
    return (
      <div className="dusk-models" data-dusk="models" data-model-mode="memory">
        <header className="dusk-start-header drag-region" data-enso="title-bar">
          <span>基础配置 / 记忆整理</span>
          <WindowControls kind={props.chromeKind} />
        </header>
        <div className="dusk-models-content">
          <h1>记忆整理</h1>
          <p className="dusk-models-summary">
            将选定的工作笔记整理成项目知识。只有你确认的内容才会进入新版本。
          </p>
          <ConfigTabs mode={props.mode} onTabChange={props.onTabChange} />
          {props.conversationId ? (
            <DreamPanel key={props.conversationId} id={props.conversationId} />
          ) : (
            <p>先打开本地项目中的会话，再管理其项目记忆。</p>
          )}
          <button type="button" className="dusk-model-link mt-5" onClick={props.onBack}>
            返回会话
          </button>
        </div>
      </div>
    );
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
  const [optionalQuery, setOptionalQuery] = useState('');
  const [selectedQuery, setSelectedQuery] = useState('');
  const [manual, setManual] = useState('');
  const [dirty, setDirty] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string }>();
  const [pending, setPending] = useState(false);
  const optionalListRef = useRef<HTMLUListElement>(null);
  const saved = providers.find((p) => p.id === draft.id);
  const isOauth = Boolean(draft.oauthAccountKey);
  // 本地已选列表与获取目录不依赖下拉框里能否切换协议；OAuth 订阅目录仍只读。
  const canEdit = !isOauth;
  const protocolSupported = image
    ? draft.api === 'openai-completions' ||
      draft.api === 'google-generative-ai' ||
      draft.api === 'openai-responses'
    : draft.api === 'openai-completions' || draft.api === 'ollama';
  const sameEndpoint = saved?.baseUrl === draft.baseUrl.trim() && saved.api === draft.api;
  const enabled = draft.models.filter((model) => model.enabled !== false);
  const modelId =
    defaultModel?.providerId === draft.id &&
    enabled.some((model) => model.id === defaultModel.modelId)
      ? defaultModel.modelId
      : (enabled[0]?.id ?? '');
  const imageUsesRemoteHttp =
    image &&
    /^http:\/\//i.test(draft.baseUrl.trim()) &&
    URL.canParse(draft.baseUrl.trim()) &&
    !imageEndpointUsesSecureTransport(new URL(draft.baseUrl.trim()));
  const canSave = Boolean(
    canEdit && !pending && draft.name.trim() && draft.baseUrl.trim() && (!image || modelId)
  );

  function pick(provider?: ModelProvider) {
    setDraft(provider ? { ...provider, apiKey: '' } : EMPTY);
    setOptionalQuery('');
    setSelectedQuery('');
    setManual('');
    setDirty(false);
    setFeedback(undefined);
  }

  function change(patch: Partial<ModelProvider>) {
    setDraft((current) => ({ ...current, ...patch }));
    setDirty(true);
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

  function isModelDefault(model: ModelEntry) {
    return (
      model.enabled !== false &&
      defaultModel?.providerId === draft.id &&
      defaultModel.modelId === model.id
    );
  }

  function canSetChatDefault(model: ModelEntry) {
    return Boolean(
      !image &&
        canEdit &&
        model.enabled !== false &&
        saved?.enabled &&
        saved.models.some((entry) => entry.id === model.id && entry.enabled !== false)
    );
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

  function canSetImageDefault(model: ModelEntry) {
    return Boolean(
      image &&
        canEdit &&
        model.enabled !== false &&
        saved?.enabled &&
        saved.models.some(
          (item) => item.id === model.id && item.enabled !== false && item.imageGeneration
        ) &&
        resolveImageGenerationConfig({ providerId: saved.id, modelId: model.id }, [saved]).config
    );
  }

  function canSetModelDefault(model: ModelEntry) {
    return image ? canSetImageDefault(model) : canSetChatDefault(model);
  }

  function setModelDefault(model: ModelEntry) {
    if (!image) {
      setChatDefault(model);
      return;
    }
    void perform(async () => {
      const state = useSettingsStore.getState();
      state.setImageGenerationModel({ providerId: draft.id, modelId: model.id });
      await flushElectronPersist();
      setFeedback({
        ok: true,
        text: `已将 ${model.label ?? model.id} 设为工作区默认生图模型。`,
      });
    });
  }

  function discover() {
    void perform(async () => {
      const result = await window.electronAPI.providers.listModels(connection());
      if (!result.ok) {
        const detail = result.error?.trim();
        throw new Error(
          detail
            ? `未能获取上游模型：${detail.slice(0, 180)}`
            : '未能获取上游模型，请检查地址和凭据。'
        );
      }
      const currentDraft = draft;
      setDraft((current) => ({
        ...current,
        models: mergeDiscoveredModels(current.models, result.models).models,
      }));
      const merged = mergeDiscoveredModels(currentDraft.models, result.models);
      if (merged.addedCount > 0) setDirty(true);
      setOptionalQuery('');
      if (optionalListRef.current) optionalListRef.current.scrollTop = 0;
      setFeedback({
        ok: true,
        text: merged.addedCount
          ? `已获取 ${result.models.length} 个模型，新增 ${merged.addedCount} 个到「可选模型」。`
          : `上游返回 ${result.models.length} 个模型，没有新的可选模型。`,
      });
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
      const currentImageDefault = settings.imageGenerationModel;
      if (
        image &&
        modelId &&
        (!currentImageDefault ||
          (currentImageDefault.providerId === id &&
            !enabled.some((item) => item.id === currentImageDefault.modelId)))
      )
        settings.setImageGenerationModel({ providerId: id, modelId });
      if (!image && !settings.defaultModel && modelId)
        settings.setDefaultModel({ providerId: id, modelId });
      await flushElectronPersist();
      setDraft((entry) => ({
        ...entry,
        id,
        apiKey: '',
        enabled: image ? true : entry.enabled,
        baseUrl: config.baseUrl,
        name: draft.name.trim(),
        models: image
          ? entry.models.map((model) => ({ ...model, imageGeneration: true }))
          : entry.models,
      }));
      setDirty(false);
      setFeedback({
        ok: true,
        text: image
          ? `已保存 ${enabled.length} 个已选生图模型。`
          : `已保存 ${enabled.length} 个已选模型，它们会出现在会话选择器中。`,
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
        <div className="dusk-models-intro">
          <div>
            <h1>{image ? '生图模型' : '基础配置'}</h1>
            <p className="dusk-models-summary">
              {image
                ? '连接图像服务，将支持生图的模型加入已选列表。'
                : '管理服务连接与模型目录，已选模型才会出现在会话选择器中。'}
            </p>
          </div>
          <div className="dusk-models-default-summary">
            <Sparkles size={15} aria-hidden="true" />
            <div>
              <span>{image ? '当前生图默认' : '新会话默认'}</span>
              <strong>
                {defaultLabel && defaultService
                  ? `${defaultLabel} · ${defaultService.name}`
                  : '未设置'}
              </strong>
            </div>
          </div>
        </div>
        <ConfigTabs mode={mode} onTabChange={onTabChange} disabled={pending} />
        <div className="dusk-models-grid">
          <section
            className="dusk-models-services-column"
            aria-label={image ? '图像服务' : '对话服务'}
          >
            <div className="dusk-models-row">
              <h2>{image ? '图像服务' : '对话服务'}</h2>
              <span className="dusk-models-service-total">{providers.length}</span>
            </div>
            <ul className="dusk-models-services">
              {providers.map((entry) => {
                const count = entry.models.filter((model) => model.enabled !== false).length;
                return (
                  <li key={entry.id}>
                    <button
                      type="button"
                      aria-pressed={draft.id === entry.id}
                      disabled={pending}
                      onClick={() => pick(entry)}
                    >
                      <span className="dusk-models-service-title">
                        <Server size={14} aria-hidden="true" />
                        <strong>{entry.name}</strong>
                      </span>
                      {defaultModel?.providerId === entry.id && <em>默认</em>}
                      <small>
                        <span
                          className={entry.enabled ? 'dusk-service-dot is-on' : 'dusk-service-dot'}
                        />
                        {entry.enabled ? `${count} 个已选模型` : '服务未启用'}
                        <i>·</i>
                        <span className="dusk-models-service-host">
                          {modelEndpointLabel(entry.baseUrl)}
                        </span>
                      </small>
                    </button>
                  </li>
                );
              })}
            </ul>
            {!providers.length && <p className="dusk-models-empty-service">还没有配置服务。</p>}
            <button
              type="button"
              className="dusk-models-add-service"
              disabled={pending}
              onClick={() => pick()}
            >
              <Plus size={15} aria-hidden="true" />
              添加服务
            </button>
            <button type="button" className="dusk-models-back" onClick={onBack}>
              返回会话 <ArrowRight size={14} aria-hidden="true" />
            </button>
          </section>
          <form
            className="dusk-models-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (canSave) save();
            }}
          >
            <section className="dusk-models-card" aria-label="服务连接">
              <div className="dusk-models-card-head">
                <div>
                  <h2>{saved ? saved.name : image ? '新图像服务' : '新对话服务'}</h2>
                  <p>{saved ? modelEndpointLabel(draft.baseUrl) : '填写服务信息后获取上游模型'}</p>
                </div>
                <div className="dusk-models-enable">
                  <span
                    className={draft.enabled ? 'dusk-models-status is-on' : 'dusk-models-status'}
                  >
                    {draft.enabled ? '服务启用中' : '服务未启用'}
                  </span>
                  <Switch
                    aria-label="启用当前服务"
                    checked={draft.enabled}
                    disabled={pending || isOauth}
                    onCheckedChange={(checked) => change({ enabled: checked })}
                  />
                </div>
              </div>
              {imageUsesRemoteHttp && (
                <p role="status" className="dusk-start-error">
                  当前使用 HTTP，API 密钥和请求将以明文传输。请只连接你信任的服务。
                </p>
              )}
              {isOauth && (
                <p className="dusk-models-notice">
                  订阅服务的模型目录由账号统一管理，此处仅供查看。
                </p>
              )}
              <div className="dusk-models-fields">
                <label className="dusk-field-name">
                  服务名称
                  <input
                    required
                    maxLength={30}
                    disabled={pending || isOauth}
                    value={draft.name}
                    placeholder="例如：工作模型服务"
                    onChange={(event) => change({ name: event.target.value })}
                  />
                </label>
                <label className="dusk-field-url">
                  服务地址
                  <input
                    required
                    type="url"
                    disabled={pending || isOauth}
                    value={draft.baseUrl}
                    placeholder="https://api.example.com/v1"
                    onChange={(event) => change({ baseUrl: event.target.value, apiKey: '' })}
                  />
                </label>
                <label className="dusk-field-api">
                  接入方式
                  <select
                    disabled={pending || isOauth || !protocolSupported}
                    value={protocolSupported ? draft.api : 'fixed'}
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
                    {!protocolSupported && (
                      <option value="fixed">{PROTOCOL_LABELS[draft.api] ?? draft.api}</option>
                    )}
                    <option value="openai-completions">OpenAI 兼容</option>
                    {image ? (
                      <option value="google-generative-ai">Gemini</option>
                    ) : (
                      <option value="ollama">本地服务</option>
                    )}
                    {image && draft.api === 'openai-responses' && (
                      <option value="openai-responses">OpenAI Responses</option>
                    )}
                  </select>
                </label>
                {draft.api !== 'ollama' ? (
                  <label className="dusk-field-key">
                    API 密钥
                    <input
                      type="password"
                      autoComplete="off"
                      disabled={pending || isOauth}
                      value={draft.apiKey}
                      placeholder={
                        sameEndpoint && saved?.apiKey ? '已保存 · 不填则保留' : '输入 API 密钥'
                      }
                      onChange={(event) => change({ apiKey: event.target.value })}
                    />
                  </label>
                ) : (
                  <p className="dusk-models-local-hint">本地 Ollama 服务无需填写 API 密钥。</p>
                )}
              </div>
              {!protocolSupported && !isOauth && (
                <p className="dusk-models-protocol-note">
                  保留原有接入方式，仍可获取上游模型并调整已选列表。
                </p>
              )}
            </section>

            <section className="dusk-models-card dusk-models-manager" aria-label="模型配置">
              <div className="dusk-models-card-head">
                <div>
                  <h2>模型选择</h2>
                  <p>左侧挑选模型，右侧确认当前服务在会话中开放的模型。</p>
                </div>
                <button
                  type="button"
                  className="dusk-models-fetch"
                  disabled={!canEdit || pending}
                  onClick={discover}
                >
                  <Download size={15} aria-hidden="true" />
                  从上游获取模型
                </button>
              </div>
              <DuskModelCatalogEditor
                image={image}
                models={draft.models}
                optionalQuery={optionalQuery}
                selectedQuery={selectedQuery}
                manual={manual}
                canEdit={canEdit}
                pending={pending}
                optionalListRef={optionalListRef}
                isDefault={isModelDefault}
                canSetDefault={canSetModelDefault}
                onQueryChange={(patch) => {
                  if (patch.optionalQuery !== undefined) setOptionalQuery(patch.optionalQuery);
                  if (patch.selectedQuery !== undefined) setSelectedQuery(patch.selectedQuery);
                  if (patch.manual !== undefined) setManual(patch.manual);
                }}
                onModelsChange={(models) => change({ models })}
                onSetDefault={setModelDefault}
              />
            </section>

            <div className="dusk-models-savebar">
              <div className="dusk-models-save-state">
                <div>
                  {dirty ? (
                    <span className="dusk-models-dirty">
                      <i />
                      有未保存的更改
                    </span>
                  ) : saved ? (
                    <span className="dusk-models-saved">
                      配置已保存 · {enabled.length} 个已选模型
                    </span>
                  ) : (
                    <span className="dusk-models-saved">新服务 · 保存后生效</span>
                  )}
                </div>
                {feedback && (
                  <p role="status" className={feedback.ok ? 'dusk-models-ok' : 'dusk-start-error'}>
                    {feedback.text}
                  </p>
                )}
              </div>
              <div className="dusk-models-actions">
                <button type="submit" className="dusk-welcome-primary" disabled={!canSave}>
                  保存模型配置
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
