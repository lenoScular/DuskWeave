import { type MindRow, type MindSnapshot, mindNo } from '@shared/mind';
import {
  ArrowLeft,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  FolderClock,
  Quote,
  Route,
  Search,
} from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { searchProject } from './mindReview';
import { fmt, isSummary, shownRows, who } from './traceLayout';

export function RecallPanel({
  data,
  initial,
  locate,
  onQuote,
}: {
  data: MindSnapshot;
  initial?: number;
  locate: (row: MindRow) => void;
  onQuote: (rows: MindRow[]) => void;
}) {
  const [query, setQuery] = useState(initial ? mindNo(initial) : '');
  const [offset, setOffset] = useState(0);
  const [selection, setSelection] = useState<string[]>([]);
  const hits = shownRows(data.rows, query);
  const visible = hits.slice(offset, offset + 20);
  const picked = hits.filter((r) => selection.includes(r.id));
  const already = visible.every((r) => selection.includes(r.id));
  const summaries = new Set(data.groups.filter(isSummary).map((g) => g.key));
  const size = picked.reduce((n, r) => n + Math.ceil(r.text.length / 4), 0);
  const tooLarge = picked.length > 50 || picked.reduce((n, r) => n + r.text.length, 0) > 48000;
  return (
    <div className="dm">
      <label className="dm-field dm-row">
        <Search />
        <input
          type="search"
          className="min-w-0 flex-1"
          placeholder="输入 #0018、#0018–#0020 或关键词"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOffset(0);
            setSelection([]);
          }}
        />
      </label>
      <div className="dm-row dm-note">
        本会话 · {hits.length} 条　仅查看不会占用上下文。
        <button
          type="button"
          className="ml-auto"
          disabled={!visible.length}
          onClick={() =>
            setSelection(
              already
                ? selection.filter((k) => !visible.some((r) => r.id === k))
                : [...new Set([...selection, ...visible.map((r) => r.id)])]
            )
          }
        >
          {already && visible.length ? '取消本页' : '全选本页'}
        </button>
        <button type="button" disabled={!offset} onClick={() => setOffset(offset - 20)}>
          上一页
        </button>
        <button
          type="button"
          disabled={offset + 20 >= hits.length}
          onClick={() => setOffset(offset + 20)}
        >
          下一页
        </button>
      </div>
      <div className="dm-box dm-scroll">
        {visible.map((row) => (
          <article key={row.id} className="dm-rule">
            <div className="dm-row">
              <label className="dm-row">
                <input
                  type="checkbox"
                  checked={selection.includes(row.id)}
                  onChange={(e) =>
                    setSelection(
                      e.target.checked
                        ? [...selection, row.id]
                        : selection.filter((i) => i !== row.id)
                    )
                  }
                />
                <b>{who(row)}</b>
                <span className="dm-pill">{mindNo(row.no)}</span>
                {new Date(row.time).toLocaleString()}
              </label>
              {summaries.has(row.group) && <span className="dm-pill">来自摘要段</span>}
              <small className="ml-auto">约 {fmt(row.tokens)} Token</small>
              <button type="button" onClick={() => locate(row)}>
                <Route />
                定位分段
              </button>
            </div>
            <p className="dm-content">{row.text}</p>
            {row.recalls?.map((call) => (
              <div key={call.id} className="dm-note mt-2 border-t pt-2">
                模型在 {mindNo(call.request)} 召回 {call.range} · {call.purpose || '未注明核对事项'}{' '}
                ·{' '}
                {call.tokens
                  ? `本次整组返回约 ${fmt(call.tokens)} Token（非计费值）`
                  : '无用量记录'}
              </div>
            ))}
          </article>
        ))}
        {!visible.length && (
          <p className="py-10 text-center">找不到对应原文，请检查会话、编号或范围。</p>
        )}
      </div>
      <div className="dm-row mt-4">
        <span>
          已选 {picked.length} 条 · 正文约 {fmt(size)} Token
        </span>
        {tooLarge && <small>最多引用 50 条、48,000 字。</small>}
        <button
          className="dm-main ml-auto"
          type="button"
          disabled={!picked.length || tooLarge}
          onClick={() => onQuote(picked)}
        >
          <Quote />
          引用到输入框
        </button>
      </div>
    </div>
  );
}

