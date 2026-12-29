import { useState, type ReactNode } from 'react';
import {
  ArrowDownRight,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  FileText,
  FolderClock,
  Hash,
  History,
  Info,
  Layers3,
  LocateFixed,
  MessageSquareText,
  Quote,
  Search,
  X,
} from 'lucide-react';
import { bands, digestSize, fmt, refId, spanOf } from './mindSample';
import { archive, historyPosts, segmentOf, sourceHits, totals } from './traceSample';
import { TraceDiagram, type TracePoint } from './TraceDiagram';
import { SampleProjection } from './SampleProjection';
import './trace.css';

export type { TracePoint } from './TraceDiagram';
type Props = {
  point: TracePoint;
  done: number[];
  quoted: number[];
  onPoint: (point: TracePoint) => void;
  openSegment: (index: number) => void;
  read: (query: string) => void;
  showWindow: () => void;
  addToDraft: (items: number[]) => void;
};

// 摘要中的明示依据。落在区间内不等于该句原话已发给模型。
const citations: Record<number, [number, string][]> = {
  1: [
    [18, '错误提示不得包含密钥，地址只保留域名。'],
    [19, '断网保留输入；鉴权失败引导至服务设置。'],
    [20, '额度不足时停止请求，提供用量入口。'],
    [48, '已核对三类提示，尚未连接真实服务。'],
  ],
  2: [
    [52, '没有可选模型时保留手动添加。'],
    [53, '重新拉取目录只补入新模型。'],
    [54, '搜索无结果时提供清空筛选。'],
    [64, '桌面稿已核对，真实重试仍待验证。'],
  ],
};

