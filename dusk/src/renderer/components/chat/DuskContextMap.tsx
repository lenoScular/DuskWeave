import type { ContextPartItem } from '@shared/extensionPlugins/events';
import type { ContextOccupancy } from '@shared/types/agent';
import { ChevronRight, Layers3, MessagesSquare } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { Tooltip, TooltipPopup, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { formatTokens } from '@/stores/sessions/stats';
import { sectionLabels } from './contextBreakdown';
import {
  type ContextGroup,
  contextGroups,
  type GroupKind,
  type MapCell,
  mapLayout,
} from './contextMap';

const number = new Intl.NumberFormat('zh-CN');
const names = {
  system: '系统提示',
  tools: '工具定义',
  skills: '技能目录',
  memory: '项目指令',
  reminders: '临时提醒',
  chat: '对话消息',
  files: '读入文件',
  results: '工具结果',
  free: '剩余空间',
};
const notes = {
  system: '按模型收到的系统段落拆分，不含项目指令和技能目录。',
  tools: '可用工具的名称、描述与参数格式，不含调用结果。',
  memory: '当前工作区载入的指令文件。',
  skills: '当前启用的技能索引，不含按需读取的技能正文。',
  reminders: '等待发送的任务通知，不计入固定提示词。',
  files: '含读取的文件、图片和可识别的命令读取结果。',
  results: '按工具合计返回内容；文件读取已单独统计。',
  chat: '按轮次统计消息正文，已压缩的对话仅计算摘要。',
};
function percent(value: number, total: number) {
  if (!total) return '—';
  const ratio = (100 * value) / total;
  return ratio > 0 && ratio < 0.1 ? '<0.1%' : `${Number(ratio.toFixed(1))}%`;
}

function label(item: ContextPartItem) {
  switch (item.tag) {
    case 'more':
      return `另外 ${item.n} 项`;
    case 'turns':
      return `更早 ${item.n} 轮`;
    case 'turn':
      return `第 ${item.name} 轮`;
    case 'image':
      return '图片';
    case 'compacted':
      return '压缩摘要';
    case 'section':
      return sectionLabels.get(item.name)?.[0] ?? '其他扩展';
    case 'result':
    case 'mcp':
      return item.n ? `${item.name} ×${item.n}` : item.name;
    default:
      return item.name;
  }
}

function hint(item?: ContextPartItem) {
  if (item?.tag === 'section') return sectionLabels.get(item.name)?.[1];
  if (item?.tag === 'mcp') return 'MCP 服务 · 按工具数量合并';
  if (item?.tag === 'shell') return '通过命令读取';
  if (item?.tag === 'result' && item.n) return `${item.n} 次调用的结果合计`;
}

interface Selection {
  kind: GroupKind;
  members?: ContextPartItem[];
}

type View = 'window' | 'used' | 'fixed';

function Tiles({
  groups,
  total,
  ratio,
  remaining,
  capacity,
  fixedOnly,
  onSelect,
}: {
  groups: ContextGroup[];
  total: number;
  ratio: number;
  remaining: number;
  capacity: number;
  fixedOnly: boolean;
  onSelect: (selection: Selection) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const resize = new ResizeObserver(([entry]) =>
      setSize({ w: entry.contentRect.width, h: entry.contentRect.height })
    );
    resize.observe(el);
    return () => resize.disconnect();
  }, []);
  function renderCell({ kind, item, members, tokens, x, y, w, h }: MapCell) {
    const free = kind === 'free';
    const title = item ? label(item) : names[kind];
    const short =
      item && (kind === 'files' || kind === 'memory') ? title.split(/[\\/]/).at(-1) : title;
    const count = free ? remaining : tokens;
    const share = percent(count, free ? capacity : total);
    const group = groups.find((g) => g.kind === kind);
    const description = hint(item) ?? (!item && group ? notes[group.kind] : undefined);
    const key = `${kind}:${item?.tag}:${item?.name}`;
    const preview = members ?? (!item ? group?.items : undefined);
    return (
      <Tooltip key={key} disableHoverablePopup>
        <TooltipTrigger
          render={<button type="button" />}
          data-context-kind={kind}
          aria-label={`${title}，${number.format(count)} Token，${share}`}
          className="dusk-map-tile"
          style={{ left: x, top: y, width: w, height: h, padding: Math.min(2, w / 7, h / 7) }}
          onClick={() => {
            if (!free) onSelect({ kind, members: members ?? (item ? [item] : undefined) });
          }}
        >
          <span className="dusk-map-face">
            {w >= 48 && h >= 30 && (
              <strong className="truncate">
                {w < 72 && item?.tag === 'turn' ? `#${item.name}` : short}
              </strong>
            )}
            {w >= 48 && h >= 50 && (
              <span className="truncate">
                {formatTokens(count)}
                {free ? ` · ${share}` : item && w >= 116 ? ` · ${names[kind]}` : ''}
              </span>
            )}
          </span>
        </TooltipTrigger>
        <TooltipPopup
          className="dusk-map-tooltip max-w-[min(320px,85vw)] text-wrap motion-reduce:transition-none"
          sideOffset={6}
        >
          <div className="grid gap-1 p-1 text-xs">
            <span className="text-muted-foreground">
              {free ? '上下文窗口' : `${group?.fixed ? '固定提示词' : '会话内容'} · ${names[kind]}`}
            </span>
            <strong className="break-all text-sm">{title}</strong>
            {description && <span className="text-muted-foreground">{description}</span>}
            <span className="tabular-nums">
              {number.format(count)} Token ·{' '}
              {free ? '占窗口' : fixedOnly ? '占固定提示词' : '占分类合计'} {share}
            </span>
            {item && group && (
              <span className="text-muted-foreground">
                占{names[kind]} {percent(tokens, group.tokens)}
              </span>
            )}
            {preview?.slice(0, 3).map((entry) => (
              <div
                key={`${entry.tag}:${entry.name}`}
                className="flex justify-between gap-3 text-muted-foreground"
              >
                <span className="truncate">{label(entry)}</span>
                <span>{formatTokens(entry.tokens)}</span>
              </div>
            ))}
          </div>
        </TooltipPopup>
      </Tooltip>
    );
  }
  return (
    <TooltipProvider delay={140} closeDelay={0}>
      <div ref={ref} className="dusk-map-canvas" role="group" aria-label="上下文占用矩形图">
        {mapLayout(groups, size.w, size.h, ratio).map(renderCell)}
      </div>
    </TooltipProvider>
  );
}

