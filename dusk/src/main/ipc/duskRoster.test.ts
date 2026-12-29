import { IPC_CHANNELS } from '@shared/types/ipc';
import { expect, it, vi } from 'vitest';
import { registerRosterImage } from './duskRoster';

const { handle, generate } = vi.hoisted(() => ({ handle: vi.fn(), generate: vi.fn() }));
vi.mock('@platform', () => ({ ipcMain: { handle } }));
vi.mock('../services/duskRosterImage', () => ({ generateDuskRosterImage: generate }));
it('专用名册生图桥接按发送端身份交由 Main 校验，不能自报窗口', async () => {
  registerRosterImage();
  expect(IPC_CHANNELS.DUSK_ROSTER_GENERATE_IMAGE).toBe('dusk-roster:generate-image');
  const [channel, invoke] = handle.mock.calls[0];
  expect(channel).toBe(IPC_CHANNELS.DUSK_ROSTER_GENERATE_IMAGE);
  const input = { senderId: 99 };
  generate.mockResolvedValue({ ok: false, error: 'invalid' });
  const mainFrame = {};
  const sender = { id: 7, mainFrame };
  expect(await invoke({ sender, senderFrame: {} }, input)).toEqual({
    ok: false,
    error: 'unavailable',
  });
  expect(generate).not.toHaveBeenCalled();
  expect(await invoke({ sender, senderFrame: mainFrame }, input)).toEqual({
    ok: false,
    error: 'invalid',
  });
  expect(generate).toHaveBeenCalledWith(7, input);
});
