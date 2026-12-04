import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { lstat, mkdir, readFile, realpath, rename, rm, statfs, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { run } from './discovery';
import { isExecutableFile } from './find-command';
import { ANDROID_IMAGE, privateAndroidDir } from './profile';

// Stable official repository manifests: repository2-3.xml and sys-img/android/sys-img2-3.xml.
// Installation is content-checked, versioned, and completely separate from ~/Library/Android/sdk.
const VERSION = 'mac-arm64-api35-r2-1';
const GOOGLE = 'https://dl.google.com/android/repository/';
const PACKAGES = [
  {
    url: 'platform-tools_r37.0.3-darwin.zip',
    bytes: 16_597_626,
    sha1: 'd48920e2650321710b4d15d3acd9e277d59cd55b',
    dir: 'platform-tools',
    target: 'platform-tools',
  },
  {
    url: 'emulator-darwin_aarch64-16970787.zip',
    bytes: 420_629_851,
    sha1: '3ec739595d44092e835f006d806dd380bc8d6dd7',
    dir: 'emulator',
    target: 'emulator',
  },
  {
    url: 'sys-img/android/arm64-v8a-35_r02.zip',
    bytes: 769_099_654,
    sha1: '2026a06409db630b56711afdbffb457c1dbaed49',
    dir: 'arm64-v8a',
    target: ANDROID_IMAGE.slice(0, -1),
  },
] as const;
export const ANDROID_RUNTIME_BYTES = PACKAGES.reduce((total, item) => total + item.bytes, 0);
export const canRunManagedAndroid = () => process.platform === 'darwin' && process.arch === 'arm64';
export interface AndroidRuntime {
  sdk: string;
  adb: string;
  emulator: string;
}
export interface RuntimeProgress {
  downloaded: number;
  total: number;
  phase: 'download' | 'install';
}

function paths(sdk: string): AndroidRuntime {
  return {
    sdk,
    adb: path.join(sdk, 'platform-tools', 'adb'),
    emulator: path.join(sdk, 'emulator', 'emulator'),
  };
}

export async function readAndroidRuntime(root: string): Promise<AndroidRuntime | undefined> {
  return readSdk(path.join(root, 'runtime', VERSION));
}

async function readSdk(sdk: string): Promise<AndroidRuntime | undefined> {
  const runtime = paths(sdk);
  try {
    if (
      (await realpath(sdk)) !== sdk ||
      (await readFile(path.join(sdk, '.dusk-ready'), 'utf8')) !== VERSION
    )
      return undefined;
    if (
      !(await isExecutableFile(runtime.adb, process.platform)) ||
      !(await isExecutableFile(runtime.emulator, process.platform))
    )
      return undefined;
    if (!(await lstat(path.join(sdk, ANDROID_IMAGE, 'system.img'))).isFile()) return undefined;
    return runtime;
  } catch {
    return undefined;
  }
}

export async function downloadAndroidArchive(
  item: { url: string; bytes: number; sha1: string },
  target: string,
  signal: AbortSignal,
  received: (bytes: number) => void,
  partSize = 64 * 1024 * 1024
) {
  await writeFile(target, '', { flag: 'wx', mode: 0o600 });
  for (let start = 0; start < item.bytes; start += partSize) {
    const end = Math.min(start + partSize, item.bytes) - 1;
    const length = end - start + 1;
    for (let attempt = 0; ; attempt++) {
      signal.throwIfAborted();
      try {
        const transfer = AbortSignal.any([signal, AbortSignal.timeout(120_000)]);
        const response = await fetch(new URL(item.url, GOOGLE), {
          headers: { Range: `bytes=${start}-${end}` },
          signal: transfer,
          redirect: 'error',
        });
        if (
          response.status !== 206 ||
          response.headers.get('Content-Range') !== `bytes ${start}-${end}/${item.bytes}` ||
          !response.body
        ) {
          await response.body?.cancel();
          throw new Error('Unexpected range response');
        }
        let bytes = 0;
        const meter = new Transform({
          transform(chunk: Buffer, _encoding, cb) {
            bytes += chunk.length;
            if (bytes > length) {
              cb(new Error('Unexpected range length'));
              return;
            }
            cb(null, chunk);
          },
        });
        await pipeline(
          Readable.from(response.body),
          meter,
          createWriteStream(target, { flags: 'r+', start }),
          { signal: transfer }
        );
        if (bytes !== length) throw new Error('Incomplete range');
        received(length);
        break;
      } catch {
        signal.throwIfAborted();
        if (attempt >= 2) throw new Error('Google 安卓下载中断，请检查网络后重试。');
      }
    }
  }
  const digest = createHash('sha1');
  for await (const chunk of createReadStream(target, { signal })) digest.update(chunk);
  if (digest.digest('hex') !== item.sha1) throw new Error('安卓运行组件校验失败，请重试。');
}

export async function installAndroidRuntime(
  root: string,
  progress: (value: RuntimeProgress) => void,
  signal: AbortSignal
): Promise<AndroidRuntime> {
  if (!canRunManagedAndroid()) throw new Error('会话专属安卓环境目前只支持 Apple 芯片 Mac。');
  const existing = await readAndroidRuntime(root);
  if (existing) return existing;
  const parent = path.join(root, 'runtime');
  await privateAndroidDir(parent);
  const disk = await statfs(parent);
  if (disk.bavail * disk.bsize < 7_000_000_000)
    throw new Error('请至少留出 7 GB 可用空间用于下载和解包安卓环境。');
  const work = path.join(parent, `.prepare-${randomUUID()}`);
  const sdk = path.join(work, 'sdk');
  const final = path.join(parent, VERSION);
  await mkdir(sdk, { recursive: true, mode: 0o700 });
  let downloaded = 0;
  let nextUpdate = 0;
  const emit = (phase: RuntimeProgress['phase']) =>
    progress({ downloaded, total: ANDROID_RUNTIME_BYTES, phase });
  try {
    for (const item of PACKAGES) {
      emit('download');
      const archive = path.join(work, 'package.zip');
      const extracted = path.join(work, 'extracted');
      await mkdir(extracted, { mode: 0o700 });
      // Pin exact official bytes before passing the archive to the OS extractor.
      await downloadAndroidArchive(
        item,
        archive,
        AbortSignal.any([signal, AbortSignal.timeout(20 * 60_000)]),
        (bytes) => {
          downloaded += bytes;
          if (Date.now() >= nextUpdate) {
            nextUpdate = Date.now() + 200;
            emit('download');
          }
        }
      );
      emit('install');
      await run(
        '/usr/bin/ditto',
        ['-x', '-k', archive, extracted],
        process.env,
        5 * 60_000,
        signal
      );
      const unpacked = path.join(extracted, item.dir);
      const dest = path.join(sdk, item.target);
      if (
        !(await lstat(unpacked).then(
          (f) => f.isDirectory(),
          () => false
        ))
      )
        throw new Error('安卓运行组件结构不符。');
      await mkdir(path.dirname(dest), { recursive: true, mode: 0o700 });
      await rename(unpacked, dest);
      await rm(extracted, { force: true, recursive: true });
      await rm(archive, { force: true });
    }
    signal.throwIfAborted();
    await writeFile(path.join(sdk, '.dusk-ready'), VERSION, { flag: 'wx', mode: 0o600 });
    if (!(await readSdk(sdk))) throw new Error('安卓运行组件安装不完整。');
    // Never replace a working installation. Incomplete stages do not become visible.
    await rename(sdk, final);
    const runtime = await readAndroidRuntime(root);
    if (!runtime) throw new Error('安卓运行组件安装不完整。');
    return runtime;
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}
