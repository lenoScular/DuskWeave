import type { ContextPartItem, ContextPartKind } from '@shared/extensionPlugins/events';
import type { ContextOccupancy } from '@shared/types/agent';

export type GroupKind = ContextPartKind | 'reminders';
export interface ContextGroup {
  kind: GroupKind;
  fixed: boolean;
  tokens: number;
  items: ContextPartItem[];
}

/** 不把动态提醒计入每轮常驻开销。无 parts 的快照保留分桶数，不猜测轮次或文件。 */
export function contextGroups({ parts, buckets }: ContextOccupancy): ContextGroup[] {
  const part = (kind: ContextPartKind) => parts?.find((p) => p.kind === kind);
  const groups: ContextGroup[] = [];
  function add(kind: GroupKind, fixed: boolean, tokens: number, items: ContextPartItem[] = []) {
    if (tokens > 0)
      groups.push({
        kind,
        fixed,
        tokens,
        items: items.filter(
          (i) =>
            i.tokens > 0 &&
            i.tag !== 'aggregate' &&
            !(kind === 'system' && i.name === 'system' && !i.tag)
        ),
      });
  }
  const memory = part('memory')?.items ?? [];
  add('system', true, part('system')?.tokens ?? buckets.system, part('system')?.items);
  add('tools', true, part('tools')?.tokens ?? buckets.tools, part('tools')?.items);
  add(
    'memory',
    true,
    buckets.instructions,
    memory.filter((i) => i.tag !== 'reminder')
  );
  add('skills', true, part('skills')?.tokens ?? buckets.skills, part('skills')?.items);
  add('reminders', false, buckets.reminders);
  add('files', false, part('files')?.tokens ?? 0, part('files')?.items);
  add('results', false, part('results')?.tokens ?? 0, part('results')?.items);
  add(
    'chat',
    false,
    part('chat')?.tokens ??
      Math.max(
        0,
        buckets.conversation +
          buckets.compaction -
          (part('files')?.tokens ?? 0) -
          (part('results')?.tokens ?? 0)
      ),
    part('chat')?.items
  );
  return groups;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface MapCell extends Rect {
  kind: GroupKind | 'free';
  tokens: number;
  item?: ContextPartItem;
  members?: ContextPartItem[];
}

/** 按权重接近对半的位置递归切长边。先切分类，再切条目，保持相同颜色连在一起。 */
function tile<T extends { tokens: number }>(
  items: T[],
  rect: Rect,
  emit: (item: T, box: Rect) => void
) {
  if (!items.length) return;
  if (items.length === 1) return emit(items[0], rect);
  const total = items.reduce((n, i) => n + i.tokens, 0);
  let cut = 1;
  let first = items[0].tokens;
  while (cut < items.length - 1 && first + items[cut].tokens / 2 < total / 2)
    first += items[cut++].tokens;
  const horizontal = rect.w >= rect.h;
  const length = ((horizontal ? rect.w : rect.h) * first) / total;
  tile(items.slice(0, cut), horizontal ? { ...rect, w: length } : { ...rect, h: length }, emit);
  tile(
    items.slice(cut),
    horizontal
      ? { ...rect, x: rect.x + length, w: rect.w - length }
      : { ...rect, y: rect.y + length, h: rect.h - length },
    emit
  );
}

/** 小项只在图中合并；下方可查看 worker 上报的全部明细。 */
function visibleItems(
  group: ContextGroup,
  box: Rect
): (ContextPartItem & { members?: ContextPartItem[] })[] {
  const items = [...group.items].sort(
    (a, b) => Number(a.tag === 'more') - Number(b.tag === 'more') || b.tokens - a.tokens
  );
  const budget = Math.min(12, Math.floor((box.w * box.h) / 2300));
  if (items.length <= 1 || budget < 2) return items.length === 1 ? items : [];
  const small = items.findIndex((i) => (i.tokens * box.w * box.h) / group.tokens < 1100);
  const count = Math.min(small === -1 ? items.length : small, budget - 1);
  if (count >= items.length - 1 && items.length <= budget) return items;
  if (!count) return [];
  const tail = items.slice(count);
  return [
    ...items.slice(0, count),
    {
      tag: 'more',
      name: 'other',
      members: tail,
      tokens: tail.reduce((n, i) => n + i.tokens, 0),
      n: tail.reduce((n, i) => n + (i.tag === 'more' || i.tag === 'turns' ? (i.n ?? 1) : 1), 0),
    },
  ];
}

export function mapLayout(
  groups: ContextGroup[],
  width: number,
  height: number,
  occupied = 1
): MapCell[] {
  if (!(width > 0 && height > 0)) return [];
  const cells: MapCell[] = [];
  const w = width * Math.max(0, Math.min(1, occupied));
  if (w > 0)
    tile(groups, { x: 0, y: 0, w, h: height }, (group, box) => {
      const items = visibleItems(group, box);
      if (!items.length) cells.push({ ...box, kind: group.kind, tokens: group.tokens });
      else
        tile(items, box, (item, rect) =>
          cells.push({
            ...rect,
            kind: group.kind,
            tokens: item.tokens,
            item,
            members: item.members,
          })
        );
    });
  if (w < width) cells.push({ x: w, y: 0, w: width - w, h: height, kind: 'free', tokens: 0 });
  return cells;
}
