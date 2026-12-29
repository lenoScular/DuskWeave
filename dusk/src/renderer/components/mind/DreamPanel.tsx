import { type MindLibrary, mindNo } from '@shared/mind';
import {
  BookOpen,
  Check,
  Clock3,
  FolderOpen,
  History,
  MoonStar,
  NotebookText,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useState } from 'react';
import { versionDiff } from './mindReview';
import { type MindController, useMind } from './useMind';
import './mind.css';

const tabs = [
  ['dream', '做梦', MoonStar],
  ['review', '审阅草稿', NotebookText],
  ['versions', '版本库', History],
] as const;
type Page = (typeof tabs)[number][0];
export function DreamPanel({ id }: { id: string }) {
  const control = useMind(id);
  const { data, error, waiting, run } = control;
  const [page, setPage] = useState<Page>('dream');
  const lib = data?.library;
  if (!lib)
    return (
      <p className="dm dm-note">
        {error || (data ? '临时会话不共享记忆，请先选择项目中的会话。' : '读取项目记忆…')}
      </p>
    );
  return (
    <div className="dm dm-library">
      <div className="dm-row">
        <div className="dm-tabs">
          {tabs.map(([key, label, Icon]) => (
            <button
              type="button"
              key={key}
              aria-pressed={page === key}
              onClick={() => setPage(key)}
            >
              <Icon />
              {label}
              {key === 'review' && lib.drafts.length > 0 && ` · ${lib.drafts.length}`}
            </button>
          ))}
        </div>
        <span className="dm-note dm-row ml-auto">
          <FolderOpen />
          {data.projectName} · {data.model ?? '尚未选择模型'}
        </span>
      </div>
      {(error || lib.error) && (
        <p role="alert" className="dm-note">
          {error || lib.error}
        </p>
      )}
      {(waiting || data.pending) && (
        <div role="status" className="dm-note dm-row">
          正在处理，不会改写原始会话。
          <button type="button" onClick={() => void run({ op: 'cancel' })}>
            取消任务
          </button>
        </div>
      )}
      {page === 'dream' ? (
        <Plan library={lib} control={control} review={() => setPage('review')} />
      ) : page === 'review' ? (
        <Review
          id={id}
          key={`${id}/${lib.versions[0]?.version ?? 0}`}
          library={lib}
          control={control}
          showVersions={() => setPage('versions')}
        />
      ) : (
        <Versions library={lib} control={control} />
      )}
    </div>
  );
}
type View = { library: MindLibrary; control: MindController };
function Plan({ library, control: { data, run, waiting }, review }: View & { review: () => void }) {
  const [skip, setSkip] = useState<string[]>([]);
  const [time, setTime] = useState(library.schedule?.time ?? '02:00');
  const [idle, setIdle] = useState(library.schedule?.idle ?? 30);
  const candidates = library.inbox.filter((n) => !library.drafts.some((d) => d.id === n.id));
  const keys = candidates.filter((n) => !skip.includes(n.id)).map((n) => n.id);
  const scheduled = !!library.schedule?.enabled;
  const busy = waiting || data?.pending;
  return (
    <div className="dm-cols mt-4 gap-5">
      <div>
        <header className="dm-dream">
          <div className="dm-row">
            <MoonStar />
            项目笔记 · 仅生成草稿
          </div>
          <h2>{candidates.length} 条笔记待整理</h2>
          <p>对照笔记、已发布规则与本地提交标题，标出重复和冲突。</p>
          <div className="dm-row mt-4">
            <button
              className="dm-main"
              type="button"
              disabled={!keys.length || busy || keys.length > 20 || !data?.model}
              onClick={async () => {
                if (await run({ op: 'dream', keys })) review();
              }}
            >
              <Sparkles />
              立即做梦
            </button>
            {!!library.drafts.length && (
              <button type="button" onClick={review}>
                审阅 {library.drafts.length} 条草稿 →
              </button>
            )}
          </div>
        </header>
        <section className="dm-box mt-4">
          <h3>
            <NotebookText />
            本次整理范围 · {keys.length} 条
          </h3>
          {!candidates.length && (
            <p className="dm-note">在会话右侧「工作状态」保存笔记，再点「将笔记加入整理范围」。</p>
          )}
          {candidates.map((n) => (
            <article className="dm-rule" key={n.id}>
              <label className="dm-row">
                <input
                  type="checkbox"
                  checked={keys.includes(n.id)}
                  onChange={(e) =>
                    setSkip(e.target.checked ? skip.filter((i) => i !== n.id) : [...skip, n.id])
                  }
                />
                {n.title}　{n.refs.map(mindNo).join(' ')}
              </label>
              <p className="dm-content">{n.text}</p>
              <button
                type="button"
                disabled={busy}
                onClick={() => void run({ op: 'forget', key: n.id })}
              >
                移出整理范围
              </button>
            </article>
          ))}
        </section>
      </div>
      <div>
        <section className="dm-box">
          <h3>
            <Clock3 />
            空闲时自动整理<span className="dm-pill ml-auto">{scheduled ? '已授权' : '已关闭'}</span>
          </h3>
          <p className="dm-note">
            应用运行时每天检查一次，项目忙碌时顺延。按授权时的会话模型整理所有待整理笔记，每批最多
            20 条。
          </p>
          {scheduled && (
            <p className="dm-note">
              已设：{library.schedule?.time} · 空闲 {library.schedule?.idle} 分钟 ·{' '}
              {library.schedule?.modelId}
            </p>
          )}
          <label className="dm-row mb-3">
            本地时间
            <input
              type="time"
              className="dm-field ml-auto"
              value={time}
              onChange={(e) => setTime(e.target.value)}
            />
          </label>
          <label className="dm-row mb-3">
            至少空闲
            <select
              className="dm-field ml-auto"
              value={idle}
              onChange={(e) => setIdle(Number(e.target.value))}
            >
              {[15, 30, 60, 120].map((v) => (
                <option value={v} key={v}>
                  {v} 分钟
                </option>
              ))}
            </select>
          </label>
          <div className="dm-rule">
            <h3>
              <ShieldCheck />
              数据和用量
            </h3>
            <p className="dm-note">
              会向会话模型发送脱敏笔记、已发布规则与最近 12 条提交标题，每次最多 12,000
              字节。会消耗模型额度，不会自动发布。
            </p>
          </div>
          <div className="dm-row">
            <button
              type="button"
              className="dm-main"
              disabled={busy || !time || !data?.model}
              onClick={() => void run({ op: 'schedule', enabled: true, time, idle })}
            >
              {scheduled ? '更新授权' : '同意并开启'}
            </button>
            {scheduled && (
              <button
                type="button"
                onClick={() =>
                  void run({ op: 'schedule', enabled: false, time: '02:00', idle: 30 })
                }
              >
                关闭定时整理
              </button>
            )}
          </div>
        </section>
        <section className="dm-box mt-4">
          <h3>
            <BookOpen />
            当前项目记忆
          </h3>
          <p className="dm-note">
            {library.versions[0]
              ? `v${library.versions[0].version} · ${library.versions[0].rules.length} 条已确认规则`
              : '尚未发布'}{' '}
            · 新会话自动加载，进行中的会话手动同步。
          </p>
        </section>
      </div>
    </div>
  );
}

