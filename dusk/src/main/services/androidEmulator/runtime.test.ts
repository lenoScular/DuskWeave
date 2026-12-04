import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { expect, it, vi } from 'vitest';
import { downloadAndroidArchive } from './runtime';

it('大包下载续读时重试相同分段，最后核对完整文件校验值', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'dusk-android-runtime-'));
  const bytes = Buffer.from('0123456789');
  const ranges: string[] = [];
  let attempts = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: URL, init: RequestInit) => {
      const range = new Headers(init.headers).get('Range')!;
      ranges.push(range);
      const [, first, last] = /^bytes=(\d+)-(\d+)$/u.exec(range)!;
      if (++attempts === 2) throw new Error('connection was closed');
      return new Response(bytes.subarray(Number(first), Number(last) + 1), {
        status: 206,
        headers: { 'Content-Range': `bytes ${first}-${last}/${bytes.length}` },
      });
    })
  );
  try {
    const file = path.join(directory, 'archive.zip');
    await downloadAndroidArchive(
      {
        url: 'test.zip',
        bytes: bytes.length,
        sha1: createHash('sha1').update(bytes).digest('hex'),
      },
      file,
      new AbortController().signal,
      () => {},
      4
    );
    expect(await readFile(file)).toEqual(bytes);
    expect(ranges).toEqual(['bytes=0-3', 'bytes=4-7', 'bytes=4-7', 'bytes=8-9']);
  } finally {
    vi.unstubAllGlobals();
    await rm(directory, { recursive: true, force: true });
  }
});
