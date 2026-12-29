import { useState } from 'react';
import { Link } from 'react-router';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  BookOpenText,
  Check,
  ChevronRight,
  CircleCheck,
  Clock3,
  FileText,
  FolderOpen,
  GitCommitHorizontal,
  History,
  Info,
  Layers3,
  LockKeyhole,
  MoonStar,
  NotebookText,
  Pin,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  TriangleAlert,
} from 'lucide-react';
import { useWorkspace } from '../frames/_layout';
import { ModelTabs } from './Models';
import { posts, refId, safeText } from './mindSample';
import forest from '../assets/dusk-forest.svg';
import './mind.css';

const notes = [
  {
    title: '连接错误的脱敏规则',
    kind: '新增',
    preview: '错误提示不能出现密钥。',
    before: '',
    after: safeText,
    why: '你明确要求隐藏密钥。把这条要求整理为规则，不保存错误响应本身。',
    source: 18,
    evidence: '用户明确要求 · 不推断代码已实现',
    section: '隐私与安全',
  },
  {
    title: '模型目录的拉取行为',
    kind: '修订',
    preview: '新模型只加入可选区。',
    before: '拉取服务目录后，将新增模型全部启用。',
    after: '新拉取的模型只进入可选区，已选列表保持不变。空列表保留手动添加。',
    why: '旧记忆与最新对话和提交不一致。保留已选列表，避免覆盖用户选择。',
    source: 52,
    evidence: 'd7ca6506 · 可选与已选模型分区展示',
    section: '模型配置',
  },
  {
    title: '失败后的重试条件',
    kind: '冲突',
    preview: '额度不足时不要自动重试。',
    before: '网络和额度错误均允许自动重试一次。',
    after: '断网可由用户手动重试；额度不足或鉴权失败时不自动重试。',
    why: '已有笔记和用户原话冲突。尚未核实实现，不能自动覆盖原规则。',
    source: 20,
    evidence: '未找到对应提交 · 需要你判断',
    section: '错误恢复',
  },
  {title:'模型目录默认不启用',kind:'重复',preview:'保留手动选择的模型。',before:'保留手动选择的模型。',after:'保留手动选择的模型。',why:'与已有规则完全一致，跳过即可。',source:52,evidence:'已存在同文规则',section:'模型配置'},
];
const oldPages = [
  { name: 'v12', time: '昨天 02:04', reason: '补充失败重试规则', values: ['', notes[1].before, notes[2].before] },
  { name: 'v11', time: '周一 21:26', reason: '归档模型配置规则', values: ['', notes[1].before, ''] },
];
type Mode = 'dream' | 'review' | 'library';
type Decision = 'accept' | 'stay' | 'later';

function Source({ index }: { index: number }) {
  const n = notes[index];
  const source = posts.find((p) => p.id === n.source)!;
  return (
    <div className="mt-3 rounded-xl bg-raised/55 p-3.5">
      <p className="caption flex items-center gap-2">
        <FileText size={14} />
        桥边初会　·　我 <span className="ref">{refId(n.source)}</span>
        <time>{source.time}</time>
      </p>
      <p className="mt-2 text-[13px] leading-[1.7]">“{source.text}”</p>
      <div className="caption mt-2.5 flex items-center gap-2 border-t border-line/55 pt-2.5">
        {index === 1 ? <GitCommitHorizontal size={15} /> : index === 2 ? <TriangleAlert size={15} /> : <Pin size={14} />}
        {n.evidence}
      </div>
    </div>
  );
}

