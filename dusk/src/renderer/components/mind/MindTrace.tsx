import {
  type MindGroup,
  type MindRow,
  type MindSnapshot,
  type MindState,
  mindNo,
} from '@shared/mind';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  FileText,
  FolderClock,
  History,
  Layers3,
  LockKeyhole,
  MessageSquareText,
  Pin,
  Quote,
  Search,
  Split,
  Unlock,
} from 'lucide-react';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ProjectTrace } from './MindContext';
import { SegmentMap } from './SegmentMap';
import {
  buildTrace,
  draftOf,
  fmt,
  isSummary,
  type Lane,
  projectedTokens,
  projectionTotals,
  segmentRange,
  segmentTokens,
  serial,
  shownRows,
  statusOf,
  toneOf,
  who,
} from './traceLayout';
import type { MindController } from './useMind';
import './segmentMap.css';

interface Props extends Pick<MindController, 'run' | 'waiting'> {
  id: string;
  data: MindSnapshot;
  initial?: number;
  onRead: (row: MindRow) => void;
  onQuote: (rows: MindRow[]) => void;
  onWindow: () => void;
  onLocate?: (row: MindRow) => void;
}
type Point = { no: number; source?: string; work?: boolean };

function Statistics({ data }: { data: MindSnapshot }) {
  const { raw, projected, saved, compressed, drafts } = projectionTotals(data.groups);
  return (
    <dl className="sg-stats" aria-label="当前分支对话历史估算">
      <div>
        <dt>模型看到</dt>
        <dd>
          {fmt(projected)} <small>Token</small>
        </dd>
      </div>
      <div>
        <dt>原文总量</dt>
        <dd>{fmt(raw)}</dd>
      </div>
      <div>
        <dt>{saved >= 0 ? '摘要节省' : '摘要增加'}</dt>
        <dd>{fmt(Math.abs(saved))}</dd>
      </div>
      <div>
        <dt>原文消息</dt>
        <dd>{fmt(data.rows.length)}</dd>
      </div>
      <div>
        <dt>已压缩 / 总段数</dt>
        <dd>
          {compressed}
          <small> / {data.groups.length}</small>
        </dd>
      </div>
      {drafts > 0 && (
        <div>
          <dt>待确认</dt>
          <dd>{drafts}</dd>
        </div>
      )}
    </dl>
  );
}

function SearchBox({ lanes, locate }: { lanes: Lane[]; locate: (r: MindRow) => void }) {
  const [term, setTerm] = useState('');
  const query = term.trim();
  const matches = useMemo(() => {
    if (!query) return [];
    const id = /^s(\d+)$/i.exec(query);
    if (id) {
      const lane = lanes[Number(id[1]) - 1];
      return lane ? [lane.rows[0]] : [];
    }
    return shownRows(
      lanes.flatMap((l) => l.rows),
      query
    ).slice(0, 30);
  }, [lanes, query]);
  function go(r: MindRow) {
    locate(r);
    setTerm('');
  }
  return (
    <div
      className="dm-lookup sg-search"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setTerm('');
      }}
    >
      <Search />
      <input
        aria-label="查找分段或原文"
        type="search"
        placeholder="段号、#编号或关键词"
        value={term}
        onChange={(e) => setTerm(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && matches[0]) {
            e.preventDefault();
            go(matches[0]);
          }
          if (e.key === 'Escape' && term) {
            setTerm('');
            e.stopPropagation();
          }
        }}
      />
      {query && (
        <div className="dm-hits">
          {matches.map((r) => (
            <button key={r.id} type="button" onClick={() => go(r)}>
              {mindNo(r.no)} · {who(r)}　{r.text.slice(0, 60)}
            </button>
          ))}
          {!matches.length && '当前分支没有匹配的原文'}
        </div>
      )}
    </div>
  );
}

