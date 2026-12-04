import type { ChildProcess } from 'node:child_process';
import { constants, createWriteStream } from 'node:fs';
import { mkdtemp, open, realpath, rm, statfs } from 'node:fs/promises';
import { createServer } from 'node:net';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { setTimeout as delay } from 'node:timers/promises';
import type { AndroidEmulatorResult } from '@shared/androidEmulator';
import { bootEmulator } from './android';
import { androidEnvironment, emulatorAvdName, parseAdbDevices, run } from './discovery';
import {
  ensureAndroidProfile,
  privateAndroidDir,
  readAndroidProfile,
  removeAndroidProfile,
} from './profile';
import {
  ANDROID_RUNTIME_BYTES,
  type AndroidRuntime,
  canRunManagedAndroid,
  installAndroidRuntime,
  type RuntimeProgress,
  readAndroidRuntime,
} from './runtime';

const LIMIT = 3;
const MAX_APK = 1024 * 1024 * 1024;
export interface RunningAndroid {
  adb: string;
  serial: string;
  env: NodeJS.ProcessEnv;
  name: string;
  child?: ChildProcess;
}

/** Pick a loopback socket for our own ADB instance, never stop the system ADB server. */
function privatePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      server.close(() =>
        typeof address === 'object' && address
          ? resolve(address.port)
          : reject(new Error('无法分配安卓调试端口。'))
      );
    });
  });
}

export class AndroidSessions {
  private installation?: Promise<AndroidRuntime>;
  private readonly shutdownSignal = new AbortController();
  private readonly live = new Map<string, RunningAndroid>();
  private readonly booting = new Map<string, Promise<RunningAndroid>>();
  private adb?: Promise<{ env: NodeJS.ProcessEnv; adb: string }>;
  private shutdownTask?: Promise<void>;
  constructor(private readonly storage: () => string) {}

  private async root(create = true) {
    const location = this.storage();
    const root = path.join(await realpath(path.dirname(location)), path.basename(location));
    if (create) await privateAndroidDir(root);
    else if ((await realpath(root).catch(() => undefined)) !== root) return undefined;
    return root;
  }

  async status(sessionId: string): Promise<AndroidEmulatorResult> {
    if (!canRunManagedAndroid())
      return {
        ok: true,
        kind: 'environment',
        exists: false,
        running: false,
        runtime: 'unsupported',
        downloadBytes: 0,
      };
    const root = await this.root(false);
    const runtime = root && (await readAndroidRuntime(root));
    return {
      ok: true,
      kind: 'environment',
      runtime: runtime ? 'ready' : this.installation ? 'preparing' : 'missing',
      exists: Boolean(root && (await readAndroidProfile(root, sessionId))),
      running: this.live.has(sessionId),
      downloadBytes: ANDROID_RUNTIME_BYTES,
    };
  }

  async prepare(progress: (event: RuntimeProgress) => void, incoming: AbortSignal): Promise<void> {
    this.shutdownSignal.signal.throwIfAborted();
    if (this.installation) throw new Error('安卓环境正在另一个面板准备中，请稍后刷新。');
    const signal = AbortSignal.any([incoming, this.shutdownSignal.signal]);
    const work = (async () => {
      const root = await this.root();
      if (!root) throw new Error('无法创建安卓目录。');
      return installAndroidRuntime(root, progress, signal);
    })();
    this.installation = work;
    try {
      await work;
    } finally {
      if (this.installation === work) this.installation = undefined;
    }
  }

