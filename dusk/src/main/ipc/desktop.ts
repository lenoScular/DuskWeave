import { app, type BrowserWindow, dialog, ipcMain } from 'electron';
import { registerDropShelfHandlers } from '../desktop/dropShelf';
import { registerNodeRemoteHandlers } from '../services/nodeRemote';
import { registerAndroidEmulatorHandlers } from './androidEmulator.desktop';
import { registerBrowserHandlers } from './browser';
import { registerComputerHandlers } from './computer';
import { registerConfigSyncHandlers } from './configSync';
import { registerExtensionPluginDesktopHandlers } from './extensionPlugins.desktop';
import { registerUpdaterHandlers } from './updater';
import { registerVettaDesignHandlers } from './vettaDesign.desktop';
import { attachWindowStateEvents, registerWindowHandlers } from './window';

/** 只有桌面壳有窗口、内嵌浏览器、桌面控制和自动更新。 */
export function registerDesktopIpcHandlers(): void {
  registerWindowHandlers();
  registerVettaDesignHandlers();
  registerConfigSyncHandlers();
  registerUpdaterHandlers();
  registerBrowserHandlers();
  registerAndroidEmulatorHandlers(ipcMain, dialog);
  registerExtensionPluginDesktopHandlers();
  registerComputerHandlers();
  registerNodeRemoteHandlers();
  registerDropShelfHandlers();
  app.on('browser-window-created', (_event, win: BrowserWindow) => {
    attachWindowStateEvents(win);
  });
}
