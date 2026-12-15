import { type DragEvent, type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { applyProjectOrder, moveVisibleRow } from '@/stores/settings/projectOrder';
import {
  ARCHIVED_PROJECTS_KEY,
  ARCHIVED_SESSION_ORDER_KEY,
  type OrderKey,
  PROJECT_ORDER_KEY,
  readSidebarOrder,
  sessionOrderKey,
  subscribeSidebarOrder,
  writeSidebarOrder,
} from '@/stores/settings/sidebarOrderStorage';

type Edge = 'before' | 'after';
type Row = { key: OrderKey; id: string };

function preferences(projects: readonly { id: string }[]) {
  const sessions = new Map<OrderKey, string[]>();
  for (const { id } of projects) {
    const key = sessionOrderKey(id);
    sessions.set(key, readSidebarOrder(key));
  }
  sessions.set(ARCHIVED_SESSION_ORDER_KEY, readSidebarOrder(ARCHIVED_SESSION_ORDER_KEY));
  return {
    archived: new Set(readSidebarOrder(ARCHIVED_PROJECTS_KEY)),
    projects: readSidebarOrder(PROJECT_ORDER_KEY),
    sessions,
  };
}

/** 标题按钮发起拖拽，整行接收落点。项目 li 包括展开的子列表；按 key 隔离嵌套的拖放。 */
export function useDuskSidebarSort<T extends { id: string }>(
  projects: readonly T[],
  ready: boolean,
  onError: (message: string) => void
) {
  const [saved, setSaved] = useState(() => preferences(projects));
  useEffect(() => {
    const refresh = () => setSaved(preferences(projects));
    refresh();
    return subscribeSidebarOrder(refresh);
  }, [projects]);

  const source = useRef<Row | null>(null);
  const [over, setOver] = useState<(Row & { edge: Edge }) | null>(null);
  function end() {
    source.current = null;
    setOver(null);
  }

  function group(key: OrderKey, all: string[], visible: string[]) {
    const enabled = ready && visible.length > 1;
    function save(from: string, to: string, edge: Edge) {
      const next = moveVisibleRow(all, visible, from, to, edge);
      if (!next) return;
      try {
        writeSidebarOrder(key, next);
        onError('');
      } catch {
        onError('无法保存侧栏顺序，请重试。');
      }
    }
    return (id: string) => {
      if (!enabled) return {};
      function dropEdge(event: DragEvent<HTMLLIElement>) {
        // 项目 li 可能很长，始终以标题为分界；投在子列表上也放到整组后面。
        const row = event.currentTarget.querySelector('.dusk-session-row') ?? event.currentTarget;
        const { top, height } = row.getBoundingClientRect();
        return event.clientY < top + height / 2 ? 'before' : 'after';
      }
      return {
        handle: {
          draggable: true,
          'aria-description': '拖动排序，或按 Alt 加上、下方向键移动',
          'aria-keyshortcuts': 'Alt+ArrowUp Alt+ArrowDown',
          onDragStart(event: DragEvent<HTMLButtonElement>) {
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData('application/x-dusk-sidebar', 'move');
            source.current = { key, id };
          },
          onDragEnd: end,
          onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
            if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
            if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
            event.preventDefault();
            event.stopPropagation();
            const up = event.key === 'ArrowUp';
            const neighbor = visible[visible.indexOf(id) + (up ? -1 : 1)];
            if (!neighbor) return;
            const button = event.currentTarget;
            save(id, neighbor, up ? 'before' : 'after');
            queueMicrotask(() => button.focus());
          },
        },
        target: {
          'data-drop-edge': over?.key === key && over.id === id ? over.edge : undefined,
          onDragOver(event: DragEvent<HTMLLIElement>) {
            if (source.current?.key !== key || source.current.id === id) return;
            event.preventDefault();
            event.stopPropagation();
            event.dataTransfer.dropEffect = 'move';
            const edge = dropEdge(event);
            if (over?.key !== key || over.id !== id || over.edge !== edge)
              setOver({ key, id, edge });
          },
          onDragLeave(event: DragEvent<HTMLLIElement>) {
            if (over?.key !== key || over.id !== id) return;
            if (
              event.relatedTarget instanceof Node &&
              event.currentTarget.contains(event.relatedTarget)
            )
              return;
            setOver(null);
          },
          onDrop(event: DragEvent<HTMLLIElement>) {
            if (source.current?.key !== key) return;
            event.preventDefault();
            event.stopPropagation();
            save(source.current.id, id, dropEdge(event));
            end();
          },
        },
      };
    };
  }

  const orderedProjects = applyProjectOrder(projects, saved.projects);
  function orderedSessions(key: OrderKey, ids: string[]) {
    const order = saved.sessions.get(key);
    if (!order?.length) return ids;
    return applyProjectOrder(
      ids.map((id) => ({ id })),
      order,
      'first'
    ).map(({ id }) => id);
  }
  return { archived: saved.archived, orderedProjects, orderedSessions, group };
}