function Detail({
  group,
  selected,
  id,
}: {
  group: ContextGroup;
  selected?: ContextPartItem[];
  id: string;
}) {
  const list = useRef<HTMLUListElement>(null);
  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    const row = selected && el.querySelector<HTMLElement>('[aria-current=true]');
    el.scrollTop = row ? row.offsetTop - (el.clientHeight - row.offsetHeight) / 2 : 0;
  }, [selected]);
  return (
    <section
      className="dusk-map-detail"
      data-context-kind={group.kind}
      id={id}
      aria-label={`${names[group.kind]}明细`}
    >
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <i className="dusk-map-dot" />
        {names[group.kind]}明细{' '}
        <span className="ml-auto tabular-nums">{number.format(group.tokens)} Token</span>
      </h3>
      <p className="dusk-context-muted mt-1 mb-2 text-xs">{notes[group.kind]}</p>
      {group.items.length > 0 ? (
        <ul ref={list} className="dusk-map-list">
          {group.items.map((item) => {
            const active = selected?.some((s) => s.tag === item.tag && s.name === item.name);
            const description = hint(item);
            return (
              <li key={`${item.tag}:${item.name}`} aria-current={active || undefined}>
                <div className="min-w-0 break-all">
                  {label(item)}
                  {description && (
                    <p className="dusk-context-muted mt-0.5 text-xs">{description}</p>
                  )}
                </div>
                <b>{number.format(item.tokens)}</b>
                <span className="dusk-context-muted">{percent(item.tokens, group.tokens)}</span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="dusk-context-muted py-5 text-center text-xs">当前快照仅有分类合计</p>
      )}
    </section>
  );
}

export function ContextMap({ occupancy }: { occupancy: ContextOccupancy }) {
  const { used, estimated } = occupancy;
  const capacity = Math.max(0, occupancy.contextWindow ?? 0);
  const remaining = Math.max(0, capacity - used);
  const ratio = capacity ? Math.min(used / capacity, 1) : 1;
  const groups = contextGroups(occupancy);
  const sum = (list: ContextGroup[]) => list.reduce((n, g) => n + g.tokens, 0);
  const fixed = groups.filter((g) => g.fixed);
  const dynamic = groups.filter((g) => !g.fixed);
  const total = sum(groups);
  const [view, setView] = useState<View>(() =>
    capacity && (ratio === 0 || ratio >= 0.18) ? 'window' : 'used'
  );
  const fixedOnly = view === 'fixed' && fixed.length > 0;
  const scope = fixedOnly ? fixed : groups;
  const scopeTotal = sum(scope);
  const whole = view === 'window' && capacity > 0;
  const [selection, select] = useState<Selection>();
  const selected = scope.find((g) => g.kind === selection?.kind) ?? scope[0];
  const detailId = useId();
  useLayoutEffect(() => {
    if (selection) document.getElementById(detailId)?.scrollIntoView({ block: 'nearest' });
  }, [selection, detailId]);

  function categoryList(title: string, list: ContextGroup[]) {
    if (!list.length) return null;
    const Icon = list[0].fixed ? Layers3 : MessagesSquare;
    return (
      <section aria-label={title}>
        <h3 className="flex items-center gap-2 px-2 text-sm font-semibold">
          <Icon className="size-4" />
          {title}
          <span className="ml-auto text-xs">{number.format(sum(list))} Token</span>
        </h3>
        {list.map((g) => {
          const active = selected.kind === g.kind;
          return (
            <button
              type="button"
              key={g.kind}
              className="dusk-map-row"
              aria-controls={detailId}
              aria-pressed={active}
              onClick={() => select({ kind: g.kind })}
              data-context-kind={g.kind}
            >
              <i className="dusk-map-dot" />
              <span>{names[g.kind]}</span>
              <span className="dusk-map-track">
                <span style={{ width: `${(100 * g.tokens) / scopeTotal}%` }} />
              </span>
              <b>{number.format(g.tokens)}</b>
              <span className="dusk-context-muted">{percent(g.tokens, scopeTotal)}</span>
              <ChevronRight className="size-3" />
            </button>
          );
        })}
      </section>
    );
  }

  return (
    <div className="dusk-map tabular-nums">
      <section className="dusk-map-summary" aria-label="上下文窗口">
        <div>
          <p>上下文窗口{estimated ? ' · 估算' : ''}</p>
          <div className="flex flex-wrap items-baseline gap-x-3">
            <strong data-context-percent>
              {capacity ? percent(Math.min(used, capacity), capacity) : number.format(used)}
            </strong>
            <span>
              {capacity
                ? `${number.format(used)} / ${number.format(capacity)} Token`
                : 'Token · 容量未知'}
            </span>
          </div>
        </div>
        <div>
          <p>固定提示词 · {capacity ? `约占窗口 ${percent(sum(fixed), capacity)}` : '估算'}</p>
          <strong>{number.format(sum(fixed))}</strong> Token
        </div>
        {capacity > 0 && (
          <div>
            <p>剩余空间</p>
            <strong>{number.format(remaining)}</strong> Token
          </div>
        )}
      </section>
      {capacity > 0 && (
        <div
          className="dusk-map-meter"
          role="meter"
          aria-label="上下文占用比例"
          aria-valuenow={Math.min(used, capacity)}
          aria-valuemin={0}
          aria-valuemax={capacity}
        >
          {groups.map((g) => (
            <span
              key={g.kind}
              data-context-kind={g.kind}
              style={{ width: `${(100 * ratio * g.tokens) / total}%` }}
            />
          ))}
        </div>
      )}
      <div className="my-2 flex flex-wrap items-center justify-between gap-1">
        <p className="dusk-context-muted text-xs">
          {fixedOnly ? '仅展示固定提示词' : '分类占比按估算合计计算'} · 悬停查看，点击定位明细
        </p>
        {total > 0 && (
          <div className="dusk-map-switch" role="group" aria-label="图表范围">
            {capacity > 0 && (
              <button type="button" aria-pressed={whole} onClick={() => setView('window')}>
                整个窗口
              </button>
            )}
            <button
              type="button"
              aria-pressed={!whole && !fixedOnly}
              onClick={() => setView('used')}
            >
              仅看已用
            </button>
            {fixed.length > 0 && (
              <button type="button" aria-pressed={fixedOnly} onClick={() => setView('fixed')}>
                固定提示词
              </button>
            )}
          </div>
        )}
      </div>
      <Tiles
        groups={scope}
        total={scopeTotal}
        fixedOnly={fixedOnly}
        ratio={whole ? ratio : 1}
        capacity={capacity}
        remaining={remaining}
        onSelect={select}
      />
      {selected && (
        <div className="dusk-map-bottom">
          <div className="dusk-map-groups">
            {categoryList('固定提示词', fixed)}
            {!fixedOnly && categoryList('会话内容', dynamic)}
          </div>
          <Detail
            key={selected.kind}
            group={selected}
            selected={selection?.kind === selected.kind ? selection.members : undefined}
            id={detailId}
          />
        </div>
      )}
    </div>
  );
}
