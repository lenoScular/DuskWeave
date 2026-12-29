import { useState } from 'react';
import { ArrowRight, Check, FileText, Hash, Info, Quote, Route, Search, ShieldCheck, X } from 'lucide-react';
import { fmt, refId } from './mindSample';
import { historyPosts as posts, segmentOf } from './traceSample';
import yun from '../assets/yunshen-avatar.jpg';

export function RecallPane({
  initial,
  compacted,
  quoted,
  onAdd,
  locate,
}: {
  initial: string;
  compacted: number[];
  quoted: number[];
  onAdd: (ids: number[]) => void;
  locate: (id: number) => void;
}) {
  const [query, setQuery] = useState(initial);
  const [ids, setIds] = useState<number[]>([]);
  const term = query.trim();
  const range = term.match(/^#?(\d+)(?:\s*[-–~至]\s*#?(\d+))?$/);
  const from = Number(range?.[1]);
  const to = Number(range?.[2] ?? from);
  const issue =
    term.startsWith('#') && !range
      ? '请输入消息编号，例如 #0018。'
      : from > to
        ? '结束编号要大于或等于起始编号。'
        : to - from >= 50
          ? '一次最多预览 50 条，请缩短区间。'
          : '';
  const matches = issue
    ? []
    : posts.filter((p) => (range ? p.id >= from && p.id <= to : !term || p.text.includes(term) || p.who.includes(term)));
  const selected = matches.filter((p) => ids.includes(p.id));
  const available = matches.filter((p) => !quoted.includes(p.id));
  const all = selected.length > 0 && selected.length === available.length;
  const partial = range && matches.length > 0 && matches.length < to - from + 1;
  function search(value: string) {
    setQuery(value);
    setIds([]);
  }
  function toggle(id: number) {
    setIds(ids.includes(id) ? ids.filter((n) => n !== id) : [...ids, id]);
  }
  return (
    <>
      <div className="scroll px-7 pt-5 pb-6">
        <div className="flex items-center gap-3">
          <label className="entry flex h-11 flex-1 items-center gap-2.5">
            <Search size={17} className="text-muted" />
            <input
              className="min-w-0 flex-1 bg-transparent text-sm"
              value={query}
              aria-label="编号、范围或关键词"
              placeholder="输入 #0018、#0018–#0020 或关键词"
              onChange={(e) => search(e.target.value)}
            />
            {query && (
              <button aria-label="清除检索条件" className="icon-btn" onClick={() => search('')}>
                <X size={15} />
              </button>
            )}
          </label>
          <span className="tag neutral">
            <ShieldCheck size={14} />
            仅在本会话查找
          </span>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <span className="caption">试试</span>
          {['#0018', '#0018–#0020', '密钥', '已选模型'].map((s) => (
            <button key={s} className="ref" onClick={() => search(s)}>
              {s}
            </button>
          ))}
        </div>
        <div className="mt-6 flex items-center justify-between">
          <h3 className="flex items-center gap-2">
            <FileText size={16} className="text-primary" />
            原始消息 <span className="caption font-normal">{matches.length} 条 · 按会话编号排列</span>
          </h3>
          {available.length > 0 && (
            <button className="inline" onClick={() => setIds(all ? [] : available.map((p) => p.id))}>
              {all ? '取消全选' : '全选本次结果'}
            </button>
          )}
        </div>
        {partial && <p className="mt-2 text-xs text-pollen">演示稿只收录了部分原文，未收录的编号不会被补写。</p>}
        <div className="paper mt-3 divide-y divide-line/50 overflow-hidden">
          {matches.map((post) => {
            const block = segmentOf(post.id);
            const added = quoted.includes(post.id);
            return (
              <div
                key={post.id}
                className={`relative flex items-start gap-3.5 px-5 py-4 hover:bg-raised/40 ${ids.includes(post.id) ? 'bg-raised/65' : ''}`}
              >
                <label
                  className="absolute inset-0 cursor-pointer"
                  htmlFor={`pick-${post.id}`}
                  aria-label={`选择 ${refId(post.id)}`}
                />
                <input
                  id={`pick-${post.id}`}
                  type="checkbox"
                  className="choice mt-1.5"
                  aria-label={`选中 ${refId(post.id)}`}
                  disabled={added}
                  checked={added || ids.includes(post.id)}
                  onChange={() => toggle(post.id)}
                />
                {post.who === '云深' ? (
                  <img src={yun} className="size-7 rounded-full object-cover" alt="" />
                ) : (
                  <span className="grid size-7 place-items-center rounded-full bg-stamp text-xs text-primary">我</span>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2.5">
                    <b>{post.who}</b>
                    <span className="ref">{refId(post.id)}</span>
                    <time className="caption">{post.time}</time>
                    {added ? (
                      <span className="tag ready">
                        <Check size={12} />
                        待引用
                      </span>
                    ) : compacted.includes(block) ? (
                      <span className="tag soft">来自摘要段</span>
                    ) : (
                      <span className="tag neutral">原文在窗口内</span>
                    )}
                    <span className="caption ml-auto">约 {post.size} Token</span>
                    <button
                      className="inline relative"
                      onClick={() => locate(post.id)}
                      aria-label={`在来源图定位 ${refId(post.id)}`}
                    >
                      <Route size={13} />
                      查看映射
                    </button>
                  </div>
                  <p className="mt-1.5 max-w-[46em] leading-6">{post.text}</p>
                </div>
              </div>
            );
          })}
          {!matches.length && (
            <div className="grid min-h-48 place-items-center p-6 text-center">
              <div>
                <Hash className="mx-auto mb-3 text-quiet" size={23} />
                <h3>{issue || '当前会话没有匹配的原文'}</h3>
                <p className="caption mt-1">检查编号和会话。没有原文时，不用摘要代替。</p>
                <button className="inline mt-3" onClick={() => search('#0018–#0020')}>
                  查看示例区间
                  <ArrowRight size={14} />
                </button>
              </div>
            </div>
          )}
        </div>
        <p className="caption mt-4 flex items-center gap-2">
          <Info size={14} />
          预览不会占用模型上下文。引用会附在下一条消息中，不展开旧摘要。
        </p>
      </div>
      <div className="end-strip">
        <span className="caption" role="status">
          已选 {selected.length} 条　·　预计增加{' '}
          <strong className="text-surface-foreground">{fmt(selected.reduce((n, p) => n + p.size, 0))} Token</strong>
        </span>
        <button className="action" disabled={!selected.length} onClick={() => onAdd(selected.map((p) => p.id))}>
          <Quote size={15} />
          引用到输入框{selected.length ? `（${selected.length}）` : ''}
        </button>
      </div>
    </>
  );
}
