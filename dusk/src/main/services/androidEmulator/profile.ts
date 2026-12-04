import { lstat, mkdir, readdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const ANDROID_IMAGE = 'system-images/android-35/default/arm64-v8a/';
export const isAndroidSessionId = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/iu.test(value);
const missing = (error: unknown) =>
  error instanceof Error && 'code' in error && error.code === 'ENOENT';

export async function privateAndroidDir(dir: string) {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  if (!(await lstat(dir)).isDirectory() || (await realpath(dir)) !== dir)
    throw new Error('安卓存储目录不能是链接。');
}

export interface AndroidSessionProfile {
  name: string;
  home: string;
  disk: string;
}

function identity(root: string, id: string): AndroidSessionProfile {
  if (!isAndroidSessionId(id)) throw new Error('会话标识无效。');
  const name = `dusk_${id.replaceAll('-', '').toLowerCase()}`;
  const home = path.join(root, 'sessions', id.toLowerCase());
  return { name, home, disk: path.join(home, `${name}.avd`) };
}

export async function readAndroidProfile(
  root: string,
  id: string
): Promise<AndroidSessionProfile | undefined> {
  const record = identity(await realpath(root), id);
  const config = path.join(record.disk, 'config.ini');
  try {
    for (const file of [
      record.home,
      record.disk,
      config,
      path.join(record.home, `${record.name}.ini`),
    ]) {
      if ((await realpath(file)) !== file) throw new Error('安卓数据盘路径不安全。');
    }
    const index = await readFile(path.join(record.home, `${record.name}.ini`), 'utf8');
    if (!index.split(/\r?\n/u).includes(`path=${record.disk}`))
      throw new Error('安卓环境记录不匹配。');
    return record;
  } catch (error) {
    if (missing(error)) return undefined;
    throw error;
  }
}

export async function ensureAndroidProfile(
  root: string,
  id: string
): Promise<AndroidSessionProfile> {
  const actualRoot = await realpath(root);
  const record = identity(actualRoot, id);
  for (const dir of [path.dirname(record.home), record.home, record.disk])
    await privateAndroidDir(dir);
  const config = path.join(record.disk, 'config.ini');
  const data = `${[
    `AvdId=${record.name}`,
    'avd.ini.displayname=暮色安卓环境',
    'avd.ini.encoding=UTF-8',
    'abi.type=arm64-v8a',
    'hw.cpu.arch=arm64',
    'hw.cpu.ncore=2',
    'hw.ramSize=2048',
    'hw.lcd.width=720',
    'hw.lcd.height=1280',
    'hw.lcd.density=320',
    'hw.keyboard=yes',
    'hw.gpu.enabled=yes',
    'hw.gpu.mode=host',
    'hw.camera.back=none',
    'hw.camera.front=none',
    'hw.audioInput=no',
    'hw.sdCard=no',
    'disk.dataPartition.size=4G',
    'PlayStore.enabled=false',
    `image.sysdir.1=${ANDROID_IMAGE}`,
    'tag.id=default',
    'tag.display=Default Android System Image',
    'target=android-35',
  ].join('\n')}\n`;
  const writeOnce = async (file: string, content: string) => {
    try {
      await writeFile(file, content, { flag: 'wx', mode: 0o600 });
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST')) throw error;
    }
    if (!(await lstat(file)).isFile() || (await realpath(file)) !== file)
      throw new Error('安卓数据盘文件不安全。');
  };
  await writeOnce(config, data);
  await writeOnce(
    path.join(record.home, `${record.name}.ini`),
    `avd.ini.encoding=UTF-8\npath=${record.disk}\ntarget=android-35\n`
  );
  const existing = await readAndroidProfile(actualRoot, id);
  if (!existing) throw new Error('无法读取会话的安卓环境。');
  for (const entry of await readdir(record.disk, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) throw new Error('安卓数据盘不能指向外部文件。');
  }
  return existing;
}

export async function removeAndroidProfile(root: string, id: string): Promise<void> {
  if (!isAndroidSessionId(id)) return;
  try {
    const canonical = await realpath(root);
    const profile = identity(canonical, id);
    if ((await realpath(profile.home)) !== profile.home) return;
    await rm(profile.home, { recursive: true, force: true });
  } catch (error) {
    if (!missing(error)) throw error;
  }
}
