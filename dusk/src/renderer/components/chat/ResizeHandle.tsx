import { useCallback, useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

interface ResizeHandleProps {
  onResize: (deltaX: number) => void;
  className?: string;
  /** 拖拽开始/结束通知(消费方可借此暂停宽度动画,避免 spring 追赶抖动) */
  onResizingChange?: (resizing: boolean) => void;
  /** 双击复位到默认宽度 */
  onReset?: () => void;
  /** 卡片间 8px 画布缝本身就是手柄，平时不画分隔线 */
  gap?: boolean;
  /** 零宽、不画线，命中区只落在右侧卡片边缘：左侧贴边的是侧栏滚动条，不能被手柄盖住 */
  edge?: boolean;
}

/** 侧边栏缘的拖拽手柄:视觉 1px。edge 命中区只向右扩进卡片，避免盖住侧栏滚动条。 */
export function ResizeHandle({
  onResize,
  className,
  onResizingChange,
  onReset,
  gap = false,
  edge = false,
}: ResizeHandleProps) {
  const [resizing, setResizing] = useState(false);
  const lastX = useRef(0);
  const removeListeners = useRef<() => void>(undefined);

  useEffect(() => () => removeListeners.current?.(), []);

  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      if (e.button !== 0 || removeListeners.current) return;
      e.preventDefault();
      setResizing(true);
      onResizingChange?.(true);
      lastX.current = e.clientX;
      const handleMove = (ev: MouseEvent) => {
        onResize(ev.clientX - lastX.current);
        lastX.current = ev.clientX;
      };
      const handleUp = () => {
        removeListeners.current?.();
        setResizing(false);
        onResizingChange?.(false);
      };
      removeListeners.current = () => {
        document.removeEventListener('mousemove', handleMove);
        document.removeEventListener('mouseup', handleUp);
        window.removeEventListener('blur', handleUp);
        removeListeners.current = undefined;
      };
      document.addEventListener('mousemove', handleMove);
      document.addEventListener('mouseup', handleUp);
      window.addEventListener('blur', handleUp);
    },
    [onResize, onResizingChange]
  );

  return (
    <div
      data-resizing={resizing || undefined}
      className={cn(
        // z-20：命中区伸进相邻卡片，否则后绘制的卡片会把指针吃掉
        'relative z-20 shrink-0',
        edge ? 'w-0' : gap ? 'w-[8px]' : 'w-px bg-border',
        className
      )}
    >
      <div
        onMouseDown={handleMouseDown}
        onDoubleClick={onReset}
        className={cn(
          'absolute inset-y-0 z-10 cursor-col-resize',
          'after:absolute after:inset-y-0 after:w-px after:transition-colors hover:after:bg-ring',
          edge
            ? 'left-0 w-3 after:left-0'
            : gap
              ? 'inset-x-0 after:left-1/2'
              : '-left-1 -right-1 after:left-1',
          resizing && 'after:bg-ring'
        )}
      />
      {/* 拖动时遮住 iframe，并通知原生网页视图下沉，避免跨过网页时丢失鼠标事件。 */}
      {resizing && <div data-enso-float className="fixed inset-0 z-50 cursor-col-resize" />}
    </div>
  );
}