function SegmentActions({
  data,
  group,
  run,
  waiting,
}: { group: MindGroup } & Pick<Props, 'run' | 'data' | 'waiting'>) {
  const { groups, state, busy } = data;
  const blocked = waiting || data.pending || !!state.queued;
  const eligible = group.kind === 'eligible';
  const draft = draftOf(group);
  const key = group.key;
  const start = groups.indexOf(group);
  const more = groups.slice(start, start + 50);
  const stop = more.findIndex((g) => g.kind !== 'eligible' || g.summary || g.bundle);
  const following = more.slice(1, stop === -1 ? undefined : stop);
  const op = busy ? 'queue' : draft ? 'apply' : 'preview';
  const saving = group.tokens - group.after;
  return (
    <div className="sg-actions">
      {group.bundle && group.kind !== 'summary' && (
        <button
          className="dm-btn"
          type="button"
          disabled={blocked}
          title="拆回独立轮次，移除本段的锁定和草稿"
          onClick={() => void run({ op: 'split', key })}
        >
          <Split />
          拆回 {group.bundle.length} 轮
        </button>
      )}
      {eligible && !draft && !group.bundle && following.length > 0 && (
        <select
          className="dm-field"
          aria-label="向后合并相邻轮次"
          disabled={blocked}
          value=""
          onChange={(e) => {
            const count = Number(e.target.value);
            if (count >= 2)
              void run({ op: 'bundle', keys: more.slice(0, count).map((g) => g.key) });
          }}
        >
          <option value="">合并相邻轮</option>
          {following.map((g, i) => (
            <option key={g.key} value={i + 2}>
              至 {mindNo(g.last)} · 共 {i + 2} 轮
            </option>
          ))}
        </select>
      )}
      {draft && (
        <button
          type="button"
          disabled={blocked}
          onClick={() => void run({ op: 'discardDraft', key })}
        >
          放弃预览
        </button>
      )}
      {(eligible || group.kind === 'pinned') && (
        <button
          type="button"
          className="dm-btn"
          disabled={blocked}
          onClick={() => void run({ op: eligible ? 'pin' : 'unpin', key })}
        >
          {eligible ? (
            <>
              <Pin />
              保留原文
            </>
          ) : (
            <>
              <Unlock />
              解除锁定
            </>
          )}
        </button>
      )}
      {group.kind === 'summary' && (
        <button
          className="dm-btn"
          data-op="expand"
          type="button"
          disabled={blocked || busy}
          onClick={() => void run({ op: 'expand', key })}
        >
          <LockKeyhole />
          恢复原文并锁定
        </button>
      )}
      {eligible && (
        <button
          type="button"
          className="dm-main"
          data-op={op}
          disabled={blocked || (draft && (saving <= 0 || busy))}
          onClick={() => void run({ op, key })}
        >
          {state.queued === key
            ? '已排队'
            : draft
              ? saving <= 0
                ? '无节省，保留原文'
                : busy
                  ? '本轮后可确认'
                  : '确认压缩此段'
              : busy
                ? '本轮后压缩'
                : '生成摘要预览'}
        </button>
      )}
    </div>
  );
}

function SourceText({ text }: { text: string }) {
  const [expanded, toggle] = useState(false);
  const long = text.length > 145 || text.split('\n', 5).length > 4;
  return (
    <>
      <p className="sg-prose" data-condensed={(long && !expanded) || undefined}>
        {text}
      </p>
      {long && (
        <button
          className="sg-show-text"
          type="button"
          aria-expanded={expanded}
          onClick={() => toggle(!expanded)}
        >
          {expanded ? '收起全文' : `展开全文 · ${fmt(text.length)} 字符`}
        </button>
      )}
    </>
  );
}

