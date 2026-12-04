import path from 'node:path';
import { app } from '@platform';
import {
  ANDROID_BUTTONS,
  type AndroidEmulatorRequest,
  type AndroidEmulatorResult,
  type AndroidInput,
} from '@shared/androidEmulator';
import { IPC_CHANNELS } from '@shared/types';
// biome-ignore lint/style/noRestrictedImports: 桌面适配器必须核对原生 WebContents 的主 frame。
import type { Dialog, IpcMain, WebContents } from 'electron';
import { AndroidEmulatorHost } from '../services/androidEmulator/host';
import { isAndroidSessionId } from '../services/androidEmulator/profile';
import { AndroidSessions } from '../services/androidEmulator/sessions';
import { localMainContents } from '../services/renderers';
import { setAndroidSessionCleanup } from '../services/sessionFileCleanup';
import { getMainWindow } from '../windows/MainWindow';
import { getSourceAuthorityRegistry } from './agent';

const host = new AndroidEmulatorHost(
  () =>
    path.join(
      app.isPackaged ? process.resourcesPath : path.join(app.getAppPath(), 'resources'),
      'android-emulator',
      'scrcpy-server'
    ),
  new AndroidSessions(() => path.join(app.getPath('userData'), 'android-environments'))
);

export const androidEmulatorActive = () => host.active();
export const shutdownAndroidEmulator = () => host.shutdown();
const observed = new WeakSet<WebContents>();
const record = (value: unknown): value is Record<string, unknown> =>
  Boolean(value && typeof value === 'object' && !Array.isArray(value));
const unit = (n: unknown): n is number => typeof n === 'number' && n >= 0 && n <= 1;
const wheel = (n: unknown): n is number =>
  typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 2_000;
const buttons: ReadonlySet<string> = new Set(ANDROID_BUTTONS);

function parseInput(input: unknown): AndroidInput | null {
  if (!record(input)) return null;
  if (
    input.type === 'touch' &&
    unit(input.x) &&
    unit(input.y) &&
    (input.phase === 'begin' || input.phase === 'move' || input.phase === 'end')
  )
    return { type: 'touch', phase: input.phase, x: input.x, y: input.y };
  if (
    input.type === 'scroll' &&
    unit(input.x) &&
    unit(input.y) &&
    wheel(input.dx) &&
    wheel(input.dy)
  )
    return { type: 'scroll', x: input.x, y: input.y, dx: input.dx, dy: input.dy };
  if (
    input.type === 'key' &&
    (input.phase === 'down' || input.phase === 'up') &&
    typeof input.code === 'string' &&
    /^(?:Enter|NumpadEnter|Backspace|Delete|Tab|Escape|Arrow(?:Left|Right|Up|Down)|Home|End|Page(?:Up|Down)|Space)$/u.test(
      input.code
    )
  )
    return { type: 'key', phase: input.phase, code: input.code };
  if (
    input.type === 'text' &&
    typeof input.text === 'string' &&
    input.text.length > 0 &&
    input.text.length <= 2_000 &&
    !input.text.includes('\0')
  )
    return { type: 'text', text: input.text };
  if (input.type === 'button' && typeof input.button === 'string' && buttons.has(input.button)) {
    const button = ANDROID_BUTTONS.find((item) => item === input.button);
    if (button) return { type: 'button', button };
  }
  return null;
}

export function parseAndroidEmulatorRequest(value: unknown): AndroidEmulatorRequest | null {
  if (
    !record(value) ||
    !isAndroidSessionId(value.sessionId) ||
    typeof value.lease !== 'string' ||
    !/^[0-9a-f-]{36}$/iu.test(value.lease)
  )
    return null;
  const { sessionId, lease, op } = value;
  if (
    op === 'list' ||
    op === 'prepare' ||
    op === 'open' ||
    op === 'install' ||
    op === 'close' ||
    op === 'stop' ||
    op === 'screenshot' ||
    op === 'keyframe'
  )
    return { sessionId, lease, op };
  if (
    op === 'ack' &&
    typeof value.seq === 'number' &&
    Number.isSafeInteger(value.seq) &&
    value.seq > 0
  )
    return { sessionId, lease, op, seq: value.seq };
  if (op !== 'input') return null;
  const input = parseInput(value.input);
  return input ? { sessionId, lease, op, input } : null;
}

export function registerAndroidEmulatorHandlers(ipcMain: IpcMain, dialog: Dialog): void {
  setAndroidSessionCleanup((id) => host.removeSession(id));
  ipcMain.handle(
    IPC_CHANNELS.ANDROID_EMULATOR_REQUEST,
    async (event, raw: unknown): Promise<AndroidEmulatorResult> => {
      const denied = { ok: false, error: '只能从本机桌面的会话面板使用模拟器。' } as const;
      const sender = event.sender;
      if (
        localMainContents()?.id !== sender.id ||
        event.senderFrame !== sender.mainFrame ||
        sender.isDestroyed()
      )
        return denied;
      const request = parseAndroidEmulatorRequest(raw);
      if (!request) return denied;
      const alive = () => {
        if (sender.isDestroyed() || localMainContents()?.id !== sender.id) return false;
        const authority = getSourceAuthorityRegistry();
        const conversation = authority?.conversation(request.sessionId);
        const project = conversation && authority?.project(conversation.projectId);
        return (
          conversation?.kind === 'root' &&
          conversation.lifecycle !== 'ended' &&
          project?.state === 'active' &&
          (project.kind === 'local' || project.kind === 'scratch')
        );
      };
      if (!observed.has(sender)) {
        observed.add(sender);
        const senderId = sender.id;
        sender.once('destroyed', () => host.closeSender(senderId));
        sender.on('render-process-gone', () => host.closeSender(senderId));
        sender.on('did-start-navigation', (details: unknown) => {
          if (record(details) && details.isMainFrame === true && details.isSameDocument !== true)
            host.closeSender(senderId);
        });
      }
      return host.request(
        sender.id,
        request,
        (update) => {
          if (alive()) sender.send(IPC_CHANNELS.ANDROID_EMULATOR_EVENT, update);
        },
        alive,
        async () => {
          const owner = getMainWindow();
          if (!owner || owner.isDestroyed()) return undefined;
          const picked = await dialog.showOpenDialog(owner, {
            title: '为当前会话安装 APK',
            buttonLabel: '安装到当前会话',
            properties: ['openFile'],
            filters: [{ name: 'Android APK', extensions: ['apk'] }],
          });
          return picked.canceled ? undefined : picked.filePaths[0];
        }
      );
    }
  );
}
