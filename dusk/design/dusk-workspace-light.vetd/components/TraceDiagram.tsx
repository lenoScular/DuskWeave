import { useState, type CSSProperties, type ReactNode } from 'react';
import { ArrowUpRight, BookOpen, Eye, EyeOff, History, Layers3, LockKeyhole, MessageSquareText, Pin } from 'lucide-react';
import { bands, digestSize, fmt, refId, spanOf } from './mindSample';
import { archive, historyPosts, segmentOf, totals } from './traceSample';

export type TracePoint = { project: boolean; origin: string; id: number };
type Span = [number, number];
type Focus = { lane: string; id?: number };
type Hover = Focus & { label: string; detail: string; x: number; y: number };

const names = ['需求边界', '连接失败', '空状态', '最近对话'];
const mid: Span[] = [
  [70, 212],
  [238, 488],
  [514, 744],
  [773, 977],
];
const archiveMid: Span[] = [
  [65, 300],
  [335, 570],
  [749, 980],
];
const tone = ['sky', 'indigo', 'jade', 'gold'];
const space = (s: Span): CSSProperties => ({ left: `${s[0] / 10}%`, width: `${(s[1] - s[0]) / 10}%` });
const local = (id: number): TracePoint => ({ project: false, origin: 'current', id });
const prior = (i: number): TracePoint => ({ project: true, origin: archive[i].origin, id: archive[i].rows[0].id });
const part = ([a, b]: Span, from: number, to: number): Span => [a + (b - a) * from, a + (b - a) * to];

// 每条带从上一层的两个边界过渡到下一层。未压缩的原文直接贯通，不画虚构摘要。
function contour(a: Span, b: Span, y: number, end: number) {
  const control = (y + end) / 2;
  return `M${a[0]},${y} C${a[0]},${control} ${b[0]},${control} ${b[0]},${end} H${b[1]} C${b[1]},${control} ${a[1]},${control} ${a[1]},${y} Z`;
}
function Ribbon({
  start,
  end,
  highlight,
  stripes = 1,
  marker,
  onClick,
  onLine,
  hoverLine,
}: {
  start: Span;
  end: Span;
  highlight: boolean;
  stripes?: number;
  marker?: number;
  onClick: () => void;
  onLine?: (index: number) => void;
  hoverLine?: (index?: number) => void;
}) {
  const upper = stripes === 1;
  const y1 = upper ? 49 : 177,
    y2 = upper ? 134 : 264;
  return (
    <g className={`tr-ribbon ${highlight ? 'lit' : ''}`} onClick={onClick} onMouseLeave={() => hoverLine?.()}>
      <path d={contour(start, end, y1, y2)} className="tr-fill" />
      {Array.from({ length: stripes }, (_, i) => {
        const lit = highlight && i === marker;
        const from = i / stripes,
          to = (i + 1) / stripes;
        return (
          <path
            key={i}
            className={lit ? 'tr-beam' : 'tr-strand'}
            d={contour(part(start, from, to), part(end, from, to), y1, y2)}
            onMouseEnter={() => hoverLine?.(i)}
            onClick={(e) => {
              if (onLine) {
                e.stopPropagation();
                onLine(i);
              }
            }}
          />
        );
      })}
    </g>
  );
}

