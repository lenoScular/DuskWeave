import { type MindWork, mindNo } from '@shared/mind';
import {
  ArrowUpRight,
  Check,
  Circle,
  CircleCheck,
  Flag,
  ListChecks,
  LockKeyhole,
  LockKeyholeOpen,
  MoonStar,
  NotebookText,
  Plus,
  Sparkles,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { useMind } from './useMind';
import './mind.css';

export function WorkState({ id, onMemory }: { id: string; onMemory?: () => void }) {
  const { data, run, waiting, error } = useMind(id);
  const [draft, setDraft] = useState<MindWork>();
  const [item, setItem] = useState('');
  const [message, setMessage] = useState('');
  const [ref, setRef] = useState('');
  const work = draft ?? data?.state.work;
  if (!data || !work)
    return (
      <p className="p-5 text-sm" role="status">
        {error || '正在读取工作状态…'}
      </p>
    );
  const update = (patch: Partial<MindWork>) => {
    setDraft({ ...work, ...patch });
    setMessage('');
  };
  const done = work.todos.filter((t) => t.done).length;
  const suggestion = data.state.suggestion;
  const locked = waiting || data.pending;
  const refs = ref.trim()
    ? ref
        .trim()
        .split(/[\s,，]+/)
        .map((value) => Number(value.replace(/^#/, '')))
    : [];
  const valid = refs.every((n) => data.rows.some((r) => r.no === n));
  return (
    <div className="dm dm-work p-5">
      <div className="dm-row">
        <h2>工作状态</h2>
        <span className="dm-pill ml-auto">{draft ? '未保存' : '本会话'}</span>
      </div>
      <p className="dm-note">独立于历史摘要保存，下次请求时带入。切换模型后保留。</p>
      <section className="dm-box">
        <div className="dm-row">
          <h3>
            <Flag />
            当前目标
          </h3>
          <button
            type="button"
            aria-pressed={work.locked}
            className="ml-auto"
            onClick={() => update({ locked: !work.locked })}
          >
            {work.locked ? (
              <>
                <LockKeyhole />
                已锁定
              </>
            ) : (
              <>
                <LockKeyholeOpen />
                锁定
              </>
            )}
          </button>
        </div>
        <textarea
          className="dm-field mt-2"
          rows={2}
          aria-label="当前目标"
          maxLength={400}
          placeholder="这场会话要完成什么？"
          value={work.goal}
          disabled={work.locked || waiting}
          onChange={(e) => update({ goal: e.target.value })}
        />
      </section>
      <section className="dm-rule">
        <div className="dm-row">
          <h3>
            <ListChecks />
            待办
          </h3>
          <small>
            {done}/{work.todos.length}
          </small>
        </div>
        <div className="dm-progress">
          <i style={{ width: `${(100 * done) / Math.max(1, work.todos.length)}%` }} />
        </div>
        {work.todos.map((t, i) => (
          <div className="dm-row mb-2" key={t.text}>
            <button
              type="button"
              role="checkbox"
              aria-checked={t.done}
              className="min-w-0 flex-1 text-left"
              onClick={() =>
                update({ todos: work.todos.map((x, j) => (j === i ? { ...x, done: !x.done } : x)) })
              }
            >
              {t.done ? <CircleCheck /> : <Circle />}
              <span className={t.done ? 'line-through opacity-60' : ''}>{t.text}</span>
            </button>
            <button
              type="button"
              aria-label={`删除待办 ${t.text}`}
              onClick={() => update({ todos: work.todos.filter((_, j) => j !== i) })}
            >
              <X />
            </button>
          </div>
        ))}
        <form
          className="dm-row"
          onSubmit={(e) => {
            e.preventDefault();
            if (
              item.trim() &&
              work.todos.length < 30 &&
              !work.todos.some((t) => t.text === item.trim())
            ) {
              update({ todos: [...work.todos, { text: item.trim(), done: false }] });
              setItem('');
            }
          }}
        >
          <input
            className="dm-field min-w-0 flex-1"
            placeholder="添加待办，按回车确认"
            maxLength={300}
            value={item}
            onChange={(e) => setItem(e.target.value)}
          />
          <button
            type="submit"
            aria-label="新增待办"
            disabled={!item.trim() || work.todos.length >= 30}
          >
            <Plus />
          </button>
        </form>
      </section>
      <section className="dm-rule">
        <h3>
          <NotebookText />
          工作笔记
        </h3>
        <textarea
          className="dm-field mt-3"
          aria-label="工作笔记"
          value={work.note}
          placeholder="记录决定、约束和待查事项…"
          rows={4}
          maxLength={2400}
          onChange={(e) => update({ note: e.target.value })}
        />
        <div className="dm-row mt-3">
          <button
            type="button"
            disabled={locked || !!draft || !data.rows.length}
            title="由当前模型读取最近 8 条正文生成建议，消耗额度"
            onClick={() => void run({ op: 'suggest' })}
          >
            <Sparkles />
            生成笔记建议
          </button>
          <button
            className="dm-main ml-auto"
            type="button"
            aria-label="保存工作状态"
            disabled={!draft || locked}
            onClick={async () => {
              if (await run({ op: 'work', work })) {
                setDraft(undefined);
                setMessage('已保存，下一轮生效。');
              }
            }}
          >
            <Check />
            保存
          </button>
        </div>
        {suggestion && (
          <div className="dm-box mt-3">
            <h3>修改前 · 已保存</h3>
            <p className="dm-content">{data.state.work.note || '空笔记'}</p>
            <h3>建议修改 · 采纳后生效</h3>
            <p className="dm-content">{suggestion}</p>
            <div className="dm-row">
              <button type="button" disabled={locked} onClick={() => void run({ op: 'dismiss' })}>
                保留原笔记
              </button>
              <button
                type="button"
                className="dm-btn"
                disabled={locked || !!draft}
                onClick={() => void run({ op: 'adopt' })}
              >
                采纳修改
              </button>
            </div>
          </div>
        )}
        {!!data.state.changes?.length && (
          <details className="mt-3">
            <summary className="cursor-pointer text-xs">
              修改记录 · 最近 {data.state.changes.length} 次
            </summary>
            {data.state.changes.map((change, i) => (
              <details
                key={`${change.at}-${change.from}-${change.after.slice(0, 32)}`}
                className="dm-rule"
              >
                <summary className="cursor-pointer">
                  {change.from === 'manual' ? '手动保存' : `采纳建议 · ${change.model ?? '模型'}`} ·{' '}
                  {new Date(change.at).toLocaleString()} {i === 0 ? ' · 最新' : ''}
                </summary>
                <small>修改前</small>
                <p className="dm-content">{change.before || '空笔记'}</p>
                <small>修改后</small>
                <p className="dm-content">{change.after || '空笔记'}</p>
              </details>
            ))}
            <small>只保留最近 40 次脱敏修改，不随笔记发给模型。</small>
          </details>
        )}
      </section>
      {data.library && (
        <section className="dm-rule">
          <div className="dm-row">
            <h3>
              <MoonStar />
              项目记忆
            </h3>
            {onMemory && (
              <button className="ml-auto" type="button" onClick={onMemory}>
                做梦与整理
                <ArrowUpRight />
              </button>
            )}
          </div>
          <p className="dm-note">只有主动选入的笔记才参与项目整理。</p>
          <input
            className="dm-field"
            placeholder={`来源编号（可选），如 ${mindNo(data.rows.at(-1)?.no ?? 1)}`}
            value={ref}
            onChange={(e) => setRef(e.target.value)}
          />
          {!valid && <small>请输入当前会话中的编号，多个用逗号分隔。</small>}
          <button
            type="button"
            className="dm-btn mt-2"
            disabled={locked || !!draft || !work.note.trim() || !valid}
            onClick={async () => {
              if (await run({ op: 'collect', refs: [...new Set(refs)] })) {
                setRef('');
                setMessage('已加入待整理笔记，尚未发布。');
              }
            }}
          >
            将笔记加入整理范围
          </button>
          {data.state.newVersion && (
            <button type="button" className="dm-btn mt-2" onClick={() => void run({ op: 'sync' })}>
              载入已发布的 v{data.state.newVersion}
            </button>
          )}
        </section>
      )}
      <p role="status" className="dm-note">
        {error || (locked ? '正在处理…' : message)}
      </p>
    </div>
  );
}
