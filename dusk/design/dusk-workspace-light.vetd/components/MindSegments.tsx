import { useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronRight,
  CircleCheck,
  Clock3,
  FileText,
  LockKeyhole,
  Minimize2,
  Moon,
  Pin,
  PinOff,
  Route,
  ShieldCheck,
  Sparkles,
  TriangleAlert,
} from 'lucide-react';
import { bands, digestSize, fmt, reduction, refId, spanOf } from './mindSample';

import { historyPosts, segmentOf, totals } from './traceSample';
import { SampleProjection } from './SampleProjection';

export type SessionPhase = 'idle' | 'cold' | 'busy' | 'error';
export function useSampleSegments(initial: string) {
  const [active, focus] = useState(1);
  const [pinned, pin] = useState<number[]>([]);
  const trace = initial === 'trace' || initial === 'sources';
  const [done, setDone] = useState<number[]>(trace ? [1, 2] : initial === 'segments' ? [2] : ['summary', 'recall', 'quote'].includes(initial) ? [1] : []);
  const [automatic, track] = useState<number[]>(trace ? [1, 2] : initial === 'summary' ? [1] : []);
  const [phase, setPhase] = useState<SessionPhase>(
    initial === 'cold' || initial === 'busy' || initial === 'error' ? initial : 'idle',
  );
  const [preview, setPreview] = useState<number>();
  const [message, setMessage] = useState(18);
  const [queued, queue] = useState<number>();
  const [policy, change] = useState(initial === 'summary' ? 'auto' : 'review');
  return { active, focus, pinned, pin, done, setDone, automatic, track, phase, setPhase, queued, queue, policy, change, preview, setPreview, message, setMessage };
}
export type Segments = ReturnType<typeof useSampleSegments>;

