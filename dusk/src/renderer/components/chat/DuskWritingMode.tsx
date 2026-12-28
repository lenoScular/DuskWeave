import type { DuskParty } from '@shared/duskRoster';
import { ChevronDown, Feather, GitFork, Sparkles } from 'lucide-react';
import { Menu, MenuItem, MenuPopup, MenuTrigger } from '@/components/ui/menu';

export type WritingChoice =
  | { kind: 'auto' }
  | { kind: 'direct' }
  | { kind: 'team'; target: string };

export function DuskWritingMode({
  clusters,
  mode,
  onChange,
  hasLeader,
}: {
  clusters: DuskParty[];
  mode: WritingChoice;
  onChange: (choice: WritingChoice) => void;
  hasLeader: boolean;
}) {
  const Icon = mode.kind === 'auto' ? Sparkles : mode.kind === 'direct' ? Feather : GitFork;
  const label =
    mode.kind === 'auto'
      ? '自动'
      : mode.kind === 'direct'
        ? '直接写'
        : (clusters.find((p) => p.id === mode.target)?.name ?? '请重选集群');
  return (
    <Menu>
      <MenuTrigger
        type="button"
        title="仅下一条消息，明确点名优先"
        aria-label={`协作方式：${label}`}
        className="inline-flex h-7 max-w-36 items-center gap-1 rounded-lg px-2 text-xs text-muted-foreground hover:bg-accent"
      >
        <Icon size={14} />
        <span className="truncate">{label}</span>
        <ChevronDown size={12} />
      </MenuTrigger>
      <MenuPopup side="top" align="start" className="w-72">
        <p className="px-2 py-2 text-xs text-muted-foreground">
          仅下一条普通消息 · 明确 @ 点名优先
        </p>
        <MenuItem onClick={() => onChange({ kind: 'auto' })}>
          <Sparkles />
          自动 · 主控按需要分工
        </MenuItem>
        <MenuItem disabled={!hasLeader} onClick={() => onChange({ kind: 'direct' })}>
          <Feather />
          直接写 · 主控独立完成
        </MenuItem>
        <p className="px-2 pt-3 pb-1 text-xs text-muted-foreground">
          分工协作 · 直接交给受邀集群代表
        </p>
        {!clusters.length && <p className="px-2 py-2 text-xs">请先在「在场伙伴」中邀请集群。</p>}
        {clusters.map((p) => (
          <MenuItem key={p.id} onClick={() => onChange({ kind: 'team', target: p.id })}>
            <GitFork />
            {p.name}
          </MenuItem>
        ))}
      </MenuPopup>
    </Menu>
  );
}
