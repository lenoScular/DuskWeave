import path from 'node:path';
import type { AndroidEmulatorEvent, AndroidEmulatorRequest } from '@shared/androidEmulator';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DriverEvents } from './driver';
import { AndroidEmulatorHost } from './host';

const mocks = vi.hoisted(() => ({
  send: vi.fn(),
  disconnect: vi.fn(async () => {}),
  pending: undefined as DriverEvents | undefined,
}));
vi.mock('./android', () => ({
  AndroidDriver: class {
    async start(events: DriverEvents) {
      mocks.pending = events;
    }
    stop = mocks.disconnect;
    send = mocks.send;
  },
}));
const owner = { sessionId: 'session-a', lease: 'lease-a' };
const other = { sessionId: 'session-b', lease: 'lease-b' };
const device = { adb: 'adb', serial: 'emulator-5554', name: 'dusk_a', env: {} };
const backend = {
  active: vi.fn(() => false),
  status: vi.fn(
    async () =>
      ({
        ok: true,
        kind: 'environment',
        runtime: 'ready',
        running: false,
        exists: true,
        downloadBytes: 0,
      }) as const
  ),
  prepare: vi.fn(async () => {}),
  start: vi.fn(async () => device),
  stop: vi.fn(async () => {}),
  remove: vi.fn(async () => {}),
  shutdown: vi.fn(async () => {}),
  installApk: vi.fn(async () => 'demo.apk'),
};
let host: AndroidEmulatorHost;
const emit = vi.fn<(update: AndroidEmulatorEvent) => void>();
const call = (
  request: AndroidEmulatorRequest,
  sender = 1,
  picker?: () => Promise<string | undefined>
) => host.request(sender, request, emit, () => true, picker);

beforeEach(() => {
  vi.clearAllMocks();
  mocks.pending = undefined;
  host = new AndroidEmulatorHost(
    () => path.resolve('resources/android-emulator/scrcpy-server'),
    backend
  );
});

describe('Android 模拟器宿主', () => {
  it('不同会话和窗口不能接管、读图、关机或操作当前租约', async () => {
    expect(await call({ ...owner, op: 'open' })).toMatchObject({ ok: true, canStop: true });
    expect(backend.start).toHaveBeenCalledWith(owner.sessionId, expect.any(AbortSignal));
    expect(await call({ ...other, op: 'open' })).toMatchObject({ ok: false });
    expect(await call({ ...other, op: 'stop' })).toMatchObject({ ok: false });
    expect(await call({ ...other, op: 'screenshot' })).toMatchObject({ ok: false });
    const tap = { op: 'input', input: { type: 'touch', phase: 'begin', x: 0.3, y: 0.2 } } as const;
    expect(await call({ ...owner, ...tap }, 2)).toMatchObject({ ok: false });
    await call({ ...other, op: 'close' });
    expect(await call({ ...owner, ...tap })).toMatchObject({ ok: true });
    expect(mocks.send).toHaveBeenCalledExactlyOnceWith(tap.input);
    mocks.pending?.screen({
      width: 360,
      height: 800,
      codec: 'avc1.42001e',
      orientation: 'portrait',
    });
    expect(emit).toHaveBeenCalledWith(expect.objectContaining({ ...owner, type: 'screen' }));
    await call({ ...owner, op: 'close' });
    expect(mocks.disconnect).toHaveBeenCalledOnce();
    expect(backend.stop).not.toHaveBeenCalled();
    mocks.pending?.frame('key', new Uint8Array([1]));
    expect(emit).toHaveBeenCalledTimes(1);
  });

  it('只把系统选择的本地 APK 交给原会话；切走后迟到的文件选择无效', async () => {
    const picker = vi.fn(async () => '/selected/demo.apk');
    await call({ ...owner, op: 'open' });
    expect(await call({ ...other, op: 'install' }, 1, picker)).toMatchObject({ ok: false });
    expect(picker).not.toHaveBeenCalled();
    expect(await call({ ...owner, op: 'install' }, 1, picker)).toEqual({
      ok: true,
      kind: 'installed',
      fileName: 'demo.apk',
    });
    expect(backend.installApk).toHaveBeenCalledWith(
      owner.sessionId,
      device,
      '/selected/demo.apk',
      expect.any(AbortSignal)
    );
    const gate = Promise.withResolvers<string>();
    const pending = call({ ...owner, op: 'install' }, 1, () => gate.promise);
    await call({ ...owner, op: 'close' });
    gate.resolve('/selected/late.apk');
    await expect(pending).resolves.toMatchObject({ ok: false });
    expect(backend.installApk).toHaveBeenCalledOnce();
  });
});
