import type { AgentSessionCustomEntry } from '@shared/types/agent';
import {
  CircleAlert,
  CircleCheck,
  Clock3,
  GitFork,
  Loader2,
  MessageSquareText,
  X,
} from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import type { PanelMemory } from '@/components/app/duskRecent';
import { hideTaskLabel, readHiddenTaskLabels } from '@/components/app/duskRecent';
import { SessionHistoryDialog } from '@/components/bots/SessionHistoryDialog';
import { useSessionsStore } from '@/stores/sessions';
import { type TaskRow, taskRows } from './duskTaskRows';

export function DuskTaskStrip({
  parent,
  id,
  entries,
  memory,
  progress,
}: {
  parent: string;
  id: string;
  entries?: readonly AgentSessionCustomEntry[];
  memory: PanelMemory;
  progress: (run: string, member?: string) => void;
}) {
  const children = useSessionsStore(
    useShallow((state) =>
      (state.conversations[parent]?.coworkerIds ?? []).flatMap((key) => {
        const child = state.conversations[key];
        return child ? [child] : [];
      })
    )
  );
  const [hidden, hide] = useState(() => {
    const next = new Set([...readHiddenTaskLabels(parent), ...(memory.hiddenTasks ?? [])]);
    memory.hiddenTasks = next;
    return next;
  });
  const rows = useMemo(
    () => taskRows(parent, entries ?? [], children, hidden),
    [parent, entries, children, hidden]
  );
  const select = useSessionsStore((s) => s.selectTab);
  const [history, view] = useState<{ id: string; name: string }>();
  const read = useCallback(
    (before?: number) =>
      history
        ? window.electronAPI.agent.readChildRun(parent, history.id, before)
        : Promise.resolve({
            ok: false as const,
            code: 'not-found' as const,
            error: '未找到任务记录。',
          }),
    [parent, history]
  );
  if (!rows.length && parent === id) return null;
  function close(row: TaskRow) {
    if (row.child === id) select(parent);
    const next = new Set(hidden).add(row.key);
    memory.hiddenTasks = next;
    hideTaskLabel(parent, row.key);
    hide(next);
  }
  return (
    <>
      <nav className="dusk-roster-tasks no-drag" aria-label="会话和任务记录">
        <button
          type="button"
          className="dusk-root-tab"
          aria-pressed={id === parent}
          onClick={() => select(parent)}
        >
          <MessageSquareText size={14} />
          会话
        </button>
        {rows.map((row) => {
          const error = [
            '失败',
            '分工失败',
            '未完成',
            '受阻',
            '待修订',
            '已中断',
            '待澄清',
          ].includes(row.label);
          const Icon = row.live
            ? Loader2
            : error
              ? CircleAlert
              : row.label === '等待前置'
                ? Clock3
                : row.run && !row.member
                  ? GitFork
                  : CircleCheck;
          return (
            <div
              key={row.key}
              className="dusk-task-chip"
              data-error={error || undefined}
              data-selected={id === row.child || undefined}
            >
              <button
                type="button"
                title={`${row.hint} · ${row.child ? '查看任务会话' : row.history ? '回看任务记录' : '查看分工'}`}
                aria-pressed={id === row.child}
                onClick={() => {
                  if (row.child) select(parent, row.child);
                  else if (row.history) view({ id: row.history, name: row.name });
                  else if (row.run) progress(row.run, row.member);
                }}
              >
                <Icon size={13} className={row.live ? 'motion-safe:animate-spin' : undefined} />
                <b>{row.name}</b>
                <small>{row.label}</small>
              </button>
              {row.closable && (
                <button
                  type="button"
                  className="dusk-hide-task"
                  aria-label={`收起任务标签：${row.name}`}
                  title="仅隐藏标签，保留记录"
                  onClick={() => close(row)}
                >
                  <X size={12} />
                </button>
              )}
            </div>
          );
        })}
      </nav>
      {history && (
        <SessionHistoryDialog
          conversationId={history.id}
          title={`${history.name} · 任务记录`}
          read={read}
          botSession={false}
          onClose={() => view(undefined)}
        />
      )}
    </>
  );
}
