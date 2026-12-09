export function BrowserMock() {
  return (
    <section aria-label="内置浏览器" className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b border-line/60 px-3 py-2">
        <button type="button" aria-label="后退" className="grid size-7 place-items-center rounded text-quiet hover:bg-raised">
          <span className="icon-[lucide--chevron-left] size-4" aria-hidden="true" />
        </button>
        <div className="flex min-w-0 flex-1 items-center gap-2 rounded-control bg-raised px-2.5 py-1.5 text-xs text-muted">
          <span className="icon-[lucide--lock] size-3.5 text-quiet" aria-hidden="true" />
          <span className="truncate">github.com/lenoScular/DuskWeave</span>
        </div>
        <button type="button" aria-label="重新载入" className="grid size-7 place-items-center rounded text-quiet hover:bg-raised">
          <span className="icon-[lucide--rotate-cw] size-4" aria-hidden="true" />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 text-sm">
        <p className="text-xs text-quiet">只跟随当前会话打开的页面；切回会话不会重置已访问地址。</p>
        <h3 className="mt-3 font-display text-xl font-semibold">暮色 · DuskWeave</h3>
        <p className="mt-2 text-xs leading-relaxed text-muted">面向本地项目的多智能体桌面工作台。网页直接连接访问的站点，请求不经过暮色中转。</p>
      </div>
    </section>
  );
}

export function EmulatorMock() {
  return (
    <section aria-label="Android 模拟器" className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b border-line/60 px-3 py-2 text-xs">
        <span className="font-medium">Pixel 8 · Android 15</span>
        <span className="ml-auto rounded-full bg-stamp/70 px-2 py-0.5 text-[10px] text-primary">运行中</span>
      </div>
      <div className="grid min-h-0 flex-1 place-items-center bg-raised/50 p-4">
        <div className="grid aspect-[9/19] w-[190px] place-items-center rounded-[26px] border border-line bg-panel shadow-xl">
          <div className="text-center">
            <span className="icon-[lucide--smartphone] mx-auto block size-7 text-primary" aria-hidden="true" />
            <p className="mt-2 text-xs font-medium">模拟器画面</p>
            <p className="mt-1 px-3 text-[10px] leading-relaxed text-quiet">Apple 芯片 Mac 上，每个会话可单独启动。</p>
          </div>
        </div>
      </div>
      <div className="flex shrink-0 items-center justify-center gap-3 border-t border-line/60 py-2 text-xs text-muted">
        <button type="button" className="hover:text-primary">返回</button>
        <button type="button" className="hover:text-primary">主屏幕</button>
        <button type="button" className="hover:text-primary">多任务</button>
      </div>
    </section>
  );
}
