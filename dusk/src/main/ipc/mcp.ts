import { ipcMain } from '@platform';
import { IPC_CHANNELS } from '@shared/types';
import type { McpStatusEvent } from '@shared/types/agent';
import { pushMcpWarmup } from '../services/agentHost';
import {
  authorizeMcpServer,
  resolveServerFromSettings,
  revokeMcpServer,
} from '../services/mcpOAuth';
import { getMcpOAuthStore } from '../services/mcpOAuthStore';
import { mcpStatusSnapshot, recordMcpStatus } from '../services/mcpStatusCache';
import { isMainRenderer, isSettingsRenderer } from '../services/renderers';
import { pushMcpStatus } from './agent';

function isTrustedWindow(webContentsId: number): boolean {
  return isMainRenderer(webContentsId) || isSettingsRenderer(webContentsId);
}

function emitStatus(event: McpStatusEvent): void {
  recordMcpStatus(event);
  pushMcpStatus(event);
}

/**
 * 授权成功后按 serverId 定向 warm：走 enabledMcpServers 会漏掉被禁用 / 只被某 agentType
 * 引用的条目，UI 会一直卡 connecting。worker 没在跑时直接标记「已授权，待连接」。
 */
function warmAuthorizedServer(serverId: string): void {
  if (pushMcpWarmup(serverId)) return;
  const name = resolveServerFromSettings(serverId)?.name;
  if (name) emitStatus({ type: 'mcp-status', serverId, serverName: name, state: 'idle' });
}

let restoredSavedMcp = false;

export function registerMcpHandlers(): void {
  ipcMain.handle(IPC_CHANNELS.MCP_AUTHORIZE, async (event, serverId: unknown) => {
    if (!isTrustedWindow(event.sender.id) || typeof serverId !== 'string') {
      return { ok: false, error: 'Invalid request.' };
    }
    const server = resolveServerFromSettings(serverId);
    if (server?.url && server.transport !== 'stdio') await getMcpOAuthStore().ready();
    return authorizeMcpServer(serverId, { onAuthorized: warmAuthorizedServer });
  });

  ipcMain.handle(IPC_CHANNELS.MCP_REVOKE, async (event, serverId: unknown) => {
    if (!isTrustedWindow(event.sender.id) || typeof serverId !== 'string') return { ok: false };
    await getMcpOAuthStore().ready();
    revokeMcpServer(serverId);
    // 不同步缓存的话，另一个窗口（或稍后重开的设置页）拉快照会看到旧的 ready
    const name = resolveServerFromSettings(serverId)?.name;
    if (name) emitStatus({ type: 'mcp-status', serverId, serverName: name, state: 'unauthorized' });
    pushMcpWarmup();
    return { ok: true };
  });

  ipcMain.handle(IPC_CHANNELS.MCP_AUTH_STATE, async (event) => {
    if (!isTrustedWindow(event.sender.id)) return {};
    const store = getMcpOAuthStore();
    await store.ready();
    const state = store.authState();
    if (process.platform === 'darwin' && !restoredSavedMcp && Object.values(state).some(Boolean)) {
      restoredSavedMcp = true;
      pushMcpWarmup();
    }
    return state;
  });

  ipcMain.handle(IPC_CHANNELS.MCP_STATUS_SNAPSHOT, (event) => {
    if (!isTrustedWindow(event.sender.id)) return [];
    return mcpStatusSnapshot();
  });
}
