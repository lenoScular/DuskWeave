import { isVettaDesignId, type VettaDesignEntry } from '@shared/vettaDesign';
import { ArrowUpRight, PanelsTopLeft, RefreshCw } from 'lucide-react';
import { lazy, useEffect, useState } from 'react';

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
            typeof item.name === 'string'
          ) {
            designs.push({ id: item.id, name: item.name, relativePath: item.relativePath });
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
  return { designs, error, refresh: () => setRevision((value) => value + 1) };
}

export function DuskVettaDesignTab({
  designs,
  error,
  onRefresh,
  onOpen,
  onLegacy,
}: {
  designs?: readonly VettaDesignEntry[];
  error: string;
  onRefresh: () => void;
  onOpen: (id: string) => void;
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
          className="dusk-activity-close"
          onClick={onRefresh}
        >
          <RefreshCw size={15} aria-hidden="true" />
        </button>
      </div>
      <p className="dusk-companions-caption">在暮色内打开当前项目的 Vetta 设计稿。</p>
      {error ? (
        <p role="alert" className="dusk-activity-design-state">
          {error}
        </p>
      ) : designs === undefined ? (
        <p role="status" className="dusk-activity-design-state">
          正在读取设计稿…
        </p>
      ) : designs.length === 0 ? (
        <p className="dusk-activity-design-state">
          当前目录没有 .vetd 设计稿。请打开包含设计稿的项目目录。
        </p>
      ) : (
        designs.map((design) => (
          <button
            type="button"
            key={design.id}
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
        ))
      )}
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
