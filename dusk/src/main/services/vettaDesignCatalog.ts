import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, open, opendir, realpath } from 'node:fs/promises';
import path from 'node:path';
import type { VettaDesignEntry } from '@shared/vettaDesign';

const SKIP = new Set(['node_modules', 'dist', 'out', 'build', 'coverage', 'tmp', 'temp']);
const MAX_MANIFEST_BYTES = 512 * 1024;
const MAX_DEPTH = 12;
const MAX_ENTRIES = 80_000;

export function inside(root: string, candidate: string): boolean {
  const relative = path.relative(root, candidate);
  return (
    relative === '' ||
    (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith(`..${path.sep}`))
  );
}

/** ADR-0066: Vetta 工作态是 .vetd 目录，design.json 是其清单；扫描不迁移也不执行源码。 */
export async function isVettaBundle(directory: string): Promise<boolean> {
  const filename = path.join(directory, 'design.json');
  try {
    if (!directory.endsWith('.vetd') || (await realpath(filename)) !== filename) return false;
    const handle = await open(
      filename,
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
    );
    try {
      const stat = await handle.stat();
      if (!stat.isFile() || stat.nlink !== 1 || stat.size > MAX_MANIFEST_BYTES) return false;
      const buffer = Buffer.alloc(stat.size + 1);
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
      if (bytesRead !== stat.size) return false;
      const value: unknown = JSON.parse(buffer.toString('utf8', 0, bytesRead));
      return Boolean(
        value &&
          typeof value === 'object' &&
          'type' in value &&
          value.type === 'vetta-design' &&
          'version' in value &&
          value.version === 1 &&
          'frames' in value &&
          Array.isArray(value.frames)
      );
    } finally {
      await handle.close();
    }
  } catch {
    return false;
  }
}

/** projectRoot 只能来自 Main 的项目权威记录，不能来自 renderer。 */
export async function scanVettaDesigns(projectRoot: string): Promise<VettaDesignEntry[]> {
  const root = await realpath(projectRoot);
  const found: VettaDesignEntry[] = [];
  let scanned = 0;
  async function visit(directory: string, depth: number) {
    if (depth > MAX_DEPTH || scanned >= MAX_ENTRIES) return;
    try {
      if (!(await lstat(directory)).isDirectory()) return;
      const canonical = await realpath(directory);
      if (canonical !== directory || !inside(root, canonical)) return;
      if (depth > 0 && directory.endsWith('.vetd')) {
        if (!(await isVettaBundle(directory))) return;
        const relativePath = path.relative(root, directory).split(path.sep).join('/');
        found.push({
          id: createHash('sha256').update(relativePath).digest('hex'),
          name: path.basename(directory, '.vetd'),
          relativePath,
          source: 'project',
        });
        return;
      }
      const entries = await opendir(canonical);
      for await (const entry of entries) {
        if (++scanned > MAX_ENTRIES) break;
        if (
          entry.isDirectory() &&
          !entry.name.startsWith('.') &&
          !SKIP.has(entry.name) &&
          !entry.name.endsWith('.vetd.d')
        ) {
          await visit(path.join(canonical, entry.name), depth + 1);
        }
      }
    } catch (error) {
      if (depth === 0) throw error;
      // 单个已经删除、权限不足或换成符号链接的目录不阻断其它设计稿。
    }
  }
  await visit(root, 0);
  return found.sort((a, b) => a.relativePath.localeCompare(b.relativePath, 'zh-CN'));
}
