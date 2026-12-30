// File panel layout and row treatment adapted from Open Vetta FilesPanelView / FileTreeNodeView,
// 8c8c39a55c709fd43ab72c367ce070fdc5d35634 (Apache-2.0; see the vendored Open Vetta license).

import { previewImageMime } from '@shared/markdownPreviewImage';
import type { FilesListResult } from '@shared/types/filesWorkspace';
import {
  ChevronDown,
  ChevronRight,
  FileText,
  Folder,
  FolderOpen,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { useContext, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { DuskDesignLinkContext } from './conversationFilePanel';
import { DuskFilePreview, type DuskFileTarget } from './DuskFilePreview';
import { DuskSessionArtifacts } from './DuskSessionArtifacts';
import type { PanelMemory } from './duskRecent';

type Scope = { conversationId: string; projectId: string };

export function DuskFilesPanel({
  conversationId,
  projectId,
  title,
  scratch = false,
  working = false,
  memory,
  onOpenMarkdown,
}: {
  conversationId: string;
  projectId?: string;
  title?: string;
  scratch?: boolean;
  working?: boolean;
  memory?: PanelMemory;
  onOpenMarkdown?: (target: { rel: string; name: string }) => void;
}) {
  const [revision, setRevision] = useState(0);
  const openDesign = useContext(DuskDesignLinkContext);
  const [selected, setSelected] = useState<string>();
  const [preview, setPreview] = useState<DuskFileTarget>();
  const [error, setError] = useState('');
  const folderName = scratch ? '会话文件' : '项目文件';
  // 工作状态变化时重读已展开的目录，手动刷新也会重读产物。
  const refresh = scratch ? `${revision}:${working}` : String(revision);
  async function openFolder() {
    if (!projectId) return;
    setError('');
    try {
      const result = await window.electronAPI.workspaceFiles.reveal({
        conversationId,
        projectId,
        rel: '',
      });
      if (!result.ok) throw new Error();
    } catch {
      setError('无法打开会话文件夹。');
    }
  }
  if (!projectId)
    return (
      <div className="flex flex-col items-center gap-2.5 px-4 py-10 text-center">
        <FolderOpen className="size-8 text-muted-foreground" aria-hidden="true" />
        <p className="text-[11px] text-foreground">当前会话没有可浏览的工作目录。</p>
      </div>
    );
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-1 px-3 py-1.5">
        <h2 className="mr-auto min-w-0 truncate text-[10px] font-semibold tracking-[0.08em] text-muted-foreground">
          {scratch ? folderName : (title ?? folderName)}
        </h2>
        {scratch && (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="打开会话文件夹"
            title="在文件管理器中打开会话文件夹"
            onClick={() => void openFolder()}
          >
            <FolderOpen aria-hidden="true" />
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="刷新文件"
          title="刷新文件"
          onClick={() => setRevision((n) => n + 1)}
        >
          <RefreshCw aria-hidden="true" />
        </Button>
      </div>
      {error && (
        <p role="alert" className="px-3 pb-2 text-xs text-muted-foreground">
          {error}
        </p>
      )}
      <div className="min-h-0 flex-1 overflow-auto px-1.5 pb-2">
        <section aria-label={folderName}>
          <Directory
            memory={memory}
            scope={{ conversationId, projectId }}
            rel=""
            depth={0}
            revision={refresh}
            selected={selected}
            onOpen={(rel) => {
              setSelected(rel);
              const name = rel.split(/[/\\]/u).at(-1) ?? rel;
              if (openDesign && /\.vetd$/i.test(rel)) openDesign(rel);
              else if (onOpenMarkdown && !previewImageMime(rel)) onOpenMarkdown({ rel, name });
              else setPreview({ kind: 'workspace', conversationId, projectId, rel });
            }}
          />
        </section>
        {scratch && (
          <DuskSessionArtifacts
            conversationId={conversationId}
            projectId={projectId}
            revision={refresh}
            onOpen={setPreview}
          />
        )}
      </div>
      {preview && <DuskFilePreview target={preview} onClose={() => setPreview(undefined)} />}
    </div>
  );
}

interface DirectoryProps {
  memory?: PanelMemory;
  scope: Scope;
  rel: string;
  depth: number;
  revision: string;
  selected?: string;
  onOpen: (file: string) => void;
}

function Directory({ scope, rel, depth, revision, selected, onOpen, memory }: DirectoryProps) {
  const { conversationId, projectId } = scope;
  const [expanded, setExpanded] = useState(memory?.folders?.has(rel) ?? false);
  const [result, setResult] = useState<FilesListResult>();
  const open = depth === 0 || expanded;
  // 刷新仅重读已展开的目录；不扫描未展开的项目子树。
  useEffect(() => {
    if (!open) return;
    void revision;
    let current = true;
    window.electronAPI.workspaceFiles.listDir({ conversationId, projectId, rel }).then(
      (value) => {
        if (current) setResult(value);
      },
      () => {
        if (current) setResult({ ok: false, error: 'unavailable' });
      }
    );
    return () => {
      current = false;
    };
  }, [conversationId, projectId, rel, open, revision]);
  const Arrow = expanded ? ChevronDown : ChevronRight;
  const Icon = expanded ? FolderOpen : Folder;
  const list = !result ? (
    <p
      role="status"
      className="flex items-center justify-center gap-1.5 py-3 text-xs text-muted-foreground"
    >
      <Loader2 className="size-3 motion-safe:animate-spin" aria-hidden="true" /> 正在读取目录…
    </p>
  ) : !result.ok ? (
    <p role="alert" className="px-3 py-2 text-xs text-muted-foreground">
      目录不可读，请刷新重试。
    </p>
  ) : !result.entries.length ? (
    <p className="px-3 py-2 text-xs text-muted-foreground">此目录为空。</p>
  ) : (
    <ul aria-label={depth === 0 ? '文件树' : undefined}>
      {result.entries.map(({ name, kind }) => {
        const child = rel ? `${rel}/${name}` : name;
        return (
          <li key={`${kind}:${child}`}>
            {kind === 'dir' && !/\.vetd$/i.test(name) ? (
              <Directory
                memory={memory}
                scope={scope}
                rel={child}
                depth={depth + 1}
                revision={revision}
                selected={selected}
                onOpen={onOpen}
              />
            ) : (
              <button
                type="button"
                title={child}
                aria-current={selected === child ? 'true' : undefined}
                onClick={() => onOpen(child)}
                className={cn(row, selected === child && 'bg-accent')}
                style={indent(depth)}
              >
                <span className="size-3 shrink-0" aria-hidden="true" />
                <FileText className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">{name}</span>
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
  return (
    <>
      {depth > 0 && (
        <button
          type="button"
          className={row}
          style={indent(depth - 1)}
          aria-expanded={expanded}
          title={rel}
          onClick={() => {
            if (memory) {
              memory.folders ??= new Set();
              if (expanded) memory.folders.delete(rel);
              else memory.folders.add(rel);
            }
            setExpanded(!expanded);
          }}
        >
          <Arrow className="size-3 shrink-0" aria-hidden="true" />
          <Icon className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate">{rel.split('/').at(-1)}</span>
        </button>
      )}
      {open && list}
    </>
  );
}

const row =
  'flex w-full cursor-default select-none items-center gap-1.5 rounded-md px-1.5 py-[3px] text-left text-[12px] text-foreground hover:bg-accent/50 focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-primary/40';
const indent = (depth: number) => ({ paddingInlineStart: `${depth * 16 + 6}px` });
