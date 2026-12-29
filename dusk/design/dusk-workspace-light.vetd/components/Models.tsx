import { useState } from 'react';
import { Link } from 'react-router';
import { useWorkspace } from '../frames/_layout';
import { primary, secondary } from './SettingsParts';
import type { ModelConfig } from './demo';
import { upstreamCatalog, type ChatModel } from './chat-models';

export function ModelTabs({ active }: { active: 'chat' | 'image' | 'computer' | 'memory' }) {
  return (
    <nav className="mb-5 flex w-fit gap-1 rounded-control bg-raised/80 p-1 text-[13px]" aria-label="基础配置分类">
      {(
        [
          ['chat', '/models', '对话模型'],
          ['image', '/image-models', '生图模型'],
          ['computer', '/computer-settings', '电脑操控'],
        ] as const
      ).map(([key, to, name]) => (
        <Link
          key={key}
          to={to}
          aria-current={key === active ? 'page' : undefined}
          className={`rounded-[10px] px-4 py-1.5 ${key === active ? 'bg-panel font-semibold shadow-sm' : 'text-muted hover:text-surface-foreground'}`}
        >
          {name}
        </Link>
      ))}
      {active === 'memory' && (
        <span aria-current="page" className="rounded-[10px] bg-panel px-4 py-1.5 font-semibold shadow-sm">
          记忆整理
        </span>
      )}
    </nav>
  );
}

// 与设计稿内的会话选择器共用样例。上游列表和连接信息均为纸面示意。
const option = (identifier: string): ChatModel => ({ identifier, name: identifier, levels: [] });
const blank: ModelConfig = {
  id: '',
  name: '',
  protocol: 'compatible',
  endpoint: '',
  identifier: '',
  verified: false,
  enabled: [],
};
const input =
  'h-8 min-w-0 w-full rounded-[10px] border border-line/80 bg-surface px-2.5 text-[13px] text-surface-foreground placeholder:text-quiet';
const card = 'rounded-[14px] border border-line/60 bg-panel/95 p-4';
const chip = 'inline-flex items-center gap-1 rounded-md bg-stamp/70 px-2 py-1 text-[11px] font-medium text-primary';
const sample = (image: boolean, local: boolean) =>
  image
    ? ['gpt-image-1', 'gpt-image-1-mini', 'image-preview', 'image-studio', 'image-edit'].map(option)
    : local
      ? upstreamCatalog.slice(-1)
      : [
          ...upstreamCatalog.slice(0, -1),
          ...['deepseek-chat', 'qwen3-max', 'gpt-5.2-pro', 'gpt-5.2-codex', 'gpt-4.1'].map(option),
        ];