export function SegmentPane({
  view,
  read,
  locate,
}: {
  view: Segments;
  read: (query: string) => void;
  locate: (id: number) => void;
}) {
  const { active, focus, pinned, pin, done, setDone, automatic, track, phase, setPhase, queued, queue, policy, change } =
    view;
  const item = bands[active];
  const eligible = (i: number) => i > 0 && i < 3 && !done.includes(i) && !pinned.includes(i);
  const candidates = [1, 2].filter(eligible);
  const protectedRange = active === 0 || active === 3;
  const excluded = pinned.includes(active);
  const applied = done.includes(active);
  const pending = queued === active;
  const saved = reduction(done);
  const before = 82400 - saved;
  const delta = reduction([active]);
  const after = eligible(active) ? before - delta : before;
  const picked = segmentOf(view.message) === active ? view.message : item.ref;
  const original = historyPosts.find((post) => post.id === picked)!;
  const draft = view.preview === active && eligible(active);
  const cold = phase === 'cold';
  const busy = phase === 'busy';
  const fail = phase === 'error';
  const auto = policy === 'auto'||policy==='adaptive';
  const [confirm,setConfirm]=useState('');
  function status(i: number) {
    if (i === 0 || pinned.includes(i)) return '保留原文';
    if (i === 3) return '进行中';
    if (done.includes(i)) return '已压缩';
    if (queued === i) return '已排队';
    return policy === 'manual' ? '可压缩' : '建议压缩';
  }
  function press() {
    if (pending) {
      queue(undefined);
      return;
    }
    if (busy) {
      queue(active);
      return;
    }
    setPhase('idle');
    if (!draft) { view.setPreview(active); return; }
    view.setPreview(undefined);
    setDone([...done, active]);
  }
  function previewAuto() {
    const next = candidates[0];
    focus(next);
    if (view.preview === next) view.setPreview(undefined);
    track([...automatic, next]);
    setDone([...done, next]);
  }
  const advice = policy==='adaptive'?'达到 65% / 80% / 90% 时，最多处理 1 / 2 / 3 段，降至 60% 停止。':auto
    ? '由云深在每轮结束后判断，仅压缩已收尾的片段。'
    : policy === 'manual'
      ? '不会自动压缩。选择一个已结束的片段后手动执行。'
      : '云深找出已收尾的片段，由你确认是否压缩。';
  const footer = pending
    ? '已排队，不打断当前回复。开始前会重新检查范围。'
    : excluded
      ? '你已保留此段，云深会跳过它。'
      : protectedRange
        ? item.reason
        : applied
          ? `已减少 ${fmt(delta)} Token，原文可按编号查看。`
          : cold
            ? '会话已休眠。只唤醒并压缩，不会发送新消息。'
            : fail
              ? '唤醒失败，原文和工作状态未改变。可以重试。'
              : busy
                ? '正在回复。可以排队，当前轮次结束后再压缩。'
                : '仅改变下次发给模型的内容，聊天原文和工作状态保留。';
  return (
    <>
      <div className="scroll px-7 pt-5 pb-5">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span
              className={`grid size-10 shrink-0 place-items-center rounded-xl ${fail ? 'bg-clay text-rose' : cold || busy ? 'bg-bark text-pollen' : 'bg-thicket text-iris'}`}
            >
              {fail ? (
                <TriangleAlert size={19} />
              ) : cold ? (
                <Moon size={19} />
              ) : busy ? (
                <Clock3 size={19} />
              ) : (
                <Sparkles size={19} />
              )}
            </span>
            <div>
              <h3>
                {fail
                  ? '唤醒失败，未压缩'
                  : cold
                    ? '会话已休眠'
                    : pending
                      ? '已排队，等待本轮结束'
                      : busy
                        ? '云深正在回复'
                        : '自主分段压缩'}
              </h3>
              <p className="caption mt-0.5">
                {fail
                  ? '无法恢复上次会话。检查模型连接后，再重试当前片段。'
                  : cold
                    ? '以下为上次的建议。唤醒后先核对范围，不需要你发消息。'
                    : busy
                      ? '已完成的片段可以排队。正在生成的内容不会被截断。'
                      : advice}
                {confirm&&<span className="ml-2 text-primary">会将脱敏正文交给模型，按段消耗额度。<button className="inline" onClick={()=>{change(confirm);setConfirm('')}}>同意开启</button> · <button onClick={()=>setConfirm('')}>取消</button></span>}
                {policy==='auto' && phase === 'idle' && candidates.length > 0 && (
                  <button className="inline ml-1" onClick={previewAuto}>
                    演示下一轮
                    <ChevronRight size={12} />
                  </button>
                )}
              </p>
            </div>
          </div>
          <select
            aria-label="自主分段压缩策略"
            className="entry text-primary"
            value={policy}
            onChange={(e) => {const v=e.target.value;if(v==='adaptive'||v==='auto')setConfirm(v);else{setConfirm('');change(v)}}}
          >
            <option value="review">建议后确认</option>
            <option value="auto">自动压缩已收尾片段</option>
            <option value="adaptive">按窗口压力自动压缩</option>
            <option value="manual">仅手动压缩</option>
          </select>
        </div>
        <section className="paper mt-4 px-5 pt-4 pb-3.5" aria-label="分段时间线">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="caption">窗口占用</span>
            <strong className="text-[22px] leading-8">{fmt(before)}</strong>
            {eligible(active) && (
              <>
                <ArrowRight size={18} className="text-quiet" />
                <strong className="text-[22px] leading-8 text-primary">{fmt(after)}</strong>
              </>
            )}
            <span className="caption">/ 128,000 Token</span>
            <span className="ml-auto text-[13px] font-semibold text-[var(--ok)]">
              {eligible(active) ? `预计减少 ${fmt(delta)} Token` : saved ? `已减少 ${fmt(saved)} Token` : '此段保留原文'}
            </span>
          </div>
          <SampleProjection done={done} pinned={pinned} preview={view.preview} selected={picked} onPick={no => {
            view.setMessage(no);
            focus(segmentOf(no));
          }} />
          <div className="caption mt-1 flex justify-between">
            <span>模型看到 {fmt(totals(done).conversation)} Token　·　78 条原文　·　{done.length} 份摘要</span>
            <button className="inline" onClick={() => read(refId(picked))}>{refId(picked)}　{original.who}：{original.text.slice(0, 24)} ↗</button>
          </div>
        </section>
        <div className="split mt-5">
          <section aria-label="消息片段">
            <h3 className="mb-2 flex items-center justify-between">
              会话片段<span className="caption font-normal">{candidates.length} 段可压缩</span>
            </h3>
            {bands.map((row, i) => (
              <button key={row.title} aria-pressed={active === i} className="paper-row mb-1" onClick={() => focus(i)}>
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-[13px] font-semibold">{row.title}</strong>
                  <span
                    className={`tag ${i === 3 ? 'warn' : done.includes(i) ? 'ready' : i === 0 || pinned.includes(i) ? 'neutral' : ''}`}
                  >
                    {status(i)}
                  </span>
                </div>
                <p className="caption mt-1 flex justify-between">
                  <span>{spanOf(i)}</span>
                  <span>{fmt(done.includes(i) ? digestSize : row.size)} Token</span>
                </p>
              </button>
            ))}
          </section>
          <section className="paper p-4" aria-label="摘要与依据">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2">
                <FileText size={16} className="text-primary" />
                {applied ? '已生成的摘要' : protectedRange || excluded ? '保留原因' : '摘要预览'}
              </h3>
              {applied ? (
                <span className="tag ready">
                  <Check size={13} />
                  {automatic.includes(active) ? '云深自动压缩' : '已手动压缩'}
                </span>
              ) : (
                !protectedRange && (
                  <button
                    className="inline"
                    onClick={() => {
                      if (pending) queue(undefined);
                      if (draft) view.setPreview(undefined);
                      pin(excluded ? pinned.filter((i) => i !== active) : [...pinned, active]);
                    }}
                  >
                    {excluded ? <PinOff size={13} /> : <Pin size={13} />}
                    {excluded ? '取消保留' : '保留原文'}
                  </button>
                )
              )}
            </div>
            <p className="caption mt-1.5">{excluded ? '你要求保留完整原话，本次和之后的自动压缩都将跳过。' : item.reason}</p>
            <dl className="mt-3 space-y-2.5 border-t border-line/50 pt-3 text-[13px] leading-[1.65]">
              <div className="grid grid-cols-[60px_minmax(0,1fr)] gap-3">
                <dt className="text-muted">有效决定</dt>
                <dd>{item.fact} <button className="ref" onClick={()=>view.setMessage(item.ref)}>依据 {refId(item.ref)}</button></dd>
              </div>
              {item.proof && (
                <div className="grid grid-cols-[60px_minmax(0,1fr)] gap-3">
                  <dt className="text-muted">核验进度</dt>
                  <dd>{item.proof}</dd>
                </div>
              )}
              <div className="grid grid-cols-[60px_minmax(0,1fr)] gap-3">
                <dt className="text-muted">你的原话</dt>
                <dd>
                  “{original.text}”{' '}
                  <button className="ref ml-1" onClick={() => read(refId(picked))}>
                    {refId(picked)}
                  </button>
                </dd>
              </div>
            </dl>
            <div className="mt-3 flex items-center justify-between border-t border-line/50 pt-3">
              <span className="caption">
                {item.last - item.first + 1} 条原文
                {!protectedRange && !excluded ? ` → ${applied ? '' : '约 '}${fmt(digestSize)} Token 摘要` : ''}
              </span>
              <button className="inline" onClick={() => locate(picked)}>
                <Route size={14} />
                查看来源图
              </button>
            </div>
          </section>
        </div>
      </div>
      <div className="end-strip">
        <p role="status" className="caption flex max-w-[560px] items-center gap-2">
          {cold ? (
            <Moon size={15} />
          ) : fail ? (
            <TriangleAlert size={15} />
          ) : applied ? (
            <CircleCheck size={15} />
          ) : protectedRange ? (
            <LockKeyhole size={15} />
          ) : (
            <ShieldCheck size={15} />
          )}
          {footer}
        </p>
        {draft && <button className="inline" onClick={() => view.setPreview(undefined)}>放弃预览</button>}
        {applied && <button className="inline" onClick={() => {
          setDone(done.filter(i => i !== active));
          track(automatic.filter(i => i !== active));
          pin([...pinned, active]);
        }}>恢复原文并锁定</button>}
        {applied ? (
          <button className="action" onClick={() => read(refId(picked))}>
            按编号召回
            <ArrowRight size={15} />
          </button>
        ) : protectedRange || excluded ? (
          <button className="btn" disabled={!candidates.length} onClick={() => focus(candidates[0])}>
            {candidates.length ? '查看可压缩片段' : '暂无可压缩片段'}
          </button>
        ) : (
          <button className="action" onClick={press} disabled={queued !== undefined && !pending}>
            <Minimize2 size={15} />
            {pending
              ? '取消排队'
              : queued !== undefined
                ? '已有片段排队'
                : cold
                  ? '唤醒并压缩'
                  : fail
                    ? '重试压缩'
                    : busy
                      ? '本轮后压缩'
                      : draft ? '确认压缩此段' : '生成摘要预览'}
          </button>
        )}
      </div>
    </>
  );
}
