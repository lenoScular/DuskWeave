import {
  ArrowRightToLine,
  Check,
  ChevronDown,
  Ellipsis,
  History,
  Loader2,
  MessageSquare,
  Pencil,
  Pin,
  PinOff,
  X,
  XCircle,
} from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { Menu, MenuItem, MenuPopup, MenuTrigger } from '@/components/ui/menu';
import { type CloseKind, closeTabs, type RecentTab, visibleTabs } from './duskRecent';

const labels = {
  partners: '在场伙伴',
  work: '工作状态',
  files: '文件',
  design: '设计画布',
  browser: '浏览器',
  android: '模拟器',
};
export function DuskRecentBar({
  tabs,
  active,
  view,
  describe,
  select,
  pin,
  close,
  rename,
}: {
  tabs: RecentTab[];
  active: string;
  view: keyof typeof labels | null;
  describe: (id: string) => { title: string; scope: string; working?: boolean };
  select: (id: string) => void;
  pin: (id: string) => void;
  close: (id: string, kind: CloseKind) => void;
  rename: (id: string) => void;
}) {
  const bar = useRef<HTMLElement>(null);
  const [limit, setLimit] = useState(4);
  useLayoutEffect(() => {
    const el = bar.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() =>
      setLimit(Math.max(1, Math.min(8, Math.floor((el.clientWidth - 156) / 149))))
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const visible = visibleTabs(tabs, active, limit);
  const hidden = tabs.length - visible.length;
  function list(extra: boolean) {
    return (
      <Menu>
        <MenuTrigger
          className="dusk-recents-list no-drag"
          aria-label={extra ? '全部顶部会话' : '最近打开'}
        >
          {extra ? (
            <>
              +{hidden}
              <ChevronDown size={14} />
            </>
          ) : (
            <>
              <History size={16} />
              <span>最近打开</span>
            </>
          )}
        </MenuTrigger>
        <MenuPopup align={extra ? 'end' : 'start'} className="w-80">
          {tabs
            .toSorted((a, b) => b.visit - a.visit)
            .map((t) => {
              const info = describe(t.id);
              const page = t.id === active ? view : t.panel.view;
              return (
                <MenuItem key={t.id} onClick={() => select(t.id)}>
                  {t.pinned ? <Pin /> : <MessageSquare />}
                  <span className="min-w-0 flex-1 truncate">
                    {info.title}
                    <small className="block truncate text-muted-foreground">{info.scope}</small>
                  </span>
                  <small className="text-muted-foreground">{page ? labels[page] : '已收起'}</small>
                  {t.id === active && <Check />}
                </MenuItem>
              );
            })}
        </MenuPopup>
      </Menu>
    );
  }
  return (
    <nav ref={bar} className="dusk-recents" aria-label="顶部会话">
      {list(false)}
      {visible.map((tab) => {
        const { id, pinned } = tab;
        const info = describe(id);
        const manage = (el: HTMLElement) =>
          el.querySelector<HTMLButtonElement>('.dusk-tab-actions')?.click();
        return (
          <div
            key={id}
            className="dusk-recent-tab no-drag"
            data-selected={id === active}
            onContextMenu={(e) => {
              e.preventDefault();
              manage(e.currentTarget);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
                e.preventDefault();
                manage(e.currentTarget);
              }
            }}
          >
            <button
              type="button"
              className="dusk-tab-name"
              title={`${info.scope} / ${info.title}`}
              aria-pressed={id === active}
              onClick={() => select(id)}
            >
              {info.working ? (
                <Loader2 aria-label="工作中" className="motion-safe:animate-spin" />
              ) : pinned ? (
                <Pin />
              ) : (
                <MessageSquare />
              )}
              <span>{info.title}</span>
            </button>
            <Menu>
              <MenuTrigger className="dusk-tab-actions" aria-label={`管理标签：${info.title}`}>
                <Ellipsis />
              </MenuTrigger>
              <MenuPopup className="w-60">
                <div className="truncate px-2 py-1 text-xs text-muted-foreground">
                  {info.scope} / {info.title}
                </div>
                <MenuItem onClick={() => pin(id)}>
                  {pinned ? <PinOff /> : <Pin />}
                  {pinned ? '取消固定' : '固定到左侧'}
                </MenuItem>
                <MenuItem onClick={() => rename(id)}>
                  <Pencil />
                  重命名会话
                </MenuItem>
                <MenuItem disabled={pinned} onClick={() => close(id, 'one')}>
                  <X />
                  关闭此标签
                </MenuItem>
                <MenuItem
                  disabled={closeTabs(tabs, id, 'others').tabs.length === tabs.length}
                  onClick={() => close(id, 'others')}
                >
                  <XCircle />
                  关闭其他标签
                </MenuItem>
                <MenuItem
                  disabled={closeTabs(tabs, id, 'right').tabs.length === tabs.length}
                  onClick={() => close(id, 'right')}
                >
                  <ArrowRightToLine />
                  关闭右侧标签
                </MenuItem>
                <p className="px-2 py-1 text-xs text-muted-foreground">
                  保留固定项，不删会话、不停止任务。
                </p>
              </MenuPopup>
            </Menu>
          </div>
        );
      })}
      {hidden > 0 && list(true)}
    </nav>
  );
}
