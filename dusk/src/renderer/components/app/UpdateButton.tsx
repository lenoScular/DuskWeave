import type { UpdateStatus } from '@shared/types/updater';
import {
  ArrowRight,
  ArrowUpCircle,
  CircleCheck,
  Download,
  ExternalLink,
  Loader2,
  RotateCw,
  TriangleAlert,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';
import { ReleaseNotesContent } from './ReleaseNotesDialog';
import { restartToUpdate } from './restartToUpdate';
import { updateButtonView } from './updateButtonState';
import './softwareUpdate.css';

const APP_VERSION = import.meta.env.VITE_APP_VERSION ?? 'dev';
type Request = 'check' | 'download';
const titles = {
  idle: 'Check for updates',
  checking: 'Checking for updates…',
  available: 'New version available',
  downloading: 'Downloading update…',
  verifying: 'Preparing the update…',
  ready: 'Update ready',
  latest: 'You are on the latest version',
  error: 'Update failed',
  manual: 'Manual installation required',
};

function dataSize(bytes: number) {
  if (bytes >= 1_000_000) return `${(bytes / 1_000_000).toFixed(1)} MB`;
  if (bytes >= 1_000) return `${(bytes / 1_000).toFixed(1)} KB`;
  return `${Math.floor(bytes)} B`;
}

export function UpdateButton({ className }: { className?: string }) {
  const { t, locale } = useI18n();
  const [hostReady, setHostReady] = useState(false);
  const [status, setStatus] = useState<UpdateStatus | null>(null);
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const inFlight = useRef<Request | 'install' | null>(null);
  const eventCount = useRef(0);

  useEffect(() => {
    const updater = window.electronAPI?.updater;
    if (!updater) return;
    let alive = true;
    const snapshotStart = eventCount.current;
    const off = updater.onStatus((next) => {
      eventCount.current++;
      setStatus(next);
    });
    updater
      .getState()
      .then((state) => {
        if (!alive || state.host !== 'desktop') return;
        setHostReady(true);
        if (eventCount.current === snapshotStart) setStatus(state.status);
      })
      .catch(() => {});
    return () => {
      alive = false;
      off();
    };
  }, []);

  async function run(operation: Request) {
    if (inFlight.current) return;
    inFlight.current = operation;
    const before = eventCount.current;
    const fallback: UpdateStatus = {
      status: 'error',
      operation,
      ...(operation === 'download' ? { info: status?.info } : {}),
    };
    setStatus(
      operation === 'check' ? { status: 'checking' } : { status: 'downloading', info: status?.info }
    );
    try {
      const { updater } = window.electronAPI;
      if (operation === 'check') await updater.checkForUpdates();
      else await updater.downloadUpdate();
      // 被宿主拒绝或未启用时可能没有事件；不能把对话框留在加载态。
      if (eventCount.current === before) setStatus(fallback);
    } catch {
      if (eventCount.current === before) setStatus(fallback);
    } finally {
      inFlight.current = null;
    }
  }

  async function install() {
    if (inFlight.current) return;
    inFlight.current = 'install';
    // 等工具的重启弹层与普通 Dialog 共用层级，先让出该层。
    setOpen(false);
    try {
      await restartToUpdate(t);
    } finally {
      inFlight.current = null;
    }
  }

  if (!hostReady) return null;
  const {
    stage,
    highlighted,
    percent,
    total,
    transferred,
    bytesPerSecond,
    remainingSeconds,
    retry,
  } = updateButtonView(status);
  const version = status?.info?.version ?? status?.manualInstall?.version;
  const active = stage === 'downloading' || stage === 'verifying';
  const busy = active || stage === 'checking';
  const failed = stage === 'manual' || stage === 'error';
  const complete = stage === 'ready' || stage === 'latest';
  const Icon = failed ? TriangleAlert : complete ? CircleCheck : busy ? Loader2 : ArrowUpCircle;
  const statusLabel =
    stage === 'available' ? t('Update available') : stage === 'latest' ? t('Up to date') : null;
  const triggerText = active && percent !== undefined ? `${percent}%` : statusLabel;
  const TriggerIcon = active ? Download : stage === 'latest' ? CircleCheck : ArrowUpCircle;
  const timeText =
    remainingSeconds === undefined
      ? undefined
      : new Intl.NumberFormat(locale, {
          style: 'unit',
          unit: remainingSeconds < 60 ? 'second' : 'minute',
          unitDisplay: 'short',
        }).format(remainingSeconds < 60 ? remainingSeconds : Math.ceil(remainingSeconds / 60));
  const noteVisible = Boolean(
    version && (stage === 'available' || active || stage === 'ready' || failed)
  );
  const description =
    stage === 'available'
      ? t('Read the release notes, then choose whether to download.')
      : active
        ? t('You can keep using the app while the update is in progress.')
        : stage === 'ready'
          ? t('The new version takes effect after you restart the app.')
          : stage === 'manual'
            ? t(
                'This update could not be installed automatically. Open the release page to download it manually.'
              )
            : stage === 'error'
              ? retry === 'install'
                ? t('The update could not be installed. Try restarting to install again.')
                : retry === 'download'
                  ? t('Download interrupted. The current version is unchanged.')
                  : t('Could not check GitHub Releases. Check your network and try again.')
              : t('Update source: GitHub Releases');

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next && (stage === 'idle' || stage === 'latest')) void run('check');
      }}
    >
      <DialogTrigger
        ref={trigger}
        type="button"
        className={cn(
          className,
          'relative',
          highlighted && 'text-primary',
          triggerText !== null && 'dusk-update-trigger-with-label'
        )}
        aria-label={
          stage === 'verifying'
            ? t(titles.verifying)
            : active && percent !== undefined
              ? t('Downloading update… {{percent}}%', { percent })
              : (statusLabel ?? t('Software update'))
        }
        title={stage === 'idle' ? t('Software update') : t(titles[stage])}
        data-enso="update-button"
        data-state={stage}
        data-highlighted={highlighted}
      >
        <TriggerIcon className="size-4 shrink-0" aria-hidden="true" />
        {triggerText !== null && (
          <span className="dusk-update-sidebar-label" aria-hidden="true">
            {triggerText}
          </span>
        )}
        {!active && highlighted && stage !== 'available' && (
          <span
            className="absolute right-1 top-1 size-1.5 rounded-full bg-current"
            aria-hidden="true"
          />
        )}
      </DialogTrigger>
      <DialogPopup
        finalFocus={trigger}
        bottomStickOnMobile={false}
        className="dusk-update-popup"
        data-enso="software-update-dialog"
      >
        <DialogHeader className="gap-3 pr-12">
          <div className="flex items-center gap-3.5">
            <span
              className={cn(
                'dusk-update-icon',
                failed && 'text-destructive',
                complete && 'text-success'
              )}
              aria-hidden="true"
            >
              <Icon className={cn('size-5', busy && 'motion-safe:animate-spin')} />
            </span>
            <div>
              <p className="dusk-update-meta mb-1 text-xs font-semibold">{t('Software update')}</p>
              <DialogTitle className="text-[27px] font-semibold leading-tight">
                {t(titles[stage])}
              </DialogTitle>
            </div>
          </div>
          <DialogDescription role="status" className="dusk-update-meta leading-relaxed">
            {description}
          </DialogDescription>
          <dl className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
            <div className="dusk-update-version">
              <dt>{t('Current version')}</dt>
              <dd className="font-semibold">{APP_VERSION}</dd>
            </div>
            {noteVisible && (
              <>
                <ArrowRight className="size-3.5 dusk-update-meta" aria-hidden="true" />
                <div className="dusk-update-version dusk-update-version-new">
                  <dt>{t('New version')}</dt>
                  <dd className="font-semibold">{version}</dd>
                </div>
              </>
            )}
          </dl>
        </DialogHeader>
        {(active || stage === 'ready' || noteVisible) && (
          <DialogPanel className="space-y-4">
            {(active || stage === 'ready') && (
              <section
                aria-label={t('Download progress')}
                className="dusk-update-card dusk-update-progress-card"
              >
                <div className="flex justify-between gap-3 font-semibold">
                  <span>
                    {t(
                      stage === 'verifying'
                        ? titles.verifying
                        : stage === 'ready'
                          ? 'Download complete'
                          : 'Download progress'
                    )}
                  </span>
                  {percent !== undefined && (
                    <span className="dusk-update-accent tabular-nums">{percent}%</span>
                  )}
                </div>
                <progress
                  className="dusk-update-progress"
                  aria-label={t('Download progress')}
                  max={100}
                  value={percent}
                />
                {active && (
                  <div className="dusk-update-meta flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs tabular-nums">
                    <span>
                      {transferred === undefined
                        ? t('Waiting for download data…')
                        : total === undefined
                          ? dataSize(transferred)
                          : `${dataSize(transferred)} / ${dataSize(total)}`}
                    </span>
                    {stage === 'downloading' && (
                      <span>
                        {bytesPerSecond === undefined
                          ? t('Calculating speed…')
                          : `${dataSize(bytesPerSecond)}/s`}
                        {timeText ? ` · ${t('about {{time}} left', { time: timeText })}` : ''}
                      </span>
                    )}
                  </div>
                )}
              </section>
            )}
            {noteVisible && (
              <section className="dusk-update-card" aria-label={t('Release notes')}>
                <h3 className="mb-2.5 font-semibold">{t('Release notes')}</h3>
                <ReleaseNotesContent notes={status?.info?.releaseNotes} />
              </section>
            )}
          </DialogPanel>
        )}
        <DialogFooter className="dusk-update-footer flex-row flex-wrap items-center justify-end">
          <p className="dusk-update-meta mr-auto text-xs">
            {stage === 'available' && status?.info?.downloadSize
              ? t('Package size: {{size}}', { size: dataSize(status.info.downloadSize) })
              : active
                ? t('Update continues in the background.')
                : t('Update source: GitHub Releases')}
          </p>
          <DialogClose render={<Button variant="outline" size="sm" />}>
            {t(
              active
                ? 'Minimize to background'
                : stage === 'available' || stage === 'manual'
                  ? 'Later'
                  : stage === 'ready'
                    ? 'Restart later'
                    : 'Close'
            )}
          </DialogClose>
          {stage === 'available' && (
            <Button className="dusk-update-primary" size="sm" onClick={() => void run('download')}>
              <Download />
              {t('Download update')}
            </Button>
          )}
          {stage === 'idle' && (
            <Button className="dusk-update-primary" size="sm" onClick={() => void run('check')}>
              {t('Check for updates')}
            </Button>
          )}
          {(stage === 'ready' || (stage === 'error' && retry === 'install')) && (
            <Button className="dusk-update-primary" size="sm" onClick={() => void install()}>
              <RotateCw />
              {t('Restart and install')}
            </Button>
          )}
          {stage === 'error' && retry !== 'install' && (
            <Button
              className="dusk-update-primary"
              size="sm"
              onClick={() => void run(retry ?? 'check')}
            >
              {t(retry === 'download' ? 'Retry download' : 'Check again')}
            </Button>
          )}
          {stage === 'manual' && status?.manualInstall && (
            <Button
              size="sm"
              className="dusk-update-primary"
              render={<a href={status.manualInstall.releaseUrl} target="_blank" rel="noreferrer" />}
            >
              <ExternalLink />
              {t('Open release page')}
            </Button>
          )}
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
