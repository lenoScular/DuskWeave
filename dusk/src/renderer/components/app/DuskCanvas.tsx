import type { DefaultModelRef } from '@shared/defaultModel';
import {
  canvasTargets,
  type DuskCanvasDocument,
  type DuskCanvasRequest,
  type DuskCanvasTarget,
} from '@shared/duskCanvas';
import {
  ArrowLeft,
  ArrowUpRight,
  Hand,
  LayoutTemplate,
  Maximize,
  Minus,
  MousePointer2,
  Plus,
} from 'lucide-react';
import { type PointerEvent, useEffect, useRef, useState } from 'react';
import './duskCanvas.css';

type Edit = Exclude<DuskCanvasRequest, { action: 'read' }>;

function targetName(target: DuskCanvasTarget) {
  if (target === 'board') return '整张画板';
  if (target === 'title') return '页面标题';
  const [kind, index] = target.split(':');
  return `区块 ${Number(index) + 1}${kind === 'action' ? '的按钮' : ''}`;
}

export function DuskCanvas({
  sessionId,
  title,
  model,
  onClose,
  document: doc,
  readError,
  onDocumentChange,
  onRefresh,
}: {
  sessionId: string;
  title: string;
  model?: DefaultModelRef;
  onClose: () => void;
  document?: DuskCanvasDocument;
  readError: string;
  onDocumentChange: (value: DuskCanvasDocument) => void;
  onRefresh: () => void;
}) {
  const [pending, setPending] = useState<Edit['action']>();
  const [operationError, setError] = useState('');
  const error = operationError || readError;
  const [picked, setPicked] = useState<number>();
  const [mode, setMode] = useState<'review' | 'preview'>('review');
  const [target, setTarget] = useState<DuskCanvasTarget>('board');
  const [note, setNote] = useState('');
  const [brief, setBrief] = useState('');
  const [results, setResults] = useState<ReadonlySet<number>>(new Set());
  const [zoom, setZoom] = useState(100);
  const [hand, setHand] = useState(false);
  const viewport = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; left: number; top: number }>(undefined);
  const mounted = useRef(false);
  const lock = useRef(false);
  const latest = doc?.versions.at(-1);
  const selected = picked === undefined ? latest : doc?.versions[picked - 1];
  const isLatest = selected?.number === latest?.number;
  const canPick = mode === 'review' && !hand;
  const notes = doc?.notes.filter((item) => item.version === selected?.number) ?? [];

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function edit(request: Edit) {
    if (lock.current) return;
    lock.current = true;
    setPending(request.action);
    setError('');
    try {
      const response = await window.electronAPI.duskCanvas(request);
      if (!mounted.current) return;
      if (!response.ok) {
        setError(response.error);
        return;
      }
      onDocumentChange(response.document);
      if (request.action === 'annotate') setNote('');
      else {
        setPicked(undefined);
        setBrief('');
        setTarget('board');
        setResults(new Set());
        setMode('review');
      }
    } catch {
      if (mounted.current) setError('画布操作未完成，请重试。');
    } finally {
      lock.current = false;
      if (mounted.current) setPending(undefined);
    }
  }

  function choose(version: number) {
    setPicked(version);
    setTarget('board');
    setNote('');
    setResults(new Set());
    setError('');
  }

  function dragStart(event: PointerEvent<HTMLDivElement>) {
    if (!hand || mode !== 'review' || event.button !== 0) return;
    const node = event.currentTarget;
    drag.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      left: node.scrollLeft,
      top: node.scrollTop,
    };
    node.setPointerCapture(event.pointerId);
  }

  function dragMove(event: PointerEvent<HTMLDivElement>) {
    const start = drag.current;
    if (start?.id !== event.pointerId) return;
    event.currentTarget.scrollTo(
      start.left + start.x - event.clientX,
      start.top + start.y - event.clientY
    );
  }

  const zoomBy = (delta: number) => setZoom((value) => Math.min(150, Math.max(50, value + delta)));
  const restore = () => {
    if (selected && latest && !isLatest)
      void edit({ action: 'restore', sessionId, base: latest.number, version: selected.number });
  };

  return (
    <section className="dusk-canvas" aria-label="设计画布" data-canvas-session={sessionId}>
      <div className="dusk-canvas-top">
        <span title={title}>{title} / 设计画布</span>
        <button type="button" className="dusk-welcome-quiet" onClick={onClose}>
          <ArrowLeft size={16} aria-hidden="true" />
          返回列表
        </button>
      </div>
      {error && (
        <p className="dusk-canvas-error" role="alert">
          {error}{' '}
          <button
            type="button"
            disabled={!!pending}
            onClick={() => {
              setError('');
              onRefresh();
            }}
          >
            刷新画布
          </button>
        </p>
      )}
      {!doc ? (
        <p className="dusk-canvas-loading" role="status">
          {error ? '画板尚未加载' : '正在读取画布…'}
        </p>
      ) : selected ? (
        <div className="dusk-canvas-layout">
          <aside className="dusk-canvas-versions" aria-label="版本记录">
            <h2>版本记录</h2>
            {[...doc.versions].reverse().map((version) => (
              <button
                key={version.number}
                type="button"
                aria-pressed={selected.number === version.number}
                onClick={() => choose(version.number)}
              >
                <span>版本 {version.number}</span>
                <small>{version.number === latest?.number ? '最新' : '历史'}</small>
              </button>
            ))}
          </aside>
          <div className="dusk-canvas-center">
            <div className="dusk-canvas-heading">
              <div>
                <h1>{selected.board.title}</h1>
                <p>
                  版本 {selected.number} · {isLatest ? '当前画板' : '历史画板'}
                </p>
              </div>
              <div className="dusk-canvas-switch" role="group" aria-label="画布模式">
                <button
                  type="button"
                  aria-pressed={mode === 'review'}
                  onClick={() => setMode('review')}
                >
                  审阅
                </button>
                <button
                  type="button"
                  aria-pressed={mode === 'preview'}
                  onClick={() => {
                    setMode('preview');
                    setResults(new Set());
                  }}
                >
                  交互预览
                </button>
              </div>
            </div>
            <div className="dusk-canvas-stage">
              <div
                role="region"
                aria-label="画板视口"
                ref={viewport}
                className="dusk-canvas-viewport"
                data-hand={(hand && mode === 'review') || undefined}
                onPointerDown={dragStart}
                onPointerMove={dragMove}
                onLostPointerCapture={() => {
                  drag.current = undefined;
                }}
              >
                <div className="dusk-canvas-mat">
                  <div
                    className="dusk-board"
                    data-selected={(mode === 'review' && target === 'board') || undefined}
                    style={{ width: 480, zoom: zoom / 100 }}
                    inert={hand && mode === 'review'}
                  >
                    <span className="dusk-board-meta">
                      <LayoutTemplate size={16} aria-hidden="true" />
                      界面画板
                    </span>
                    {mode === 'review' ? (
                      <button
                        type="button"
                        className="dusk-board-title"
                        aria-pressed={target === 'title'}
                        onClick={() => setTarget('title')}
                      >
                        {selected.board.title}
                      </button>
                    ) : (
                      <h2>{selected.board.title}</h2>
                    )}
                    <p>{selected.board.description}</p>
                    <div className="dusk-board-sections" data-layout={selected.board.layout}>
                      {selected.board.sections.map((section, index) => {
                        const sectionTarget = `section:${index}` as const;
                        const actionTarget = `action:${index}` as const;
                        return (
                          <div
                            key={sectionTarget}
                            className="dusk-board-section"
                            data-selected={
                              (mode === 'review' && target === sectionTarget) || undefined
                            }
                          >
                            {mode === 'review' ? (
                              <button
                                type="button"
                                aria-pressed={target === sectionTarget}
                                className="dusk-board-part"
                                onClick={() => setTarget(sectionTarget)}
                              >
                                {section.heading}
                              </button>
                            ) : (
                              <h3>{section.heading}</h3>
                            )}
                            <p>{section.body}</p>
                            {section.action && (
                              <button
                                type="button"
                                className="dusk-welcome-primary"
                                aria-pressed={
                                  mode === 'review' ? target === actionTarget : undefined
                                }
                                onClick={() => {
                                  if (canPick) setTarget(actionTarget);
                                  else if (mode === 'preview')
                                    setResults((previous) => new Set(previous).add(index));
                                }}
                              >
                                {section.action.label}
                              </button>
                            )}
                            {section.action && mode === 'preview' && results.has(index) && (
                              <p role="status" className="dusk-board-result">
                                {section.action.result}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
              <div className="dusk-canvas-tools" role="group" aria-label="画布工具">
                {mode === 'review' && (
                  <>
                    <button
                      type="button"
                      title="选择元素"
                      aria-label="选择元素"
                      aria-pressed={!hand}
                      onClick={() => setHand(false)}
                    >
                      <MousePointer2 size={16} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      title="拖动画布"
                      aria-label="拖动画布"
                      aria-pressed={hand}
                      onClick={() => setHand(true)}
                    >
                      <Hand size={16} aria-hidden="true" />
                    </button>
                  </>
                )}
                <button
                  type="button"
                  title="缩小"
                  aria-label="缩小"
                  disabled={zoom === 50}
                  onClick={() => zoomBy(-10)}
                >
                  <Minus size={16} aria-hidden="true" />
                </button>
                <button type="button" title="重置缩放" onClick={() => setZoom(100)}>
                  {zoom}%
                </button>
                <button
                  type="button"
                  title="放大"
                  aria-label="放大"
                  disabled={zoom === 150}
                  onClick={() => zoomBy(10)}
                >
                  <Plus size={16} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  title="适应画布"
                  aria-label="适应画布"
                  onClick={() => {
                    setZoom(
                      Math.max(
                        50,
                        Math.min(
                          100,
                          Math.floor(((viewport.current?.clientWidth ?? 520) - 40) / 4.8)
                        )
                      )
                    );
                    viewport.current?.scrollTo(0, 0);
                  }}
                >
                  <Maximize size={16} aria-hidden="true" />
                </button>
              </div>
            </div>
            {mode === 'preview' && (
              <p className="dusk-canvas-footnote">
                预览按钮仅展示画板内的反馈，不执行真实业务操作。
              </p>
            )}
          </div>
          <aside className="dusk-canvas-inspector" aria-label="设计审阅">
            <h2>设计审阅</h2>
            <p>{isLatest ? '选中元素，记录修改意见。' : '历史版本只读，可恢复为新版本。'}</p>
            {isLatest ? (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void edit({
                    action: 'annotate',
                    sessionId,
                    version: selected.number,
                    target,
                    text: note,
                  });
                }}
              >
                <label>
                  批注位置
                  <select
                    value={target}
                    onChange={(event) => {
                      const value = canvasTargets(selected.board).find(
                        (item) => item === event.target.value
                      );
                      if (value) setTarget(value);
                    }}
                  >
                    {canvasTargets(selected.board).map((item) => (
                      <option key={item} value={item}>
                        {targetName(item)}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  修改意见
                  <textarea
                    rows={3}
                    maxLength={600}
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    placeholder="写下希望调整的内容"
                  />
                </label>
                <button
                  type="submit"
                  className="dusk-welcome-quiet"
                  disabled={!!pending || !note.trim()}
                >
                  保存批注
                </button>
              </form>
            ) : (
              <button
                type="button"
                className="dusk-welcome-quiet"
                onClick={restore}
                disabled={!!pending}
              >
                恢复为新版本
              </button>
            )}
            <div className="dusk-canvas-notes">
              <h3>版本批注</h3>
              {notes.length ? (
                <ul>
                  {notes.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setMode('review');
                          setHand(false);
                          setTarget(item.target);
                        }}
                      >
                        {targetName(item.target)} <ArrowUpRight size={13} aria-hidden="true" />
                      </button>
                      <p>{item.text}</p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>此版本暂无批注。</p>
              )}
            </div>
            {isLatest && (
              <form
                className="dusk-canvas-revision"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (model)
                    void edit({
                      action: 'generate',
                      sessionId,
                      base: latest?.number ?? 0,
                      brief: brief.trim() || '根据当前版本的批注修订画板。',
                      model,
                    });
                }}
              >
                <label>
                  修订要求
                  <textarea
                    rows={3}
                    maxLength={2400}
                    value={brief}
                    onChange={(event) => setBrief(event.target.value)}
                    placeholder={
                      notes.length ? '可补充要求，已保存的批注会一并提交' : '说明希望生成的新版'
                    }
                  />
                </label>
                <button
                  type="submit"
                  className="dusk-welcome-primary"
                  disabled={!!pending || !model || (!brief.trim() && !notes.length)}
                >
                  {pending === 'generate' ? '正在生成…' : '生成修订版'}
                </button>
                {!model && <p>请先回会话选择对话模型。</p>}
              </form>
            )}
          </aside>
        </div>
      ) : (
        <div className="dusk-canvas-empty">
          <h1>设计画布</h1>
          <p>当前会话还没有设计稿。描述你想设计的界面，用会话模型生成第一份画板。</p>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (model) void edit({ action: 'generate', sessionId, base: 0, brief, model });
            }}
          >
            <label>
              设计需求
              <textarea
                rows={5}
                maxLength={2400}
                value={brief}
                onChange={(event) => setBrief(event.target.value)}
                placeholder="说明页面目标、需要的内容和交互"
              />
            </label>
            <button
              type="submit"
              className="dusk-welcome-primary"
              disabled={!!pending || !model || !brief.trim()}
            >
              {pending === 'generate' ? '正在生成…' : '生成第一份画板'}
            </button>
            {!model && <p>请先回会话选择对话模型。</p>}
          </form>
        </div>
      )}
    </section>
  );
}
