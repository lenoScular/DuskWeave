import { type PointerEvent, type ReactNode, useRef, useState } from 'react';

const boardWidth = 480;
const toolClass = 'grid size-8 shrink-0 place-items-center rounded-control text-muted hover:bg-raised hover:text-primary disabled:opacity-45';

export function CanvasViewport({ children, interactive }: { children: ReactNode; interactive: boolean }) {
  const viewport = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; left: number; top: number }>();
  const [tool, setTool] = useState<'select' | 'hand'>('select');
  const [zoom, setZoom] = useState(100);
  const hand = !interactive && tool === 'hand';

  function changeZoom(delta: number) {
    setZoom((value) => Math.min(150, Math.max(50, value + delta)));
  }

  function fitBoard() {
    const node = viewport.current;
    if (!node) return;
    setZoom(Math.max(50, Math.min(100, Math.floor((node.clientWidth - 40) * 100 / boardWidth))));
    node.scrollTo(0, 0);
  }

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (!hand || event.button !== 0) return;
    const node = event.currentTarget;
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, left: node.scrollLeft, top: node.scrollTop };
    node.setPointerCapture(event.pointerId);
    event.preventDefault();
  }

  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    const start = drag.current;
    if (!start || start.id !== event.pointerId) return;
    event.currentTarget.scrollTo(start.left + start.x - event.clientX, start.top + start.y - event.clientY);
  }

  return (
    <section aria-label="设计画板" className="overflow-hidden rounded-control border border-line/60 bg-rail">
      <div
        ref={viewport}
        className={`h-[400px] overflow-auto overscroll-contain ${hand ? 'touch-none cursor-grab active:cursor-grabbing' : ''}`}
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onLostPointerCapture={() => { drag.current = undefined; }}
      >
        <div className="mx-auto grid min-h-full min-w-max place-items-center px-5 py-7">
          <div className="relative" inert={hand} style={{ width: boardWidth, zoom: zoom / 100 }}>
            {children}
          </div>
        </div>
      </div>
      <div role="group" aria-label="画布工具" className="flex flex-wrap items-center justify-center gap-1.5 border-t border-line/65 bg-panel/80 px-3 py-2">
        {!interactive && (
          <>
            <button type="button" title="选择元素" aria-label="选择元素" aria-pressed={!hand} className={`${toolClass} ${!hand ? 'bg-raised text-primary' : ''}`} onClick={() => setTool('select')}>
              <span className="icon-[lucide--mouse-pointer-2] size-4" aria-hidden="true" />
            </button>
            <button type="button" title="拖动画布" aria-label="拖动画布" aria-pressed={hand} className={`${toolClass} ${hand ? 'bg-raised text-primary' : ''}`} onClick={() => setTool('hand')}>
              <span className="icon-[lucide--hand] size-4" aria-hidden="true" />
            </button>
            <span className="mx-1 h-4 w-px bg-line/65" aria-hidden="true" />
          </>
        )}
        <button type="button" title="缩小" aria-label="缩小" disabled={zoom <= 50} className={toolClass} onClick={() => changeZoom(-10)}>
          <span className="icon-[lucide--minus] size-4" aria-hidden="true" />
        </button>
        <button type="button" aria-label={`当前缩放 ${zoom}%，重置为 100%`} title="重置缩放" className="h-8 min-w-14 rounded-control px-2 text-xs tabular-nums text-muted hover:bg-raised hover:text-primary" onClick={() => setZoom(100)}>
          {zoom}%
        </button>
        <button type="button" title="放大" aria-label="放大" disabled={zoom >= 150} className={toolClass} onClick={() => changeZoom(10)}>
          <span className="icon-[lucide--plus] size-4" aria-hidden="true" />
        </button>
        <button type="button" title="适应画布" aria-label="适应画布" className={toolClass} onClick={fitBoard}>
          <span className="icon-[lucide--maximize] size-4" aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}
