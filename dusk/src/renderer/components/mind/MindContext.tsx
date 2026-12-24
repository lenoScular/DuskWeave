import { type MindRow, type MindSnapshot, type MindState, mindNo } from '@shared/mind';
import {
  ArrowRight,
  BookOpen,
  ChevronRight,
  CircleCheck,
  Info,
  Layers3,
  Pin,
  Quote,
  Route,
  Search,
} from 'lucide-react';
import { useState } from 'react';
import { fmt, isSummary, kindLabel, range, shownRows, who } from './traceLayout';
import type { MindController } from './useMind';

interface SectionProps {
  data: MindSnapshot;
  locate: (row: MindRow) => void;
}
export function RecallPanel({
  data,
  initial,
  locate,
  onQuote,
}: SectionProps & { initial?: number; onQuote: (rows: MindRow[]) => void }) {
  const [query, setQuery] = useState(initial ? mindNo(initial) : '');
  const [offset, setOffset] = useState(0);
  const [selection, setSelection] = useState<string[]>([]);
  const hits = shownRows(data.rows, query);
  const visible = hits.slice(offset, offset + 20);
  const picked = hits.filter((r) => selection.includes(r.id));
  const already = visible.every((r) => selection.includes(r.id));
  const summaries = new Set(data.groups.filter(isSummary).map((g) => g.key));
  const size = picked.reduce((n, r) => n + r.tokens, 0);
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
                查看映射
              </button>
            </div>
            <p className="dm-content">{row.text}</p>
          </article>
        ))}
        {!visible.length && (
          <p className="py-10 text-center">找不到对应原文，请检查会话、编号或范围。</p>
        )}
      </div>
      <div className="dm-row mt-4">
        <span>
          已选 {picked.length} 条 · 约 {fmt(size)} Token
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

