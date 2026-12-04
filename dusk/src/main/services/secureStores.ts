import { getMcpOAuthStore } from './mcpOAuthStore';
import { nodesReady } from './nodeStore';
import { startPairGuest } from './pairGuest';
import { startPairHost } from './pairHost';
import { devicesReady } from './pairStore';
import { pushStoreReady } from './pushNotifier';
import { getSshConnectionStore } from './sshConnectionStore';

/** 凭据存储异步解密进内存；读写它们的 IPC 与服务须在此之后启动 */
export async function readySecureStores(): Promise<void> {
  await Promise.all([
    devicesReady(),
    nodesReady(),
    pushStoreReady(),
    getMcpOAuthStore().ready(),
    getSshConnectionStore().ready(),
  ]);
}

let pairHostReady: Promise<void> | undefined;
let pairGuestReady: Promise<void> | undefined;

/** 配对状态页属于显式入口，应用启动与只读状态订阅不能调用这两个入口。 */
export function openPairHostCredentials(): Promise<void> {
  if (process.platform !== 'darwin') return Promise.resolve();
  pairHostReady ??= Promise.all([devicesReady(), pushStoreReady()]).then(() => startPairHost());
  return pairHostReady;
}

export function openPairGuestCredentials(): Promise<void> {
  if (process.platform !== 'darwin') return Promise.resolve();
  pairGuestReady ??= nodesReady().then(() => startPairGuest());
  return pairGuestReady;
}
