import { type MindGroup, type MindRow, mindNo } from '@shared/mind';
import { type KeyboardEvent, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  draftOf,
  fmt,
  gridFor,
  isSummary,
  type Lane,
  layoutProjection,
  projectedTokens,
  type Rect,
  segmentRange,
  segmentTokens,
  serial,
  statusOf,
  who,
} from './traceLayout';

// 几何参数参考 ruagent 的 Tracks.tsx，见 ruagent-LICENSE.txt。
function ribbon(upper: Rect | undefined, middle: Rect) {
  const x = middle.x,
    w = middle.width;
  const start = upper?.x ?? x + w * 0.18,
    end = upper ? upper.x + upper.width : x + w * 0.82;
  const y = upper ? 78 : 166,
    mid = (y + 198) / 2;
  return `M${start},${y} C${start},${mid} ${x},${mid} ${x},198 H${x + w} C${x + w},${mid} ${end},${mid} ${end},${y} Z`;
}
const excerpt = (title: string, text?: string) =>
  text ? `${title}\n${text.slice(0, 100)}${text.length > 100 ? '…' : ''}` : title;
const stateNames = {
  direct: '原样保留',
  summary: '已归入摘要',
  draft: '摘要预览 · 未应用',
  edited: '编辑后带入',
  omitted: '未带入',
};
function cellState(g: MindGroup, row: MindRow, compact: boolean) {
  if (!projectedTokens(g)) return 'omitted';
  if (isSummary(g)) return 'summary';
  if (draftOf(g)) return 'draft';
  return compact && g.kind === 'excluded' ? 'edited' : (row.visibility ?? 'direct');
}

function blockStyle(rect: Rect, g: MindGroup, input: boolean) {
  // 工具返回只在有精确分段计量的地方着色。被编辑的实际输入没有可核验的工具比例。
  const tools =
    input && (isSummary(g) || g.kind === 'excluded')
      ? 0
      : Math.min(1, (g.toolTokens ?? 0) / Math.max(1, g.tokens));
  const split = `${(1 - tools) * 100}%`;
  return {
    left: rect.x,
    width: rect.width,
    borderRadius: Math.min(7, Math.max(3, rect.width / 4)),
    ...(tools
      ? {
          backgroundImage: `linear-gradient(90deg,var(--sg-chat-fill) ${split},var(--sg-tool-fill) ${split})`,
          borderColor: tools > 0.5 ? 'var(--sg-tool-edge)' : undefined,
        }
      : {}),
  };
}