  private adbFor(runtime: AndroidRuntime, root: string) {
    if (this.adb) return this.adb;
    const pending = (async () => {
      const home = path.join(root, 'host');
      await privateAndroidDir(home);
      const env = androidEnvironment();
      // Do not inherit someone else's emulator root, proxy or ADB key.
      for (const key of Object.keys(env)) {
        if (/^(?:ANDROID_|ADB_|HTTP_PROXY|HTTPS_PROXY|ALL_PROXY|NO_PROXY|DYLD_|LD_)/iu.test(key))
          delete env[key];
      }
      const port = String(await privatePort());
      Object.assign(env, {
        HOME: home,
        ANDROID_HOME: runtime.sdk,
        ANDROID_SDK_ROOT: runtime.sdk,
        ANDROID_EMULATOR_HOME: home,
        ANDROID_USER_HOME: home,
        ANDROID_ADB_SERVER_PORT: port,
        ADB_SERVER_PORT: port,
        ADB_MDNS_AUTO_CONNECT: '',
      });
      await run(runtime.adb, ['start-server'], env, 10_000);
      return { env, adb: runtime.adb };
    })();
    this.adb = pending;
    void pending.catch(() => {
      if (this.adb === pending) this.adb = undefined;
    });
    return pending;
  }

  async start(sessionId: string, incoming: AbortSignal): Promise<RunningAndroid> {
    this.shutdownSignal.signal.throwIfAborted();
    const previous = this.live.get(sessionId);
    if (previous) {
      if (
        (await emulatorAvdName(previous.adb, previous.serial, previous.env, incoming)) ===
        previous.name
      )
        return previous;
      incoming.throwIfAborted();
      this.live.delete(sessionId);
    }
    const boot = this.booting.get(sessionId);
    if (boot) return boot;
    if (this.live.size + this.booting.size >= LIMIT)
      throw new Error('最多同时运行 3 个安卓环境，请先在其他会话关机。');
    const work = this.startOne(sessionId, AbortSignal.any([incoming, this.shutdownSignal.signal]));
    this.booting.set(sessionId, work);
    try {
      return await work;
    } finally {
      if (this.booting.get(sessionId) === work) this.booting.delete(sessionId);
    }
  }

  private async startOne(sessionId: string, signal: AbortSignal): Promise<RunningAndroid> {
    const root = await this.root(false);
    const runtime = root && (await readAndroidRuntime(root));
    if (!root || !runtime) throw new Error('请先准备安卓运行环境。');
    const disk = await statfs(root);
    if (disk.bavail * disk.bsize < 1_000_000_000) throw new Error('磁盘空间不足，至少留出 1 GB。');
    const profile = await ensureAndroidProfile(root, sessionId);
    const connection = await this.adbFor(runtime, root);
    const env = { ...connection.env, ANDROID_AVD_HOME: profile.home };
    signal.throwIfAborted();
    const rows = parseAdbDevices(await run(runtime.adb, ['devices'], env, 5_000, signal));
    let running: RunningAndroid | undefined;
    for (const row of rows.slice(0, 32)) {
      if ((await emulatorAvdName(runtime.adb, row.serial, env, signal)) !== profile.name) continue;
      if (row.state !== 'device') throw new Error('当前安卓环境尚未就绪，请稍后重试。');
      running = { adb: runtime.adb, serial: row.serial, name: profile.name, env };
      break;
    }
    signal.throwIfAborted();
    if (!running) {
      const { serial, child } = await bootEmulator(
        runtime.emulator,
        runtime.adb,
        profile.name,
        env,
        signal,
        profile
      );
      running = { adb: runtime.adb, serial, child, name: profile.name, env };
      const owned = running;
      child.once('exit', () => {
        if (this.live.get(sessionId) === owned) this.live.delete(sessionId);
      });
    }
    this.live.set(sessionId, running);
    return running;
  }

