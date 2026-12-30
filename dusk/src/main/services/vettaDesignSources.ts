import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, mkdir, open, realpath, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { VettaDesignEntry } from '@shared/vettaDesign';
import { inside, isVettaBundle, scanVettaDesigns } from './vettaDesignCatalog';

const MAX_SOURCES = 64;
const MAX_STATE = 512 * 1024;
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
export function vettaProjectDir(userData: string, projectId: string) {
  return path.join(userData, 'vetta-design-sources', hash(projectId));
}

async function canonicalDirectory(input: string) {
  try {
    if (!path.isAbsolute(input) || input.length > 4096 || !(await lstat(input)).isDirectory())
      return;
    return await realpath(input);
  } catch {
    return undefined;
  }
}

type Grant = { sourceId: string; directory: string };

/** One instance per Main-authorized project + working directory. Never import unscoped paths. */
export class VettaDesignSources {
  private paths?: Set<string>;
  private grants = new Map<string, Grant>();
  private queue = Promise.resolve();
  constructor(
    private readonly filename: string,
    private readonly projectRoot: string
  ) {}

  private id(kind: string, dir: string) {
    return hash(JSON.stringify([kind, this.filename, dir]));
  }

  private serial<T>(run: () => Promise<T>) {
    const task = this.queue.then(run);
    this.queue = task.then(
      () => undefined,
      () => undefined
    );
    return task;
  }

  private async read() {
    if (this.paths) return this.paths;
    const paths = new Set<string>();
    try {
      const file = await open(
        this.filename,
        constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
      );
      try {
        const info = await file.stat();
        if (!info.isFile() || info.nlink !== 1 || info.size > MAX_STATE) return paths;
        const buffer = Buffer.alloc(info.size + 1);
        const { bytesRead } = await file.read(buffer, 0, buffer.length, 0);
        if (bytesRead !== info.size) return paths;
        const data: unknown = JSON.parse(buffer.toString('utf8', 0, bytesRead));
        if (
          data &&
          typeof data === 'object' &&
          'version' in data &&
          data.version === 2 &&
          'paths' in data &&
          Array.isArray(data.paths)
        ) {
          for (const item of data.paths.slice(0, MAX_SOURCES)) {
            if (typeof item === 'string' && path.isAbsolute(item) && item.length <= 4096)
              paths.add(item);
          }
        }
      } finally {
        await file.close();
      }
    } catch {
      /* A missing or broken external registry must not block project designs. */
    }
    this.paths = paths;
    return paths;
  }

  private async persist(paths: Set<string>, active: () => boolean) {
    const text = JSON.stringify({ version: 2, paths: [...paths] });
    if (paths.size > MAX_SOURCES || Buffer.byteLength(text) > MAX_STATE)
      throw Error('设计来源过多。');
    await mkdir(path.dirname(this.filename), { recursive: true, mode: 0o700 });
    const temp = `${this.filename}.${randomUUID()}.tmp`;
    try {
      await writeFile(temp, text, { mode: 0o600, flag: 'wx' });
      if (!active()) throw Error('项目已变化。');
      await rename(temp, this.filename);
      this.paths = paths;
    } finally {
      await rm(temp, { force: true });
    }
  }

  private async scan(selected: string[], active: () => boolean) {
    const saved = await this.read();
    const paths = new Set(saved);
    const picked = new Set<string>();
    for (const input of selected) {
      const dir = await canonicalDirectory(input);
      if (!dir || inside(this.projectRoot, dir)) continue;
      picked.add(dir);
      paths.add(dir);
    }
    const grants = new Map<string, Grant>();
    const result: VettaDesignEntry[] = [];
    let matched = false;
    for (const dir of paths) {
      if (inside(this.projectRoot, dir) || (await canonicalDirectory(dir)) !== dir) {
        paths.delete(dir);
        continue;
      }
      const bundle = dir.endsWith('.vetd');
      const candidates = bundle
        ? [dir]
        : (await scanVettaDesigns(dir).catch(() => [])).map((row) =>
            path.join(dir, row.relativePath)
          );
      const sourceId = this.id('source', dir);
      let available = false;
      for (const directory of candidates) {
        if (
          !inside(dir, directory) ||
          inside(this.projectRoot, directory) ||
          !(await isVettaBundle(directory))
        )
          continue;
        const id = this.id('external', directory);
        if (grants.has(id)) continue;
        if (grants.size >= MAX_SOURCES) break;
        grants.set(id, { directory, sourceId });
        available = true;
        const relative = bundle
          ? path.basename(dir)
          : path.join(path.basename(dir), path.relative(dir, directory));
        result.push({
          id,
          name: path.basename(directory, '.vetd'),
          relativePath: `外部目录 / ${relative.split(path.sep).join('/')}`,
          source: 'external',
          sourceId,
          sourceName: path.basename(dir),
        });
      }
      if (!available) paths.delete(dir);
      if (available && picked.has(dir)) matched = true;
    }
    // Identical basenames from different parents must remain selectable without exposing absolute paths.
    const labels = result.map((entry) => entry.relativePath);
    for (const entry of result) {
      if (labels.indexOf(entry.relativePath) === labels.lastIndexOf(entry.relativePath)) continue;
      const directory = grants.get(entry.id)!.directory;
      entry.relativePath = `外部目录 / ${path.basename(path.dirname(directory))} / ${path.basename(directory)} · ${entry.id.slice(0, 6)}`;
    }
    if (!active()) throw Error('项目已变化。');
    if (paths.size !== saved.size || [...paths].some((p) => !saved.has(p)))
      await this.persist(paths, active);
    this.grants = grants;
    if (selected.length && !matched) return [];
    return result.sort(
      (a, b) =>
        (a.sourceName ?? '').localeCompare(b.sourceName ?? '', 'zh-CN') ||
        (a.sourceId ?? '').localeCompare(b.sourceId ?? '') ||
        a.relativePath.localeCompare(b.relativePath, 'zh-CN')
    );
  }

  async load() {
    await this.entries();
  }
  register(selected: string[], active: () => boolean = () => true) {
    return this.serial(() => this.scan(selected, active));
  }
  entries() {
    return this.register([]);
  }

  forget(sourceId: string, active: () => boolean = () => true) {
    return this.serial(async () => {
      const paths = new Set(await this.read());
      const dir = [...paths].find((dir) => this.id('source', dir) === sourceId);
      if (!dir) return false;
      paths.delete(dir);
      await this.persist(paths, active);
      for (const [key, item] of this.grants)
        if (item.sourceId === sourceId) this.grants.delete(key);
      return true;
    });
  }

  async resolve(id: string) {
    if (!this.paths) await this.load();
    const grant = this.grants.get(id);
    if (
      grant &&
      (await isVettaBundle(grant.directory)) &&
      this.grants.get(id)?.sourceId === grant.sourceId
    )
      return grant.directory;
    return undefined;
  }
}
