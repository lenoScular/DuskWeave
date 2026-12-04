import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ensureAndroidProfile, readAndroidProfile } from './profile';

const a = '61e0e4bb-8534-4ab1-bcbe-b69cf479394b';
const b = '08e6f705-2932-4e2f-a9c6-8fea9c59937e';
let root = '';
beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), 'android-profile-'));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe('会话专属安卓数据盘', () => {
  it('空会话不提前创建磁盘；同一会话复用旧数据，不同会话不能共用', async () => {
    expect(await readAndroidProfile(root, a)).toBeUndefined();
    const one = await ensureAndroidProfile(root, a);
    const disk = path.join(one.disk, 'userdata-qemu.img');
    await writeFile(disk, 'installed apps and guest accounts');
    const again = await ensureAndroidProfile(root, a);
    const two = await ensureAndroidProfile(root, b);
    expect(again).toEqual(one);
    expect(two.disk).not.toBe(one.disk);
    expect(two.name).not.toBe(one.name);
    expect(await readFile(disk, 'utf8')).toBe('installed apps and guest accounts');
    await expect(readFile(path.join(two.disk, 'userdata-qemu.img'))).rejects.toMatchObject({
      code: 'ENOENT',
    });
  });
  it('不能通过非法标识或符号链接复用别的磁盘', async () => {
    await expect(ensureAndroidProfile(root, '../outside')).rejects.toThrow();
    const real = await ensureAndroidProfile(root, a);
    await mkdir(path.join(root, 'outside'));
    await rm(path.join(real.disk, 'config.ini'));
    await symlink(path.join(root, 'outside'), path.join(real.disk, 'config.ini'));
    await expect(ensureAndroidProfile(root, a)).rejects.toThrow();
  });
});