type Props = { lanes: Lane[]; active: MindRow; select: (r: MindRow) => void };
export function SegmentMap({ lanes, active, select }: Props) {
  const uid = useId().replace(/[^\w-]/g, '');
  const scroll = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const [viewport, resize] = useState(960);
  const [hover, highlight] = useState<string>();
  const [compact, collapse] = useState(false);
  const [originalLabels, toggleLabels] = useState(false);
  const focus = hover ?? active.group;
  const { tracks, width } = useMemo(
    () =>
      layoutProjection(
        lanes.map((l) => l.group),
        viewport
      ),
    [lanes, viewport]
  );
  const cells = useMemo(
    () => tracks.map((t, i) => gridFor(t.middle.width, lanes[i].rows.length, compact)),
    [lanes, tracks, compact]
  );
  const index = lanes.findIndex((l) => l.group.key === active.group);
  const anchors = lanes.map((l, i) => (i === index ? active : l.rows[0]));
  const inputs = anchors.filter((_, i) => tracks[i].upper);
  const messages = useMemo(() => lanes.flatMap((l) => l.rows), [lanes]);
  useLayoutEffect(() => {
    const el = scroll.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    function measure() {
      if (el?.clientWidth) resize(el.clientWidth);
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    const el = scroll.current,
      t = tracks[index];
    if (!el || !t || !el.clientWidth) return;
    const left = Math.min(t.upper?.x ?? Infinity, t.middle.x),
      right = Math.max(t.upper ? t.upper.x + t.upper.width : 0, t.middle.x + t.middle.width);
    if (left < el.scrollLeft + 4 || right > el.scrollLeft + el.clientWidth - 4) {
      const both = right - left + 12 <= el.clientWidth;
      const target = both ? (left + right) / 2 : t.middle.x + t.middle.width / 2;
      el.scrollLeft = Math.max(0, target - el.clientWidth / 2);
    }
  }, [index, tracks]);
  useLayoutEffect(() => {
    const box = grid.current;
    const selected = box?.querySelector<HTMLElement>(`[data-cell="${active.no}"]`);
    if (!box || !selected || !cells[index]) return;
    const y = selected.offsetTop;
    if (y < box.scrollTop || y + 12 > box.scrollTop + box.clientHeight)
      box.scrollTop = Math.max(0, y - box.clientHeight / 2);
  }, [active.no, cells, index]);
  function move(e: KeyboardEvent<HTMLButtonElement>, sequence: MindRow[], row: MindRow) {
    const role = e.currentTarget.dataset.track;
    const at = sequence.indexOf(row);
    const step = role === 'projection' && !compact ? cells[index].columns : 1;
    const next = (
      {
        Home: 0,
        End: sequence.length - 1,
        ArrowLeft: at - 1,
        ArrowRight: at + 1,
        ArrowUp: at - step,
        ArrowDown: at + step,
      } as Record<string, number>
    )[e.key];
    if (next === undefined) return;
    e.preventDefault();
    if (!sequence[next]) return;
    highlight(undefined);
    select(sequence[next]);
    requestAnimationFrame(() => {
      const button = scroll.current?.querySelector<HTMLButtonElement>(
        `[data-track="${role}"][aria-pressed=true]`
      );
      button?.focus({ preventScroll: true });
      button?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    });
  }
  const hot = (key: string) => ({
    onPointerEnter: () => highlight(key),
    onPointerLeave: () => highlight(undefined),
    'data-lit': key === focus,
  });
  const gradients = {
    band: [0.05, 0.015, 0.05],
    active: [0.1, 0.035, 0.1],
    funnel: [0.28, 0.06],
    strong: [0.42, 0.1],
    stub: [0, 0.12],
  };
  return (
    <div className="sg-map">
      <div className="sg-scroll" ref={scroll}>
        <div className="sg-plot" style={{ width }} onPointerLeave={() => highlight(undefined)}>
          <b
            data-lane-title
            className="sg-input-label"
            title="下轮预计带入的历史，不含未确认的摘要"
          >
            {originalLabels ? '投影历史' : '模型看到'}
          </b>
          <svg className="sg-bands" width={width} height="242" aria-hidden="true">
            <defs>
              {Object.entries(gradients).map(([name, values]) => (
                <linearGradient
                  key={name}
                  id={`${uid}-${name}`}
                  x1="0"
                  x2="0"
                  y1={name === 'stub' ? 166 : 78}
                  y2="198"
                  gradientUnits="userSpaceOnUse"
                >
                  {values.map((opacity, i) => (
                    <stop
                      key={i === 0 ? 'start' : i === values.length - 1 ? 'end' : 'middle'}
                      offset={i / (values.length - 1)}
                      stopColor={
                        name === 'band' || name === 'active' ? 'var(--ink)' : 'var(--sg-history)'
                      }
                      stopOpacity={opacity}
                    />
                  ))}
                </linearGradient>
              ))}
            </defs>
            {tracks.map(({ upper, middle }, i) => {
              const g = lanes[i].group,
                lit = focus === g.key;
              const style = !upper
                ? 'stub'
                : isSummary(g)
                  ? lit
                    ? 'strong'
                    : 'funnel'
                  : lit
                    ? 'active'
                    : 'band';
              return (
                <path
                  key={g.key}
                  {...hot(g.key)}
                  data-projection-band={g.key}
                  d={ribbon(upper, middle)}
                  fill={`url(#${uid}-${style})`}
                  onClick={() => select(anchors[i])}
                >
                  <title>
                    {serial(i)} · {statusOf(g)} · {fmt(g.tokens)} → {fmt(projectedTokens(g))} Token
                  </title>
                </path>
              );
            })}
          </svg>
          {lanes.map(({ group: g, rows }, i) => {
            const { upper, middle } = tracks[i],
              summary = isSummary(g),
              selected = i === index,
              anchor = anchors[i];
            const code = serial(i),
              range = segmentRange(rows),
              label = statusOf(g);
            const name = summary ? label : g.kind === 'excluded' ? '编辑后' : '原文';
            const title = `模型看到 ${code} · ${name} · 约 ${fmt(projectedTokens(g))} Token`;
            const pinned = g.kind === 'recent' || g.kind === 'pinned';
            return (
              <div
                key={g.key}
                className="sg-pair"
                {...hot(g.key)}
                data-folded={summary || undefined}
              >
                {upper && (
                  <button
                    type="button"
                    className="sg-upper"
                    style={blockStyle(upper, g, true)}
                    data-track="input"
                    data-input-key={g.key}
                    data-protected={(pinned && upper.width >= 20) || undefined}
                    title={excerpt(
                      title,
                      summary ? g.summary : g.kind === 'excluded' ? undefined : g.title
                    )}
                    aria-label={title}
                    aria-pressed={selected}
                    tabIndex={selected || (!tracks[index].upper && inputs[0] === anchor) ? 0 : -1}
                    onClick={() => select(anchor)}
                    onKeyDown={(e) => move(e, inputs, anchor)}
                  >
                    <span className="sr-only">{title}</span>
                    {upper.width >= 16 + 6.6 * (summary ? code : range).length &&
                      (summary ? code : range)}
                  </button>
                )}
                <button
                  type="button"
                  className="sg-middle"
                  style={blockStyle(middle, g, false)}
                  data-track="group"
                  data-segment-key={g.key}
                  title={`${code} · ${range} · ${label} · ${fmt(g.tokens)} Token\n${g.title}`}
                  aria-label={`选择${code} · ${range} · ${label}`}
                  aria-pressed={selected}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => select(anchor)}
                  onKeyDown={(e) => move(e, anchors, anchor)}
                >
                  {summary && middle.width >= 16 + 6.6 * range.length ? range : null}
                </button>
              </div>
            );
          })}
          <b data-lane-title className="sg-segment-label">
            {originalLabels ? '原始历史' : '分段'}
          </b>
          <div
            ref={grid}
            className="sg-grid"
            style={{ height: cells.reduce((h, c) => Math.max(h, c.height), 0) + 12 }}
          >
            {lanes.map(({ group: g, rows }, i) => {
              const { columns, size, width: w } = cells[i],
                { middle } = tracks[i];
              const description = `${serial(i)} · ${fmt(g.tokens)} → ${fmt(segmentTokens(g))} Token`;
              return (
                <div
                  className="sg-cells"
                  data-grid={g.key}
                  data-selected={index === i || undefined}
                  key={g.key}
                  {...hot(g.key)}
                  style={{
                    left: middle.x + (middle.width - w) / 2,
                    width: w,
                    gridTemplateColumns: `repeat(${columns},${size}px)`,
                  }}
                >
                  {(compact ? [anchors[i]] : rows).map((r) => {
                    const state = cellState(g, r, compact),
                      selected = active.id === r.id;
                    const title = `分段投影 ${description} · ${stateNames[state]} · ${compact ? `${rows.length} 条` : `${mindNo(r.no)} ${who(r)}`}`;
                    return (
                      <button
                        type="button"
                        key={r.id}
                        data-cell={r.no}
                        data-state={state}
                        data-track="projection"
                        data-projection-key={r === anchors[i] ? g.key : undefined}
                        title={excerpt(title, draftOf(g) || isSummary(g) ? g.summary : undefined)}
                        aria-label={title}
                        aria-pressed={selected}
                        tabIndex={selected ? 0 : -1}
                        onKeyDown={(e) => move(e, compact ? anchors : messages, r)}
                        onClick={() => select(r)}
                      >
                        <span className="sr-only">{title}</span>
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
          <b data-lane-title>分段投影</b>
        </div>
      </div>
      <div
        className="sg-legend"
        title="两条轨道共用非线性 Token 比例；小格只表示有编号的对话，工具返回按段计量。"
      >
        <span>
          <i className="sg-history" />
          历史与摘要
        </span>
        <span>
          <i />
          对话
        </span>
        {lanes.some((l) => l.group.toolTokens) && (
          <span>
            <i className="sg-tool" />
            工具结果
          </span>
        )}
        <span>
          <i className="sg-folded" />
          已收起原文
        </span>
        {lanes.some((l) => draftOf(l.group)) && (
          <span>
            <i className="sg-draft" />
            待确认
          </span>
        )}
        {lanes.some((l) => l.group.kind === 'excluded') && (
          <span>
            <i className="sg-excluded" />
            编辑 / 未带入
          </span>
        )}
        <div className="sg-options">
          <button
            type="button"
            title="只切换轨道名称"
            aria-pressed={originalLabels}
            onClick={() => toggleLabels((v) => !v)}
          >
            源项目标注
          </button>
        </div>
        <div className="sg-options">
          {[false, true].map((single) => {
            const text = single ? '每段一格' : '按段铺格';
            return (
              <button
                key={text}
                type="button"
                aria-label={text}
                aria-pressed={compact === single}
                onClick={() => collapse(single)}
              >
                {text}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
