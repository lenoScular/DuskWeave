// SPDX-License-Identifier: AGPL-3.0-only
// Android discovery adapted from CodeKiln src/device-host/discovery.ts (see README).
import { execFile } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import type { AndroidEmulatorInfo } from '@shared/androidEmulator';
import { isExecutableFile } from './find-command';

export const emulatorSerial = (serial: string) => /^emulator-\d{1,5}$/u.test(serial);
const avdName = (name: string) => /^[\w][\w.-]{0,127}$/u.test(name);
export type Env = NodeJS.ProcessEnv;

export function androidEnvironment(env = process.env): Env {
  const local = { ...env };
  for (const key of Object.keys(local)) {
    if (
      /^(?:ADB_SERVER_SOCKET|ANDROID_ADB_SERVER_(?:ADDRESS|PORT)|ADB_SERVER_PORT|ANDROID_SERIAL)$/iu.test(
        key
      )
    )
      delete local[key];
  }
  return local;
}

export function run(
  file: string,
  args: string[],
  env: Env,
  timeout = 15_000,
  signal?: AbortSignal
): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      file,
      args,
      { env, timeout, signal, maxBuffer: 1024 * 1024, windowsHide: true, encoding: 'utf8' },
      (error, stdout) => {
        if (error) reject(error);
        else resolve(stdout);
      }
    );
  });
}

export function parseAdbDevices(text: string): { serial: string; state: string }[] {
  return text.split(/\r?\n/u).flatMap((line) => {
    const match =
      /^(emulator-\d{1,5})\s+(device|unauthorized|offline|authorizing|connecting)\b/u.exec(line);
    return match ? [{ serial: match[1], state: match[2] }] : [];
  });
}

export async function emulatorAvdName(
  adb: string,
  serial: string,
  env: Env,
  signal?: AbortSignal
): Promise<string | null> {
  if (!emulatorSerial(serial)) return null;
  const reply = await run(adb, ['-s', serial, 'emu', 'avd', 'name'], env, 2_000, signal).catch(
    () => ''
  );
  const [name, status] = reply.trim().split(/\r?\n/u);
  return name && avdName(name) && status === 'OK' ? name : null;
}

export async function mergeAndroidAvds(
  avds: string,
  adb: string,
  lookup: (serial: string) => Promise<string | null>
): Promise<AndroidEmulatorInfo[]> {
  const rows = [...new Map(parseAdbDevices(adb).map((row) => [row.serial, row])).values()].slice(
    0,
    32
  );
  const running = await Promise.all(
    rows.map(async ({ serial, state }): Promise<AndroidEmulatorInfo> => {
      const name = await lookup(serial);
      const avd = name && avdName(name) ? name : undefined;
      return {
        id: `android:${serial}`,
        serial,
        name: avd?.replaceAll('_', ' ') ?? serial,
        state:
          state === 'device' ? 'running' : state === 'unauthorized' ? 'unauthorized' : 'offline',
        ...(avd ? { avd } : {}),
      };
    })
  );
  const started = new Set(running.map((row) => row.avd));
  for (const avd of new Set(
    avds
      .split(/\r?\n/u)
      .map((row) => row.trim())
      .filter(avdName)
      .slice(0, 100)
  )) {
    if (!started.has(avd))
      running.push({ id: `avd:${avd}`, name: avd.replaceAll('_', ' '), state: 'stopped', avd });
  }
  return running;
}

export async function androidTools(env: Env) {
  const home = os.homedir();
  const roots = [
    env.ANDROID_HOME,
    env.ANDROID_SDK_ROOT,
    ...(process.platform === 'darwin'
      ? [
          path.join(home, 'Library/Android/sdk'),
          '/opt/homebrew/share/android-commandlinetools',
          '/usr/local/share/android-commandlinetools',
        ]
      : process.platform === 'win32'
        ? [env.LOCALAPPDATA ? path.join(env.LOCALAPPDATA, 'Android/Sdk') : undefined]
        : [path.join(home, 'Android/Sdk'), path.join(home, 'Android/sdk')]),
  ];
  const first = async (folder: string, command: string) => {
    const file = `${command}${process.platform === 'win32' ? '.exe' : ''}`;
    for (const candidate of [
      ...roots.flatMap((root) =>
        root && path.isAbsolute(root) ? [path.join(root, folder, file)] : []
      ),
      ...(env.PATH ?? '')
        .split(path.delimiter)
        .filter((d) => path.isAbsolute(d))
        .map((d) => path.join(d, file)),
    ]) {
      if (await isExecutableFile(candidate, process.platform)) return candidate;
    }
    return undefined;
  };
  const [adb, emulator] = await Promise.all([
    first('platform-tools', 'adb'),
    first('emulator', 'emulator'),
  ]);
  return { adb, emulator };
}

export async function discoverAndroid(
  tools: Awaited<ReturnType<typeof androidTools>>,
  env: Env,
  signal?: AbortSignal
) {
  const { adb, emulator } = tools;
  const [avds, devices] = await Promise.all([
    emulator ? run(emulator, ['-list-avds'], env, 10_000, signal) : '',
    adb ? run(adb, ['devices', '-l'], env, 10_000, signal) : '',
  ]);
  return mergeAndroidAvds(avds, devices, (serial) =>
    adb ? emulatorAvdName(adb, serial, env, signal) : Promise.resolve(null)
  );
}
