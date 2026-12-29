import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import {
  ArrowUp,
  ChartPie,
  ChevronRight,
  CircleCheck,
  FileText,
  FolderOpen,
  Hash,
  Layers3,
  ListChecks,
  Minimize2,
  MoonStar,
  Pencil,
  Quote,
  Route,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { useWorkspace } from '../frames/_layout';
import { ActivityToggle, ConversationActivity, type ActivityTab } from './ConversationActivity';
import { ConversationFilesTab } from './ConversationFilesTab';
import { BrowserMock, EmulatorMock } from './ConversationMocks';
import { ComposerModel } from './ComposerModel';
import { WindowMap } from './ComposerContext';
import { PartyStamp } from './PartyStamp';
import { RecallPane } from './MindRecall';
import { SegmentPane, useSampleSegments } from './MindSegments';
import { WorkPane, useSampleWork } from './MindState';
import { WorkTabs } from './WorkTabs';
import { MindTrace, type TracePoint } from './MindTrace';
import { historyPosts, segmentOf } from './traceSample';
import { bands, fmt, posts, reduction, refId, spanOf } from './mindSample';
import './mind.css';

type Page = 'window' | 'trace' | 'segments' | 'recall';
type Scene =
  'work' | 'memory' | 'changes' | 'segments' | 'cold' | 'busy' | 'error' | 'summary' | 'recall' | 'quote' | 'trace' | 'sources';
const tabs = [
  ['window', '窗口占用', ChartPie],
  ['segments', '分段压缩', Layers3],
  ['recall', '原文召回', Hash],
] as const;

export function MindSession({ scene }: { scene: Scene }) {
  const {
    folder,
    session,
    theme,
    leader,
    parties,
    chatOptions,
    chatModelFor,
    chooseChatModel,
    chooseReasoning,
    reasoningFor,
    manageSession,
  } = useWorkspace();
  const hasPane = scene === 'work' || scene === 'changes' || scene === 'memory';
  const [pane, setPane] = useState<ActivityTab | 'work' | undefined>(hasPane ? 'work' : undefined);
  const [review, setReview] = useState(scene === 'changes');
  const [workView, setWorkView] = useState(0);
  const [trace, setTrace] = useState<TracePoint>(
    scene === 'sources' ? { project: true, origin: 'files', id: 18 } : { project: false, origin: 'current', id: 18 },
  );
  const [page, setPage] = useState<Page | undefined>(
    hasPane || scene === 'quote'
      ? undefined
      : scene === 'recall'
        ? 'recall'
        : scene === 'trace' || scene === 'sources'
          ? 'trace'
          : 'segments',
  );
  const [query, setQuery] = useState('#0018–#0020');
  const [quoted, setQuoted] = useState<number[]>(scene === 'quote' ? [18, 19, 20] : []);
  const [draft, setDraft] = useState(scene === 'quote' ? '请对照这三条原话，逐项检查窄窗口方案。' : '');
  const [sent, setSent] = useState('');
  const [activity, setActivity] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const work = useSampleWork();
  const view = useSampleSegments(scene);
  const model = chatModelFor(leader);
  const saving = reduction(view.done);
  const quoteCost = historyPosts.filter((post) => quoted.includes(post.id)).reduce((sum, post) => sum + post.size, 0);
  function locate(id: number) {
    setTrace({ project: false, origin: 'current', id });
    view.setMessage(id);
    view.focus(segmentOf(id));
    setPage('trace');
  }
  function addToDraft(items: number[]) {
    setQuoted([...new Set([...quoted, ...items])]);
    setPage(undefined);
    requestAnimationFrame(() => input.current?.focus());
  }
  function read(value: string) {
    setQuery(value);
    setPage('recall');
  }
  function focusSegment(i: number) {
    view.focus(i);
    setPage('segments');
  }
  function showWork() {
    setReview(false);
    setWorkView(value => value + 1);
    setPane('work');
  }
  useEffect(() => {
    if (page && !dialog.current?.open) dialog.current?.showModal();
    if (!page) dialog.current?.close();
  }, [page]);
  useEffect(() => {
    if ((sent || quoted.length) && content.current) content.current.scrollTop = content.current.scrollHeight;
  }, [sent, quoted]);
  return (
    <div
      className="mind grid h-full grid-rows-[64px_minmax(0,1fr)]"
      style={{ gridTemplateColumns: pane ? 'minmax(0,1fr) min(446px,46%)' : 'minmax(0,1fr)' }}
    >
      <header className="col-span-full flex items-center gap-3 border-b border-line/65 px-7">
        <span className="flex items-center gap-2 text-muted">
          <FolderOpen size={16} />
          {folder?.name}
        </span>
        <ChevronRight size={14} className="text-quiet" />
        <button onClick={() => manageSession('rename', session.id)} className="flex items-center gap-2">
          {session.name}
          <Pencil size={13} className="text-quiet" />
        </button>
        <div className="ml-auto flex items-center gap-2">
          <button className="icon-btn" title="按编号召回原文" aria-label="按编号召回原文" onClick={() => read('')}>
            <Search size={17} />
          </button>
          <button
            className="btn"
            aria-pressed={pane === 'work'}
            onClick={() => (pane === 'work' ? setPane(undefined) : showWork())}
          >
            <ListChecks size={16} />
            工作状态　{work.progress}
          </button>
          <ActivityToggle id="mind-pane" open={!!pane} onToggle={() => (pane ? setPane(undefined) : showWork())} />
        </div>
      </header>
      <main className="flex min-h-0 min-w-0 flex-col overflow-hidden">
        <div ref={content} className="scroll flex-1 px-8 pt-7 pb-8">
          <div className="mx-auto max-w-[850px] space-y-6">
            <div className="forest-rule">
              <span>今天　·　21:16</span>
            </div>
            {view.done.length > 0 && (
              <div className="flex flex-col items-center gap-2">
                {view.done.map((i) => (
                  <button key={i} className="btn" onClick={() => focusSegment(i)}>
                    <Layers3 size={14} />
                    已压缩 · {bands[i].title}
                    <span className="caption">{spanOf(i)}</span>
                    <ChevronRight size={14} />
                  </button>
                ))}
              </div>
            )}
            {posts.slice(-3).map((message) => {
              const me = message.who === '我';
              return (
                <article key={message.id} className={`flex items-start gap-3 ${me ? 'flex-row-reverse' : ''}`}>
                  {me || !leader ? (
                    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-raised text-muted">我</span>
                  ) : (
                    <PartyStamp party={leader} />
                  )}
                  <div className={`min-w-0 ${me ? 'max-w-[79%]' : 'flex-1'}`}>
                    <div className={`mb-2 flex items-center gap-2.5 ${me ? 'flex-row-reverse' : ''}`}>
                      <strong>{message.who}</strong>
                      {!me && <span className="caption">传奇 · 会话主控</span>}
                      <time className="caption">{message.time}</time>
                      <button className="ref" title="按编号查看原文" onClick={() => read(refId(message.id))}>
                        {refId(message.id)}
                      </button>
                    </div>
                    <p className={me ? 'rounded-[14px] rounded-tr-sm bg-stamp/70 px-3.5 py-2.5 leading-6' : 'leading-6'}>
                      {message.text}
                    </p>
                    {!me && (
                      <div className="mt-3 space-y-2">
                        <button
                          type="button"
                          className="flex items-center gap-2 rounded-md text-xs text-muted hover:text-primary"
                          onClick={() => setActivity(!activity)}
                          aria-expanded={activity}
                        >
                          <CircleCheck size={14} className="text-[var(--ok)]" />
                          云深查阅了 3 条原文 · #0018 – #0020{' '}
                          <ChevronRight size={13} className={activity ? 'rotate-90' : ''} />
                        </button>
                        {activity && (
                          <div className="result-box flex-col">
                            <span>为核对错误处理要求，上轮查阅了约 196 Token。</span>
                            <button className="inline" onClick={() => read('#0018–#0020')}>
                              查看查阅记录
                              <ChevronRight size={13} />
                            </button>
                          </div>
                        )}
                        <button
                          className="paper mt-3 flex w-full items-center gap-3 p-3 text-left hover:bg-raised"
                          onClick={() => setPane('files')}
                        >
                          <span className="grid size-9 place-items-center rounded-[10px] bg-raised text-primary">
                            <FileText size={18} />
                          </span>
                          <span className="flex-1">
                            <span className="block text-[13px] font-semibold">交付说明.md</span>
                            <span className="caption">docs / 验收清单</span>
                          </span>
                          <ChevronRight size={15} className="text-muted" />
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
            <div className="flex flex-wrap items-center justify-center gap-3">
              {work.decision === 'pending' ? (
                <button
                  className="inline"
                  onClick={() => {
                    setReview(true);
                    setWorkView(value => value + 1);
                    setPane('work');
                  }}
                >
                  <Sparkles size={14} />1 条工作笔记待确认
                  <ChevronRight size={13} />
                </button>
              ) : (
                <span className="caption">工作笔记已核对</span>
              )}
              <span className="h-3 border-l border-line" />
              <button className="inline" onClick={() => focusSegment(1)}>
                <Layers3 size={14} />
                {saving ? `已节省 ${fmt(saving)} Token` : '查看分段压缩建议'}
                <ChevronRight size={13} />
              </button>
            </div>
            {sent && <p className="ml-auto w-fit rounded-control bg-stamp/70 px-4 py-3">{sent}</p>}
          </div>
        </div>
        <div className="mx-auto w-full max-w-[914px] shrink-0 px-8 pt-2 pb-6">
          <div className="mb-2 flex items-center justify-between gap-4 px-1">
            <button className="flex min-w-0 items-center gap-1.5 text-xs text-muted" onClick={showWork}>
              <ListChecks size={14} className="text-primary" />
              <span className="truncate">{work.todos.find((t) => !t.done)?.text ?? '待办已完成'}</span>
            </button>
            <Link className="inline" to="/mind-dream">
              <MoonStar size={14} />
              项目记忆
            </Link>
          </div>
          <div className={theme === 'light' ? 'dusk-composer-glass p-3.5' : 'paper p-3.5'}>
            {quoted.length > 0 && (
              <div className="mb-3 flex flex-wrap items-center gap-2 border-b border-line/60 pb-3">
                <Quote size={15} className="text-primary" />
                {quoted.map((id) => (
                  <span key={id} className="ref">
                    <button onClick={() => read(refId(id))} title={historyPosts.find((m) => m.id === id)?.text}>
                      {refId(id)}
                    </button>
                    <button aria-label={`取消引用 ${refId(id)}`} onClick={() => setQuoted(quoted.filter((n) => n !== id))}>
                      <X size={12} />
                    </button>
                  </span>
                ))}
                <span className="caption">仅下次发送 · 约 {quoteCost} Token</span>
                <button className="inline ml-auto" onClick={() => setQuoted([])}>
                  全部移除
                </button>
              </div>
            )}
            <textarea
              ref={input}
              className="block h-14 w-full resize-none bg-transparent px-1 py-0.5 outline-none placeholder:text-quiet focus-visible:outline-none"
              aria-label="消息草稿"
              placeholder="和云深说点什么，或用 @ 点名…"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
            <div className="flex items-center gap-2">
              <button className="btn" onClick={() => read('')}>
                <Hash size={15} />
                引用原文
              </button>
              <div className="ml-auto min-w-0">
                <ComposerModel
                  options={chatOptions}
                  selected={model}
                  level={model && reasoningFor(model)}
                  pick={chooseChatModel}
                  setLevel={(value) => model && chooseReasoning(model, value)}
                />
              </div>
              <button
                aria-label="上下文分析"
                className="inline rounded-lg px-1.5 py-2 hover:bg-raised"
                onClick={() => setPage('window')}
              >
                <ChartPie size={16} />
                {Math.round((82400 - saving) / 1280)}%
              </button>
              <button
                aria-label="模拟发送"
                className="grid size-8 shrink-0 place-items-center rounded-[11px] bg-primary text-primary-foreground"
                disabled={!draft.trim()}
                onClick={() => {
                  setSent(`${draft}　${quoted.map(refId).join(' ')}（演示）`);
                  setDraft('');
                  setQuoted([]);
                }}
              >
                <ArrowUp size={16} />
              </button>
            </div>
          </div>
        </div>
      </main>
      {pane && (
        <ConversationActivity<ActivityTab | 'work'>
          id="mind-pane"
          tab={pane}
          withWork
          onChange={(tab) => {
            setReview(false);
            setPane(tab);
          }}
          onClose={() => setPane(undefined)}
        >
          {pane === 'work' ? (
            <WorkTabs key={`${session.id}/${workView}`} startMemory={scene === 'memory' && workView === 0}>
              <WorkPane key={String(review)} work={work} recall={(id) => read(refId(id))} startReview={review} />
            </WorkTabs>
          ) : pane === 'files' ? (
            <ConversationFilesTab />
          ) : pane === 'browser' ? (
            <BrowserMock />
          ) : pane === 'emulator' ? (
            <EmulatorMock />
          ) : pane === 'design' ? (
            <div className="p-5">
              <Link to="/session-design" className="inline">
                打开设计画布
                <ChevronRight size={14} />
              </Link>
            </div>
          ) : (
            <div className="space-y-4 p-5">
              <h2>在场伙伴</h2>
              {parties
                .filter((p) => session.party.includes(p.id))
                .map((p) => (
                  <p key={p.id}>{p.name}</p>
                ))}
              <Link to="/invite" className="inline">
                邀请参与者
                <ChevronRight size={14} />
              </Link>
            </div>
          )}
        </ConversationActivity>
      )}
      <dialog
        className={`context-paper dusk-update-dialog ${page === 'trace'||page==='segments' ? 'trace-dialog' : ''}`}
        ref={dialog}
        aria-label="上下文分析"
        onCancel={() => setPage(undefined)}
      >
        <div className="dialog-head">
          <div className="mr-auto">
            <h2 tabIndex={-1} autoFocus className="flex items-center gap-2 font-display text-[25px] leading-8 outline-none">
              <ChartPie size={21} className="text-primary" />
              上下文分析
            </h2>
            <p className="caption mt-0.5">
              {session.name}　·　{view.phase === 'idle' ? '当前会话' : '上次统计 21:18'}
            </p>
          </div>
          <div className="group-tabs" role="group" aria-label="上下文视图">
            {tabs.map(([key, label, Icon]) => (
              <button
                key={key}
                aria-pressed={page === key || (key==='segments'&&page==='trace')}
                onClick={() => setPage(key)}
              >
                <Icon size={15} />
                {label}
              </button>
            ))}
          </div>
          <button className="icon-btn" aria-label="关闭上下文分析" onClick={() => setPage(undefined)}>
            <X size={18} />
          </button>
        </div>
        {page==='segments'&&<div className="flex shrink-0 items-center gap-2 border-b border-line px-6 py-2 text-xs">
          <button className="btn" aria-pressed="true" onClick={()=>setPage('segments')}>本会话</button>
          <button className="btn" aria-pressed="false" onClick={()=>{setTrace({project:true,origin:'files',id:18});setPage('trace')}}><Route size={14}/>项目历史</button>
          <span className="ml-auto text-muted">点选摘要依据，回看对应原话</span>
        </div>}
        {page === 'segments' && <SegmentPane view={view} read={read} locate={locate} />}
        {page === 'trace' && (
          <MindTrace
            point={trace}
            done={view.done}
            quoted={quoted}
            read={read}
            onPoint={(p) => {
              setTrace(p);
              if (p.origin === 'current') { view.focus(segmentOf(p.id)); view.setMessage(p.id); }
            }}
            openSegment={focusSegment}
            showWindow={() => setPage('window')}
            addToDraft={addToDraft}
          />
        )}
        {page === 'recall' && (
          <RecallPane initial={query} compacted={view.done} quoted={quoted} onAdd={addToDraft} locate={locate} />
        )}
        {page === 'window' && (
          <>
            <div className="scroll px-7 pt-2 pb-4">
              <WindowMap saved={saving} withMemory />
            </div>
            <div className="end-strip">
              <span className="caption">
                {view.done.length
                  ? `${view.done.length} 段已压缩，原文可按编号召回。`
                  : '先选择已结束的片段，再查看摘要与预估节省量。'}
              </span>
              <button className="action" onClick={() => setPage('segments')}>
                <Minimize2 size={15} />
                主动压缩
              </button>
            </div>
          </>
        )}
      </dialog>
    </div>
  );
}
