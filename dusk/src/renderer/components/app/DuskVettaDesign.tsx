import { isVettaDesignId, type VettaDesignEntry } from '@shared/vettaDesign';
import { ArrowUpRight, FolderOpen, PanelsTopLeft, RefreshCw } from 'lucide-react';
import { lazy, useEffect, useRef, useState } from 'react';

export const VettaCanvas = lazy(async () => ({
  default: (await import('../../../../vendor/open-vetta-design/DuskVettaHost.jsx')).DuskVettaHost,
}));

export function parseVettaOpenIntent(text: string): string | null {
  const line = text.trim().replace(/^(?:请|帮我)\s*/u, '');
  if (line === '/vetd') return '';
  if (line.startsWith('/vetd ')) return line.slice(6).trim();
  if (line.includes('\n')) return null;
  const open = /^(?:在暮色(?:里|内)?\s*)?(?:打开|加载)\s*(.+?)\s*[。！!]?$/.exec(line);
  const target = open?.[1];
  if (!target) return null;
  if (
    /^(?:这个项目(?:里|中)?的|当前项目(?:里|中)?的|本项目(?:里|中)?的)?\s*(?:设计画布|设计画板|vetd|\.vetd)$/iu.test(
      target
    )
  )
    return '';
  const item =
    /^(?:(?:设计画布|设计画板)[，,：:\s]*(?:加载\s*)?)?["“`]?([^"”`]+?\.vetd)["”`]?$/iu.exec(
      target
    );
  return item?.[1]?.trim() ?? null;
}

export function useVettaDesignCatalog(sessionId: string, enabled: boolean) {
  const [designs, setDesigns] = useState<readonly VettaDesignEntry[]>();
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const operation = useRef<symbol | undefined>(undefined);
  // biome-ignore lint/correctness/useExhaustiveDependencies: invalidate the old picker and list when changing sessions.
  useEffect(() => {
    setDesigns(undefined);
    setError('');
    setNotice('');
    setBusy(false);
    return () => {
      operation.current = undefined;
    };
  }, [sessionId]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: explicit rescan signal.
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    void window.electronAPI
      .vettaDesign({ action: 'list', sessionId })
      .then((response) => {
        if (!alive) return;
        if (!response.ok) {
          setError(response.error);
          return;
        }
        if (!Array.isArray(response.value)) {
          setError('设计列表暂不可用。');
          return;
        }
        const designs: VettaDesignEntry[] = [];
        for (const item of response.value as unknown[]) {
          if (
            item &&
            typeof item === 'object' &&
            'id' in item &&
            isVettaDesignId(item.id) &&
            'relativePath' in item &&
            typeof item.relativePath === 'string' &&
            'name' in item &&
            typeof item.name === 'string' &&
            (!('source' in item) ||
              item.source === 'project' ||
              (item.source === 'external' && 'sourceId' in item && isVettaDesignId(item.sourceId)))
          ) {
            designs.push({
              id: item.id,
              name: item.name,
              relativePath: item.relativePath,
              source: 'source' in item && item.source === 'external' ? 'external' : 'project',
              sourceId:
                'sourceId' in item && isVettaDesignId(item.sourceId) ? item.sourceId : undefined,
              sourceName:
                'sourceName' in item && typeof item.sourceName === 'string'
                  ? item.sourceName
                  : undefined,
            });
          }
        }
        setDesigns(designs);
        setError('');
      })
      .catch(() => {
        if (alive) setError('无法读取当前项目中的设计稿。');
      });
    return () => {
      alive = false;
    };
  }, [sessionId, enabled, revision]);
  const refresh = () => {
    setNotice('');
    setRevision((value) => value + 1);
  };
  const changeSource = async (sourceId?: string) => {
    if (operation.current) return;
    const token = Symbol();
    operation.current = token;
    setBusy(true);
    setNotice('');
    try {
      const response = await window.electronAPI.vettaDesign(
        sourceId ? { action: 'forget', sessionId, sourceId } : { action: 'pick', sessionId }
      );
      if (operation.current !== token) return;
      if (!response.ok) {
        setNotice(response.error);
        return;
      }
      if (
        response.value &&
        typeof response.value === 'object' &&
        'cancelled' in response.value &&
        response.value.cancelled
      )
        return;
      if (sourceId) setDesigns((items) => items?.filter((item) => item.sourceId !== sourceId));
      refresh();
    } catch {
      if (operation.current === token) setNotice('无法更新外部设计目录。');
    } finally {
      if (operation.current === token) {
        operation.current = undefined;
        setBusy(false);
      }
    }
  };
  return { designs, error, notice, busy, refresh, changeSource };
}