export function MindDream({ initial }: { initial: Mode }) {
  const { folder } = useWorkspace();
  const [mode, setMode] = useState(initial);
  const [scheduled, schedule] = useState(false);
  const [time, setTime] = useState('02:00');
  const [idle, setIdle] = useState('30');
  const [source, setSource] = useState<number>();
  const [include, setInclude] = useState([0, 1, 2, 3]);
  const [stage, setStage] = useState<'ready' | 'run' | 'failed' | 'draft'>(initial === 'dream' ? 'ready' : 'draft');
  const [picked, pick] = useState(1);
  const [verdicts, decide] = useState<Decision[]>(
    initial === 'library' ? ['accept', 'accept', 'later','later'] : ['later', 'later', 'later','later'],
  );
  const [versions, setVersions] = useState(() =>
    initial !== 'library'
      ? oldPages
      : [
          {
            name: 'v13',
            time: '今天 02:06',
            reason: '更新 2 条项目记忆',
            values: [notes[0].after, notes[1].after, notes[2].before],
          },
          ...oldPages,
        ],
  );
  const [selectedVersion, setVersion] = useState(0);
  const [restoring, restore] = useState(false);
  const [notice, setNotice] = useState('');
  const [explain, setExplain] = useState(false);
  const [completed, finish] = useState(initial === 'library' ? [0, 1] : ([] as number[]));
  const outstanding = include.filter((i) => !completed.includes(i));
  const accepted = outstanding.filter((i) => verdicts[i] === 'accept');
  const resolved = outstanding.filter((i) => verdicts[i] !== 'later');
  const running = stage === 'run';
  const drafted = stage === 'draft' && outstanding.length > 0;
  const current = versions[0];
  const viewed = versions[selectedVersion];
  const next = `v${Number(current.name.slice(1)) + 1}`;
  const at = outstanding.includes(picked) ? picked : (outstanding[0] ?? 0);
  const entry = notes[at];
  function go(value: Mode) {
    setNotice('');
    restore(false);
    setSource(undefined);
    setMode(value);
  }
  function publish() {
    const values = restoring ? viewed.values : current.values.map((s, i) => (accepted.includes(i) ? notes[i].after : s));
    const changed = restoring || accepted.length > 0;
    if (changed)
      setVersions([
        {
          name: next,
          time: '刚刚',
          reason: restoring ? `从 ${viewed.name} 恢复副本` : `更新 ${accepted.length} 条项目记忆`,
          values,
        },
        ...versions,
      ]);
    if (!restoring) finish([...completed, ...resolved]);
    setVersion(0);
    go('library');
    setNotice(changed ? `${next} 已发布。新会话读取新索引，当前会话仅收到一条变更通知。` : '已保留原内容，没有创建新版本。');
  }
  return (
    <main className="mind flex h-full min-w-0 flex-col">
      <header className="flex h-16 shrink-0 items-center justify-between border-b border-line/65 px-8 text-muted">
        <div className="flex items-center gap-2">
          <Link to="/models">基础配置</Link>
          <ChevronRight size={14} />
          记忆整理
        </div>
        <Link className="inline" to="/mind-work">
          <ArrowLeft size={14} />
          返回桥边初会
        </Link>
      </header>
      <div className="scroll flex-1">
        <div className="mx-auto max-w-[1190px] px-8 py-6">
          <div className="mb-5 flex items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-[30px] leading-tight font-semibold">记忆整理</h1>
              <p className="mt-1 text-[13px] text-muted">将分散的笔记整理成项目知识。只有你确认的条目才会进入新版本。</p>
            </div>
            <div className="relative">
              <button className="btn" onClick={() => setExplain(!explain)} aria-expanded={explain}>
                <FolderOpen size={15} />
                仅此项目 · {folder?.name}
                <Info size={14} />
              </button>
              {explain && (
                <div className="paper absolute top-11 right-0 z-10 w-72 p-4 text-[13px] shadow-xl">
                  只处理当前项目允许整理的笔记，不读取临时会话、其他项目或全局规则。全局偏好需要你单独确认。
                </div>
              )}
            </div>
          </div>
          <ModelTabs active="memory" />
          <nav className="mb-5 flex items-center gap-7 border-b border-line/65" aria-label="项目记忆视图">
            {(
              [
                ['dream', '做梦', MoonStar],
                ['review', '审阅草稿', NotebookText],
                ['library', '版本库', History],
              ] as const
            ).map(([key, name, Icon]) => (
              <button
                key={key}
                className={`-mb-px flex items-center gap-2 border-b-2 px-1 pb-3 ${mode === key ? 'border-primary font-semibold text-primary' : 'border-transparent text-muted hover:text-primary'}`}
                aria-current={mode === key ? 'page' : undefined}
                onClick={() => go(key)}
              >
                <Icon size={16} />
                {name}
                {key === 'review' && drafted && <span className="tag">{outstanding.length}</span>}
              </button>
            ))}
            <button
              className="inline mb-2.5 ml-auto"
              onClick={() => {
                setVersion(0);
                go('library');
              }}
            >
              <BookOpen size={15} />
              当前版本 {current.name}
              <ChevronRight size={14} />
            </button>
          </nav>

          {mode === 'dream' && (
            <div className="grid grid-cols-[minmax(0,1.6fr)_minmax(320px,1fr)] items-start gap-5 max-[1040px]:grid-cols-1">
              <div className="min-w-0 space-y-4">
                <section className="relative isolate overflow-hidden rounded-[18px] bg-[#172339] px-6 py-5 text-[#f8faff]">
                  <img src={forest} alt="" className="absolute inset-0 -z-20 size-full object-cover object-[85%_53%]" />
                  <div className="absolute inset-0 -z-10 bg-gradient-to-r from-[#12182d]/95 via-[#182338]/75 to-[#242955]/20" />
                  <div className="flex items-center gap-2 text-xs text-[#d6e4fc]">
                    <MoonStar size={16} />
                    {running ? '正在做梦' : drafted ? '等待你确认' : stage === 'failed' ? '整理中断' : '项目笔记 · 本地保存'}
                  </div>
                  <h2 className="mt-2 font-display text-[26px]">
                    {running
                      ? '核对原话与提交记录'
                      : drafted
                        ? `${outstanding.length} 条草稿待审阅`
                        : stage === 'failed'
                          ? '这次未生成草稿'
                          : `${outstanding.length} 条笔记待整理`}
                  </h2>
                  <p className="mt-1 text-[13px] text-[#e0e8fd]">
                    {running
                      ? '整理期间可以继续会话。当前版本不会改变。'
                      : drafted
                        ? '草稿不会被新会话读取。'
                        : stage === 'failed'
                          ? '模型暂不可用，笔记和已发布版本未改动。'
                          : '对照来源，合并重复笔记，标出相互冲突的说法。'}
                  </p>
                  <div className="mt-5 flex items-center gap-4">
                    <button
                      disabled={!outstanding.length}
                      className="flex h-9 items-center gap-2 rounded-[10px] bg-white px-4 text-[13px] font-semibold text-[#28376b] hover:bg-[#edf3ff]"
                      onClick={() => {
                        if (drafted) go('review');
                        else if (running) {
                          setStage('draft');
                          pick(outstanding[0]);
                          go('review');
                        } else setStage('run');
                      }}
                    >
                      {drafted || running ? <ArrowRight size={15} /> : <Play size={14} />}
                      {drafted ? '审阅草稿' : running ? '预览整理结果' : stage === 'failed' ? '重试整理' : '立即做梦'}
                    </button>
                    {running ? (
                      <>
                        <button className="text-xs underline underline-offset-4" onClick={() => setStage('ready')}>
                          取消本次
                        </button>
                        <button className="text-xs" onClick={() => setStage('failed')}>
                          演示中断
                        </button>
                      </>
                    ) : (
                      <span className="text-xs text-[#e0e8fd]">
                        {drafted ? `已发布版本仍为 ${current.name}` : '只生成草稿，不自动发布'}
                      </span>
                    )}
                  </div>
                </section>
                <section className="paper px-5 py-4">
                  <div className="flex items-center justify-between gap-3">
                    <h2 className="flex items-center gap-2">
                      <NotebookText size={16} className="text-primary" />
                      整理范围
                    </h2>
                    <span className="caption">{outstanding.length} 条已选 · 1 条排除</span>
                  </div>
                  <div className="mt-2 divide-y divide-line/50">
                    {notes.map((n, i) => (
                      <div key={n.title} className="py-3">
                        <div className="flex items-center gap-3">
                          <input
                            type="checkbox"
                            aria-label={n.title}
                            className="choice"
                            disabled={drafted || running || completed.includes(i)}
                            checked={outstanding.includes(i)}
                            onChange={() =>
                              setInclude(include.includes(i) ? include.filter((v) => v !== i) : [...include, i])
                            }
                          />
                          <div className="min-w-0 flex-1">
                            <h3 className="text-[13px]">{n.preview}</h3>
                            <p className="caption mt-0.5">
                              桥边初会 · {posts.find((p) => p.id === n.source)?.time}
                              {completed.includes(i) && ' · 已处理'}
                            </p>
                          </div>
                          <button
                            className="ref"
                            aria-expanded={source === i}
                            onClick={() => setSource(source === i ? undefined : i)}
                          >
                            {refId(n.source)}
                            <ChevronRight size={12} className={source === i ? 'rotate-90' : ''} />
                          </button>
                        </div>
                        {source === i && <Source index={i} />}
                      </div>
                    ))}
                    <div className="caption flex items-center gap-2 pt-3">
                      <LockKeyhole size={14} />
                      锁定的会话要求仅在本次工作中使用，不写入项目记忆。
                    </div>
                  </div>
                </section>
              </div>
              <div className="space-y-4">
                <section className="paper p-5">
                  <div className="flex items-center gap-2">
                    <Clock3 size={16} className="text-primary" />
                    <h2>自动整理</h2>
                    <button
                      role="switch"
                      aria-label="自动整理"
                      aria-checked={scheduled}
                      onClick={() => schedule(!scheduled)}
                      className={`ml-auto flex h-5 w-9 items-center rounded-full p-[3px] ${scheduled ? 'justify-end bg-primary' : 'bg-line'}`}
                    >
                      <i className="size-3.5 rounded-full bg-panel" />
                    </button>
                  </div>
                  <p className="caption mt-2">
                    {scheduled ? `每天 ${time} 检查一次，项目忙碌时顺延。` : '已关闭定时整理。仅在点击「立即做梦」时运行。'}
                  </p>
                  <fieldset disabled={!scheduled} className="mt-4 space-y-3 disabled:opacity-50">
                    <label className="flex items-center justify-between text-[13px]">
                      本地时间
                      <input
                        type="time"
                        className="entry w-36"
                        value={time}
                        onChange={(e) => setTime(e.target.value || '02:00')}
                      />
                    </label>
                    <label className="flex items-center justify-between text-[13px]">
                      项目空闲至少
                      <select className="entry w-36" value={idle} onChange={(e) => setIdle(e.target.value)}>
                        {['15', '30', '60'].map((v) => (
                          <option key={v} value={v}>
                            {v} 分钟
                          </option>
                        ))}
                      </select>
                    </label>
                  </fieldset>
                  <div className="mt-4 space-y-3 border-t border-line/60 pt-4 text-[13px]">
                    <p className="flex justify-between">
                      整理模型<span className="text-muted">GPT‑5 mini · 日常对话</span>
                    </p>
                    <p className="flex justify-between">
                      单次输入上限<span className="text-muted">12,000 字节</span>
                    </p>
                  </div>
                  <div className="result-box mt-4">
                    <ShieldCheck size={16} className="mt-0.5 text-primary" />
                    <p>整理会消耗模型额度。仅发送脱敏笔记和相关提交摘要，不发送整段会话。</p>
                  </div>
                </section>
                <section className="paper p-5">
                  <div className="flex items-center justify-between">
                    <h2>最近发布</h2>
                    <button
                      className="inline"
                      onClick={() => {
                        setVersion(0);
                        go('library');
                      }}
                    >
                      版本库
                      <ArrowRight size={14} />
                    </button>
                  </div>
                  <div className="mt-4 flex items-start gap-3">
                    <span className="tag ready">{current.name}</span>
                    <div>
                      <h3 className="text-[13px]">{current.reason}</h3>
                      <p className="caption mt-1">{current.time} · 新会话自动读取索引</p>
                    </div>
                  </div>
                </section>
              </div>
            </div>
          )}

          {mode === 'review' &&
            (!drafted ? (
              <section className="paper grid min-h-72 place-items-center p-6 text-center">
                <div>
                  <MoonStar className="mx-auto mb-3 text-primary" size={26} />
                  <h2>{running ? '正在核对项目笔记' : '没有待审阅的草稿'}</h2>
                  <button className="inline mt-3" onClick={() => go('dream')}>
                    查看整理计划
                    <ArrowRight size={14} />
                  </button>
                </div>
              </section>
            ) : (
              <section className="paper overflow-hidden">
                <div className="grid grid-cols-[minmax(248px,.8fr)_minmax(0,1.55fr)]">
                  <div className="border-r border-line/55 bg-surface/55 p-4">
                    <div className="mb-4 px-2 pt-1">
                      <h2 className="flex items-center gap-2 text-[16px]">
                        <Layers3 size={17} className="text-primary" />
                        本次整理
                      </h2>
                      <p className="caption mt-2">
                        基于 {current.name}　·　已核对 {resolved.length}/{outstanding.length} 条
                      </p>
                    </div>
                    {outstanding.map((i) => (
                      <button key={i} className="paper-row mb-2" aria-pressed={at === i} onClick={() => pick(i)}>
                        <div className="flex items-center gap-2">
                          <span className={`tag ${i === 2 ? 'warn' : i === 0 ? 'ready' : ''}`}>{notes[i].kind}</span>
                          <h3 className="text-[13px]">{notes[i].title}</h3>
                        </div>
                        <div className="caption mt-2 flex items-center justify-between">
                          <span>{notes[i].section}</span>
                          <span>{verdicts[i] === 'accept' ? '已采纳' : verdicts[i] === 'stay' ? '已跳过' : '待确认'}</span>
                        </div>
                      </button>
                    ))}
                    <div className="result-box mt-7">
                      <TriangleAlert className="mt-0.5 text-pollen" size={15} />
                      <p>冲突条目默认搁置。未确认的内容不会覆盖现有记忆。</p>
                    </div>
                  </div>
                  <div className="min-w-0 px-6 py-5">
                    <div className="flex items-center justify-between gap-3">
                      <h2 className="text-lg">{entry.title}</h2>
                      <span className={`tag ${at === 2 ? 'warn' : 'ready'}`}>
                        {at===3?'重复 · 不重复发布':at === 2 ? '证据冲突' : at === 1 ? '已核对提交' : '用户明确要求'}
                      </span>
                    </div>
                    <p className="caption mt-1.5">{entry.why}</p>
                    <div className="mt-4 rounded-xl border border-line/60 bg-surface/70 p-3.5">
                      <p className="caption">原记忆 · {current.name}</p>
                      <p className="mt-1 text-[13px]">{entry.before || '暂无对应条目'}</p>
                    </div>
                    <ArrowDown size={15} className="my-1 ml-4 text-quiet" />
                    <div className="rounded-xl border border-cool/20 bg-pine/60 p-3.5 text-cool">
                      <p className="flex items-center gap-1.5 text-xs">
                        <Sparkles size={14} />
                        建议内容 · 草稿
                      </p>
                      <p className="mt-1 font-medium">{entry.after}</p>
                    </div>
                    <h3 className="mt-4 text-[13px]">依据</h3>
                    <Source index={at} />
                    <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
                      {(
                        [
                          ['later', '稍后处理'],
                          ['stay', entry.before ? '保留原记忆' : '跳过'],
                          ['accept', at === 2 ? '采纳并替换' : '采纳'],
                        ] as const
                      ).map(([value, label]) => (
                        <button
                          key={value}
                          className="btn"
                          aria-pressed={verdicts[at] === value}
                          disabled={at===3&&value==='accept'}
                          onClick={() => decide(verdicts.map((v, i) => (i === at ? value : v)))}
                        >
                          {verdicts[at] === value && <Check size={14} />}
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="end-strip">
                  <span className="caption" role="status">
                    采纳 {accepted.length} 条　·　跳过 {resolved.length - accepted.length} 条　·　未决{' '}
                    {outstanding.length - resolved.length} 条留在草稿
                  </span>
                  <button className="action" disabled={!resolved.length} onClick={publish}>
                    <BookOpenText size={15} />
                    {accepted.length ? `发布 ${next} · ${accepted.length} 条` : '确认审阅'}
                  </button>
                </div>
              </section>
            ))}

          {mode === 'library' && (
            <section>
              <div role="status" className="paper mb-4 flex items-center gap-3 px-5 py-3.5 text-[13px]">
                <CircleCheck size={17} className="text-[var(--ok)]" />
                {notice || `${current.name} 已发布。新会话读取索引，进行中的会话仅追加一条通知。`}
              </div>
              <div className="split items-start">
                <div className="paper p-4">
                  <h2 className="mb-3 flex items-center gap-2 px-2">
                    <History size={16} />
                    发布记录
                  </h2>
                  {versions.map((v, i) => (
                    <button
                      className="paper-row mb-1"
                      key={v.name}
                      aria-pressed={selectedVersion === i}
                      onClick={() => {
                        setVersion(i);
                        restore(false);
                        setSource(undefined);
                      }}
                    >
                      <div className="flex items-center gap-2">
                        <b>{v.name}</b>
                        {!i && <span className="tag ready">当前</span>}
                        <span className="caption ml-auto">{v.time}</span>
                      </div>
                      <p className="mt-2 text-[13px]">{v.reason}</p>
                    </button>
                  ))}
                </div>
                <div className="paper p-6">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="flex items-center gap-2 text-[17px]">
                      <BookOpen size={18} className="text-primary" />
                      项目知识库 · {viewed.name}
                    </h2>
                    {selectedVersion > 0 ? (
                      <button className="btn" onClick={() => restore(true)}>
                        <RotateCcw size={14} />
                        恢复此版本
                      </button>
                    ) : (
                      <span className="tag neutral">
                        <LockKeyhole size={12} />
                        只读快照
                      </span>
                    )}
                  </div>
                  {restoring && (
                    <div className="result-box mt-4 flex-col">
                      <p>
                        用 {viewed.name} 的内容创建 {next}。不会改写 {current.name} 或历史版本。
                      </p>
                      <div className="flex gap-2">
                        <button className="btn" onClick={() => restore(false)}>
                          取消
                        </button>
                        <button className="action" onClick={publish}>
                          确认恢复为 {next}
                        </button>
                      </div>
                    </div>
                  )}
                  <div className="mt-4 divide-y divide-line/60 border-t border-line/60">
                    {viewed.values.map(
                      (value, i) =>
                        value && (
                          <article key={i} className="py-4">
                            <div className="flex items-center gap-2">
                              <span className="tag neutral">{notes[i].section}</span>
                              <h3>{notes[i].title}</h3>
                            </div>
                            <p className="mt-2 leading-6">{value}</p>
                            {value === notes[i].after ? (
                              <button className="inline mt-2" onClick={() => setSource(source === i ? undefined : i)}>
                                来源 · 桥边初会 {refId(notes[i].source)}
                                <ChevronRight size={13} />
                              </button>
                            ) : (
                              <p className="caption mt-1">沿用早期记录</p>
                            )}
                            {source === i && <Source index={i} />}
                          </article>
                        ),
                    )}
                  </div>
                </div>
              </div>
            </section>
          )}
        </div>
      </div>
    </main>
  );
}
