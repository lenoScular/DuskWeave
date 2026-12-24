import { type MindRow, type MindSnapshot, mindNo } from '@shared/mind';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Eye,
  FolderClock,
  History,
  Info,
  Layers3,
  MessageSquareText,
  Quote,
  Search,
} from 'lucide-react';
import { type CSSProperties, useMemo, useState } from 'react';
import {
  buildTrace,
  fmt,
  isSummary,
  kindLabel,
  type Lane,
  range,
  shownRows,
  who,
} from './traceLayout';

interface Props {
  id: string;
  data: MindSnapshot;
  initial?: number;
  onRead: (row: MindRow) => void;
  onQuote: (rows: MindRow[]) => void;
  onSegment: (key: string) => void;
  onWindow: () => void;
}
type Point = { no: number; source?: string; fixed?: boolean };
type Bounds = [number, number];
const pos = ([a, b]: Bounds): CSSProperties => ({ left: `${a / 10}%`, width: `${(b - a) / 10}%` });
function band([l, r]: Bounds, [a, b]: Bounds, top: number, bottom: number) {
  const y = (top + bottom) / 2;
  return `M${l},${top} C${l},${y} ${a},${y} ${a},${bottom} H${b} C${b},${y} ${r},${y} ${r},${top} Z`;
}
const part = ([a, b]: Bounds, index: number, total: number): Bounds => [
  a + ((b - a) * index) / total,
  a + ((b - a) * (index + 1)) / total,
];
const palette = ['blue', 'purple', 'mint', 'amber', 'iris'];
function Diagram({
  lanes,
  active,
  select,
  project,
}: {
  lanes: Lane[];
  active?: MindRow;
  select: (row: MindRow) => void;
  project?: boolean;
}) {
  const [hover, setHover] = useState<MindRow>();
  const all = lanes.flatMap((l) => l.rows);
  const focus = hover ?? active;
  let start = 0;
  const sizes = lanes.map((l) => Math.sqrt(l.rows.length));
  const sum = sizes.reduce((a, b) => a + b, 0);
  const items = lanes.map(({ group: g, rows }, i) => {
    const upper = part([0, 1000], i, lanes.length);
    const center = part(upper, 0, 1);
    const mid: Bounds = [
      center[0] + (center[1] - center[0]) * 0.065,
      center[1] - (center[1] - center[0]) * 0.065,
    ];
    const width = 1000 * (0.46 / lanes.length + (0.54 * sizes[i]) / sum);
    const lower: Bounds = [start, start + width];
    start += width;
    const chosen = focus?.group === g.key;
    const target = rows.find((r) => g.refs.includes(r.no)) ?? rows[0];
    const caption = project
      ? g.title
      : g.kind === 'excluded'
        ? '未确认'
        : isSummary(g)
          ? kindLabel[g.kind]
          : '原文直达';
    const compact = isSummary(g);
    const color = g.kind === 'excluded' ? 'grey' : palette[i];
    return { g, rows, upper, mid, lower, chosen, target, caption, compact, color };
  });
  return (
    <div className="dm-graph" onMouseLeave={() => setHover(undefined)}>
      <div className="dm-axis">
        <b>
          <Eye />
          模型输入
        </b>
        <b>
          {project ? <BookOpen /> : <Layers3 />}
          {project ? '项目记忆' : '分段摘要'}
        </b>
        <b>
          <History />
          {project ? '来源会话' : '历史原文'}
        </b>
      </div>
      <div className="dm-flow">
        <svg viewBox="0 0 1000 280" preserveAspectRatio="none" aria-hidden="true">
          {items.map(({ g, upper, mid, lower, rows, chosen, color, compact, target }) =>
            g.kind === 'excluded' ? null : (
              <g key={g.key} data-hue={color} data-selected={chosen}>
                <path
                  onPointerUp={() => select(target)}
                  d={band(
                    compact
                      ? [upper[0] * 0.8 + upper[1] * 0.2, upper[0] * 0.2 + upper[1] * 0.8]
                      : upper,
                    mid,
                    45,
                    compact ? 116 : 147
                  )}
                />
                {rows.map((r, j) => (
                  <path
                    onPointerUp={() => select(r)}
                    key={r.id}
                    className={r.id === focus?.id ? 'chosen' : ''}
                    d={band(
                      part(mid, j, rows.length),
                      part(lower, j, rows.length),
                      compact ? 153 : 147,
                      229
                    )}
                  />
                ))}
              </g>
            )
          )}
        </svg>
        {items.map(({ g, rows, upper, mid, lower, chosen, target, caption, compact, color }) => (
          <div data-hue={color} key={g.key} data-selected={chosen}>
            {g.kind !== 'excluded' && (
              <button
                type="button"
                className="dm-top"
                title={g.title}
                style={pos(upper)}
                aria-pressed={g.key === active?.group}
                onClick={() => select(target)}
              >
                <strong>
                  {project ? '项目规则' : compact ? `${caption} · ${mindNo(g.first)}` : g.title}
                </strong>
                <span>
                  {project ? `${rows.length} 条` : `约 ${fmt(compact ? g.after : g.tokens)} Token`}
                </span>
              </button>
            )}
            {g.kind === 'excluded' ? (
              <span className="dm-bridge" style={pos(mid)}>
                {project ? '未带入' : '已有上下文编辑'}
              </span>
            ) : (
              <button
                type="button"
                className="dm-bridge"
                data-folded={compact}
                style={pos(mid)}
                title={g.title}
                onClick={() => select(target)}
              >
                {compact ? (
                  <>
                    <Layers3 />
                    <span>{project ? '已发布' : g.title}</span>
                  </>
                ) : (
                  '原文直达'
                )}
              </button>
            )}
            <div className="dm-grains" style={pos(lower)}>
              {rows.map((r) => (
                <button
                  type="button"
                  key={r.id}
                  data-mind-no={project ? undefined : r.no}
                  title={project ? r.text : `${mindNo(r.no)} · ${who(r)} · ${r.text.slice(0, 120)}`}
                  aria-label={project ? r.text : `定位 ${mindNo(r.no)}`}
                  data-role={r.role}
                  aria-pressed={r.id === active?.id}
                  onMouseEnter={() => setHover(r)}
                  onMouseLeave={() => setHover(undefined)}
                  onClick={() => {
                    setHover(undefined);
                    select(r);
                  }}
                  onKeyDown={(e) => {
                    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
                    const dest = all[all.indexOf(r) + (e.key === 'ArrowLeft' ? -1 : 1)];
                    if (!dest) return;
                    e.preventDefault();
                    select(dest);
                    if (!project)
                      e.currentTarget
                        .closest('.dm-flow')
                        ?.querySelector<HTMLButtonElement>(`[data-mind-no="${dest.no}"]`)
                        ?.focus();
                  }}
                >
                  <i />
                </button>
              ))}
            </div>
            <button
              className="dm-range"
              type="button"
              style={pos(lower)}
              onClick={() => select(target)}
              title={g.title}
            >
              {project ? caption : `${mindNo(rows[0].no)} – ${mindNo(rows[rows.length - 1].no)}`}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

function ProjectTrace({
  data,
  id,
  source,
  select,
  back,
}: {
  data: MindSnapshot;
  id: string;
  source: string;
  select: (p: Point) => void;
  back: () => void;
}) {
  const [history, setHistory] = useState<MindSnapshot>();
  const [issue, setIssue] = useState('');
  const [term, setTerm] = useState('');
  const [offset, setOffset] = useState(0);
  const rules = data.state.knowledge?.rules ?? [];
  const index = data.sessions.findIndex((s) => s.id === source);
  const page = Math.max(0, Math.floor(index / 5) * 5);
  const lanes: Lane[] = data.sessions.slice(page, page + 5).map((s) => {
    const hits = rules.filter((r) => r.source === s.id);
    const group: Lane['group'] = {
      key: s.id,
      title: s.title,
      first: 0,
      last: 0,
      tokens: 0,
      after: 0,
      kind: hits.length ? 'summary' : 'excluded',
      refs: [],
    };
    const values = hits.length ? hits : [{ text: '未带入', id: s.id }];
    return {
      group,
      rows: values.map((r, i) => ({
        id: r.id,
        text: r.text,
        role: 'user',
        time: 0,
        group: s.id,
        no: i,
        tokens: 0,
      })),
    };
  });
  const chosen = lanes.find((l) => l.group.key === source);
  const links = rules.filter((r) => r.source === source);
  const matches = shownRows(history?.rows ?? [], term);
  async function open(query: string) {
    setIssue('');
    setTerm(query);
    setOffset(0);
    if (history) return;
    try {
      const result = await window.electronAPI.agent.mind({ id, op: 'history', source });
      if (result.ok) setHistory(result.value);
      else setIssue(result.error);
    } catch {
      setIssue('未能打开来源会话。');
    }
  }
  return (
    <>
      <Diagram
        lanes={lanes}
        project
        active={chosen?.rows[0]}
        select={(r) => select({ source: r.group, no: 0 })}
      />
      <div className="dm-row dm-note">
        <Info />
        仅显示已加载的项目规则，不代表整场会话被发送。
        <button
          type="button"
          disabled={!page}
          onClick={() => select({ source: data.sessions[page - 1].id, no: 0 })}
        >
          上一组
        </button>
        <button
          type="button"
          disabled={page + 5 >= data.sessions.length}
          onClick={() => select({ source: data.sessions[page + 5].id, no: 0 })}
        >
          下一组
        </button>
        <button type="button" className="ml-auto" onClick={back}>
          <ArrowLeft />
          本会话
        </button>
      </div>
      <div className="dm-box">
        <div className="dm-row">
          <h3>{chosen?.group.title}</h3>
          <span className="dm-pill">
            {links.length ? `已带入 · v${data.state.knowledge?.version}` : '未带入'}
          </span>
          <button type="button" className="dm-btn ml-auto" onClick={() => void open('')}>
            查看历史原文
          </button>
        </div>
        {links.map((rule) => (
          <article className="dm-rule" key={rule.id}>
            <p>{rule.text}</p>
            <small>
              来自 {rule.title} · {rule.refs.length ? '依据' : '用户选入的工作笔记'}
            </small>
            {rule.refs.map((n) => (
              <button
                type="button"
                className="dm-pill"
                key={n}
                onClick={() => void open(mindNo(n))}
              >
                {mindNo(n)}
              </button>
            ))}
          </article>
        ))}
        {!links.length && (
          <p className="dm-note">这场会话没有通过已发布的项目规则带入本轮。查看不会发送给模型。</p>
        )}
        {issue && <p role="alert">{issue}</p>}
        {history && (
          <>
            <input
              type="search"
              className="dm-field"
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
                  <p>{r.text}</p>
                </article>
              ))}
              {!matches.length && <p>当前分支没有对应原文。</p>}
            </div>
            <div className="dm-row">
              <button type="button" disabled={!offset} onClick={() => setOffset(offset - 20)}>
                上一页
              </button>
              <button
                type="button"
                disabled={offset + 20 >= matches.length}
                onClick={() => setOffset(offset + 20)}
              >
                下一页
              </button>
            </div>
          </>
        )}
      </div>
    </>
  );
}

export function MindTrace({ data, id, initial, onQuote, onSegment, onRead, onWindow }: Props) {
  const { rows, groups, state } = data;
  const [query, setQuery] = useState('');
  const [trail, setTrail] = useState<Point[]>([
    { no: initial ?? groups.find(isSummary)?.first ?? rows.at(-1)?.no ?? 0 },
  ]);
  const point = trail[trail.length - 1];
  const select = (p: Point) => {
    setQuery('');
    setTrail((t) => [...t.slice(-30), p]);
  };
  const back = () => setTrail((t) => (t.length > 1 ? t.slice(0, -1) : t));
  const pages = useMemo(() => buildTrace(groups, rows), [groups, rows]);
  const row = rows.find((r) => r.no === point.no) ?? rows.at(-1);
  const at = row ? rows.indexOf(row) : -1;
  const g = groups.find((item) => item.key === row?.group);
  const page = row ? pages.findIndex((lanes) => lanes.some((l) => l.rows.includes(row))) : -1;
  const matches = query.trim() ? shownRows(rows, query) : [];
  const location = (r: MindRow) => select({ no: r.no });
  const across = () =>
    select({
      source: state.knowledge?.rules[0]?.source ?? data.sessions.find((s) => s.id !== id)?.id ?? id,
      no: row?.no ?? 0,
    });
  const work = state.work;
  return (
    <div className="dm">
      <div className="dm-row mb-4">
        <div className="dm-tabs">
          <button
            type="button"
            aria-pressed={!point.source}
            onClick={() => select({ no: point.no })}
          >
            <MessageSquareText />
            本会话
          </button>
          {data.library && (
            <button
              type="button"
              aria-label="项目历史"
              aria-pressed={!!point.source}
              onClick={across}
            >
              <FolderClock />
              项目历史
            </button>
          )}
        </div>
        {!point.source && (
          <div className="dm-lookup">
            <Search />
            <input
              value={query}
              type="search"
              placeholder="搜 #0018 或关键词"
              aria-label="来源图查找"
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && matches[0]) {
                  e.preventDefault();
                  location(matches[0]);
                }
              }}
            />
            {query && (
              <div className="dm-hits">
                {matches.slice(0, 30).map((r) => (
                  <button key={r.id} type="button" onClick={() => location(r)}>
                    {mindNo(r.no)} · {r.text.slice(0, 70)}
                  </button>
                ))}
                {!matches.length && '当前分支没有匹配的原文'}
              </div>
            )}
          </div>
        )}
        <span className="ml-auto dm-note">下轮输入预览 · {rows.length} 条原文</span>
        <button
          type="button"
          className="dm-btn"
          aria-label="返回上次定位"
          disabled={trail.length < 2}
          onClick={back}
        >
          <ArrowLeft />
          返回
        </button>
      </div>
      {point.source ? (
        <ProjectTrace
          key={point.source}
          data={data}
          id={id}
          source={point.source}
          select={select}
          back={() => select({ no: point.no })}
        />
      ) : (
        <>
          <div className="dm-row mb-2">
            <button type="button" className="dm-pill" onClick={onWindow}>
              系统与工具 ↗
            </button>
            <button
              type="button"
              className="dm-pill"
              aria-pressed={point.fixed}
              onClick={() => select({ no: point.no, fixed: true })}
            >
              工作状态
            </button>
            {data.library && (
              <button type="button" className="dm-pill" onClick={across}>
                项目记忆 · {state.knowledge?.rules.length ?? 0} 条 ↗
              </button>
            )}
            {pages.length > 1 && (
              <div className="dm-row ml-auto">
                <button
                  type="button"
                  disabled={page < 1}
                  aria-label="较早片段"
                  onClick={() => location(pages[page - 1][0].rows[0])}
                >
                  <ChevronLeft />
                </button>
                {page + 1} / {pages.length}
                <button
                  type="button"
                  aria-label="较新片段"
                  disabled={page >= pages.length - 1}
                  onClick={() => location(pages[page + 1][0].rows[0])}
                >
                  <ChevronRight />
                </button>
              </div>
            )}
          </div>
          {pages[page] && (
            <Diagram lanes={pages[page]} active={point.fixed ? undefined : row} select={location} />
          )}
          <p className="dm-note dm-row">
            <Info />
            点色块看来源，点下方小格反查原话。连线表示归属，不表示 Token 比例或已发送回执。
          </p>
          {point.fixed ? (
            <article className="dm-box">
              <h3>工作状态 · 独立带入</h3>
              <p>{work.goal || '尚未设置目标'}</p>
              {work.todos.map((t) => (
                <p key={t.text}>
                  {t.done ? '✓' : '○'} {t.text}
                </p>
              ))}
              <p>{work.note}</p>
            </article>
          ) : row && g ? (
            <div className="dm-box dm-pair">
              <div className="dm-row">
                <span className="dm-pill">{kindLabel[g.kind]}</span>
                <b className="truncate">{g.title}</b>
                <small>{range(g)}</small>
                {isSummary(g) && (
                  <span className="dm-row">
                    {fmt(g.tokens)}
                    <ArrowRight />
                    {fmt(g.after)} Token
                  </span>
                )}
                <button type="button" className="ml-auto" onClick={() => onSegment(g.key)}>
                  查看分段 ↗
                </button>
              </div>
              <div className="dm-cols">
                <section>
                  <h3>
                    <Eye />
                    {isSummary(g)
                      ? '模型看到的 · 摘要'
                      : g.kind === 'excluded'
                        ? '无法确认整段可见性'
                        : '原文直达'}
                  </h3>
                  <p className="dm-content">
                    {isSummary(g)
                      ? g.summary
                      : g.kind === 'excluded'
                        ? '原生上下文编辑或分支变化，不能仅凭历史推断输入。'
                        : row.text}
                  </p>
                  <div className="dm-row">
                    {g.refs.map((n) => (
                      <button
                        className="dm-pill"
                        type="button"
                        aria-pressed={n === row.no}
                        onClick={() => select({ no: n })}
                        key={n}
                      >
                        {mindNo(n)}
                      </button>
                    ))}
                  </div>
                </section>
                <section>
                  <div className="dm-row">
                    <h3>来源原文 {mindNo(row.no)}</h3>
                    <small>
                      {who(row)} · {new Date(row.time).toLocaleTimeString()}
                    </small>
                    <button
                      className="ml-auto"
                      type="button"
                      aria-label="上一条原文"
                      disabled={at <= 0}
                      onClick={() => location(rows[at - 1])}
                    >
                      <ChevronLeft />
                    </button>
                    <button
                      type="button"
                      aria-label="下一条原文"
                      disabled={at === rows.length - 1}
                      onClick={() => location(rows[at + 1])}
                    >
                      <ChevronRight />
                    </button>
                  </div>
                  {isSummary(g) && (
                    <small>
                      {g.refs.includes(row.no) ? '摘要明确引用的依据' : '归入该段 · 摘要未明确引用'}
                    </small>
                  )}
                  {row.recalledAt && (
                    <div className="dm-row mt-1">
                      <small>曾按号查阅 · 所在轮次</small>
                      {row.recalledAt.map((no) => (
                        <button
                          type="button"
                          className="dm-pill"
                          key={no}
                          onClick={() => select({ no })}
                        >
                          {mindNo(no)}
                        </button>
                      ))}
                    </div>
                  )}
                  <blockquote className="dm-content">{row.text}</blockquote>
                  <div className="dm-row">
                    <button type="button" onClick={() => onRead(row)}>
                      在原文召回中查看
                    </button>
                    <button type="button" className="dm-btn ml-auto" onClick={() => onQuote([row])}>
                      <Quote />
                      引用到草稿
                    </button>
                  </div>
                </section>
              </div>
            </div>
          ) : (
            <p>当前分支还没有可定位的对话原文。</p>
          )}
        </>
      )}
    </div>
  );
}
