import type { UpdateStatus } from '@shared/types/updater';

/** 左下角更新按钮点下去要做什么；wait 表示下载中，不重复触发 */
export type UpdateButtonAction = 'check' | 'download' | 'restart' | 'open-manual' | 'wait';

export interface UpdateButtonView {
  action: UpdateButtonAction;
  /** 有新版本或已下载时高亮，平时保持安静 */
  highlighted: boolean;
  /** 0–100 的整数，非下载态为 0 */
  percent: number;
  version?: string;
  manualUrl?: string;
}

/**
 * 更新状态 → 按钮动作。
 * 未配置签名、Squirrel 装不上的构建会带 manualInstall：此时「一键更新」退化为打开下载页。
 */
export function updateButtonView(status: UpdateStatus | null): UpdateButtonView {
  if (!status) return { action: 'check', highlighted: false, percent: 0 };

  switch (status.status) {
    case 'available': {
      const version = status.info?.version;
      if (status.manualInstall) {
        return {
          action: 'open-manual',
          highlighted: true,
          percent: 0,
          ...(version ? { version } : {}),
          manualUrl: status.manualInstall.downloadUrl ?? status.manualInstall.releaseUrl,
        };
      }
      return { action: 'download', highlighted: true, percent: 0, ...(version ? { version } : {}) };
    }
    case 'downloading': {
      const percent = Math.min(100, Math.max(0, Math.round(status.progress?.percent ?? 0)));
      return { action: 'wait', highlighted: true, percent };
    }
    case 'downloaded': {
      const version = status.info?.version;
      return { action: 'restart', highlighted: true, percent: 0, ...(version ? { version } : {}) };
    }
    default:
      return { action: 'check', highlighted: false, percent: 0 };
  }
}
