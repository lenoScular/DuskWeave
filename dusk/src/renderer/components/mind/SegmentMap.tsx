import { type MindRow, mindNo } from '@shared/mind';
import { ArrowDownToLine, History, Layers3 } from 'lucide-react';
import { type KeyboardEvent, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  fmt,
  type Lane,
  layoutProjection,
  projectedTokens,
  type Rect,
  segmentRange,
  serial,
  statusOf,
  toneOf,
  unitsFor,
  who,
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
  const rows = useMemo(() => lanes.flatMap((l) => l.rows), [lanes]);
  const segments = useMemo(
    () => lanes.map((lane, i) => unitsFor(lane, tracks[i].lower, active)),
    [lanes, tracks, active]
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
  const anchors = lanes.map((l) => l.rows[0]);
  const inputs = lanes.filter((_, i) => tracks[i].upper).map((l) => l.rows[0]);
  const rawIndex = rows.indexOf(active);
  return (
    <div className="sg-map">
      <div className="sg-axis" aria-hidden="true">
        <b data-lane-title>
          <ArrowDownToLine />
          投影历史
        </b>
        <b data-lane-title>
          <Layers3 />
          分段
        </b>
        <b data-lane-title>
          <History />
          原始历史
        </b>
      </div>
      <div className="sg-scroll" ref={scroll}>
        <div
          className="sg-plot"
          style={{ width: span }}
          onPointerLeave={() => highlight(undefined)}
        >
          <svg viewBox={`0 0 ${span} 206`} preserveAspectRatio="none" aria-hidden="true">
            {lanes.map(({ group: g, rows }, i) => {
              const { upper, middle } = tracks[i];
              return (
                <g key={g.key} data-tone={toneOf(g)} data-lit={focus === g.key}>
                  {upper && (
                    <path
                      d={band(upper, middle, 37, 83)}
                      onPointerEnter={() => highlight(g.key)}
                      onClick={() => select(rows[0])}
                    />
                  )}
                  {segments[i].map(({ rect, row, items, selected }) => {
                    const start = {
                      x: middle.x + middle.width * 0.075 + (rect.x - middle.x) * 0.85,
                      width: rect.width * 0.85,
                    };
                    return (
                      <path
                        key={items[0].id}
                        data-raw-band={row.no}
                        data-chosen={selected || undefined}
                        d={band(start, rect, 123, 166)}
                        onPointerEnter={() => highlight(g.key)}
                        onClick={() => select(row)}
                      />
                    );
                  })}
                </g>
              );
            })}
          </svg>
          {lanes.map(({ group: g, rows: batch }, i) => {
            const { upper, middle, lower } = tracks[i];
            const code = serial(i);
            const label = statusOf(g);
            const selected = g.key === active.group;
            const input =
              g.kind === 'native'
                ? '整窗摘要'
                : g.kind === 'summary'
                  ? '分段摘要'
                  : g.kind === 'excluded'
                    ? '编辑后'
                    : '原文';
            const title = `${code} · ${segmentRange(batch)} · ${label} · ${g.title}`;
            const units = segments[i];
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
                    aria-pressed={selected}
                    tabIndex={selected || (!tracks[index].upper && inputs[0] === batch[0]) ? 0 : -1}
                    style={place(upper)}
                    title={`${input} · 约 ${fmt(projectedTokens(g))} Token · ${title}`}
                    aria-label={`${code} ${input} ${fmt(projectedTokens(g))} Token`}
                    onClick={() => select(batch[0])}
                    onKeyDown={(e) => move(e, inputs, inputs.indexOf(batch[0]), 'input')}
                  >
                    {upper.width >= 72 && (
                      <span>{upper.width < 110 && input.endsWith('摘要') ? '摘要' : input}</span>
                    )}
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
                  onClick={() => select(batch[0])}
                  onKeyDown={(e) => move(e, anchors, i, 'group')}
                >
                  <b>{code}</b>
                  {middle.width > 166 && <span>{g.title}</span>}
                  <small>{label}</small>
                </button>
                <div className="sg-lower" style={place(lower)}>
                  {units.map(({ items: unit, row: r, cited: ref, selected: contains, rect }) => {
                    const groupName =
                      unit.length > 1
                        ? `${segmentRange(unit)} · ${unit.length} 条`
                        : `${mindNo(r.no)} · ${who(r)} · ${r.text.slice(0, 85)}`;
                    return (
                      <button
                        type="button"
                        key={unit[0].id}
                        data-track="raw"
                        style={{ width: rect.width, left: rect.x - lower.x }}
                        data-mind-no={r.no}
                        data-role={unit.length > 1 ? 'batch' : r.role}
                        data-cited={ref || undefined}
                        data-removed={unit.every((x) => x.visibility === 'omitted') || undefined}
                        aria-label={`定位 ${groupName}`}
                        aria-pressed={contains}
                        tabIndex={contains ? 0 : -1}
                        title={groupName}
                        onClick={() => select(r)}
                        onKeyDown={(e) => move(e, rows, rawIndex, 'raw')}
                      >
                        {unit.length > 1
                          ? `${unit.length} 条`
                          : rect.width > 94
                            ? `${who(r)} ${mindNo(r.no)}`
                            : rect.width > 43
                              ? mindNo(r.no)
                              : `#${r.no}`}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