const categories = { new: '新增', revision: '修订', duplicate: '重复', conflict: '冲突' };
function category(d: MindLibrary['drafts'][number]) {
  return d.kind ?? (d.replaces ? 'conflict' : 'new');
}
function Evidence({ id, rule }: { id: string; rule: MindLibrary['inbox'][number] }) {
  const [source, setSource] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <>
      <small>
        {rule.title} · {rule.refs.length ? '核对原话' : '工作笔记'}
      </small>
      {rule.refs.map((no) => (
        <button
          key={no}
          disabled={busy}
          className="dm-pill"
          type="button"
          onClick={async () => {
            setBusy(true);
            try {
              const result = await window.electronAPI.agent.mind({
                id,
                op: 'history',
                source: rule.source,
              });
              setSource(
                result.ok
                  ? (result.value.rows.find((r) => r.no === no)?.text ?? '原文不可用')
                  : '来源不可用'
              );
            } catch {
              setSource('来源不可用');
            } finally {
              setBusy(false);
            }
          }}
        >
          {mindNo(no)}
        </button>
      ))}
      {source && <blockquote className="dm-content">{source}</blockquote>}
    </>
  );
}
function Review({
  id,
  library,
  control: { run, waiting },
  showVersions,
}: View & { id: string; showVersions: () => void }) {
  const [selected, setSelected] = useState('');
  const [decisions, setDecisions] = useState<Record<string, 'accept' | 'skip' | 'later'>>({});
  const current = library.versions[0];
  const drafts = library.drafts;
  const [filter, setFilter] = useState('');
  const visible = drafts.filter((d) => !filter || category(d) === filter);
  const draft = visible.find((d) => d.id === selected) ?? visible[0];
  const accept = drafts.filter((d) => decisions[d.id] === 'accept').map((d) => d.id);
  const skip = drafts.filter((d) => decisions[d.id] === 'skip').map((d) => d.id);
  if (!drafts.length)
    return <p className="dm-note py-8">没有待审阅的草稿。先到「做梦」中选择笔记。</p>;
  const old =
    current?.rules.find((r) => r.id === draft?.replaces) ??
    drafts.find((r) => r.id === draft?.replaces);
  const resolve = drafts
    .filter((d) => category(d) === 'conflict' && accept.includes(d.id))
    .map((d) => d.id);
  return (
    <section className="dm-box mt-4">
      <div className="dm-split">
        <div>
          <h3>本次整理</h3>
          <div className="dm-row my-2 flex-wrap">
            {Object.entries({ '': '全部', ...categories }).map(([key, label]) => (
              <button
                key={key}
                className="dm-pill"
                type="button"
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
              >
                {label} {drafts.filter((d) => !key || category(d) === key).length}
              </button>
            ))}
          </div>
          {visible.map((d) => (
            <button
              className="dm-item"
              key={d.id}
              type="button"
              aria-pressed={draft.id === d.id}
              onClick={() => {
                setSelected(d.id);
              }}
            >
              <strong>{d.text}</strong>
              <small>
                {categories[category(d)]} ·{' '}
                {decisions[d.id] === 'accept'
                  ? '已采纳'
                  : decisions[d.id] === 'skip'
                    ? '跳过'
                    : '待确认'}
              </small>
            </button>
          ))}
          <p className="dm-note">未处理的条目留在草稿中，不替换现有规则。</p>
        </div>
        {draft ? (
          <section key={draft.id}>
            <h3>
              {categories[category(draft)]} · 对照 v{current?.version ?? 0}
            </h3>
            <p className="dm-content">{old?.text ?? '无对应规则'}</p>
            {old && <Evidence id={id} rule={old} />}
            <div className="dm-box my-4">
              <h3>
                <Sparkles />
                建议内容
              </h3>
              <p>{draft.text}</p>
            </div>
            <h3>依据 · {draft.title}</h3>
            <p className="dm-note">{library.inbox.find((n) => n.id === draft.id)?.text}</p>
            <p>{draft.reason}</p>
            <Evidence id={id} rule={draft} />
            {draft.kind === 'duplicate' && (
              <p className="dm-note">已存在相同内容，不重复发布。可跳过，或留待稍后核对。</p>
            )}
            <div className="dm-row mt-4">
              {(
                [
                  ['later', '稍后处理'],
                  ['skip', category(draft) === 'conflict' ? '保留原规则' : '跳过'],
                  [
                    'accept',
                    category(draft) === 'conflict' ? '解决冲突并替换' : old ? '采纳并替换' : '采纳',
                  ],
                ] as const
              ).map(([key, title]) => (
                <button
                  type="button"
                  key={key}
                  aria-pressed={(decisions[draft.id] ?? 'later') === key}
                  disabled={
                    waiting ||
                    (key === 'accept' && (draft.kind === 'duplicate' || (!!draft.replaces && !old)))
                  }
                  className="dm-btn"
                  onClick={() => setDecisions({ ...decisions, [draft.id]: key })}
                >
                  {title}
                </button>
              ))}
            </div>
          </section>
        ) : (
          <p>此分类没有待审条目。</p>
        )}
      </div>
      <div className="dm-row dm-rule">
        采纳 {accept.length} 条 · 跳过 {skip.length} 条 · 其余留在草稿
        <button
          className="dm-main ml-auto"
          type="button"
          disabled={waiting || !(skip.length + accept.length)}
          onClick={async () => {
            if (await run({ op: 'review', base: current?.version ?? 0, accept, skip, resolve }))
              showVersions();
          }}
        >
          <Check />
          {accept.length ? `发布 v${(current?.version ?? 0) + 1}` : '确认跳过'}
        </button>
      </div>
    </section>
  );
}
function Versions({ library, control: { run, data, waiting } }: View) {
  const [selected, setSelected] = useState(0);
  const [ask, setAsk] = useState(false);
  const current = library.versions[0];
  const version = library.versions.find((v) => v.version === selected) ?? current;
  if (!current) return <p className="dm-note">暂无已发布的项目记忆。</p>;
  const prev = library.versions[library.versions.indexOf(version) + 1];
  const changes = versionDiff(prev?.rules ?? [], version.rules);
  return (
    <div className="dm-split mt-4">
      <section className="dm-box">
        <h3>发布记录</h3>
        {library.versions.map((v) => (
          <button
            className="dm-item"
            type="button"
            key={v.version}
            aria-pressed={v === version}
            onClick={() => {
              setSelected(v.version);
              setAsk(false);
            }}
          >
            <b>
              v{v.version} · {v.rules.length} 条规则
            </b>
            {v === current && ' · 当前'}
          </button>
        ))}
      </section>
      <section className="dm-box">
        <div className="dm-row">
          <h3>项目知识库 · v{version.version}</h3>
          {current !== version ? (
            <button type="button" className="dm-btn ml-auto" onClick={() => setAsk(true)}>
              <RotateCcw />
              恢复此版本
            </button>
          ) : (
            data?.state.knowledge?.version !== current.version && (
              <button
                type="button"
                className="dm-btn ml-auto"
                disabled={waiting}
                onClick={() => void run({ op: 'sync' })}
              >
                载入当前会话
              </button>
            )
          )}
        </div>
        {ask && (
          <div className="dm-row dm-rule">
            创建新副本，不改写旧版本。
            <button type="button" onClick={() => setAsk(false)}>
              取消
            </button>
            <button
              className="dm-main"
              disabled={waiting}
              type="button"
              onClick={async () => {
                if (await run({ op: 'restore', version: version.version })) {
                  setSelected(0);
                  setAsk(false);
                }
              }}
            >
              恢复为 v{current.version + 1}
            </button>
          </div>
        )}
        <div className="dm-rule">
          <h3>
            相对 v{prev?.version ?? 0} · {changes.length} 处变更
          </h3>
          <small>
            {version.at && new Date(version.at).toLocaleString()}{' '}
            {version.restored && `从 v${version.restored} 恢复`}
          </small>
          {changes.map((change) => (
            <article className="mt-2" key={`${change.type}-${change.before}-${change.after}`}>
              <b>{change.type}</b>
              {change.before && (
                <p className="dm-content">
                  <del>{change.before}</del>
                </p>
              )}
              {change.after && (
                <p className="dm-content">
                  <ins>{change.after}</ins>
                </p>
              )}
            </article>
          ))}
        </div>
        <h3 className="mt-4">本版规则</h3>
        {version.rules.map((rule) => (
          <article key={rule.id} className="dm-rule">
            <p>{rule.text}</p>
            <small>
              {rule.title} · {rule.refs.map(mindNo).join(' ') || '工作笔记'}
            </small>
          </article>
        ))}
      </section>
    </div>
  );
}
