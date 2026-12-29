import { type KeyboardEvent, type ReactNode, useRef } from 'react';
import { Link } from 'react-router';
import { useWorkspace } from '../frames/_layout';

const regularTabs = [
  { id: 'partners', label: '在场伙伴', icon: 'icon-[lucide--users-round]' },
  { id: 'files', label: '文件', icon: 'icon-[lucide--folder-open]' },
  { id: 'design', label: '设计画布', icon: 'icon-[lucide--panels-top-left]' },
  { id: 'browser', label: '浏览器', icon: 'icon-[lucide--globe]' },
  { id: 'emulator', label: '模拟器', icon: 'icon-[lucide--smartphone]' },
] as const;
const workTab = { id: 'work', label: '工作状态', icon: 'icon-[lucide--list-checks]' } as const;
export type ActivityTab = (typeof regularTabs)[number]['id'];

const buttonStyle = 'grid size-8 shrink-0 place-items-center rounded-control text-muted hover:bg-raised hover:text-surface-foreground';

export function ActivityToggle({ id, open = false, onToggle, buttonRef }: {
  id?: string;
  open?: boolean;
  onToggle?: () => void;
  buttonRef?: React.Ref<HTMLButtonElement>;
}) {
  const label = onToggle ? (open ? '收起会话面板' : '打开会话面板') : '开启会话后可打开会话面板';
  return (
    <button
      ref={buttonRef}
      type="button"
      aria-label={label}
      title={label}
      aria-expanded={onToggle ? open : undefined}
      aria-controls={open ? id : undefined}
      disabled={!onToggle}
      className={`${buttonStyle} ${open ? 'bg-raised text-primary' : ''} disabled:opacity-40`}
      onClick={onToggle}
    >
      <span className="icon-[lucide--panel-right] size-4" aria-hidden="true" />
    </button>
  );
}

export function ConversationActivity<T extends ActivityTab | 'work' = ActivityTab>({ id, tab, onChange, onClose, children, withWork }: {
  id: string;
  tab: T;
  withWork?: boolean;
  onChange: (value: T) => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const tabs = withWork ? [workTab, ...regularTabs] : regularTabs;
  const tabButtons = useRef<Array<HTMLButtonElement | null>>([]);

  function moveTab(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const count = tabs.length;
    const next = event.key === 'ArrowRight' ? (index + 1) % count
      : event.key === 'ArrowLeft' ? (index + count - 1) % count
      : event.key === 'Home' ? 0 : event.key === 'End' ? count - 1 : -1;
    if (next === -1) return;
    event.preventDefault();
    onChange(tabs[next].id as T);
    tabButtons.current[next]?.focus();
  }

  return (
    <aside
      id={id}
      aria-label="会话面板"
      className="relative flex min-h-0 min-w-0 flex-col pt-3"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.defaultPrevented || event.target instanceof HTMLSelectElement) return;
        event.stopPropagation();
        onClose();
      }}
    >
      <div className="relative z-10 flex shrink-0 items-end gap-2 pl-3 pr-4">
        <div role="tablist" aria-label="会话面板标签" className="flex min-w-0 flex-1 gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {tabs.map(({ id: value, label, icon }, index) => (
            <button
              key={value}
              id={`${id}-tab-${value}`}
              ref={(node) => { tabButtons.current[index] = node; }}
              type="button"
              role="tab"
              title={label}
              aria-selected={tab === value}
              aria-controls={tab === value ? `${id}-content` : undefined}
              tabIndex={tab === value ? 0 : -1}
              className={`relative -mb-px flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-t-lg border px-2.5 text-xs ${tab === value ? 'border-line/65 border-b-panel bg-panel font-semibold' : 'border-transparent text-muted hover:bg-raised'}`}
              onClick={() => onChange(value as T)}
              onKeyDown={(event) => moveTab(event, index)}
            >
              <span className={`${icon} size-4`} aria-hidden="true" />
              <span className={withWork && tab !== value ? 'sr-only' : undefined}>{label}</span>
            </button>
          ))}
        </div>
        <button type="button" className={`${buttonStyle} mb-1`} title="关闭会话面板" aria-label="关闭会话面板" onClick={onClose}>
          <span className="icon-[lucide--x] size-4" aria-hidden="true" />
        </button>
      </div>
      <div id={`${id}-content`} role="tabpanel" tabIndex={0} aria-labelledby={`${id}-tab-${tab}`} className="min-h-0 flex-1 overflow-y-auto rounded-tl-xl border-l border-t border-line/65 bg-panel">
        {children}
      </div>
    </aside>
  );
}

export function ConversationDesignTab({ onOpen }: { onOpen: (taskId: string) => void }) {
  const { session, work } = useWorkspace();
  const designs = work.tasks.filter((task) => task.sessionId === session.id && task.design);
  return (
    <section aria-label="当前会话的设计成果" className="px-6 pb-6 pt-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">设计成果</h2>
        <span className="text-xs tabular-nums text-quiet">{designs.length} 份</span>
      </div>
      <p className="mt-2 text-xs leading-relaxed text-muted">只显示当前会话的画板。打开稿件后可预览、批注和回看版本。</p>
      {designs.length === 0 ? (
        <p className="mt-5 rounded-control bg-rail px-3 py-4 text-sm text-muted">还没有设计成果。在聊天里发起设计任务后，画板会显示在这里。</p>
      ) : (
        <ul className="mt-5 divide-y divide-line/55 border-t border-line/55">
          {designs.map((task) => (
            <li key={task.id}>
              <button type="button" onClick={() => onOpen(task.id)} className="flex w-full items-center gap-3 rounded-control px-2 py-3 text-left hover:bg-raised">
                <span className="icon-[lucide--panel-top] size-4 shrink-0 text-primary" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="break-words text-sm font-medium">{task.title}</p>
                  <p className="mt-1 text-xs text-quiet">{task.design?.version ? `版本 ${task.design.version}` : '制作中'} · {task.ownerName}</p>
                </div>
                <span className="icon-[lucide--chevron-right] size-4 shrink-0 text-quiet" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
