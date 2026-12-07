import type { UpdateStatus } from '@shared/types/updater';

export type UpdateStage =
  | 'idle'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'verifying'
  | 'ready'
  | 'latest'
  | 'error'
  | 'manual';

interface UpdateButtonView {
  stage: UpdateStage;
  highlighted: boolean;
  percent?: number;
  total?: number;
  transferred?: number;
  bytesPerSecond?: number;
  remainingSeconds?: number;
  retry?: 'check' | 'download' | 'install';
}

function nonnegative(value: number | undefined) {
  return value !== undefined && Number.isFinite(value) && value >= 0 ? value : undefined;
}

/** 只从实际传输事件派生进度，不以计时器或 Release 体积冒充已传输量。 */
export function updateButtonView(status: UpdateStatus | null): UpdateButtonView {
  if (status?.manualInstall) return { stage: 'manual', highlighted: true };
  switch (status?.status) {
    case 'available':
      return { stage: 'available', highlighted: true };
    case 'checking':
      return { stage: 'checking', highlighted: false };
    case 'not-available':
      return { stage: 'latest', highlighted: false };
    case 'error':
      return { stage: 'error', highlighted: true, retry: status.operation ?? 'check' };
    case 'downloaded':
      return { stage: 'ready', highlighted: true, percent: 100 };
    case 'downloading': {
      const raw = nonnegative(status.progress?.percent);
      const total = nonnegative(status.progress?.total) || undefined;
      const bytes = nonnegative(status.progress?.transferred);
      const transferred =
        total !== undefined && bytes !== undefined ? Math.min(bytes, total) : bytes;
      const bytesPerSecond = nonnegative(status.progress?.bytesPerSecond) || undefined;
      const percent =
        raw === undefined
          ? undefined
          : Math.floor(
              Math.min(raw, total && transferred !== undefined && transferred < total ? 99 : 100)
            );
      const remainingSeconds =
        total && transferred !== undefined && transferred < total && bytesPerSecond
          ? Math.ceil((total - transferred) / bytesPerSecond)
          : undefined;
      return {
        stage: percent === 100 ? 'verifying' : 'downloading',
        highlighted: true,
        percent,
        total,
        transferred,
        bytesPerSecond,
        remainingSeconds: nonnegative(remainingSeconds),
      };
    }
    default:
      return { stage: 'idle', highlighted: false };
  }
}