export function DuskVettaDesignTab({
  designs,
  error,
  onRefresh,
  onOpen,
  onChangeSource,
  busy,
  onLegacy,
}: {
  designs?: readonly VettaDesignEntry[];
  error: string;
  onRefresh: () => void;
  onOpen: (id: string) => void;
  onChangeSource: (id?: string) => void;
  busy: boolean;
  onLegacy?: () => void;
}) {
  return (
    <section className="dusk-activity-design" aria-label="项目中的 Vetta 设计稿">
      <div className="dusk-companions-heading">
        <h2>设计画布</h2>
        <button
          type="button"
          aria-label="重新扫描设计稿"
          title="重新扫描设计稿"
          disabled={busy}
          className="dusk-activity-close"
          onClick={onRefresh}
        >
          <RefreshCw size={15} aria-hidden="true" />
        </button>
      </div>
      <p className="dusk-companions-caption">
        项目内的稿件自动列出。可添加 .vetd 或包含它的目录，仅在本项目中记住。移除来源不会删除原稿。
      </p>
      {error && (
        <p role="alert" className="dusk-activity-design-state">
          {error}
        </p>
      )}
      {designs === undefined ? (
        error ? null : (
          <p role="status" className="dusk-activity-design-state">
            正在读取设计稿…
          </p>
        )
      ) : designs.length === 0 ? (
        <p className="dusk-activity-design-state">
          当前目录没有 .vetd 设计稿。请打开包含设计稿的项目目录。
        </p>
      ) : (
        designs.map((design, index) => {
          const group = design.sourceId
            ? designs.filter((item) => item.sourceId === design.sourceId)
            : [];
          return (
            <div key={design.id}>
              {design.sourceId &&
                designs.findIndex((item) => item.sourceId === design.sourceId) === index && (
                  <div className="mt-4 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span className="min-w-0 truncate">
                      {design.sourceName ?? design.name} · {group.length} 份
                    </span>
                    <button
                      type="button"
                      className="shrink-0 hover:text-foreground"
                      disabled={busy}
                      aria-label={`移除外部来源 ${design.sourceName ?? design.name}（${group.length} 份）`}
                      onClick={() => onChangeSource(design.sourceId)}
                    >
                      移除来源
                    </button>
                  </div>
                )}
              <button
                type="button"
                className="dusk-activity-design-item"
                onClick={() => onOpen(design.id)}
              >
                <PanelsTopLeft size={16} aria-hidden="true" />
                <span>
                  <strong>{design.name}</strong>
                  <small>{design.relativePath}</small>
                </span>
                <ArrowUpRight size={16} aria-hidden="true" />
              </button>
            </div>
          );
        })
      )}
      <button
        type="button"
        className="dusk-roster-secondary dusk-activity-open-canvas"
        disabled={busy}
        onClick={() => onChangeSource()}
      >
        <FolderOpen size={15} aria-hidden="true" />
        {busy ? '正在更新设计目录…' : '加载项目外的设计目录'}
      </button>
      {onLegacy && (
        <button
          type="button"
          className="dusk-roster-secondary dusk-activity-open-canvas"
          onClick={onLegacy}
        >
          查看旧版暮色画板
        </button>
      )}
    </section>
  );
}