export function SegmentPanel({
  data,
  initial,
  locate,
  run,
  waiting,
}: SectionProps & { initial?: string; run: MindController['run']; waiting: boolean }) {
  const { groups, state, busy } = data;
  const [key, choose] = useState(initial);
  const [ask, setAsk] = useState(false);
  const group =
    groups.find((g) => g.key === key) ?? groups.find((g) => g.kind === 'eligible') ?? groups[0];
  const queue = state.queued;
  const total = groups.filter((g) => g.kind === 'eligible').length;
  const selected = group ? data.rows.filter((r) => r.group === group.key) : [];
  const start = groups.indexOf(group);
  const more = groups.slice(start, start + 50);
  const end = more.findIndex((g) => g.kind !== 'eligible' || g.summary || g.bundle);
  const adjacent = more.slice(1, end === -1 ? undefined : end);
  const processing = waiting || data.pending;
  function policy(p: MindState['policy']) {
    setAsk(false);
    void run({ op: 'policy', policy: p });
  }
  return (
    <div className="dm">
      <div className="dm-row">
        <Layers3 />
        <h3>自主分段压缩</h3>
        <span className="dm-note">{total} 段可压缩 · 保留最近一轮、锁定要求和原始历史</span>
        <select
          aria-label="分段压缩策略"
          className="dm-field ml-auto"
          disabled={processing}
          value={state.policy}
          onChange={(e) => {
            if (e.target.value === 'auto') setAsk(true);
            else policy(e.target.value === 'manual' ? 'manual' : 'review');
          }}
        >
          <option value="review">建议后确认</option>
          <option value="manual">仅手动</option>
          <option value="auto">自动压缩已收尾片段</option>
        </select>
      </div>
      {ask && (
        <div className="dm-box dm-row mb-3">
          每次正常回复结束后，可用会话模型判断并压缩一个已收尾的长片段。会消耗额度。
          <button type="button" onClick={() => setAsk(false)}>
            取消
          </button>
          <button type="button" className="dm-main" onClick={() => policy('auto')}>
            同意开启
          </button>
        </div>
      )}
      {queue && (
        <div className="dm-row dm-note">
          已排队，当前回复结束后重新核对范围。
          <button type="button" onClick={() => void run({ op: 'cancel' })}>
            取消排队
          </button>
        </div>
      )}
      {!group ? (
        <p className="py-10 text-center">还没有可处理的对话记录。</p>
      ) : (
        <>
          <div className="dm-timeline">
            {groups.map((g) => (
              <button
                key={g.key}
                type="button"
                style={{ flexGrow: Math.sqrt(g.tokens) }}
                title={`${range(g)} · ${g.title}`}
                aria-label={`选择片段 ${range(g)}`}
                aria-pressed={group.key === g.key}
                data-kind={g.kind}
                onClick={() => choose(g.key)}
              />
            ))}
          </div>
          <div className="dm-split">
            <div className="dm-scroll">
              {groups.map((g) => (
                <button
                  key={g.key}
                  type="button"
                  className="dm-item"
                  aria-pressed={group.key === g.key}
                  onClick={() => choose(g.key)}
                >
                  <strong>{g.title}</strong>
                  <span className="dm-row">
                    <small>{range(g)}</small>
                    <span className="dm-pill ml-auto">
                      {g.kind === 'eligible' && state.policy === 'review' && g.tokens >= 600
                        ? '建议压缩'
                        : kindLabel[g.kind]}
                    </span>
                  </span>
                </button>
              ))}
            </div>
            <section className="dm-box">
              <div className="dm-row">
                <h3>
                  <BookOpen />
                  {isSummary(group) ? '已生成的摘要' : group.summary ? '摘要预览' : '片段详情'}
                </h3>
                {(group.kind === 'eligible' || group.kind === 'pinned') && (
                  <button
                    type="button"
                    className="ml-auto"
                    disabled={processing}
                    onClick={() =>
                      void run({ op: group.kind === 'pinned' ? 'unpin' : 'pin', key: group.key })
                    }
                  >
                    <Pin />
                    {group.kind === 'pinned' ? '取消保留' : '保留原文'}
                  </button>
                )}
              </div>
              <div className="dm-note dm-row">
                {selected.length} 条原文 · {fmt(group.tokens)}{' '}
                {group.summary && (
                  <>
                    <ArrowRight />
                    {fmt(group.after)}
                  </>
                )}{' '}
                Token（估算）
              </div>
              {group.bundle && group.kind !== 'summary' ? (
                <button
                  type="button"
                  className="dm-btn mb-3"
                  disabled={processing || !!queue}
                  onClick={async () => {
                    if (await run({ op: 'split', key: group.key })) choose(group.bundle?.[0]);
                  }}
                >
                  拆回 {group.bundle.length} 轮并取消整段保护
                </button>
              ) : (
                group.kind === 'eligible' &&
                !group.summary &&
                adjacent.length > 0 && (
                  <label className="dm-row mb-3">
                    向后合并
                    <select
                      className="dm-field"
                      value=""
                      disabled={processing || !!queue}
                      onChange={async (e) => {
                        const until = Number(e.target.value);
                        if (!until) return;
                        const next = await run({
                          op: 'bundle',
                          keys: more.slice(0, until).map((g) => g.key),
                        });
                        if (next) choose(next.groups[start].key);
                      }}
                    >
                      <option value="">只选本轮</option>
                      {adjacent.map((g, i) => (
                        <option key={g.key} value={i + 2}>
                          至 {mindNo(g.last)} · {i + 2} 轮
                        </option>
                      ))}
                    </select>
                  </label>
                )
              )}
              <p className="dm-content">
                {group.summary ??
                  (group.kind === 'recent'
                    ? '最近一轮或尚未完整收尾的片段，保留原文。'
                    : group.kind === 'pinned'
                      ? '此段受保护，分段压缩将跳过它。'
                      : group.kind === 'excluded'
                        ? '上下文已被编辑，不能安全替换。'
                        : '使用当前会话模型整理该轮对话正文，预览不会改变下次输入。')}
              </p>
              <div className="dm-row">
                {selected
                  .filter((r) => group.refs.includes(r.no))
                  .map((r) => (
                    <button key={r.id} type="button" className="dm-pill" onClick={() => locate(r)}>
                      {mindNo(r.no)}
                    </button>
                  ))}
              </div>
              <div className="dm-rule mt-3">
                <h3>起始原文</h3>
                <p className="dm-content">{selected[0]?.text}</p>
              </div>
              <div className="dm-row mt-4">
                <button type="button" onClick={() => locate(selected[0])}>
                  查看来源图
                  <ChevronRight />
                </button>
                {group.kind === 'summary' && (
                  <button
                    type="button"
                    className="dm-btn ml-auto"
                    disabled={processing || busy}
                    onClick={() => void run({ op: 'expand', key: group.key })}
                  >
                    恢复原文并锁定
                  </button>
                )}
                {group.kind === 'eligible' && (
                  <button
                    type="button"
                    className="dm-main ml-auto"
                    disabled={
                      processing ||
                      !!queue ||
                      (!busy && !!group.summary && group.after >= group.tokens)
                    }
                    onClick={() => {
                      choose(group.key);
                      void run({
                        op: busy ? 'queue' : group.summary ? 'apply' : 'preview',
                        key: group.key,
                      });
                    }}
                  >
                    {busy
                      ? '本轮后压缩'
                      : group.summary
                        ? group.after >= group.tokens
                          ? '无节省，保留原文'
                          : '确认压缩此段'
                        : '生成摘要预览'}
                  </button>
                )}
              </div>
            </section>
          </div>
          <p className="dm-note dm-row">
            <Info />
            模型：{data.model ?? '未选择'} · 生成摘要需要额度。只替换完整旧轮，不改变聊天记录。
            {!total && '暂无其他可压缩片段。'}
          </p>
          {state.error && <p role="alert">{state.error}</p>}
          {processing && (
            <p role="status" className="dm-row">
              <CircleCheck />
              正在核对片段…
              <button type="button" onClick={() => void run({ op: 'cancel' })}>
                取消
              </button>
            </p>
          )}
        </>
      )}
    </div>
  );
}