function Lookup({ project, select }: { project: boolean; select: Props['onPoint'] }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const hits = sourceHits(query, project);
  function choose(p: (typeof hits)[number]) {
    select({ id: p.id, origin: p.origin, project: p.origin !== 'current' });
    setOpen(false);
    setQuery('');
  }
  return (
    <div
      className="tr-search"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.preventDefault();
          e.stopPropagation();
          setOpen(false);
        }
      }}
    >
      <Search size={15} />
      <input
        value={query}
        placeholder="搜 #0018 或关键词"
        aria-label="在来源图查找"
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && hits.length) choose(hits[0]);
        }}
      />
      {query && (
        <button
          aria-label="清空来源搜索"
          onClick={() => {
            setQuery('');
            setOpen(false);
          }}
        >
          <X size={13} />
        </button>
      )}
      {open && query.trim() && (
        <div className="tr-hits">
          <p>
            {project ? '本项目' : '本会话'}　·　{hits.length ? `匹配 ${hits.length} 条` : '未找到原文，请检查编号或范围'}
          </p>
          {hits.map((hit) => (
            <button key={`${hit.origin}:${hit.id}`} onClick={() => choose(hit)}>
              <strong>
                {hit.name}　{refId(hit.id)}
              </strong>
              <span>
                {hit.who}：{hit.text}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Pair({
  heading,
  hint,
  action,
  left,
  right,
}: {
  heading: ReactNode;
  hint: ReactNode;
  action?: ReactNode;
  left: ReactNode;
  right: ReactNode;
}) {
  return (
    <section className="tr-pair" aria-label="来源对照">
      <div className="tr-pair-title">
        <h3>{heading}</h3>
        <div className="tr-equation">{hint}</div>
        {action}
      </div>
      <div className="tr-compare">
        <div>{left}</div>
        <div>{right}</div>
      </div>
    </section>
  );
}

function Selection({
  point,
  done,
  quoted,
  select,
  openSegment,
  addToDraft,
  read,
  showWindow,
}: Props & { select: Props['onPoint'] }) {
  const { project, origin, id } = point;
  const local = (n: number) => select({ project: false, origin: 'current', id: n });
  if (origin === 'fixed')
    return (
      <Pair
        heading={
          <>
            <FileText size={17} />
            系统与工具
          </>
        }
        hint="7,304 Token · 无历史消息来源"
        action={
          <button className="inline" onClick={showWindow}>
            查看窗口占用
            <ArrowUpRight size={14} />
          </button>
        }
        left={
          <>
            <h4>
              <Eye size={15} />
              模型看到的
            </h4>
            <p>系统提示 2,700　·　工具定义 3,900　·　技能目录 704</p>
            <p>这些固定内容来自当前环境的配置，不进入会话压缩。</p>
          </>
        }
        right={
          <>
            <h4>
              <Info size={15} />
              为什么没有连线？
            </h4>
            <p>这部分并非从聊天中提取。项目里的历史经验单独列在「项目记忆」中。</p>
            <button className="inline" onClick={() => select({ project: true, origin: 'team', id: 2 })}>
              追溯项目记忆
              <ArrowRight size={14} />
            </button>
          </>
        }
      />
    );
  const old = archive.find((a) => a.origin === origin);
  if (old) {
    const sent = !!old.tokens;
    const source = old.rows.find((p) => p.id === id) ?? old.rows[0];
    return (
      <Pair
        heading={
          <>
            <BookOpen size={17} />
            {old.rule}
          </>
        }
        hint={sent ? `项目记忆　/　${fmt(old.tokens)} Token` : '仅保存在历史中'}
        action={
          <span className={`tag ${sent ? 'ready' : 'neutral'}`}>
            {sent ? <Eye size={13} /> : <EyeOff size={13} />}
            {sent ? '本轮带入规则' : '本轮未带入'}
          </span>
        }
        left={
          <>
            <h4>{sent ? '模型看到的 · 项目规则节选' : '模型看不到这段历史'}</h4>
            <p>{old.body || '这场会话没有内容入选本轮项目记忆，也没有单独召回原话。'}</p>
            <p className="caption">
              {sent ? '来自已确认的项目记忆。模型没有收到这场会话的全部原文。' : '查看历史不会把它发送给模型。'}
            </p>
          </>
        }
        right={
          <>
            <h4>
              <History size={15} />
              {old.name} · {old.day}
            </h4>
            <div className="tr-refs">
              {old.rows.map((p) => (
                <button key={p.id} aria-pressed={source.id === p.id} onClick={() => select({ ...point, id: p.id })}>
                  {refId(p.id)}
                </button>
              ))}
            </div>
            <p>
              <b>{source.who}</b>　{source.time}　{source.text}
            </p>
          </>
        }
      />
    );
  }
  const index = segmentOf(id);
  const band = bands[index];
  const item = historyPosts[id - 1];
  const compact = done.includes(index);
  const seen = citations[index]?.some(([n]) => n === id);
  const total = totals(done);
  if (project)
    return (
      <Pair
        heading={
          <>
            <MessageSquareText size={16} />
            桥边初会
          </>
        }
        hint={`本会话　·　${fmt(total.conversation)} Token`}
        action={
          <button className="inline" onClick={() => local(id)}>
            展开本会话
            <ArrowRight size={14} />
          </button>
        }
        left={
          <>
            <h4>
              <Eye size={15} />
              模型看到的
            </h4>
            <p>
              {done.length} 份摘要和 {total.direct} 条未压缩消息。其余 {78 - total.direct} 条只通过摘要参与本次输入。
            </p>
          </>
        }
        right={
          <>
            <h4>按片段展开</h4>
            <div className="tr-refs">
              {bands.map((b, i) => (
                <button key={i} onClick={() => local(b.ref)}>
                  {b.title}
                </button>
              ))}
            </div>
            <p className="caption">消息编号仅在「桥边初会」内有效。</p>
          </>
        }
      />
    );

  const near = [id - 1, id, id + 1].filter((n) => n >= band.first && n <= band.last);
  return (
    <Pair
      heading={
        <>
          <span className={`tag ${compact ? '' : 'ready'}`}>{compact ? `摘要 0${index}` : '原文直达'}</span>
          {band.title}
        </>
      }
      hint={
        <>
          {spanOf(index)}
          <span className="tr-rule" />
          {fmt(band.size)}
          {compact && (
            <>
              <ArrowRight size={14} />
              <b>{fmt(digestSize)}</b>
            </>
          )}{' '}
          Token
          {compact && (
            <em>
              <ArrowDownRight size={13} />
              {((1 - digestSize / band.size) * 100).toFixed(1)}%
            </em>
          )}
        </>
      }
      action={
        <button className="inline" onClick={() => openSegment(index)}>
          {compact ? '查看分段摘要' : '查看分段状态'}
          <ArrowUpRight size={15} />
        </button>
      }
      left={
        <>
          <h4>
            <Eye size={15} />
            {compact ? '模型看到的 · 摘要节选' : '模型看到的 · 原文'}
            <span className="tr-aside">{compact ? '点句子定位依据' : '未经过摘要'}</span>
          </h4>
          {compact ? (
            <div className="tr-cites">
              {citations[index].map(([n, text]) => (
                <button key={n} onClick={() => local(n)} aria-pressed={id === n}>
                  <span>{text}</span>
                  <code>
                    {refId(n)}
                    <ChevronRight size={12} />
                  </code>
                </button>
              ))}
            </div>
          ) : (
            <div className="tr-cites">
              {near.map((n) => (
                <button key={n} onClick={() => local(n)} aria-pressed={n === id}>
                  <span className="truncate">{historyPosts[n - 1].text}</span>
                  <code>
                    {refId(n)}
                    <ChevronRight size={12} />
                  </code>
                </button>
              ))}
            </div>
          )}
        </>
      }
      right={
        <>
          <h4>
            <MessageSquareText size={15} />
            来源原文 <strong>{refId(id)}</strong>
            <span className="tr-aside">桥边初会</span>
            <span className="tr-step">
              <button aria-label="上一条原文" disabled={id === 1} onClick={() => local(id - 1)}>
                <ChevronLeft size={15} />
              </button>
              <button aria-label="下一条原文" disabled={id === 78} onClick={() => local(id + 1)}>
                <ChevronRight size={15} />
              </button>
            </span>
          </h4>
          <div className="tr-by">
            <b>{item.who}</b>
            {item.time}
            <span>{!compact ? '本轮带入原话' : seen ? '摘要依据 · 本轮只带入摘要' : '归入该段 · 节选未直接引用'}</span>
          </div>
          <blockquote>{item.text}</blockquote>
          <div className="tr-ops">
            <button className="inline" onClick={() => read(refId(id))}>
              <Hash size={13} />
              在原文召回中查看
            </button>
            <button className="btn" disabled={quoted.includes(id)} onClick={() => addToDraft([id])}>
              <Quote size={14} />
              {quoted.includes(id) ? '已在草稿中' : '引用到草稿'}
            </button>
          </div>
        </>
      }
    />
  );
}

function RuleMap({point, select}: {point: TracePoint; select: Props['onPoint']}) {
  return <section aria-label="项目记忆来源" className="paper overflow-x-auto p-4">
    <p className="caption mb-3">本会话带入 {archive.filter(a => a.tokens).length} 条已发布规则，不会带入整场历史。</p>
    <div className="grid min-w-[520px] grid-cols-[74px_repeat(3,minmax(0,1fr))] gap-2 text-[13px]">
      <div className="grid grid-rows-3 items-center gap-1 text-muted"><b>带入规则</b><b>项目记忆</b><b>来源会话</b></div>
      {archive.map(a => <button key={a.origin} className="grid grid-rows-3 items-stretch gap-1 rounded-xl border border-line p-1 aria-pressed:border-primary hover:bg-raised"
        aria-pressed={point.origin === a.origin} onClick={() => select({project:true,origin:a.origin,id:a.rows[0].id})}>
        <span className="flex items-center justify-center rounded-lg bg-raised p-2">{a.tokens ? a.rule : '—'}</span>
        <span className={`flex items-center justify-center p-2 ${a.tokens?'text-cool':'text-muted'}`}>{a.tokens ? '已带入 1 条规则' : '未带入'}</span>
        <b className="rounded-lg bg-stamp p-2 text-primary">{a.name}</b>
      </button>)}
    </div>
  </section>;
}

export function MindTrace(props: Props) {
  const { point, done, onPoint } = props;
  const { project } = point;
  const [trail, setTrail] = useState<TracePoint[]>([]);
  const [help, setHelp] = useState(false);
  const [flow, showFlow] = useState(false);
  const total = totals(done);
  const percentage = (total.window / 1280).toFixed(1);
  function select(next: TracePoint) {
    if (point.id === next.id && point.origin === next.origin && project === next.project) return;
    setTrail([...trail.slice(-31), point]);
    onPoint(next);
  }
  function scope(across: boolean) {
    if (project === across) return;
    if (across) select({ project: true, origin: 'files', id: 18 });
    else
      select(
        [...trail].reverse().find((p) => !p.project && p.origin === 'current') ?? {
          project: false,
          origin: 'current',
          id: 18,
        },
      );
  }
  return (
    <div className="tr-body scroll">
      <div className="tr-top">
        <div className="group-tabs" aria-label="查看范围" role="group">
          <button aria-pressed={!project} onClick={() => scope(false)}>
            <MessageSquareText size={15} />
            本会话
          </button>
          <button aria-pressed={project} onClick={() => scope(true)}>
            <FolderClock size={15} />
            项目历史
          </button>
        </div>
        <Lookup key={String(project)} project={project} select={select} />
        <div className="tr-usage">
          <div>
            <span>本轮输入预览</span>
            <strong>{fmt(total.window)} / 128,000 Token</strong>
          </div>
          <div className="tr-meter">
            <i style={{ width: `${percentage}%` }} />
          </div>
          <b>{percentage}%</b>
        </div>
      </div>
      <div className="tr-plot">
        {project ? (flow ? <TraceDiagram point={point} done={done} select={select} /> : <RuleMap point={point} select={select} />) : (
          <SampleProjection selected={point.id} done={done} onPick={id=>select({project:false,origin:'current',id})}/>
        )}
        <div className="tr-note flex-wrap">
          <span>
            <LocateFixed size={14} />
            {project ? flow ? '流线提案 · 虚线框表示未带入。' : '点选来源会话，核对规则与原话。' : '点色块看来源，点下方小格反查每条原文。'}
          </span>
          {project && <button aria-pressed={flow} onClick={() => showFlow(!flow)}>{flow ? '返回规则列' : '查看流线提案'}</button>}
          <button onClick={() => setHelp(!help)} aria-expanded={help}>
            <Info size={13} />
            怎么看图
          </button>
          <button
            className="tr-back"
            disabled={!trail.length}
            onClick={() => {
              onPoint(trail[trail.length - 1]);
              setTrail(trail.slice(0, -1));
            }}
          >
            <ArrowLeft size={13} />
            返回上次定位
          </button>
        </div>
        {help && (
          <div className="tr-guide">
            <Layers3 size={17} />
            <p>
              {project ? '先看带入的规则，再看来源会话。查看历史不会把原文发给模型；不同会话的相同编号不能互换。'
                : '模型看到 → 分段 → 分段投影。前两轨共用非线性比例；底部默认一格一条可读消息，也能切换到每段一格。只有生效内容计入上轨。'}
            </p>
            <button aria-label="收起读图说明" onClick={() => setHelp(false)}>
              <X size={15} />
            </button>
          </div>
        )}
      </div>
      <Selection {...props} select={select} />
    </div>
  );
}
