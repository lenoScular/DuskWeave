// SPDX-License-Identifier: AGPL-3.0-only
// Ported from CodeKiln src/device-host (see README for provenance).
import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bootEmulator } from './android';

const { execFile, spawn } = vi.hoisted(() => ({ execFile: vi.fn(), spawn: vi.fn() }));
vi.mock('node:child_process', () => ({ execFile, spawn }));
vi.mock('node:timers/promises', () => ({
  setTimeout: (ms: number) => new Promise((resolve) => setTimeout(resolve, ms)),
}));

const registry = (...rows: string[]) => `List of devices attached\n${rows.join('\n')}\n`;

function commands(answer: (args: string[]) => string | Error) {
  execFile.mockImplementation((_file, args, _options, done) => {
    const output = answer(args);
    if (output instanceof Error) done(output, '', '');
    else done(null, output, '');
  });
}

describe('headless Android boot', () => {
  let child: EventEmitter & { unref: ReturnType<typeof vi.fn>; kill: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    vi.useFakeTimers();
    child = Object.assign(new EventEmitter(), { unref: vi.fn(), kill: vi.fn() });
    spawn.mockImplementation(() => child);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.resetAllMocks();
  });

  it('waits for the requested AVD, not the first new serial to finish booting', async () => {
    let listings = 0;
    commands((args) => {
      if (args[0] === 'devices') {
        if (++listings === 1) return registry();
        return registry('emulator-5554 device', 'emulator-5556 device');
      }
      if (args[2] === 'emu') return `${args[1] === 'emulator-5556' ? 'Eaves' : 'Pixel'}\nOK\n`;
      return '1\n';
    });

    const pending = bootEmulator('emulator', 'adb', 'Eaves', {});
    await vi.advanceTimersByTimeAsync(2_000);
    await expect(pending).resolves.toMatchObject({ serial: 'emulator-5556' });
    expect(child.kill).not.toHaveBeenCalled();
  });

  it('allows the private AVD to reuse the previous emulator serial after a session switch', async () => {
    let listings = 0;
    commands((args) => {
      if (args[0] === 'devices')
        return registry(`emulator-5554 ${++listings === 1 ? 'offline' : 'device'}`);
      if (args[2] === 'emu') return 'dusk_target\nOK\n';
      return '1\n';
    });
    const pending = bootEmulator('emulator', 'adb', 'dusk_target', {}, undefined, {
      disk: '/private/avd',
    });
    // The same port can be reused by Android even while ADB still lists the old transport.
    const result = expect(pending).resolves.toMatchObject({ serial: 'emulator-5554' });
    await vi.advanceTimersByTimeAsync(240_001);
    await result;
    expect(child.kill).not.toHaveBeenCalled();
  });

  it('fails early with authorization guidance and stops the emulator it launched', async () => {
    let listings = 0;
    commands((args) => {
      if (args[0] === 'devices') {
        return ++listings === 1 ? registry() : registry('emulator-5554 unauthorized');
      }
      return 'Eaves\nOK\n';
    });

    let failure: unknown;
    void bootEmulator('emulator', 'adb', 'Eaves', {}).catch((error) => {
      failure = error;
    });
    await vi.advanceTimersByTimeAsync(30_000);
    expect(failure).toBeInstanceOf(Error);
    expect((failure as Error).message).toMatch(/ADB.*authoriz.*Android Studio/i);
    expect(child.kill).toHaveBeenCalledOnce();
  });

  it('reports an emulator that exits instead of waiting for the full boot deadline', async () => {
    commands(() => registry());
    let failure: unknown;
    void bootEmulator('emulator', 'adb', 'Eaves', {}).catch((error) => {
      failure = error;
    });
    await vi.advanceTimersByTimeAsync(0);
    child.emit('exit', 1, null);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(failure).toBeInstanceOf(Error);
    expect((failure as Error).message).toMatch(/exited.*1/i);
    expect(child.kill).not.toHaveBeenCalled();
  });
});
