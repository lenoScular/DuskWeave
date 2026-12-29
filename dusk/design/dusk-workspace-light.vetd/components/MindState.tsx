import { useState } from 'react';
import { Link } from 'react-router';
import {
  ArrowUpRight,
  Check,
  ChevronRight,
  Circle,
  CircleCheck,
  CircleDot,
  Flag,
  History,
  ListChecks,
  LockKeyhole,
  LockKeyholeOpen,
  MoonStar,
  NotebookPen,
  Pencil,
  Pin,
  Plus,
  Sparkles,
} from 'lucide-react';
import { constraint, refId, safeText, taskGoal } from './mindSample';

export function useSampleWork() {
  const [goal, setGoal] = useState(taskGoal);
  const [locked, setLocked] = useState(true);
  const [todos, setTodos] = useState([
    { text: '区分网络、鉴权与额度三类错误', done: true },
    { text: '核对空状态和手动添加入口', done: true },
    { text: '核对窄窗口下的双栏提示', done: false },
    { text: '确认重试后仍保留已选模型', done: false },
  ]);
  const [note, writeNote] = useState('仅展示必要的错误信息。');
  const [changes,record]=useState<{before:string;after:string;at:string}[]>([]);
  function setNote(after:string){if(note!==after)record(rows=>[{before:note,after,at:new Date().toLocaleTimeString()},...rows].slice(0,40));writeNote(after)}
  const [decision, setDecision] = useState<'pending' | 'accepted' | 'ignored'>('pending');
  const progress = `${todos.filter((t) => t.done).length}/${todos.length}`;
  return { goal, setGoal, locked, setLocked, todos, setTodos, note, setNote, decision, setDecision, progress,changes };
}

