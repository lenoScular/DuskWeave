import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { type Locale, translate } from '@shared/i18n';
import { BrowserWindow, dialog, webContents } from 'electron';
import { getWindowWebContents } from '../windows/createAppWindow';

function ownerWindow(senderId: number) {
  const contents = webContents.fromId(senderId);
  if (!contents || contents.isDestroyed()) return;
  return (
    BrowserWindow.fromWebContents(contents) ??
    BrowserWindow.getAllWindows().find(
      (w) => !w.isDestroyed() && getWindowWebContents(w).id === senderId
    )
  );
}

const REVEAL_LABEL =
  process.platform === 'darwin'
    ? 'Reveal in Finder'
    : process.platform === 'linux'
      ? 'Open Containing Folder'
      : 'Reveal in File Explorer';

/** 未被本会话写过的工作区外文件：原生确认框显示完整真实路径，默认取消。 */
export async function confirmRevealExternal(
  senderId: number,
  file: string,
  locale: Locale,
  action?: 'preview' | 'directory'
): Promise<boolean> {
  const win = ownerWindow(senderId);
  if (!win || win.isDestroyed()) return false;
  const preview = action === 'preview';
  const prompt = preview
    ? locale === 'zh'
      ? '是否在隔离窗口预览这份项目外 HTML？只显示静态内容，不运行脚本或加载其他文件。'
      : 'Preview this external HTML in isolation? Scripts and other files are blocked.'
    : locale === 'zh'
      ? '是否在文件管理器中查看这个项目外目录？'
      : 'Show this external directory in the file manager?';
  const options: Electron.MessageBoxOptions = {
    type: 'warning',
    message: action
      ? prompt
      : translate(
          locale,
          'This file is outside the workspace and was not written by this conversation. Show it anyway?'
        ),
    detail: file,
    buttons: [
      preview ? (locale === 'zh' ? '受限预览' : 'Preview') : translate(locale, REVEAL_LABEL),
      translate(locale, 'Cancel'),
    ],
    defaultId: 1,
    cancelId: 1,
    noLink: true,
  };
  const { response } = await dialog.showMessageBox(win, options);
  return response === 0;
}

/** 单文档内存快照，不把 file: 权限、脚本、网络或 preload 暴露给外部稿件。 */
export async function previewExternal(senderId: number, file: string, snapshot: Uint8Array) {
  const parent = ownerWindow(senderId);
  if (!parent || parent.isDestroyed()) throw Error('unavailable');
  const win = new BrowserWindow({
    width: 1000,
    height: 760,
    show: false,
    parent,
    title: `受限预览 · ${path.basename(file)}`,
    autoHideMenuBar: true,
    webPreferences: {
      javascript: false,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: false,
      devTools: false,
      partition: `external-html-${randomUUID()}`,
    },
  });
  const wc = win.webContents;
  const session = wc.session;
  const address = 'dusk-preview://local/document.html';
  try {
    wc.setWindowOpenHandler(() => ({ action: 'deny' }));
    wc.on('will-navigate', (event) => event.preventDefault());
    wc.on('will-frame-navigate', (event) => event.preventDefault());
    wc.on('will-redirect', (event) => event.preventDefault());
    win.on('page-title-updated', (event) => event.preventDefault());
    session.setPermissionCheckHandler(() => false);
    session.setPermissionRequestHandler((_c, _p, cb) => cb(false));
    session.on('will-download', (e) => e.preventDefault());
    session.webRequest.onBeforeRequest((details, cb) => cb({ cancel: details.url !== address }));
    session.protocol.handle('dusk-preview', (req) =>
      req.url !== address
        ? new Response(null, { status: 404 })
        : new Response(new Uint8Array(snapshot), {
            headers: {
              'Content-Type': 'text/html; charset=utf-8',
              'Content-Security-Policy':
                "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'",
            },
          })
    );
    win.once('closed', () => session.protocol.unhandle('dusk-preview'));
    await win.loadURL(address);
    win.show();
  } catch (error) {
    if (!win.isDestroyed()) win.destroy();
    throw error;
  }
}
