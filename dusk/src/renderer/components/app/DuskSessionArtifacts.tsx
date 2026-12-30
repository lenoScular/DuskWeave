import type { DuskSessionArtifact } from '@shared/types/filesWorkspace';
import { FileText, FolderOpen, ImageIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import type { DuskFileTarget } from './DuskFilePreview';

export function DuskSessionArtifacts({
  conversationId,
  projectId,
  revision,
  onOpen,
}: {
  conversationId: string;
  projectId: string;
  revision: string;
  onOpen: (target: DuskFileTarget) => void;
}) {
  const [items, setItems] = useState<DuskSessionArtifact[]>();
  const [error, setError] = useState('');
  useEffect(() => {
    void revision;
    let current = true;
    setError('');
    void (async () => {
      try {
        const result = await window.electronAPI.workspaceFiles.duskSessionArtifacts({
          conversationId,
          projectId,
          operation: 'list',
        });
        if (!result.ok || result.kind !== 'list') throw new Error();
        if (current) setItems(result.items);
      } catch {
        if (current) {
          setItems([]);
          setError('会话产物暂不可读，请刷新重试。');
        }
      }
    })();
    return () => {
      current = false;
    };
  }, [conversationId, projectId, revision]);

  async function reveal(id: string) {
    setError('');
    try {
      const result = await window.electronAPI.workspaceFiles.duskSessionArtifacts({
        conversationId,
        projectId,
        operation: 'reveal',
        id,
      });
      if (!result.ok) throw new Error();
    } catch {
      setError('无法定位这个产物，文件可能已移走。');
    }
  }

  return (
    <section className="mt-5" aria-label="会话产物">
      <h3 className="px-1.5 text-xs font-semibold">会话产物</h3>
      <p className="px-1.5 py-1 text-xs text-muted-foreground">
        保存在会话目录外、可从工具记录确认的文件。
      </p>
      {error && (
        <p role="alert" className="px-1.5 py-1 text-xs text-muted-foreground">
          {error}
        </p>
      )}
      {!items ? (
        <p role="status" className="px-1.5 py-2 text-xs text-muted-foreground">
          正在读取会话产物…
        </p>
      ) : items.length ? (
        <ul>
          {items.map(({ id, name, kind }) => (
            <li key={id} className="flex items-center gap-1">
              {kind === 'image' ? (
                <button
                  type="button"
                  aria-label={`预览产物：${name}`}
                  title={name}
                  className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md px-1.5 py-1 text-left text-xs hover:bg-accent/50"
                  onClick={() =>
                    onOpen({ kind: 'session-image', conversationId, projectId, id, name })
                  }
                >
                  <ImageIcon className="size-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{name}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void reveal(id)}
                  aria-label={`定位本场文件：${name}`}
                  className="flex min-w-0 flex-1 items-center gap-1.5 px-1.5 text-xs rounded-md py-1 hover:bg-accent/50"
                  title={name}
                >
                  <FileText className="size-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{name}</span>
                </button>
              )}
              <Button
                variant="ghost"
                size="icon-sm"
                className="shrink-0"
                aria-label={`在文件管理器中定位：${name}`}
                title="在文件管理器中定位"
                onClick={() => void reveal(id)}
              >
                <FolderOpen aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        !error && <p className="px-1.5 py-2 text-xs text-muted-foreground">尚无目录外产物。</p>
      )}
    </section>
  );
}
