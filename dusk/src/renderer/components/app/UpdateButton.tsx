import type { UpdateStatus } from '@shared/types/updater';
import { ArrowUpCircle, Download, Loader2, RotateCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';
import { restartToUpdate } from './restartToUpdate';
import { updateButtonView } from './updateButtonState';

/**
 * 左下角一键更新入口：常驻在侧栏底部、设置按钮旁边。
 * 平时安静；发现新版时高亮，点一下依次完成「检查 → 下载 → 重启安装」。
 */
export function UpdateButton({ className }: { className?: string }) {
  const { t } = useI18n();
  const [status, setStatus] = useState<UpdateStatus | null>(null);
  const [supported, setSupported] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // 远端/网页宿主与测试环境没有 updater 通道，此时按钮不出现，也不报错。
    const updater = window.electronAPI?.updater;
    if (!updater) {
      setSupported(false);
      return;
    }
    let alive = true;
    updater
      .getState()
      .then((state) => {
        if (!alive) return;
        setSupported(state.host === 'desktop');
        if (state.status) setStatus(state.status);
      })
      .catch(() => alive && setSupported(false));
    const off = updater.onStatus((next) => setStatus(next));
    return () => {
      alive = false;
      off();
    };
  }, []);

  if (!supported) return null;
  const view = updateButtonView(status);
  const version = view.version ? ` ${view.version}` : '';

  const title =
    view.action === 'download'
      ? t('Download update{{version}}', { version })
      : view.action === 'restart'
        ? t('Restart to update{{version}}', { version })
        : view.action === 'open-manual'
          ? t('Download the new version{{version}} manually', { version })
          : view.action === 'wait'
            ? t('Downloading update… {{percent}}%', { percent: view.percent })
            : t('Check for updates');

  const onClick = async () => {
    if (view.action === 'wait' || busy) return;
    if (view.action === 'restart') {
      await restartToUpdate(t);
      return;
    }
    setBusy(true);
    try {
      if (view.action === 'download') await window.electronAPI.updater.downloadUpdate();
      else await window.electronAPI.updater.checkForUpdates();
    } catch (error) {
      console.error('update action failed:', error);
    } finally {
      setBusy(false);
    }
  };

  const icon =
    view.action === 'restart' ? (
      <RotateCw className="h-4 w-4" />
    ) : view.action === 'wait' ? (
      <Download className="h-4 w-4 animate-pulse" />
    ) : view.action === 'download' || view.action === 'open-manual' ? (
      <ArrowUpCircle className="h-4 w-4" />
    ) : busy ? (
      <Loader2 className="h-4 w-4 animate-spin" />
    ) : (
      <ArrowUpCircle className="h-4 w-4" />
    );

  if (view.action === 'open-manual' && view.manualUrl) {
    return (
      <a
        href={view.manualUrl}
        target="_blank"
        rel="noreferrer"
        className={cn(className, 'relative text-primary')}
        title={title}
        data-enso="update-button"
      >
        {icon}
      </a>
    );
  }

  return (
    <button
      type="button"
      onClick={() => void onClick()}
      disabled={view.action === 'wait' || busy}
      className={cn(className, 'relative', view.highlighted && 'text-primary')}
      title={title}
      data-enso="update-button"
      data-state={view.action}
      data-highlighted={view.highlighted ? 'true' : 'false'}
    >
      {icon}
      {view.highlighted && (
        <span className="absolute right-1 top-1 size-1.5 rounded-full bg-current" />
      )}
      {view.action === 'wait' && (
        <span className="absolute inset-x-1 bottom-0.5 h-0.5 rounded-full bg-foreground/10">
          <span
            className="block h-full rounded-full bg-current transition-[width] duration-300"
            style={{ width: `${view.percent}%` }}
          />
        </span>
      )}
    </button>
  );
}
