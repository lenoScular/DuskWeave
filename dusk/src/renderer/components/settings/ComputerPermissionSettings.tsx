import { computerPermissionGuideKind } from '@shared/computer/permissionGuide';
import type { ComputerCapabilities } from '@shared/computer/types';
import { TriangleAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogTitle,
} from '@/components/ui/dialog';
import { Switch } from '@/components/ui/switch';
import { useI18n } from '@/i18n';
import { isRemoteClient } from '@/lib/remoteClient';
import { useSettingsStore } from '@/stores/settings';
import { ComputerAllowedApps } from './ComputerAllowedApps';

/** Shared with EnsoCode's built-in tools settings; does not grant OS access itself. */
export function ComputerPermissionSettings({
  computerEnabled,
  guideOpen,
  setGuideOpen,
  dusk = false,
}: {
  computerEnabled: boolean;
  guideOpen: boolean;
  setGuideOpen: (open: boolean) => void;
  dusk?: boolean;
}) {
  const { t } = useI18n();
  const computerPreview = useSettingsStore((state) => state.computerPreview);
  const setComputerPreview = useSettingsStore((state) => state.setComputerPreview);
  const permissionHint = dusk
    ? '屏幕录制用于截图，辅助功能用于读取控件与点击。请在系统设置中授权暮色，再重启应用。'
    : t(
        'Computer needs Screen Recording to capture windows and Accessibility to inspect or click them. Grant both to EnsoCode, then restart the app.'
      );
  const [capabilities, setCapabilities] = useState<ComputerCapabilities | null>(null);
  useEffect(() => {
    // computer:capabilities 只对宿主开放，远程拿不到探测结果
    if (!computerEnabled || isRemoteClient()) {
      setCapabilities(null);
      return;
    }
    let cancelled = false;
    const load = () => {
      void window.electronAPI.computer.capabilities().then(
        (result) => {
          if (!cancelled && result.ok) setCapabilities(result.capabilities);
        },
        () => {}
      );
    };
    load();
    window.addEventListener('focus', load);
    return () => {
      cancelled = true;
      window.removeEventListener('focus', load);
    };
  }, [computerEnabled]);
  useEffect(() => {
    if (!guideOpen || isRemoteClient()) return;
    let cancelled = false;
    const load = () => {
      void window.electronAPI.computer.capabilities().then(
        (result) => {
          if (!cancelled && result.ok) setCapabilities(result.capabilities);
        },
        () => {}
      );
    };
    load();
    const id = window.setInterval(load, 2000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [guideOpen]);

  if (isRemoteClient()) return null;
  return (
    <>
      {computerEnabled && (
        <div className="space-y-2" data-settings-row="tools.computer">
          {capabilities && computerPermissionGuideKind(capabilities) === 'unsupported' ? (
            <p className="text-muted-foreground text-xs">
              {t('This platform cannot operate the desktop yet.')}
            </p>
          ) : (
            <>
              {capabilities?.platform === 'darwin' && (
                <p className="text-muted-foreground text-xs">{permissionHint}</p>
              )}
              {capabilities && (
                <p className="text-muted-foreground text-xs">
                  {t(
                    capabilities.capturePermission === 'granted'
                      ? 'Capture: granted'
                      : 'Capture: denied'
                  )}
                  {capabilities.axPermission !== 'unsupported' && (
                    <>
                      {' · '}
                      {t(
                        capabilities.axPermission === 'granted'
                          ? 'Input/AX: granted'
                          : 'Input/AX: denied'
                      )}
                    </>
                  )}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={() => setGuideOpen(true)}>
                  {t('Show permission guide')}
                </Button>
                {capabilities?.platform === 'darwin' && (
                  <>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void window.electronAPI.computer.openPermissions('screen')}
                    >
                      {t('Open Screen Recording settings')}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        void window.electronAPI.computer.openPermissions('accessibility')
                      }
                    >
                      {t('Open Accessibility settings')}
                    </Button>
                  </>
                )}
              </div>
              {capabilities?.platform === 'darwin' && (
                <>
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-medium text-sm">{t('Show the app being operated')}</div>
                      <p className="text-muted-foreground text-xs">
                        {t(
                          'While the AI works in an app in the background, a small floating window shows that app live. Close it any time.'
                        )}
                      </p>
                    </div>
                    <Switch
                      checked={computerPreview}
                      onCheckedChange={setComputerPreview}
                      aria-label={t('Show the app being operated')}
                    />
                  </div>
                  <ComputerAllowedApps dusk={dusk} />
                </>
              )}
            </>
          )}
        </div>
      )}
      <ComputerPermissionGuideDialog
        open={guideOpen}
        capabilities={capabilities}
        dusk={dusk}
        permissionHint={permissionHint}
        onOpenChange={setGuideOpen}
      />
    </>
  );
}

function ComputerPermissionGuideDialog({
  open,
  capabilities,
  dusk,
  permissionHint,
  onOpenChange,
}: {
  open: boolean;
  capabilities: ComputerCapabilities | null;
  dusk: boolean;
  permissionHint: string;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useI18n();
  const kind = capabilities ? computerPermissionGuideKind(capabilities) : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md" zIndexLevel="nested">
        <DialogHeader>
          <DialogTitle>{t('Grant Computer permissions')}</DialogTitle>
          <DialogDescription>
            {kind === 'unsupported'
              ? t('This platform cannot operate the desktop yet.')
              : kind === 'ready'
                ? t('Computer is ready. Open sessions can use it from their next step.')
                : dusk
                  ? permissionHint
                  : t(
                      'The agent can screenshot windows and control the mouse and keyboard. Grant Screen Recording and Accessibility to EnsoCode, then restart.'
                    )}
          </DialogDescription>
        </DialogHeader>
        <DialogPanel className="space-y-3">
          {!capabilities && <p className="text-muted-foreground text-sm">{t('Loading…')}</p>}
          {kind === 'needs-permission' && (
            <div className="flex gap-2 rounded-md border border-destructive/32 bg-destructive/8 p-3 text-sm">
              <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
              <p>{permissionHint}</p>
            </div>
          )}
          {capabilities?.platform === 'darwin' && kind !== 'unsupported' && (
            <div className="space-y-2">
              <p className="text-muted-foreground text-xs">
                {t(
                  capabilities.capturePermission === 'granted'
                    ? 'Capture: granted'
                    : 'Capture: denied'
                )}
                {' · '}
                {t(
                  capabilities.axPermission === 'granted' ? 'Input/AX: granted' : 'Input/AX: denied'
                )}
                {capabilities.detail ? ` · ${capabilities.detail}` : ''}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void window.electronAPI.computer.openPermissions('screen')}
                >
                  {t('Open Screen Recording settings')}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void window.electronAPI.computer.openPermissions('accessibility')}
                >
                  {t('Open Accessibility settings')}
                </Button>
              </div>
            </div>
          )}
        </DialogPanel>
        <DialogFooter className="sm:justify-end">
          <Button size="sm" onClick={() => onOpenChange(false)}>
            {t('Done')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
