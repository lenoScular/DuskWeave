import type { DuskCanvasDocument } from '@shared/duskCanvas';
import { ArrowUpRight, PanelRight, PanelsTopLeft } from 'lucide-react';
import { type Ref, useEffect, useState } from 'react';

export function DuskActivityToggle({
  panelId,
  open = false,
  onToggle,
  buttonRef,
}: {
  panelId?: string;
  open?: boolean;
  onToggle?: () => void;
  buttonRef?: Ref<HTMLButtonElement>;
}) {
  const label = onToggle ? (open ? '收起会话面板' : '打开会话面板') : '开启会话后可打开会话面板';
  return (
    <button
      ref={buttonRef}
      type="button"
      className="dusk-activity-toggle no-drag"
      aria-label={label}
      title={label}
      aria-expanded={onToggle ? open : undefined}
      aria-controls={panelId}
      disabled={!onToggle}
      onClick={onToggle}
    >
      <PanelRight size={16} aria-hidden="true" />
    </button>
  );
}

export function useDuskCanvasDocument(sessionId: string, enabled: boolean) {
  const [data, setData] = useState<DuskCanvasDocument>();
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: revision is the explicit reload signal.
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    void window.electronAPI
      .duskCanvas({ action: 'read', sessionId })
      .then((response) => {
        if (!active) return;
        if (response.ok) {
          setData(response.document);
          setError('');
        } else setError(response.error);
      })
      .catch(() => {
        if (active) setError('暂时无法读取会话画板。');
      });
    return () => {
      active = false;
    };
  }, [sessionId, enabled, revision]);
  return { data, error, setData, refresh: () => setRevision((value) => value + 1) };
}

export function DuskDesignTab({
  data,
  error,
  onOpen,
}: {
  data?: DuskCanvasDocument;
  error: string;
  onOpen: () => void;
}) {
  const latest = data?.versions.at(-1);
  return (
    <section className="dusk-activity-design" aria-label="当前会话的设计成果">
      <div className="dusk-companions-heading">
        <h2>设计成果</h2>
        {data && <span>{latest ? '1 份' : '0 份'}</span>}
      </div>
      <p className="dusk-companions-caption">
        只显示当前会话的画板。打开稿件后可预览、批注和回看版本。
      </p>
      {error ? (
        <p className="dusk-activity-design-state" role="alert">
          {error}
        </p>
      ) : !data ? (
        <p className="dusk-activity-design-state" role="status">
          正在读取画板…
        </p>
      ) : latest ? (
        <button type="button" className="dusk-activity-design-item" onClick={onOpen}>
          <PanelsTopLeft size={16} aria-hidden="true" />
          <span>
            <strong>{latest.board.title}</strong>
            <small>版本 {latest.number}</small>
          </span>
          <ArrowUpRight size={16} aria-hidden="true" />
        </button>
      ) : (
        <p className="dusk-activity-design-state">
          还没有设计成果。可以打开画布，描述需求并生成第一份画板。
        </p>
      )}
      {(error || (data && !latest)) && (
        <button
          type="button"
          className="dusk-roster-secondary dusk-activity-open-canvas"
          onClick={onOpen}
        >
          打开设计画布
        </button>
      )}
    </section>
  );
}
