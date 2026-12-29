import { useState } from 'react';
import { CanvasViewport } from './CanvasViewport';
import { Link } from 'react-router';

const versions = ['当前 · 交付说明页', '版本 3 · 空状态', '版本 2 · 列表密度'];

export function ConversationDesignView({ onBack }: { onBack: () => void }) {
  const [mode, setMode] = useState<'design' | 'interaction'>('design');
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-1 border-b border-border px-2 py-1">
        <select aria-label="选择稿件" className="h-7 min-w-0 flex-1 truncate rounded-md border-none bg-transparent px-1 text-sm font-medium hover:bg-raised">
          <option>dusk-workspace-light.vetd</option>
        </select>
        <button type="button" className="shrink-0 rounded-md px-2 py-1 text-xs text-muted hover:bg-raised">重新载入</button>
        <button type="button" onClick={onBack} className="shrink-0 rounded-md px-2 py-1 text-xs text-muted hover:bg-raised">返回列表</button>
      </div>
      <details className="border-b border-line px-4 py-2 text-xs"><summary className="cursor-pointer">设计验收 · 1 条定点批注</summary><p className="my-2 text-muted">交付说明 · 设计集群 · 拾径　/　空状态按钮</p><Link to="/design-preview" className="text-primary">打开批注、修订版和验收记录 →</Link></details>
      <div className="relative min-h-0 flex-1">
        {mode === 'design' ? (
          <CanvasViewport interactive={false}>
            <div className="w-[420px] rounded-control border border-line bg-panel p-5 shadow-xl">
              <p className="text-xs text-quiet">交付说明</p>
              <h2 className="mt-2 font-display text-2xl font-semibold">把「做了」和「验收通过」分开</h2>
              <p className="mt-2 text-xs leading-relaxed text-muted">成员提交产物、验证结果或待澄清的问题，代表逐项验收；主控复核后交付。</p>
              <div className="mt-4 grid grid-cols-3 gap-2 text-[11px]">
                {versions.map((version) => <span key={version} className="rounded border border-line/70 px-2 py-1.5 text-muted">{version}</span>)}
              </div>
            </div>
          </CanvasViewport>
        ) : (
          <div className="grid h-full place-items-center bg-raised/40 p-4">
            <div className="w-full max-w-[260px] rounded-[20px] border border-line bg-panel p-4 shadow-xl">
              <p className="text-[10px] font-semibold text-quiet">交互预览</p>
              <h3 className="mt-1 text-base font-semibold">空状态</h3>
              <p className="mt-1 text-xs text-muted">还没有文件。拖动分界线可以给预览更多宽度。</p>
              <button type="button" className="mt-3 h-8 w-full rounded-control bg-primary text-xs font-semibold text-primary-foreground">新建文件</button>
            </div>
          </div>
        )}
        <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full border border-line bg-panel/95 px-1.5 py-1 text-xs shadow-lg">
          {(['design', 'interaction'] as const).map((value) => (
            <button key={value} type="button" aria-pressed={mode === value} onClick={() => setMode(value)} className={`rounded-full px-2.5 py-1 ${mode === value ? 'bg-raised font-semibold text-primary' : 'text-muted hover:text-surface-foreground'}`}>
              {value === 'design' ? '设计' : '交互'}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