function SegmentDetail({
  lane,
  index,
  active,
  select,
  run,
  waiting,
  data,
  onQuote,
  onRead,
}: { lane: Lane; index: number; active: MindRow; select: (row: MindRow) => void } & Pick<
  Props,
  'run' | 'waiting' | 'data' | 'onQuote' | 'onRead'
>) {
  const { group: g, rows } = lane;
  const draft = draftOf(g);
  const summary = isSummary(g);
  const at = rows.indexOf(active);
  const page = Math.floor(at / 12) * 12;
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const viewport = list.current;
    const item = viewport?.querySelector<HTMLElement>('[data-current-row]');
    if (!viewport || !item || !active.id) return;
    const top = item.offsetTop;
    if (
      top < viewport.scrollTop ||
      top + item.offsetHeight > viewport.scrollTop + viewport.clientHeight
    )
      viewport.scrollTop = top;
  }, [active.id]);
  const refs = new Set(g.refs);
  const amount = projectedTokens(g);
  const next = segmentTokens(g);
  const explanation =
    g.kind === 'native'
      ? '整窗压缩生成的摘要，不属于可撤销的分段压缩。'
      : g.kind === 'recent'
        ? '原文直达。最近一轮或尚未收尾的消息不参与压缩。'
        : g.kind === 'pinned'
          ? '已锁定。手动和自动分段压缩都会跳过本段。'
          : g.kind === 'excluded'
            ? amount
              ? '上下文已编辑，原文与投影不完全一致。为避免覆盖改写，不允许替换整段。'
              : '本段未带入当前投影，仍可在下方查看原文。'
            : draft
              ? '当前仍带入原文，确认后才替换。'
              : summary
                ? '下轮预计带入这份摘要，原始消息仍保留在本地。'
                : data.state.deferred?.includes(g.key)
                  ? '自动检查未确认收尾，保留原文。可以手动生成预览。'
                  : '原文直达。生成预览不会改变下轮输入。';
  return (
    <section className="sg-inspector" aria-label="分段详情" data-tone={toneOf(g)}>
      <div className="sg-selected">
        <div className="sg-heading">
          <span className="sg-code">{serial(index)}</span>
          <h3 title={g.title}>{g.title}</h3>
          <span className="sg-state">
            {g.kind === 'eligible' && !draft && data.state.policy === 'review' && g.tokens >= 600
              ? '建议压缩'
              : statusOf(g)}
          </span>
        </div>
        <SegmentActions group={g} run={run} waiting={waiting} data={data} />
      </div>
      <div className="sg-details">
        <section className="sg-original">
          <div className="sg-card-title">
            <FileText />
            <h3>段内原文</h3>
            <small>{rows.length} 条</small>
            <small className="sg-ellipsis" title={segmentRange(rows)}>
              {segmentRange(rows)}
            </small>
            <div className="sg-nav">
              <button
                type="button"
                aria-label="上一条原文"
                disabled={at <= 0}
                onClick={() => select(rows[at - 1])}
              >
                <ChevronLeft />
              </button>
              <small>
                {at + 1} / {rows.length}
              </small>
              <button
                type="button"
                aria-label="下一条原文"
                disabled={at >= rows.length - 1}
                onClick={() => select(rows[at + 1])}
              >
                <ChevronRight />
              </button>
            </div>
          </div>
          <div className="sg-source-list" ref={list} key={page}>
            {rows.slice(page, page + 12).map((r) => (
              <article key={r.id} data-current-row={r === active || undefined}>
                <button
                  type="button"
                  className="sg-line"
                  data-mind-no={r.no}
                  aria-pressed={r === active}
                  onClick={() => select(r)}
                >
                  <span>{mindNo(r.no)}</span>
                  <b>{who(r)}</b>
                  {refs.has(r.no) && <span className="sg-ref">{draft ? '草稿依据' : '依据'}</span>}
                  {r.visibility && (
                    <span className="sg-ref">
                      {r.visibility === 'omitted' ? '未带入' : '已改写'}
                    </span>
                  )}
                  <span className="sg-ellipsis">
                    {r === active ? new Date(r.time).toLocaleString() : r.text}
                  </span>
                  <small>{fmt(r.tokens)} T</small>
                </button>
                {r === active && (
                  <div className="sg-expanded">
                    <SourceText text={r.text} />
                    {r.recalledAt?.length && (
                      <div className="dm-row">
                        <small>曾按号查阅 · 所在轮次</small>
                        {r.recalledAt.map((n) => (
                          <button
                            type="button"
                            key={n}
                            className="dm-pill"
                            onClick={() => {
                              const target = data.rows.find((x) => x.no === n);
                              if (target) select(target);
                            }}
                          >
                            {mindNo(n)}
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="sg-links">
                      <button type="button" onClick={() => onRead(r)}>
                        在原文召回中查看
                      </button>
                      <button
                        type="button"
                        data-op="quote"
                        disabled={r.text.length > 48000}
                        title={r.text.length > 48000 ? '超过 48,000 字，无法引用' : undefined}
                        onClick={() => onQuote([r])}
                      >
                        <Quote />
                        引用到草稿
                      </button>
                    </div>
                  </div>
                )}
              </article>
            ))}
          </div>
          {rows.length > 12 && (
            <div className="sg-links">
              <button type="button" disabled={!page} onClick={() => select(rows[page - 12])}>
                上一页
              </button>
              <small>
                {page + 1}–{Math.min(rows.length, page + 12)} 条
              </small>
              <button
                type="button"
                disabled={page + 12 >= rows.length}
                onClick={() => select(rows[page + 12])}
              >
                下一页
              </button>
            </div>
          )}
        </section>
        <section className="sg-result">
          <div className="sg-card-title">
            <BookOpen />
            <h3>{draft ? '摘要预览 · 未应用' : summary ? statusOf(g) : '分段投影'}</h3>
            <span className="sg-count">
              {next !== g.tokens && (
                <>
                  {fmt(g.tokens)}
                  <ArrowRight />
                </>
              )}
              {fmt(next)} Token
            </span>
          </div>
          <p className="sg-explain">{explanation}</p>
          {g.summary ? (
            <>
              <div className="sg-prose" key={g.key}>
                {g.sentences?.length
                  ? g.sentences.map((s, i) => (
                      <div
                        key={`${g.key}-${s.text}-${s.refs.join()}`}
                        className="mb-2 rounded-md px-1"
                        data-cited={s.refs.includes(active.no) || undefined}
                      >
                        {s.text}{' '}
                        {s.refs.length ? (
                          s.refs.map((no) => {
                            const row = rows.find((r) => r.no === no);
                            return row ? (
                              <button
                                type="button"
                                className="dm-pill"
                                key={no}
                                aria-label={`第 ${i + 1} 句依据 ${mindNo(no)}`}
                                aria-pressed={active.no === no}
                                onClick={() => select(row)}
                              >
                                {mindNo(no)}
                              </button>
                            ) : null;
                          })
                        ) : (
                          <small> 无明确依据</small>
                        )}
                      </div>
                    ))
                  : g.summary}
              </div>
              {!g.sentences?.length && (
                <div className="dm-row sg-refs">
                  {!!refs.size && <small>{draft ? '草稿' : '摘要'}依据</small>}
                  {rows
                    .filter((r) => refs.has(r.no))
                    .map((r) => (
                      <button
                        type="button"
                        key={r.id}
                        className="dm-pill"
                        aria-pressed={r === active}
                        onClick={() => select(r)}
                      >
                        {mindNo(r.no)}
                      </button>
                    ))}
                </div>
              )}
              {g.kind !== 'native' && (
                <small>
                  {refs.has(active.no)
                    ? `${mindNo(active.no)} · ${draft ? '草稿' : '摘要'}明确引用的依据`
                    : `${mindNo(active.no)} · 归入该段，${draft ? '草稿' : '摘要'}未明确引用`}
                </small>
              )}
            </>
          ) : (
            <div className="sg-facts">
              <div>
                <span>纳入范围</span>
                <b>{g.bundle ? `${g.bundle.length} 轮合并` : `${rows.length} 条可读消息`}</b>
              </div>
              <div>
                <span>预计带入</span>
                <b>{fmt(amount)} Token</b>
              </div>
              {!!g.toolTokens && (
                <div>
                  <span>原始工具结果</span>
                  <b>{fmt(g.toolTokens)} Token</b>
                </div>
              )}
              {g.kind === 'eligible' && (
                <small>
                  使用 {data.model ?? '会话模型'}{' '}
                  整理本段的脱敏对话正文，消耗模型额度。原始工具结果不发送给摘要模型。
                </small>
              )}
            </div>
          )}
          {draft && (
            <p className="sg-delta">
              {next < g.tokens
                ? `确认后预计节省 ${fmt(g.tokens - next)} Token（${Math.round((100 * (g.tokens - next)) / g.tokens)}%）`
                : '摘要不比原文短，不能应用。'}
            </p>
          )}
        </section>
      </div>
    </section>
  );
}

function Policy({ data, waiting, run }: Pick<Props, 'data' | 'waiting' | 'run'>) {
  const [confirm, setConfirm] = useState<'auto' | 'adaptive'>();
  function set(policy: MindState['policy']) {
    setConfirm(undefined);
    void run({ op: 'policy', policy });
  }
  return (
    <>
      <select
        className="dm-field"
        aria-label="分段压缩策略"
        disabled={waiting || data.pending}
        value={data.state.policy}
        onChange={(e) => {
          if (e.target.value === 'auto' || e.target.value === 'adaptive')
            setConfirm(e.target.value);
          else set(e.target.value === 'manual' ? 'manual' : 'review');
        }}
      >
        <option value="review">建议后确认</option>
        <option value="manual">仅手动</option>
        <option value="auto">自动压缩已收尾片段</option>
        <option value="adaptive">按窗口压力自动压缩</option>
      </select>
      {confirm && (
        <div className="sg-callout dm-row" role="alert">
          {confirm === 'adaptive'
            ? '每轮结束后，窗口达到 65% / 80% / 90% 时分别最多尝试 1 / 2 / 3 段。预计降至 60% 即停，缺少用量时不执行。'
            : '每轮结束后，最多尝试一个旧段。'}
          逐段向会话模型发送脱敏对话正文，判断收尾并压缩。每段消耗一次模型额度，原始历史不变。
          <button type="button" onClick={() => setConfirm(undefined)}>
            取消
          </button>
          <button className="dm-main" type="button" onClick={() => set(confirm)}>
            同意开启
          </button>
        </div>
      )}
    </>
  );
}

export function MindTrace({
  id,
  data,
  initial,
  run,
  waiting,
  onRead,
  onQuote,
  onLocate,
  onWindow,
}: Props) {
  const { groups, rows, state } = data;
  const lanes = useMemo(() => buildTrace(groups, rows), [groups, rows]);
  const first =
    groups.find(draftOf) ??
    groups.find(isSummary) ??
    groups.filter((g) => g.kind === 'eligible').sort((a, b) => b.tokens - a.tokens)[0];
  const [trail, setTrail] = useState<Point[]>([
    { no: initial ?? first?.first ?? rows.at(-1)?.no ?? 0 },
  ]);
  const current = trail[trail.length - 1];
  const active = rows.find((r) => r.no === current.no) ?? rows.at(-1);
  const index = lanes.findIndex((l) => l.group.key === active?.group);
  const lane = lanes[index];
  function go(p: Point) {
    setTrail((t) => [...t.slice(-30), p]);
  }
  function select(r: MindRow) {
    if (r.no !== current.no || current.source || current.work) go({ no: r.no });
    onLocate?.(r);
  }
  const back = () => {
    const p = trail.at(-2);
    if (p) {
      setTrail((t) => t.slice(0, -1));
      const row = rows.find((r) => r.no === p.no);
      if (row) onLocate?.(row);
    }
  };
  const session = () => go({ no: current.no });
  const project = (source: string) => go({ source, no: current.no });
  const queue = lanes.findIndex((l) => l.group.key === state.queued);
  const source =
    state.knowledge?.rules[0]?.source ?? data.sessions.find((s) => s.id !== id)?.id ?? id;
  return (
    <div className="dm sg-page">
      <div className="sg-tools">
        <div className="dm-tabs">
          <button type="button" aria-pressed={!current.source && !current.work} onClick={session}>
            <MessageSquareText />
            本会话
          </button>
          {data.library && (
            <button
              type="button"
              aria-label="项目历史"
              aria-pressed={!!current.source}
              onClick={() => project(source)}
            >
              <FolderClock />
              项目历史
            </button>
          )}
        </div>
        {!current.source && !current.work && <SearchBox lanes={lanes} locate={select} />}
        <button type="button" aria-label="返回上次定位" disabled={trail.length < 2} onClick={back}>
          <ArrowLeft />
          返回
        </button>
        <span className="flex-1" />
        {!current.source && (
          <button
            type="button"
            aria-pressed={!!current.work}
            onClick={() => (current.work ? session() : go({ no: current.no, work: true }))}
          >
            工作状态
          </button>
        )}
        <button type="button" onClick={onWindow}>
          系统与工具 ↗
        </button>
        {!current.source && !current.work && <Policy run={run} data={data} waiting={waiting} />}
      </div>
      {current.source ? (
        <ProjectTrace
          key={current.source}
          data={data}
          id={id}
          source={current.source}
          select={project}
          back={session}
        />
      ) : current.work ? (
        <section className="dm-box mt-3">
          <div className="dm-row">
            <h3>工作状态 · 独立带入</h3>
            <button type="button" className="ml-auto" onClick={session}>
              <ArrowLeft />
              返回分段
            </button>
          </div>
          <p>{state.work.goal || '尚未设置目标'}</p>
          <p className="sg-prose">
            {state.work.todos.map((t) => `${t.done ? '✓' : '○'} ${t.text}`).join('\n')}
          </p>
          <p className="sg-prose">{state.work.note}</p>
        </section>
      ) : !lane || !active ? (
        <div className="sg-empty">
          <History />
          <h3>当前分支暂无可读原文</h3>
          <p>有了完整对话后，这里会显示模型看到的历史、分段和分段投影。</p>
        </div>
      ) : (
        <>
          <div className="sg-head">
            <Statistics data={data} />
            <div className="sg-nav">
              <button
                type="button"
                aria-label="较早片段"
                disabled={index <= 0}
                onClick={() => select(lanes[index - 1].rows[0])}
              >
                <ChevronLeft />
              </button>
              <select
                aria-label="跳到分段"
                title={`${serial(index)} · ${segmentRange(lane.rows)} · ${lane.group.title}`}
                value={lane.group.key}
                onChange={(e) => {
                  const next = lanes.find((l) => l.group.key === e.target.value);
                  if (next) select(next.rows[0]);
                }}
              >
                {lanes.map(({ group: g, rows: batch }, i) => (
                  <option key={g.key} value={g.key} title={g.title}>
                    {serial(i)} · {segmentRange(batch)}
                  </option>
                ))}
              </select>
              <button
                type="button"
                aria-label="较新片段"
                disabled={index === lanes.length - 1}
                onClick={() => select(lanes[index + 1].rows[0])}
              >
                <ChevronRight />
              </button>
            </div>
          </div>
          <SegmentMap lanes={lanes} active={active} select={select} />
          {state.error && (
            <p role="alert" className="sg-callout">
              {state.error}
            </p>
          )}
          {(waiting || data.pending || state.queued) && (
            <div className="sg-callout dm-row" role="status">
              <Layers3 />
              {state.queued
                ? `${queue >= 0 ? serial(queue) : '原片段'} 已排队，本轮结束后重新核对。`
                : '正在处理，请稍候…'}
              <button type="button" className="ml-auto" onClick={() => void run({ op: 'cancel' })}>
                {state.queued ? '取消排队' : '取消'}
              </button>
            </div>
          )}
          <SegmentDetail
            lane={lane}
            index={index}
            active={active}
            select={select}
            data={data}
            run={run}
            waiting={waiting}
            onQuote={onQuote}
            onRead={onRead}
          />
        </>
      )}
    </div>
  );
}