export function WorkPane({
  work,
  recall,
  startReview,
}: {
  work: ReturnType<typeof useSampleWork>;
  recall: (id: number) => void;
  startReview: boolean;
}) {
  const { goal, setGoal, locked, setLocked, todos, setTodos, note, setNote, decision, setDecision, progress } = work;
  const [review, setReview] = useState(startReview);
  const [edit, setEdit] = useState<'goal' | 'note' | 'todo'>();
  const [text, setText] = useState('');
  const current = todos.findIndex((t) => !t.done);
  const history = decision !== 'pending';
  function reference(id: number) {
    return (
      <button className="ref" title="查看来源原文" onClick={() => recall(id)}>
        {refId(id)}
      </button>
    );
  }
  function editor() {
    return (
      <div className="mt-2">
        <textarea
          aria-label="编辑工作状态"
          autoFocus
          className="entry w-full resize-none"
          rows={2}
          maxLength={90}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <div className="mt-2 flex justify-end gap-2">
          <button className="btn" onClick={() => setEdit(undefined)}>
            取消
          </button>
          <button
            className="action"
            disabled={!text.trim()}
            onClick={() => {
              if (edit === 'goal') setGoal(text.trim());
              if (edit === 'note') setNote(text.trim());
              if (edit === 'todo') setTodos([...todos, { text: text.trim(), done: false }]);
              setEdit(undefined);
            }}
          >
            保存
          </button>
        </div>
      </div>
    );
  }
  if (review)
    return (
      <section className="p-5" aria-label="审阅工作状态">
        <button className="inline" onClick={() => setReview(false)}>
          <ChevronRight size={14} className="rotate-180" />
          工作状态
        </button>
        <h2 className="mt-4 flex items-center gap-2 text-lg">
          <History size={19} />
          {history ? '最近一次审阅' : '核对云深的修改'}
        </h2>
        <p className="caption mt-1">21:18 · 来自 {reference(78)}　仅影响本会话</p>
        <p className="caption mt-1">编号回查为交互提案。正式版可对照笔记修改前后内容。</p>
        <div className="mt-6 border-l-2 border-line pl-4">
          <h3>
            工作笔记 <span className="tag soft ml-2">补充细节</span>
          </h3>
          <div className="mt-3 rounded-xl bg-raised/50 p-3">
            <div className="caption">原笔记</div>
            <p className="mt-1 text-[13px]">{history && decision === 'accepted' ? '仅展示必要的错误信息。' : note}</p>
          </div>
          <div className="mt-2 rounded-xl bg-pine/75 p-3">
            <div className="flex items-center gap-1 text-xs text-cool">
              <Plus size={14} />
              建议改为
            </div>
            <p className="mt-1 font-medium text-cool">{safeText}</p>
          </div>
          <p className="caption mt-3">依据 {reference(18)} 的原话，避免把“必要信息”理解成完整的错误响应。</p>
        </div>
        <div className="result-box mt-6">
          <LockKeyhole size={16} className="mt-0.5" />
          <div>
            <b className="text-surface-foreground">{locked ? '目标已锁定' : '保留当前目标'}</b>
            <p className="mt-1">这次只改笔记，不修改目标和待办，也不写入长期记忆。</p>
          </div>
        </div>
        <div className="mt-6 flex items-center justify-end gap-2 border-t border-line/60 pt-4">
          {!history ? (
            <>
              <button
                className="btn"
                onClick={() => {
                  setDecision('ignored');
                  setReview(false);
                }}
              >
                保留原笔记
              </button>
              <button
                className="action"
                onClick={() => {
                  setNote(safeText);
                  setDecision('accepted');
                  setReview(false);
                }}
              >
                <Check size={15} />
                采纳修改
              </button>
            </>
          ) : (
            <span className="tag ready">{decision === 'accepted' ? '已采纳' : '已保留原笔记'}</span>
          )}
        </div>
      </section>
    );
  return (
    <section aria-label="本会话工作状态" className="p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-lg">工作状态</h2>
        <button className="inline" onClick={() => setReview(true)}>
          <History size={14} />
          变更记录
        </button>
      </div>
      <p className="caption mt-1">只跟随这场会话，压缩或切换模型后仍保留。</p>
      <section className="mt-4 rounded-[14px] border border-primary/20 bg-gradient-to-br from-stamp/55 to-surface p-3.5">
        <div className="flex items-center gap-2 text-primary">
          <Flag size={15} />
          <h3 className="text-[13px]">当前目标</h3>
          <button
            className="inline ml-auto"
            aria-pressed={locked}
            title={locked ? '禁止模型修改目标，点击解锁' : '锁定目标'}
            onClick={() => setLocked(!locked)}
          >
            {locked ? <LockKeyhole size={13} /> : <LockKeyholeOpen size={13} />}
            {locked ? '已锁定' : '锁定'}
          </button>
          <button
            className="icon-btn"
            aria-label="编辑目标"
            onClick={() => {
              setEdit('goal');
              setText(goal);
            }}
          >
            <Pencil size={14} />
          </button>
        </div>
        {edit === 'goal' ? editor() : <p className="mt-1 text-[16px] leading-6 font-semibold">{goal}</p>}
        <p className="caption mt-2 flex items-center gap-2">
          <Pin size={13} />
          {constraint}
          {reference(7)} <span className="tag soft">回查提案</span>
        </p>
      </section>
      <section className="mt-5">
        <div className="flex items-center gap-2">
          <ListChecks size={17} className="text-primary" />
          <h3>待办</h3>
          <span className="caption">{progress}</span>
          <button
            className="icon-btn ml-auto"
            aria-label="新增待办"
            onClick={() => {
              setText('');
              setEdit('todo');
            }}
          >
            <Plus size={16} />
          </button>
        </div>
        <div className="mt-1 mb-3 flex gap-1">
          {todos.map((t, i) => (
            <span key={i} className={`h-1 flex-1 rounded-full ${t.done ? 'bg-primary' : 'bg-line/50'}`} />
          ))}
        </div>
        {todos.map((todo, i) => (
          <button
            key={i}
            role="checkbox"
            aria-checked={todo.done}
            onClick={() => setTodos(todos.map((item, at) => (at === i ? { ...item, done: !item.done } : item)))}
            className={`flex min-h-9 w-full items-center gap-2.5 rounded-lg px-1 text-left text-[13px] hover:bg-raised/60 ${todo.done ? 'text-muted' : ''}`}
          >
            {todo.done ? (
              <CircleCheck size={16} className="text-[var(--ok)]" />
            ) : i === current ? (
              <CircleDot size={16} className="text-primary" />
            ) : (
              <Circle size={16} className="text-quiet" />
            )}
            <span className={todo.done ? 'line-through decoration-line' : ''}>{todo.text}</span>
            {i === current && <span className="tag ml-auto">进行中</span>}
          </button>
        ))}
        {edit === 'todo' && editor()}
      </section>
      <section className="mt-4 border-t border-line/60 pt-4">
        <div className="flex items-center gap-2">
          <NotebookPen size={16} className="text-primary" />
          <h3>工作笔记</h3>
          <button
            className="icon-btn ml-auto"
            aria-label="编辑笔记"
            onClick={() => {
              setEdit('note');
              setText(note);
            }}
          >
            <Pencil size={14} />
          </button>
        </div>
        {!!work.changes.length&&<details className="caption mt-2"><summary>修改记录 · {work.changes.length} 次</summary>{work.changes.map(r=><div key={r.at+r.after} className="my-2">{r.at} · {r.after===safeText?'采纳建议':'手动保存'}<p><del>{r.before}</del></p><p><ins>{r.after}</ins></p></div>)}</details>}
        {edit === 'note' ? (
          editor()
        ) : (
          <p className="mt-2 flex items-start gap-2 text-[13px]">
            <span className="min-w-0 flex-1">{note}</span>
            {reference(18)}
          </p>
        )}
        {!history ? (
          <button
            className="mt-4 flex w-full items-center gap-2 rounded-xl bg-thicket/70 p-3 text-left text-[13px] text-iris hover:bg-thicket"
            onClick={() => setReview(true)}
          >
            <Sparkles size={16} />
            云深建议补充 1 条笔记<span className="ml-auto font-semibold">审阅</span>
            <ChevronRight size={14} />
          </button>
        ) : (
          <p className="caption mt-3" role="status">
            {decision === 'accepted' ? '已采纳云深的修改' : '已保留原笔记'} · 仅本会话
          </p>
        )}
      </section>
      <Link className="mt-5 flex items-center gap-2 border-t border-line/60 pt-4 text-[13px] text-primary" to="/mind-dream">
        <MoonStar size={16} />
        项目记忆与做梦
        <ArrowUpRight className="ml-auto" size={15} />
      </Link>
    </section>
  );
}
