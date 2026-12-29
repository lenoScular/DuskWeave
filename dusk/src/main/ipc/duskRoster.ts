import { ipcMain } from '@platform';
import { IPC_CHANNELS } from '@shared/types/ipc';
import { generateDuskRosterImage } from '../services/duskRosterImage';

export function registerRosterImage() {
  ipcMain.handle(IPC_CHANNELS.DUSK_ROSTER_GENERATE_IMAGE, (event, input: unknown) => {
    if (
      !('senderFrame' in event) ||
      !event.senderFrame ||
      !('mainFrame' in event.sender) ||
      event.senderFrame !== event.sender.mainFrame
    )
      return { ok: false, error: 'unavailable' };
    return generateDuskRosterImage(event.sender.id, input);
  });
}
