import { randomUUID } from 'node:crypto';
import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import {
  canvasId,
  canvasTargets,
  canvasText,
  DUSK_CANVAS_NOTE_LIMIT,
  DUSK_CANVAS_VERSION_LIMIT,
  type DuskBoard,
  type DuskCanvasDocument,
  type DuskCanvasTarget,
  parseDuskCanvasDocument,
} from '@shared/duskCanvas';

const MAX_BYTES = 1024 * 1024;
export class DuskCanvasError extends Error {}

function missing(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT';
}

export class DuskCanvasStore {
  constructor(private readonly sessionDir: string) {}

  private target(sessionId: string, create = false): string {
    if (!canvasId(sessionId)) throw new DuskCanvasError('会话标识无效。');
    const root = path.join(this.sessionDir, 'dusk-canvases');
    if (create) mkdirSync(root, { recursive: true, mode: 0o700 });
    if (!lstatSync(root).isDirectory()) throw new DuskCanvasError('画布目录不可用。');
    return path.join(root, `${sessionId}.json`);
  }

  read(sessionId: string): DuskCanvasDocument {
    try {
      const fd = openSync(
        this.target(sessionId),
        constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
      );
      try {
        const stat = fstatSync(fd);
        if (!stat.isFile() || stat.size > MAX_BYTES)
          throw new DuskCanvasError('画布文件格式不正确。');
        const doc = parseDuskCanvasDocument(JSON.parse(readFileSync(fd, 'utf8')));
        if (!doc) throw new DuskCanvasError('画布文件格式不正确。');
        return doc;
      } finally {
        closeSync(fd);
      }
    } catch (error) {
      if (missing(error)) return { versions: [], notes: [] };
      throw error;
    }
  }

  assertBase(doc: DuskCanvasDocument, base: number) {
    if (doc.versions.length !== base) throw new DuskCanvasError('已有更新版本，请刷新画布后重试。');
    if (doc.versions.length >= DUSK_CANVAS_VERSION_LIMIT)
      throw new DuskCanvasError('当前会话画布已达到版本上限。');
  }

  append(sessionId: string, base: number, brief: string, board: DuskBoard): DuskCanvasDocument {
    const doc = this.read(sessionId);
    this.assertBase(doc, base);
    doc.versions.push({ number: base + 1, createdAt: Date.now(), brief, board });
    this.save(sessionId, doc);
    return doc;
  }

  restore(sessionId: string, base: number, version: number): DuskCanvasDocument {
    const doc = this.read(sessionId);
    const old = doc.versions[version - 1];
    if (!old || version >= base) throw new DuskCanvasError('仅可恢复存在的历史版本。');
    return this.append(sessionId, base, `恢复版本 ${version}`, old.board);
  }

  annotate(
    sessionId: string,
    version: number,
    target: DuskCanvasTarget,
    text: string
  ): DuskCanvasDocument {
    const doc = this.read(sessionId);
    const current = doc.versions[version - 1];
    if (
      !current ||
      doc.versions.length !== version ||
      !canvasTargets(current.board).includes(target)
    )
      throw new DuskCanvasError('批注目标不在最新画板上。');
    if (doc.notes.length >= DUSK_CANVAS_NOTE_LIMIT)
      throw new DuskCanvasError('当前会话画布已达到批注上限。');
    const body = canvasText(text, 600);
    if (!body) throw new DuskCanvasError('请填写有效的修改意见。');
    doc.notes.push({ id: randomUUID(), version, target, text: body });
    this.save(sessionId, doc);
    return doc;
  }

  remove(sessionId: string): void {
    try {
      rmSync(this.target(sessionId), { force: true });
    } catch {
      /* 会话删除时尽力清理独立稿件 */
    }
  }

  private save(sessionId: string, doc: DuskCanvasDocument) {
    if (!parseDuskCanvasDocument(doc)) throw new DuskCanvasError('画布数据无效。');
    const target = this.target(sessionId, true);
    const temp = `${target}.${randomUUID()}.tmp`;
    const text = JSON.stringify(doc);
    if (Buffer.byteLength(text) > MAX_BYTES) throw new DuskCanvasError('画布文件超过大小上限。');
    try {
      writeFileSync(temp, text, { flag: 'wx', mode: 0o600 });
      renameSync(temp, target);
    } finally {
      rmSync(temp, { force: true });
    }
  }
}
