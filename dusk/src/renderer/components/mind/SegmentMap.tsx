import type { MindRow } from '@shared/mind';
import { Eye, Layers3, ScanLine } from 'lucide-react';
import { type KeyboardEvent, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  draftOf,
  fmt,
  isSummary,
  type Lane,
  layoutProjection,
  projectedTokens,
  type Rect,
  segmentRange,
  segmentTokens,
  serial,
  statusOf,
  toneOf,
} from './traceLayout';

function band(from: Rect, to: Rect, y1: number, y2: number) {
  const y = (y1 + y2) / 2;
  const a = from.x,
    b = a + from.width,
    c = to.x,
    d = c + to.width;
  return `M${a} ${y1} C${a} ${y} ${c} ${y} ${c} ${y2} H${d} C${d} ${y} ${b} ${y} ${b} ${y1} Z`;
}
const place = ({ x, width }: Rect) => ({ left: x, width });
const withExcerpt = (title: string, text?: string) =>
  text ? `${title}\n${text.slice(0, 100)}${text.length > 100 ? '…' : ''}` : title;

export function SegmentMap({
  lanes,
  active,
  select,
}: {
  lanes: Lane[];
  active: MindRow;
  select: (row: MindRow) => void;
}) {
  const scroll = useRef<HTMLDivElement>(null);
  const [width, resize] = useState(960);
  const [hover, highlight] = useState<string>();
  const focus = hover ?? active.group;
  const { tracks, width: span } = useMemo(
    () =>
      layoutProjection(
        lanes.map((l) => l.group),
        width
      ),
    [lanes, width]
  );
  const index = lanes.findIndex((l) => l.group.key === active.group);
  useLayoutEffect(() => {
    const el = scroll.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (el.clientWidth > 0) resize(el.clientWidth);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    const el = scroll.current;
    const rect = tracks[index]?.middle;
    if (!el || !rect || !el.clientWidth) return;
    const pad = 8;
    if (rect.x < el.scrollLeft || rect.x + rect.width > el.scrollLeft + el.clientWidth)
      el.scrollLeft = Math.max(
        0,
        Math.min(rect.x - pad, rect.x + rect.width / 2 - el.clientWidth / 2)
      );
  }, [index, tracks]);
  function move(e: KeyboardEvent<HTMLButtonElement>, sequence: MindRow[], i: number, role: string) {
    const at = (
      { Home: 0, End: sequence.length - 1, ArrowLeft: i - 1, ArrowRight: i + 1 } as Record<
        string,
        number
      >
    )[e.key];
    if (at === undefined) return;
    e.preventDefault();
    const next = sequence[at];
    if (!next) return;
    highlight(undefined);
    select(next);
    requestAnimationFrame(() =>
      scroll.current
        ?.querySelector<HTMLButtonElement>(`[data-track="${role}"][aria-pressed="true"]`)
        ?.focus({ preventScroll: true })
    );
  }
  const anchors = lanes.map((l, i) => (index === i ? active : l.rows[0]));
  const inputs = anchors.filter((_, i) => tracks[i].upper);
  return (
    <div className="sg-map">
      <div className="sg-axis" aria-hidden="true">
        <b data-lane-title title="下轮预计带入的对话历史，不含未确认的摘要">
          <Eye />
          模型看到
        </b>
        <b data-lane-title>
          <Layers3 />
          分段
        </b>
        <b data-lane-title title="各段的原文与投影用量对照，摘要预览需确认后才生效">
          <ScanLine />
          分段投影
        </b>
      </div>
      <div className="sg-scroll" ref={scroll}>
        <div
          className="sg-plot"
          style={{ width: span }}
          onPointerLeave={() => highlight(undefined)}
        >
          <svg viewBox={`0 0 ${span} 206`} preserveAspectRatio="none" aria-hidden="true">
            {lanes.map(({ group: g }, i) => {
              const { upper, middle, lower } = tracks[i];
              return (
                <g
                  key={g.key}
                  data-tone={toneOf(g)}
                  data-lit={focus === g.key}
                  onPointerEnter={() => highlight(g.key)}
                  onClick={() => select(anchors[i])}
                >
                  {upper && (
                    <path
                      data-tone={draftOf(g) ? 'eligible' : undefined}
                      d={band(upper, middle, 37, 83)}
                    />
                  )}
                  <path data-projection-band={g.key} d={band(middle, lower, 123, 166)} />
                </g>
              );
            })}
          </svg>
          {lanes.map(({ group: g, rows: batch }, i) => {
            const { upper, middle, lower } = tracks[i];
            const code = serial(i);
            const label = statusOf(g);
            const selected = g.key === active.group;
            const draft = draftOf(g);
            const summary = isSummary(g);
            const verbatim = !summary && g.kind !== 'excluded';
            const input = summary ? label : verbatim ? '原文' : '编辑后';
            // 不把原文标题冒充已编辑的内容，也不把草稿展示在模型输入里。
            const excerpt = summary ? g.summary : verbatim ? g.title : undefined;
            const inputTitle = `模型看到 ${code} · ${input} · 约 ${fmt(projectedTokens(g))} Token`;
            const title = `${code} · ${segmentRange(batch)} · ${label} · ${g.title}`;
            const projection = segmentTokens(g);
            const kept = verbatim && !draft && projection > 0;
            const result = draft ? '摘要预览' : !projection ? '未带入' : kept ? '原样保留' : input;
            const beforeAfter = `${fmt(g.tokens)} → ${fmt(projection)}`;
            const projectionTitle = `${code} · ${result} · ${beforeAfter} Token${draft ? ' · 未应用' : ''}`;
            const anchor = anchors[i];
            return (
              <div
                key={g.key}
                data-tone={toneOf(g)}
                data-lit={focus === g.key}
                data-active={selected || undefined}
                onPointerEnter={() => highlight(g.key)}
                onPointerLeave={() => highlight(undefined)}
              >
                {upper && (
                  <button
                    type="button"
                    className="sg-upper"
                    data-track="input"
                    data-input-key={g.key}
                    data-tone={draft ? 'eligible' : undefined}
                    aria-pressed={selected}
                    tabIndex={selected || (!tracks[index].upper && inputs[0] === anchor) ? 0 : -1}
                    style={place(upper)}
                    title={withExcerpt(inputTitle, excerpt)}
                    aria-label={inputTitle}
                    onClick={() => select(anchor)}
                    onKeyDown={(e) => move(e, inputs, inputs.indexOf(anchor), 'input')}
                  >
                    <span>{upper.width < 110 && summary ? '摘要' : input}</span>
                    <b>{fmt(projectedTokens(g))}</b>
                  </button>
                )}
                <button
                  type="button"
                  className="sg-middle"
                  data-track="group"
                  data-segment-key={g.key}
                  aria-pressed={selected}
                  tabIndex={selected ? 0 : -1}
                  title={title}
                  aria-label={`选择${title}`}
                  style={place(middle)}
                  onClick={() => select(anchor)}
                  onKeyDown={(e) => move(e, anchors, i, 'group')}
                >
                  <b>{code}</b>
                  {middle.width > 166 && <span>{g.title}</span>}
                  <small>{label}</small>
                </button>
                <button
                  type="button"
                  className="sg-lower"
                  data-track="projection"
                  data-projection-key={g.key}
                  aria-label={`分段投影 ${projectionTitle}`}
                  aria-pressed={selected}
                  tabIndex={selected ? 0 : -1}
                  title={withExcerpt(projectionTitle, draft ? g.summary : excerpt)}
                  style={place(lower)}
                  onClick={() => select(anchor)}
                  onKeyDown={(e) => move(e, anchors, i, 'projection')}
                >
                  <span>{result}</span>
                  <b>{kept ? `${fmt(batch.length)} 条 · ${fmt(projection)} T` : beforeAfter}</b>
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
