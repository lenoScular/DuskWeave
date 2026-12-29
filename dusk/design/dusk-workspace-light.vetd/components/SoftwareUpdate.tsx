import { useEffect, useId, useRef, useState } from 'react';
import owl from '../assets/night-owl.png';

type Stage = 'checking' | 'available' | 'downloading' | 'verifying' | 'ready' | 'latest' | 'error' | 'manual';

const installed = '0.3.65';
const nextVersion = '0.3.66';
const packageSize = 203.6;
const releaseNotes = [
  ['协作记忆', '在「工作状态」为集群记录共同约定，或只给一位成员留下经验。'],
  ['先审阅，再带入', '验收后在本机生成短记草稿。AI 整理需确认，发布后才用于后续工单。'],
];

const stageCopy = {
  checking: { title: '正在检查更新', detail: '正在查看 GitHub Releases 有没有新版本。', icon: 'icon-[lucide--refresh-cw]' },
  available: { title: '发现新版本', detail: `暮色 ${nextVersion} 已发布。`, icon: 'icon-[lucide--arrow-up-circle]' },
  downloading: { title: '正在下载更新', detail: `正在下载暮色 ${nextVersion}，你可以继续使用当前版本。`, icon: 'icon-[lucide--download]' },
  verifying: { title: '正在校验更新包', detail: '下载完成，正在确认文件完整性并准备安装。', icon: 'icon-[lucide--shield-check]' },
  ready: { title: '更新已就绪', detail: `暮色 ${nextVersion} 已下载。重启暮色后，新版本才会生效。`, icon: 'icon-[lucide--circle-check]' },
  latest: { title: '已是最新版本', detail: `你正在使用暮色 ${nextVersion}。`, icon: 'icon-[lucide--circle-check]' },
  error: { title: '下载中断', detail: '暂时无法连接 GitHub，当前版本未受影响。你可以检查网络后重试。', icon: 'icon-[lucide--circle-alert]' },
  manual: { title: '需要手动安装', detail: '更新包无法通过自动安装校验。可以前往 GitHub 下载 DMG，手动替换现有应用。', icon: 'icon-[lucide--triangle-alert]' },
} satisfies Record<Stage, { title: string; detail: string; icon: string }>;

const secondary = 'inline-flex min-h-9 items-center justify-center gap-2 rounded-control border border-line/75 bg-panel px-3.5 text-sm font-medium text-muted hover:bg-raised hover:text-surface-foreground';
const primary = 'inline-flex min-h-9 items-center justify-center gap-2 rounded-control bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90';
const sampleSpeeds = [19.4, 23.2, 24.8, 21.6, 22.5];