export function Models({ image = false }: { image?: boolean }) {
  const { models, images, defaultModel, setDefaultModel, saveModel } = useWorkspace();
  const services: ModelConfig[] = image
    ? images.models.map((row) => ({
        ...blank,
        ...row,
        verified: row.checked,
        catalog: row.catalog?.map(option),
        enabled: (row.choices ?? [row.identifier]).map(option),
      }))
    : models;
  const preferred = services.find((row) => row.id === (image ? images.defaults.text : defaultModel) && row.active !== false);
  const [draft, setDraft] = useState(preferred ?? services[0] ?? blank);
  const saved = services.find((row) => row.id === draft.id);
  const [queries, setQueries] = useState(['', '']);
  const [manual, setManual] = useState('');
  const [dirty, setDirty] = useState(false);
  const [notice, setNotice] = useState('');
  const selected = draft.enabled;
  const catalog = draft.catalog ?? (draft.verified ? sample(image, draft.protocol === 'local') : []);
  const optional = catalog.filter((m) => !selected.some((s) => s.identifier === m.identifier));
  const title = image ? '生图模型' : '对话模型';
  function select(row: ModelConfig) {
    setDraft(row);
    setDirty(false);
    setManual('');
    setQueries(['', '']);
    setNotice('');
  }
  function patch(change: Partial<ModelConfig>) {
    setDraft({ ...draft, ...change });
    setDirty(true);
    setNotice('');
  }
  function choose(enabled: ChatModel[]) {
    const unique = new Map([...catalog, ...selected, ...enabled].map((m) => [m.identifier, m]));
    patch({
      catalog: [...unique.values()],
      enabled,
      identifier: enabled.some((m) => m.identifier === draft.identifier) ? draft.identifier : (enabled[0]?.identifier ?? ''),
    });
  }
  function store(row: ModelConfig) {
    if (!image) return saveModel(row);
    images.save({
      protocol:row.protocol,
      id: row.id,
      name: row.name,
      endpoint: row.endpoint,
      modes: ['text', 'edit'],
      checked: true,
      active: row.active,
      identifier: row.identifier,
      choices: row.enabled.map((m) => m.identifier),
      catalog: row.catalog?.map((m) => m.identifier),
    });
  }
  function setDefault(identifier: string) {
    if (!saved) return;
    store({ ...saved, identifier });
    setDraft({ ...draft, identifier });
    if (image) {
      images.setDefault('text', saved.id);
      images.setDefault('edit', saved.id);
    } else setDefaultModel(saved.id);
    setNotice(`已将 ${identifier} 设为默认模型。`);
  }
  function pane(picked: boolean) {
    const list = picked ? selected : optional;
    const query = queries[picked ? 1 : 0];
    const rows = list.filter((m) => `${m.name} ${m.identifier}`.toLowerCase().includes(query.trim().toLowerCase()));
    const label = picked ? '已选模型' : '可选模型';
    const id = manual.trim();
    return (
      <section
        aria-label={label}
        className={`grid h-[304px] min-w-0 grid-rows-[56px_50px_minmax(0,1fr)_48px] overflow-hidden rounded-[13px] border bg-surface/80 text-xs ${picked ? 'border-primary/55' : 'border-line/75'}`}
      >
        <div className="flex items-center justify-between border-b border-line/45 bg-panel/70 px-3">
          <div>
            <h3 className="text-[13px] font-semibold">{label}</h3>
            <p className="mt-1 text-[11px] text-muted">
              {picked ? (image ? '保存后可用于生图' : '保存后出现在会话模型选择器') : '候选目录，保存后也不会进入会话'}
            </p>
          </div>
          <b className="grid size-6 place-items-center rounded-full bg-raised text-primary">{list.length}</b>
        </div>
        <div className="flex items-center gap-2 border-b border-line/40 px-2.5">
          <label className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-[10px] border border-line/80 bg-panel px-2 text-quiet">
            <span className="icon-[lucide--search] size-3.5 shrink-0" />
            <input
              type="search"
              aria-label={`搜索${label}`}
              className="min-w-0 flex-1 bg-transparent text-surface-foreground placeholder:text-quiet"
              value={query}
              placeholder={picked ? '筛选已选模型' : '搜索名称或标识'}
              onChange={(e) => setQueries(picked ? [queries[0], e.target.value] : [e.target.value, queries[1]])}
            />
          </label>
          {picked ? (
            <span className="text-muted">{rows.length} 项</span>
          ) : (
            <button
              className="h-8 rounded-[10px] border border-line bg-panel px-2 text-[11px] text-muted hover:text-primary disabled:opacity-50"
              disabled={!rows.length}
              onClick={() => choose([...selected, ...rows])}
            >
              {query ? '添加筛选结果' : '添加全部'}
            </button>
          )}
        </div>
        <ul className="divide-y divide-line/35 overflow-y-auto px-2.5">
          {rows.map((m) => {
            const current = preferred?.id === draft.id && preferred.identifier === m.identifier;
            const ready =
              saved?.active !== false && draft.active !== false && saved?.enabled.some((s) => s.identifier === m.identifier);
            return (
              <li key={m.identifier} className="flex min-h-10 items-center gap-2 py-1.5">
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
                  <strong className="truncate text-[13px] font-medium" title={m.identifier}>
                    {m.name}
                  </strong>
                  {m.identifier !== m.name && <code className="truncate text-[10px] text-muted">{m.identifier}</code>}
                  {m.identifier.startsWith('gpt-5') && (
                    <span className="rounded bg-raised px-1 text-[10px] text-muted">400K 上下文</span>
                  )}
                </div>
                {picked ? (
                  <>
                    {current ? (
                      <span className={chip}>
                        <span className="icon-[lucide--sparkles] size-3" />
                        默认模型
                      </span>
                    ) : (
                      <button
                        disabled={!ready}
                        className="text-[11px] text-primary disabled:text-quiet"
                        onClick={() => setDefault(m.identifier)}
                      >
                        {ready ? '设为默认' : '保存后设置'}
                      </button>
                    )}
                    <button
                      className="text-[11px] text-muted hover:text-rose"
                      onClick={() => choose(selected.filter((item) => item !== m))}
                    >
                      移出
                    </button>
                  </>
                ) : (
                  <button onClick={() => choose([...selected, m])} className={chip}>
                    <span className="icon-[lucide--plus] size-3" />
                    添加
                  </button>
                )}
              </li>
            );
          })}
          {!rows.length && (
            <li className="pt-11 text-center text-quiet">
              {query
                ? `没有匹配的${label}`
                : picked
                  ? '从左侧添加模型'
                  : catalog.length
                    ? '可选模型已全部加入'
                    : '从上游获取模型，或手动添加'}
            </li>
          )}
        </ul>
        <div className="flex items-center gap-2 border-t border-line/40 bg-panel/80 px-2.5 text-[11px] text-muted">
          {picked ? (
            <>
              <span className="icon-[lucide--info] size-3.5 shrink-0" />
              点「设为默认」立即生效；增删模型需保存。
            </>
          ) : (
            <>
              <input
                aria-label="手动模型标识"
                className={input}
                placeholder="手动输入模型标识"
                value={manual}
                onChange={(e) => setManual(e.target.value)}
              />
              <button
                className="h-8 shrink-0 rounded-[10px] border border-line px-2 disabled:opacity-45"
                disabled={!id || selected.some((m) => m.identifier === id)}
                onClick={() => {
                  choose([...selected, optional.find((m) => m.identifier === id) ?? option(id)]);
                  setManual('');
                }}
              >
                添加
              </button>
            </>
          )}
        </div>
      </section>
    );
  }
  return (
    <main className="flex h-full flex-col">
      <header className="flex h-16 shrink-0 items-center border-b border-line/65 px-8 text-muted">基础配置 / {title}</header>
      <div className="min-h-0 overflow-y-auto px-7 py-6">
        <div className="mb-5 flex items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-[30px] font-semibold leading-tight">{image ? title : '基础配置'}</h1>
            <p className="mt-1 text-[13px] text-muted">
              {image
                ? '连接图像服务，将支持生图的模型加入已选列表。'
                : '管理服务连接与模型目录，已选模型才会出现在会话选择器中。'}
            </p>
          </div>
          <div className="flex items-center gap-3 rounded-control border border-line/60 bg-panel/75 px-4 py-2.5">
            <span className="icon-[lucide--sparkles] size-4 text-primary" />
            <div>
              <p className="text-[11px] text-muted">{image ? '当前生图默认' : '新会话默认'}</p>
              <strong className="text-[13px]">
                {preferred?.identifier ? `${preferred.identifier} · ${preferred.name}` : '暂未设置'}
              </strong>
            </div>
          </div>
        </div>
        <ModelTabs active={image ? 'image' : 'chat'} />
        <div className="grid grid-cols-[222px_minmax(0,1fr)] items-start gap-5 max-[1120px]:grid-cols-1">
          <aside className="rounded-[14px] border border-line/60 bg-panel/70 p-3.5 text-[13px]">
            <h2 className="mb-2.5 flex items-center justify-between font-semibold">
              {image ? '图像服务' : '对话服务'}
              <span className="rounded-full bg-raised px-2 py-0.5 text-xs text-muted">{services.length}</span>
            </h2>
            {services.map((row) => (
              <button
                key={row.id}
                onClick={() => select(row)}
                aria-pressed={row.id === draft.id}
                className="mb-1 block w-full rounded-control border border-transparent p-2.5 text-left hover:bg-raised/60 aria-pressed:border-primary/70 aria-pressed:bg-panel"
              >
                <span className="flex items-center gap-2">
                  <span className="icon-[lucide--server] size-3.5 text-primary" />
                  <b className="flex-1 truncate">{row.name}</b>
                  {preferred?.id === row.id && <span className={chip}>默认</span>}
                </span>
                <span className="mt-1.5 block truncate text-[11px] text-muted">
                  <i
                    className={`mr-1.5 inline-block size-1.5 rounded-full ${row.active === false ? 'bg-quiet' : 'bg-emerald-600'}`}
                  />
                  {row.active === false ? '已停用' : `${row.enabled.length} 个已选模型`} · {row.endpoint.split('/')[2]}
                </span>
              </button>
            ))}
            <button className={`${secondary} mt-2 w-full border-dashed`} onClick={() => select(blank)}>
              <span className="icon-[lucide--plus] size-4" />
              添加服务
            </button>
            <Link to="/" className="mt-4 mb-1 inline-flex items-center gap-2 text-muted">
              返回会话
              <span className="icon-[lucide--arrow-right] size-3.5" />
            </Link>
          </aside>
          <div className="min-w-0 space-y-3.5">
            <section className={card}>
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <h2 className="font-semibold">{saved?.name ?? (image ? '新图像服务' : '新对话服务')}</h2>
                  <p className="mt-1 text-xs text-muted">{draft.endpoint.split('/')[2] ?? '待连接'}</p>
                </div>
                <button
                  role="switch"
                  aria-checked={draft.active !== false}
                  onClick={() => patch({ active: draft.active === false })}
                  className="flex items-center gap-2"
                >
                  <span className={chip}>{draft.active === false ? '服务已停用' : '服务启用中'}</span>
                  <span
                    className={`flex h-4 w-7 rounded-full p-0.5 ${draft.active === false ? 'bg-line' : 'justify-end bg-muted'}`}
                  >
                    <i className="size-3 rounded-full bg-white" />
                  </span>
                </button>
              </div>
              <div className="grid grid-cols-[1fr_1.35fr_.65fr_1fr] gap-3 text-xs text-muted [&_label]:grid [&_label]:gap-2">
                <label>
                  服务名称
                  <input className={input} value={draft.name} onChange={(e) => patch({ name: e.target.value })} />
                </label>
                <label>
                  服务地址
                  <input
                    className={input}
                    value={draft.endpoint}
                    placeholder="https://api.example.com/v1"
                    onChange={(e) => patch({ endpoint: e.target.value })}
                  />
                </label>
                <label>
                  接入方式
                  <select
                    className={input}
                    value={draft.protocol}
                    onChange={(e) => patch({ protocol: e.target.value as ModelConfig['protocol'] })}
                  >
                    <option value="compatible">OpenAI 兼容</option>
                    {image?<><option value="openai">OpenAI 官方</option><option value="gemini">Gemini 原生</option></>:<option value="local">本地服务</option>}
                  </select>
                </label>
                <label>
                  API 密钥
                  <input className={input} readOnly placeholder={saved ? '已保存 · 不填则保留' : '演示稿不接收真实密钥'} />
                </label>
              </div>
            </section>
            <section className={card}>
              <div className="mb-3.5 flex items-center justify-between gap-3">
                <div>
                  <h2 className="font-semibold">模型选择</h2>
                  <p className="mt-1 text-xs text-muted">
                    左侧挑选模型，右侧确认当前服务{image ? '可用于生图' : '在会话中开放'}的模型。
                  </p>
                </div>
                <button
                  className={`${secondary} border-primary/55 bg-raised/60 text-primary`}
                  onClick={() => {
                    const rows = image&&draft.protocol==='gemini'?['gemini-2.5-flash-image','gemini-3-pro-image-preview'].map(option):sample(image, draft.protocol === 'local');
                    const fresh = rows.filter((m) => ![...catalog, ...selected].some((s) => s.identifier === m.identifier));
                    if (fresh.length) patch({ catalog: [...catalog, ...fresh] });
                    setNotice(`示例上游返回 ${rows.length} 个模型，新增 ${fresh.length} 个可选模型。`);
                  }}
                >
                  <span className="icon-[lucide--download] size-4" />
                  从上游获取模型
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3 max-[990px]:grid-cols-1">
                {pane(false)}
                {pane(true)}
              </div>
            </section>
            <div className="flex items-center justify-between gap-3 rounded-[14px] border border-line/70 bg-panel px-4 py-3.5 shadow-sm">
              <div role="status" className="text-xs text-muted">
                {dirty ? (
                  <strong className="text-pollen">有未保存的更改</strong>
                ) : saved ? (
                  `配置已保存 · ${selected.length} 个已选模型`
                ) : (
                  '新服务 · 保存后生效'
                )}
                {notice && <p className="mt-1 text-primary">{notice}</p>}
              </div>
              <button
                className={primary}
                disabled={!draft.name.trim() || !draft.endpoint.trim()}
                onClick={() => {
                  const row = { ...draft, id: draft.id || crypto.randomUUID(), verified: true, catalog };
                  store(row);
                  select(row);
                  setNotice('已保存到本次演示。');
                }}
              >
                保存模型配置
              </button>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
