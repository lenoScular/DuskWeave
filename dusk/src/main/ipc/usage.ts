import { ipcMain } from '@platform';
import { IPC_CHANNELS } from '@shared/types';
import { isUsageRangeDays } from '@shared/usage/types';
import { getUsageSummary } from '../services/usage/usageService';

export function registerUsageHandlers(): void {
  ipcMain.handle(IPC_CHANNELS.USAGE_SUMMARY, (_event, days: unknown, projectKey: unknown) => {
    if (!isUsageRangeDays(days)) return { ok: false, error: 'Invalid range' };
    if (projectKey === undefined) return getUsageSummary(days);
    if (typeof projectKey !== 'string' || !/^[a-f0-9]{32}$/.test(projectKey)) {
      return { ok: false, error: 'Invalid project' };
    }
    return getUsageSummary(days, projectKey);
  });
}