/** Only the design preview. Never contacts GitHub or replaces an installed app. */
export function SoftwareUpdate({ preview }: { preview?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const title = useId();
  const detail = useId();
  const [stage, setStage] = useState<Stage>('checking');
  const [hasChecked, setHasChecked] = useState(false);
  const [transfer, setTransfer] = useState({ received: 0, speed: 0 });
  const [manualNotice, setManualNotice] = useState(false);
  const { received, speed } = transfer;
  const percent = Math.min(100, Math.floor(received / packageSize * 100));
  const remaining = speed > 0 ? Math.ceil((packageSize - received) / speed) : null;
  const { title: label, detail: description, icon } = stageCopy[stage];
  const active = hasChecked && (stage === 'downloading' || stage === 'verifying');
  const urgent = hasChecked && (stage === 'ready' || stage === 'available');

  useEffect(() => {
    if (!preview) return;
    setHasChecked(true);
    setManualNotice(false);
    setStage(preview === 'error' || preview === 'manual' ? preview : 'available');
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, [preview]);

  useEffect(() => {
    if (!hasChecked) return;
    if (stage === 'checking' || stage === 'verifying') {
      const timer = window.setTimeout(() => setStage(stage === 'checking' ? 'available' : 'ready'), stage === 'checking' ? 650 : 1050);
      return () => window.clearTimeout(timer);
    }
    if (stage === 'downloading') {
      let next = 0;
      let tick = 0;
      const timer = window.setInterval(() => {
        const rate = sampleSpeeds[tick++ % sampleSpeeds.length];
        next = Math.min(next + rate / 4, packageSize);
        setTransfer({ received: next, speed: rate });
        if (next === packageSize) setStage('verifying');
      }, 250);
      return () => window.clearInterval(timer);
    }
  }, [hasChecked, stage]);

  function openUpdate() {
    if (!hasChecked) setHasChecked(true);
    dialog.current?.showModal();
  }

  function closeUpdate() { dialog.current?.close(); }

  function startDownload() {
    setTransfer({ received: 0, speed: 0 });
    setStage('downloading');
  }

  return (
    <>
      <button ref={trigger} type="button" aria-haspopup="dialog" onClick={openUpdate}
        aria-label={active ? `软件更新：${stage === 'verifying' ? '正在校验' : `已下载 ${percent}%`}` : '软件更新'}
        title={active ? stage === 'verifying' ? '正在校验更新' : `正在下载 · ${percent}%` : urgent ? '有可用更新' : '软件更新'}
        className={`relative ml-auto inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-control px-2 text-xs font-medium tabular-nums hover:bg-raised hover:text-primary ${urgent || active ? 'text-primary' : 'text-quiet'}`}>
        <span className={`${active ? 'icon-[lucide--download]' : 'icon-[lucide--arrow-up-circle]'} size-4`} aria-hidden="true" />
        {active && <span aria-hidden="true">{stage === 'verifying' ? '校验中' : `${percent}%`}</span>}
        {urgent && <span className="absolute right-1 top-1 size-1.5 rounded-full bg-primary" aria-hidden="true" />}
      </button>

      <dialog ref={dialog} aria-labelledby={title} aria-describedby={detail} onClose={() => trigger.current?.focus({ preventScroll: true })}
        className="dusk-update-dialog fixed inset-0 m-auto max-h-[calc(100%_-_32px)] w-[560px] max-w-[calc(100%_-_32px)] overflow-y-auto rounded-[20px] border border-line/75 bg-panel p-0 font-sans text-surface-foreground shadow-2xl backdrop:bg-scrim/55">
        <div className="relative px-6 pb-5 pt-6 sm:px-7">
          <button type="button" aria-label="关闭更新弹窗" onClick={closeUpdate}
            className="absolute right-4 top-4 grid size-8 place-items-center rounded-control text-quiet hover:bg-raised hover:text-surface-foreground">
            <span className="icon-[lucide--x] size-4" aria-hidden="true" />
          </button>
          <div className="flex items-start gap-3.5 pr-7">
            <span className={`grid size-11 shrink-0 place-items-center rounded-control ${stage === 'error' || stage === 'manual' ? 'bg-clay text-rose' : stage === 'ready' || stage === 'latest' ? 'bg-pine text-cool' : 'bg-raised text-primary'}`} aria-hidden="true">
              {stage === 'available' ? <img src={owl} alt="" className="size-11" /> : <span className={`${icon} size-5`} />}
            </span>
            <div>
              <p className="text-xs font-semibold tracking-wide text-quiet">软件更新</p>
              <h2 id={title} className="mt-0.5 font-display text-[29px] font-semibold leading-tight">{label}</h2>
            </div>
          </div>
          <p id={detail} role="status" className="mt-3 text-sm leading-relaxed text-muted">{description}</p>
          {stage !== 'checking' && stage !== 'latest' && (
            <dl className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs tabular-nums">
              <div className="flex items-center gap-2 rounded-control bg-raised/70 px-2.5 py-1.5 text-muted"><dt>当前版本</dt><dd className="font-semibold">{installed}</dd></div>
              <span className="icon-[lucide--arrow-right] size-3.5 text-quiet" aria-hidden="true" />
              <div className="flex items-center gap-2 rounded-control bg-raised px-2.5 py-1.5 text-primary"><dt>新版本</dt><dd className="font-semibold">{nextVersion}</dd></div>
            </dl>
          )}
        </div>

        <div className="space-y-4 px-6 pb-6 sm:px-7">
          {(active || stage === 'ready') && (
            <section aria-label="下载详情" className="space-y-2 rounded-control border border-line/65 bg-raised/45 p-3.5 sm:p-4">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm font-semibold">
                <span>{stage === 'verifying' ? '校验并准备安装' : stage === 'ready' ? '下载完成' : '下载进度'}</span>
                <span className="tabular-nums text-primary">{percent}%</span>
              </div>
              <progress aria-label="更新包下载进度" className="dusk-update-progress block h-2 w-full overflow-hidden rounded-full" value={percent} max={100} />
              <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs tabular-nums text-muted">
                <span>{received.toFixed(1)} / {packageSize} MB</span>
                {stage === 'downloading' && <span>{speed ? `${speed.toFixed(1)} MB/s · 剩余约 ${remaining} 秒` : '正在计算下载速度…'}</span>}
                {stage === 'verifying' && <span>正在检查安装包…</span>}
                {stage === 'ready' && <span>可以重启安装</span>}
              </div>
            </section>
          )}

          {stage === 'available' || active || stage === 'ready' ? (
            <section aria-label="本次更新" className="rounded-control border border-line/70 bg-panel/75 p-3.5 sm:p-4">
              <h3 className="text-sm font-semibold">本次更新</h3>
              <ul className="mt-2.5 space-y-3">
                {releaseNotes.map(([name, text]) => (
                  <li key={name} className="flex items-start gap-2.5 text-sm">
                    <span className="mt-[7px] size-1.5 shrink-0 rounded-full bg-primary/60" aria-hidden="true" />
                    <div><p className="font-medium">{name}</p><p className="mt-0.5 text-xs leading-relaxed text-muted">{text}</p></div>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {manualNotice && stage === 'manual' && <p role="status" className="rounded-control bg-raised p-3 text-sm text-muted">这是设计预览，没有打开浏览器或下载文件。</p>}
        </div>

        <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-line/65 bg-raised/35 px-6 py-4 sm:px-7">
          <p className="mr-auto text-xs text-quiet">{stage === 'available' ? `安装包约 ${packageSize} MB` : active ? '收起后仍在后台继续' : '更新来源：GitHub Releases'}</p>
          {stage === 'available' && <><button type="button" className={secondary} onClick={closeUpdate}>稍后</button><button type="button" className={primary} onClick={startDownload}><span className="icon-[lucide--download] size-4" aria-hidden="true" />下载更新</button></>}
          {active && <button type="button" className={secondary} onClick={closeUpdate}>收起到后台</button>}
          {stage === 'ready' && <><button type="button" className={secondary} onClick={closeUpdate}>稍后重启</button><button type="button" className={primary} onClick={() => setStage('latest')}><span className="icon-[lucide--rotate-cw] size-4" aria-hidden="true" />重启并安装</button></>}
          {stage === 'error' && <><button type="button" className={secondary} onClick={closeUpdate}>关闭</button><button type="button" className={primary} onClick={startDownload}>重新下载</button></>}
          {stage === 'manual' && <><button type="button" className={secondary} onClick={closeUpdate}>稍后</button><button type="button" className={primary} onClick={() => setManualNotice(true)}>前往下载页 <span className="icon-[lucide--external-link] size-4" aria-hidden="true" /></button></>}
          {(stage === 'checking' || stage === 'latest') && <button type="button" className={secondary} onClick={closeUpdate}>{stage === 'checking' ? '收起' : '完成'}</button>}
        </footer>
      </dialog>
    </>
  );
}