export function TraceDiagram({
  point,
  done,
  select,
}: {
  point: TracePoint;
  done: number[];
  select: (point: TracePoint) => void;
}) {
  const { project, origin, id } = point;
  const [hover, setHover] = useState<Hover>();
  const total = totals(done);
  const current = origin === 'current';
  const lane = current && !project ? String(segmentOf(id)) : origin;
  const focus: Focus = hover ?? { lane, id };
  const lit = (key: string) =>
    key === focus.lane ||
    (key === 'memory' && ['team', 'files'].includes(focus.lane)) ||
    (focus.lane === 'memory' && ['team', 'files'].includes(key));
  function inspect(target: TracePoint, key: string, area: Span, y: number, label: string, detail: string, anchor?: number) {
    const hint: Hover = { lane: key, id: anchor, x: (area[0] + area[1]) / 20, y, label, detail };
    return {
      'aria-label': `${label}，${detail}`,
      'data-lane': key,
      'data-lit': lit(key),
      onMouseEnter: () => setHover(hint),
      onMouseLeave: () => setHover(undefined),
      onFocus: (e: React.FocusEvent) => {
        if (e.currentTarget.matches(':focus-visible')) setHover(hint);
      },
      onBlur: () => setHover(undefined),
      onClick: () => {
        setHover(undefined);
        select(target);
      },
    };
  }
  function label(y: number, icon: ReactNode, title: string, detail: string) {
    return (
      <div className="tr-axis" style={{ top: y }}>
        <b>
          {icon}
          {title}
        </b>
        <span>{detail}</span>
      </div>
    );
  }
  function block(
    key: string,
    area: Span,
    variant: string,
    name: string,
    quantity: number,
    icon: ReactNode,
    target: TracePoint,
    hint: string,
  ) {
    return (
      <button
        type="button"
        key={key}
        className={`tr-block ${variant}`}
        style={space(area)}
        aria-pressed={lane === key || (key === 'memory' && ['team', 'files'].includes(lane))}
        {...inspect(target, key, area, 58, name, `${fmt(quantity)} Token · ${hint}`)}
      >
        <b>
          {icon}
          {name}
        </b>
        <span>{fmt(quantity)}</span>
      </button>
    );
  }
  // 顶行给小块保留可点击宽度，其余空间按用量分。底行严格按消息编号等分。
  const sizes = [7304, 1480, ...bands.map((b, i) => (done.includes(i) ? digestSize : b.size))];
  let edge = 0;
  const top: Span[] = sizes.map((n) => {
    const start = edge;
    edge += 86 + (484 * n) / total.window;
    return [start, edge];
  });
  const bottom: Span[] = bands.map((b) => [((b.first - 1) * 1000) / 78, (b.last * 1000) / 78]);
  const older: Span[] = [
    [0, 240],
    [240, 480],
    [480, 714],
    [714, 1000],
  ];
  const memory: Span = [197, 526];
  const last = { project: true, origin: 'current', id: current ? id : 18 };
  const fixed = { project, origin: 'fixed', id: 0 };
  const count = (i: number) => bands[i].last - bands[i].first + 1;
  const jump = (i: number) => local(current && i === segmentOf(id) ? id : bands[i].ref);
  const fromArchive = (i: number) => (origin === archive[i].origin ? point : prior(i));
  const row = (i: number) => (done.includes(i) ? `摘要 0${i}` : names[i]);
  const middle = project ? '项目记忆' : '分段摘要';
  return (
    <section className="tr-diagram" aria-label="可交互的上下文来源图">
      <div className="tr-axis-rail">
        {label(4, <Eye size={15} />, '模型看到的', `${fmt(total.window)} Token`)}
        {label(
          135,
          project ? <BookOpen size={15} /> : <Layers3 size={15} />,
          middle,
          project ? '2 条规则' : `${done.length} 段 · ${fmt(total.summaries)} Token`,
        )}
        {label(261, <History size={15} />, project ? '历史会话' : '历史原文', project ? '本项目 · 4 场' : '78 条消息')}
      </div>
      <div className="tr-streams" onMouseLeave={() => setHover(undefined)}>
        <svg viewBox="0 0 1000 326" preserveAspectRatio="none" className="tr-links" aria-hidden="true">
          {!project ? (
            bands.map((b, i) => {
              const area = mid[i],
                selected = lit(String(i)),
                amount = count(i);
              const source = done.includes(i) ? part(top[i + 2], 0.24, 0.76) : part(top[i + 2], 0.04, 0.96);
              return (
                <g key={i} className={tone[i]}>
                  <Ribbon start={source} end={area} highlight={selected} onClick={() => select(jump(i))} />
                  {!done.includes(i) && (
                    <rect className="tr-through" x={area[0]} width={area[1] - area[0]} y="134" height="43" />
                  )}
                  <Ribbon
                    start={area}
                    end={bottom[i]}
                    highlight={selected}
                    stripes={amount}
                    marker={focus.id === undefined ? undefined : focus.id - b.first}
                    onClick={() => select(jump(i))}
                    hoverLine={(offset) => {
                      if (offset === undefined) {
                        setHover(undefined);
                        return;
                      }
                      const p = historyPosts[b.first + offset - 1];
                      setHover({
                        lane: String(i),
                        id: p.id,
                        label: `${refId(p.id)} · ${p.who} · ${p.time}`,
                        detail: p.text,
                        x: ((p.id - 0.5) * 100) / 78,
                        y: 59,
                      });
                    }}
                    onLine={(offset) => {
                      setHover(undefined);
                      select(local(b.first + offset));
                    }}
                  />
                </g>
              );
            })
          ) : (
            <>
              {archive.slice(0, 2).map((a, i) => (
                <g key={a.origin} className={i === 0 ? 'iris' : 'jade'}>
                  <Ribbon
                    start={i ? part(memory, 0.52, 0.97) : part(memory, 0.03, 0.5)}
                    end={archiveMid[i]}
                    highlight={lit(a.origin)}
                    onClick={() => select(fromArchive(i))}
                  />
                  <Ribbon
                    start={archiveMid[i]}
                    end={part(older[i], 0.05, 0.95)}
                    highlight={lit(a.origin)}
                    stripes={a.rows.length}
                    marker={a.rows.findIndex((p) => p.id === focus.id)}
                    onClick={() => select(fromArchive(i))}
                    onLine={(offset) => select({ ...prior(i), id: a.rows[offset].id })}
                  />
                </g>
              ))}
              <g className="sky">
                <Ribbon start={[568, 972]} end={archiveMid[2]} highlight={lit('current')} onClick={() => select(last)} />
                <Ribbon
                  start={archiveMid[2]}
                  end={[736, 986]}
                  highlight={lit('current')}
                  stripes={4}
                  onClick={() => select(last)}
                  onLine={(i) => select(local(bands[i].ref))}
                />
              </g>
            </>
          )}
        </svg>
        {block(
          'fixed',
          project ? [0, 197] : top[0],
          'ash',
          '系统与工具',
          7304,
          <LockKeyhole size={13} />,
          fixed,
          '来自固定提示词，不对应历史消息',
        )}
        {block(
          'memory',
          project ? memory : top[1],
          'iris',
          '项目记忆',
          1480,
          <ArrowUpRight size={14} />,
          project && ['team', 'files'].includes(origin) ? point : prior(0),
          '追溯两场历史会话',
        )}
        {project ? (
          <>
            {block(
              'current',
              [526, 1000],
              'sky',
              '本会话内容',
              total.conversation,
              <MessageSquareText size={14} />,
              local(last.id),
              '查看桥边初会的分段',
            )}
            {[
              ...archive
                .slice(0, 2)
                .map((a, i) => ({
                  key: a.origin,
                  text: a.rule,
                  note: `${fmt(a.tokens)} Token`,
                  target: fromArchive(i),
                  color: i ? 'jade' : 'iris',
                })),
              {
                key: 'current',
                text: '桥边初会',
                note: `${done.length} 段摘要 · ${total.direct} 条原文`,
                target: local(last.id),
                color: 'sky',
              },
            ].map((item, i) => (
              <button
                type="button"
                key={item.key}
                className={`tr-pivot ${item.color}`}
                style={space(archiveMid[i])}
                aria-pressed={lane === item.key}
                {...inspect(item.target, item.key, archiveMid[i], 191, item.text, item.note)}
              >
                {i === 2 ? <Layers3 size={16} /> : <BookOpen size={16} />}
                <b>{item.text}</b>
                <span>{item.note}</span>
              </button>
            ))}
            {[...archive, { origin: 'current', name: '桥边初会', day: '当前会话', tokens: total.conversation }].map(
              (a, i) => (
                <button
                  key={a.origin}
                  type="button"
                  className={`tr-session ${['iris', 'jade', 'ash', 'sky'][i]}`}
                  aria-pressed={lane === a.origin}
                  style={space(older[i])}
                  {...inspect(
                    i === 3 ? last : fromArchive(i),
                    a.origin,
                    older[i],
                    194,
                    a.name,
                    i === 3 ? '查看本会话组成' : a.tokens ? '查看对应的项目规则' : '没有内容进入本轮',
                  )}
                >
                  <b>
                    {a.tokens ? <MessageSquareText size={15} /> : <EyeOff size={15} />}
                    {a.name}
                  </b>
                  <span>
                    {a.day} · {i === 3 ? '78 条消息' : a.tokens ? '通过项目记忆带入' : '本轮未带入'}
                  </span>
                </button>
              ),
            )}
          </>
        ) : (
          bands.map((band, i) => {
            const key = String(i),
              area = mid[i],
              compact = done.includes(i);
            const detail = `${spanOf(i)} · ${count(i)} 条${compact ? '归入摘要' : '直接带入'}`;
            return (
              <div key={key} className={tone[i]}>
                {block(
                  key,
                  top[i + 2],
                  tone[i],
                  row(i),
                  sizes[i + 2],
                  compact ? <Layers3 size={13} /> : i === 0 ? <Pin size={13} /> : <MessageSquareText size={13} />,
                  jump(i),
                  detail,
                )}
                {compact ? (
                  <button
                    type="button"
                    className="tr-pivot"
                    style={space(area)}
                    aria-pressed={lane === key}
                    {...inspect(
                      jump(i),
                      key,
                      area,
                      191,
                      `摘要 0${i} · ${band.title}`,
                      `${fmt(band.size)} → ${fmt(digestSize)} Token`,
                    )}
                  >
                    <span className="tr-bucket">0{i}</span>
                    <b>{names[i]}</b>
                    <span>{count(i)} 条原文</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="tr-pass"
                    style={space(area)}
                    {...inspect(jump(i), key, area, 182, band.title, detail)}
                  >
                    原文直达
                  </button>
                )}
                <div
                  className="tr-grains"
                  style={space(bottom[i])}
                  data-lit={lit(key)}
                  role="group"
                  aria-label={`${band.title} 原文`}
                >
                  {historyPosts.slice(band.first - 1, band.last).map((p, j) => {
                    const selected = current && id === p.id;
                    return (
                      <button
                        type="button"
                        key={p.id}
                        className="tr-grain"
                        data-message={p.id}
                        aria-pressed={selected}
                        tabIndex={selected || (!current && j === 0) ? 0 : -1}
                        onKeyDown={(e) => {
                          if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
                          const dest = p.id + (e.key === 'ArrowLeft' ? -1 : 1);
                          if (dest < 1 || dest > 78) return;
                          e.preventDefault();
                          select(local(dest));
                          e.currentTarget
                            .closest('.tr-streams')
                            ?.querySelector<HTMLButtonElement>(`[data-message="${dest}"]`)
                            ?.focus();
                        }}
                        {...inspect(
                          local(p.id),
                          key,
                          part(bottom[i], j / count(i), (j + 1) / count(i)),
                          189,
                          `${refId(p.id)} · ${p.who} · ${p.time}`,
                          p.text,
                          p.id,
                        )}
                      >
                        <i style={{ '--shade': p.who === '我' ? '66%' : '39%' } as CSSProperties} />
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  className="tr-range"
                  style={space(bottom[i])}
                  {...inspect(jump(i), key, bottom[i], 193, band.title, detail)}
                >
                  {spanOf(i)}
                  <span>{count(i)} 条</span>
                </button>
              </div>
            );
          })
        )}
        {hover && (
          <div className="tr-hover" role="tooltip" style={{ top: hover.y, left: `clamp(129px, ${hover.x}%, 100% - 129px)` }}>
            <b>{hover.label}</b>
            <span>{hover.detail}</span>
          </div>
        )}
      </div>
    </section>
  );
}