  async stop(sessionId: string, expected?: RunningAndroid): Promise<void> {
    const existing = this.live.get(sessionId);
    if (!existing || (expected && expected !== existing)) throw new Error('当前安卓环境已经断开。');
    const { adb, serial, name, env } = existing;
    if ((await emulatorAvdName(adb, serial, env)) !== name || this.live.get(sessionId) !== existing)
      throw new Error('安卓环境身份已变化，请重新打开。');
    await run(adb, ['-s', serial, 'shell', 'sync'], env, 4_000).catch(() => undefined);
    if ((await emulatorAvdName(adb, serial, env)) !== name || this.live.get(sessionId) !== existing)
      return;
    await run(adb, ['-s', serial, 'emu', 'kill'], env, 5_000);
    for (let i = 0; i < 40; i++) {
      if (
        existing.child
          ? existing.child.exitCode !== null || existing.child.signalCode !== null
          : (await emulatorAvdName(adb, serial, env)) !== name
      ) {
        if (this.live.get(sessionId) === existing) this.live.delete(sessionId);
        return;
      }
      await delay(150);
    }
    throw new Error('安卓环境还在关机，请稍后重试。');
  }

  async remove(sessionId: string): Promise<void> {
    await this.booting.get(sessionId)?.catch(() => undefined);
    if (this.live.has(sessionId)) await this.stop(sessionId);
    const root = await this.root(false);
    if (root) await removeAndroidProfile(root, sessionId);
  }

  async installApk(
    sessionId: string,
    expected: RunningAndroid,
    apk: string,
    signal: AbortSignal
  ): Promise<string> {
    const name = path.basename(apk);
    if (!/\.apk$/iu.test(name)) throw new Error('请选择一个 .apk 文件。');
    const root = await this.root();
    if (!root) throw new Error('无法准备 APK 安装目录。');
    const source = await open(
      apk,
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
    );
    const temp = await mkdtemp(path.join(root, 'apk-')).catch(async (error) => {
      await source.close();
      throw error;
    });
    try {
      const stat = await source.stat();
      if (!stat.isFile() || stat.size < 4 || stat.size > MAX_APK)
        throw new Error('APK 必须是普通文件，且不超过 1 GB。');
      const header = Buffer.alloc(4);
      await source.read(header, 0, 4, 0);
      if (!header.equals(Buffer.from([0x50, 0x4b, 3, 4])))
        throw new Error('所选文件不是有效的 APK。');
      const staged = path.join(temp, 'package.apk');
      await pipeline(
        source.createReadStream({ start: 0, end: stat.size - 1, autoClose: false }),
        createWriteStream(staged, { flags: 'wx', mode: 0o600 }),
        { signal }
      );
      const { adb, serial, env } = expected;
      if (
        this.live.get(sessionId) !== expected ||
        (await emulatorAvdName(adb, serial, env, signal)) !== expected.name
      )
        throw new Error('请重新打开当前会话的安卓环境。');
      signal.throwIfAborted();
      // -r preserves matching app data; do not grant permissions, allow downgrade, or install splits implicitly.
      try {
        const reply = await run(adb, ['-s', serial, 'install', '-r', staged], env, 180_000, signal);
        if (!/^Success\s*$/mu.test(reply)) throw new Error('安卓未确认安装成功。');
      } catch (error) {
        const code = error instanceof Error && /INSTALL_[A-Z0-9_]+/u.exec(error.message)?.[0];
        throw new Error(
          code
            ? `安装失败（${code}）。请确认此 APK 支持 ARM64 和当前 Android 版本。`
            : '安装失败，请检查 APK 是否完整并兼容。'
        );
      }
      return name;
    } finally {
      await source.close().catch(() => {});
      await rm(temp, { recursive: true, force: true });
    }
  }

  active(): boolean {
    return Boolean(this.installation || this.adb || this.live.size || this.booting.size);
  }
  shutdown(): Promise<void> {
    this.shutdownTask ??= (async () => {
      this.shutdownSignal.abort();
      await Promise.allSettled([...this.booting.values(), this.installation]);
      await Promise.allSettled([...this.live.keys()].map((id) => this.stop(id)));
      const adb = await this.adb?.catch(() => undefined);
      if (adb) await run(adb.adb, ['kill-server'], adb.env, 3_000).catch(() => undefined);
    })();
    return this.shutdownTask;
  }
}