function ProjectSearch({ id, data }: { id: string; data: MindSnapshot }) {
  const [query, setQuery] = useState('');
  const [result, save] = useState<Awaited<ReturnType<typeof searchProject>>>();
  const [busy, setBusy] = useState(false);
  const [detail, show] = useState<{ key: string; text: string }>();
  const op = useRef<AbortController | null>(null);
  useEffect(() => () => op.current?.abort(), []);
  async function load(source: string) {
    const r = await window.electronAPI.agent.mind({ op: 'history', source, id });
    if (!r.ok) throw Error();
    return r.value.rows;
  }
  function clear() {
    op.current?.abort();
    setBusy(false);
    save(undefined);
    show(undefined);
  }
  async function search() {
    clear();
    const active = new AbortController();
    op.current = active;
    setBusy(true);
    const results = await searchProject(data.sessions, query, load, active.signal);
    if (!active.signal.aborted) {
      save(results);
      setBusy(false);
    }
  }
  return (
    <section className="dm-box mt-3">
      <form
        className="dm-row"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy && query.trim()) void search();
        }}
      >
        <input
          aria-label="搜索整个项目的历史"
          placeholder="跨会话查找原话或编号"
          type="search"
          maxLength={200}
          className="dm-field min-w-0 flex-1"
          value={query}
          onChange={(e) => {
            clear();
            setQuery(e.target.value);
          }}
        />
        {busy ? (
          <button type="button" onClick={clear}>
            停止搜索
          </button>
        ) : (
          <button type="submit" disabled={!query.trim()}>
            <Search />
            搜索项目
          </button>
        )}
      </form>
      {result && (
        <>
          <small>
            {result.limited ? '仅展示前 ' : ''}
            {result.matches.length} 条 · {result.unavailable} 个来源不可用 · 仅本地查看
          </small>
          <div className="dm-scroll">
            {result.matches.map((r) => {
              const key = `${r.source}/${r.rowId}`;
              return (
                <article key={key} className="dm-rule">
                  <button
                    type="button"
                    className="dm-item w-full text-left"
                    aria-expanded={detail?.key === key}
                    onClick={async () => {
                      op.current?.abort();
                      if (detail?.key === key) {
                        show(undefined);
                        return;
                      }
                      const active = new AbortController();
                      op.current = active;
                      const rows = await load(r.source).catch(() => []);
                      if (!active.signal.aborted)
                        show({
                          key,
                          text:
                            rows.find((row) => row.id === r.rowId && row.no === r.no)?.text ??
                            '原文已变化，请重新检索。',
                        });
                    }}
                  >
                    <b>
                      {r.title} · {mindNo(r.no)}
                    </b>
                    <small>{r.snippet}</small>
                  </button>
                  {detail?.key === key && <p className="dm-content">{detail.text}</p>}
                </article>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}

/** 项目规则只按来源会话联动；同号消息不在不同会话间跳转，不拿会话 Token 冒充规则体积。 */
export function ProjectTrace({
  id,
  data,
  source,
  select,
  back,
}: {
  id: string;
  data: MindSnapshot;
  source: string;
  select: (source: string) => void;
  back: () => void;
}) {
  const [history, setHistory] = useState<MindSnapshot>();
  const [issue, setIssue] = useState('');
  const [term, setTerm] = useState('');
  const [offset, setOffset] = useState(0);
  const [pending, setPending] = useState(false);
  const chosen = data.sessions.find((s) => s.id === source);
  const rules = data.state.knowledge?.rules ?? [];
  const links = rules.filter((r) => r.source === source);
  const scroll = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = scroll.current;
    const button = el?.querySelector<HTMLButtonElement>('[aria-pressed=true]');
    if (el && button)
      el.scrollLeft = Math.max(0, button.offsetLeft - (el.clientWidth - button.offsetWidth) / 2);
  }, []);
  const matches = shownRows(history?.rows ?? [], term);
  async function open(query: string) {
    setIssue('');
    setTerm(query);
    setOffset(0);
    if (history || pending) return;
    setPending(true);
    try {
      const result = await window.electronAPI.agent.mind({ id, op: 'history', source });
      if (result.ok) setHistory(result.value);
      else setIssue(result.error);
    } catch {
      setIssue('未能打开来源会话。');
    } finally {
      setPending(false);
    }
  }
  return (
    <>
      <div className="dm-row dm-note">
        <FolderClock />
        本会话带入 {rules.length} 条已发布规则，不会带入整场历史。
        <button type="button" className="ml-auto" onClick={back}>
          <ArrowLeft />
          返回分段
        </button>
      </div>
      {!!data.library && <ProjectSearch id={id} data={data} />}
      <div className="sg-rule-map" role="group" aria-label="项目记忆来源">
        <div className="sg-rule-axis">
          <b>带入规则</b>
          <b>项目记忆</b>
          <b>来源会话</b>
        </div>
        <div className="sg-rule-scroll" ref={scroll}>
          {data.sessions.map((s) => {
            const set = rules.filter((rule) => rule.source === s.id);
            const count = set.length;
            const current = source === s.id;
            return (
              <div
                key={s.id}
                className="sg-rule-column"
                data-loaded={!!count || undefined}
                data-active={current || undefined}
              >
                {count > 0 && (
                  <button
                    type="button"
                    data-rule-source={s.id}
                    aria-pressed={current}
                    onClick={() => select(s.id)}
                    title={set.map((rule) => rule.text).join('\n')}
                  >
                    <span>{set[0].text}</span>
                  </button>
                )}
                <button
                  type="button"
                  className="sg-published"
                  aria-pressed={current}
                  onClick={() => select(s.id)}
                >
                  {count ? `已带入 ${count} 条规则` : '未带入'}
                </button>
                <button
                  data-session-source={s.id}
                  type="button"
                  title={s.title}
                  aria-pressed={current}
                  onClick={() => select(s.id)}
                >
                  <span>{s.title}</span>
                </button>
              </div>
            );
          })}
        </div>
      </div>
      <section className="dm-box mt-4">
        <div className="dm-row">
          <h3>{chosen?.title ?? '来源会话不可用'}</h3>
          <button
            type="button"
            className="dm-btn ml-auto"
            disabled={!chosen || pending}
            onClick={() => void open('')}
          >
            <BookOpen />
            查看历史原文
          </button>
        </div>
        {links.map((rule) => (
          <article className="dm-rule" key={rule.id}>
            <p>{rule.text}</p>
            <div className="dm-row">
              <small>
                项目记忆 v{data.state.knowledge?.version} ·{' '}
                {rule.refs.length ? '引用依据' : '用户选入的工作笔记'}
              </small>
              {rule.refs.map((n) => (
                <button
                  type="button"
                  className="dm-pill"
                  key={n}
                  disabled={!chosen || pending}
                  onClick={() => void open(mindNo(n))}
                >
                  {mindNo(n)}
                </button>
              ))}
            </div>
          </article>
        ))}
        {!links.length && <p className="dm-note">此会话未通过项目规则带入。查看不会发送给模型。</p>}
        {issue && <p role="alert">{issue}</p>}
        {pending && <p role="status">读取中…</p>}
        {history && (
          <>
            <input
              type="search"
              className="dm-field mt-3 w-full"
              value={term}
              onChange={(e) => {
                setTerm(e.target.value);
                setOffset(0);
              }}
              placeholder="在此会话按编号或关键词查找"
            />
            <div className="dm-scroll">
              {matches.slice(offset, offset + 20).map((r) => (
                <article key={r.id} className="dm-rule">
                  <b>
                    {mindNo(r.no)} · {who(r)}
                  </b>
                  <p className="dm-content">{r.text}</p>
                </article>
              ))}
              {!matches.length && <p>当前分支没有对应原文。</p>}
            </div>
            <div className="dm-row">
              <button type="button" disabled={!offset} onClick={() => setOffset(offset - 20)}>
                <ChevronLeft />
                上一页
              </button>
              <button
                type="button"
                disabled={offset + 20 >= matches.length}
                onClick={() => setOffset(offset + 20)}
              >
                下一页
                <ChevronRight />
              </button>
            </div>
          </>
        )}
      </section>
    </>
  );
}
