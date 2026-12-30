import { execFile } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, mkdir, open, readdir, realpath, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { parseReview } from '@shared/designReview';
import { canvasId } from '@shared/duskCanvas';
import {
  isVettaDesignId,
  isVettaEntryKey,
  isVettaLease,
  VETTA_DESIGN_CHANNEL,
  VETTA_DESIGN_SCHEME,
  type VettaDesignResult,
} from '@shared/vettaDesign';
import { app, BrowserWindow, dialog, ipcMain, type OpenDialogOptions, protocol } from 'electron';
import {
  buildVettaPreviewCached,
  previewSites,
  releaseVettaPreview,
  serveVettaPreview,
  vendorRoot,
} from '../desktop/vettaPreview';
import { designRevision, reviewNote } from '../services/designReview';
import { localMainContents } from '../services/renderers';
import { scanVettaDesigns } from '../services/vettaDesignCatalog';
import { VettaDesignSources, vettaProjectDir } from '../services/vettaDesignSources';
import { getSourceAuthorityRegistry, handleDesignReview, pluginProjectRoot } from './agent';

interface Lease {
  designId: string;
  version?: string;
  token: string;
  root: string;
  sessionId: string;
  owner: number;
  work?: string;
  cacheKey?: string;
  projectId: string;
  projectRoot: string;
  external?: VettaDesignSources;
  sourceId?: string;
  building?: boolean;
}
const leases = new Map<string, Lease>();
const watchedOwners = new Set<number>();
const maxBytes = 16 * 1024 * 1024;
const externalSources = new Map<string, VettaDesignSources>();
function getExternalSources(projectId: string, root: string) {
  const key = createHash('sha256').update(root).digest('hex');
  const file = path.join(vettaProjectDir(app.getPath('userData'), projectId), `${key}.json`);
  let store = externalSources.get(file);
  if (!store) {
    store = new VettaDesignSources(file, root);
    externalSources.set(file, store);
  }
  return store;
}
class DesignError extends Error {}
const fail = (error: string): VettaDesignResult => ({ ok: false, error });
const ok = (value?: unknown): VettaDesignResult => ({ ok: true, value });

function scope(sessionId: unknown): string {
  if (!canvasId(sessionId)) throw new DesignError('请先开启一个项目会话。');
  const registry = getSourceAuthorityRegistry();
  const row = registry?.conversation(sessionId);
  const project = row && registry?.project(row.projectId);
  const root =
    row &&
    project?.state === 'active' &&
    row.lifecycle !== 'ended' &&
    !row.bot &&
    (project.kind === undefined || project.kind === 'local') &&
    pluginProjectRoot(sessionId);
  if (!root) throw new DesignError('当前会话没有可访问的本地目录。');
  return root;
}

async function inspect(root: string, key: string) {
  const resolved = path.join(root, key);
  const info = await lstat(resolved);
  if (
    (await realpath(resolved)) !== resolved ||
    (!info.isDirectory() && (!info.isFile() || info.nlink !== 1))
  )
    throw new DesignError('设计稿不允许链接到其他位置。');
  return { resolved, info };
}

async function entries(root: string, key: string, deep = false) {
  const output: {
    name: string;
    path: string;
    relPath: string;
    kind: 'file' | 'directory';
    isDirectory: boolean;
  }[] = [];
  let seen = 0;
  async function visit(current: string, depth: number) {
    const { resolved } = await inspect(root, current);
    for (const entry of await readdir(resolved, { withFileTypes: true })) {
      if (++seen > 5000) throw new DesignError('设计稿文件过多。');
      const relPath = current ? `${current}/${entry.name}` : entry.name;
      if (
        !isVettaEntryKey(relPath) ||
        entry.name === 'node_modules' ||
        (deep && entry.name.startsWith('.'))
      )
        continue;
      if (entry.isDirectory() || entry.isFile()) {
        if (!deep || entry.isFile())
          output.push({
            name: entry.name,
            path: relPath,
            relPath,
            kind: entry.isDirectory() ? 'directory' : 'file',
            isDirectory: entry.isDirectory(),
          });
        if (deep && entry.isDirectory() && depth < 12) await visit(relPath, depth + 1);
      }
    }
  }
  await visit(key, 0);
  return output;
}

function editable(key: string) {
  return (
    key === 'design.json' ||
    key === '.notes.json' ||
    key === 'theme.css' ||
    key === 'DESIGN.md' ||
    key === '.history/peek.json' ||
    /^(?:frames|components|assets)\/.+/.test(key)
  );
}

async function ensureFolder(root: string, key: string) {
  let directory = root;
  for (const part of key ? key.split('/') : []) {
    directory = path.join(directory, part);
    try {
      await mkdir(directory, { mode: 0o700 });
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST')) throw error;
    }
    if ((await realpath(directory)) !== directory) throw new DesignError('设计目录链接不可写。');
  }
}

async function runHistory(lease: Lease, raw: unknown) {
  if (!raw || typeof raw !== 'object' || !('cmd' in raw) || typeof raw.cmd !== 'string')
    throw new DesignError('历史参数错误。');
  const row = Object.fromEntries(Object.entries(raw));
  const cmd = raw.cmd;
  if (!['init', 'commit', 'log', 'restore', 'status', 'checkout', 'show'].includes(cmd))
    throw new DesignError('不支持此历史操作。');
  const request: Record<string, unknown> = { cmd, dir: lease.root };
  if (cmd === 'log') request.limit = 100;
  if (typeof row.title === 'string') request.title = row.title.slice(0, 200);
  if (row.skipManifestOnly === true) request.skipManifestOnly = true;
  if (['restore', 'checkout', 'show'].includes(cmd)) {
    if (typeof row.sha !== 'string' || !/^[a-f0-9]{40}$/.test(row.sha))
      throw new DesignError('版本标识无效。');
    request.sha = row.sha;
  }
  if (cmd === 'show') {
    if (!isVettaEntryKey(row.filepath) || !row.filepath)
      throw new DesignError('历史条目标识无效。');
    request.filepath = row.filepath;
  }
  // The runner receives a validated command and a Main-derived root, never arbitrary argv.
  const runner = path.join(vendorRoot(), 'history-runner', 'dist', 'runner.mjs');
  if (process.platform !== 'darwin') throw new DesignError('此版本的设计历史隔离器需要 macOS。');
  const exec = await realpath(process.execPath);
  const appRoot = `${exec.split('.app/Contents/')[0]}.app`;
  const sandbox =
    '(version 1) (allow default) (deny network*) (deny file-write*) (allow file-write* (subpath (param "DESIGN")))';
  const { stdout } = await promisify(execFile)(
    '/usr/bin/sandbox-exec',
    [
      '-D',
      `DESIGN=${lease.root}`,
      '-p',
      sandbox,
      exec,
      '--permission',
      `--allow-fs-read=${appRoot}`,
      `--allow-fs-read=${runner}`,
      `--allow-fs-read=${lease.root}`,
      `--allow-fs-write=${lease.root}`,
      runner,
      JSON.stringify(request),
    ],
    {
      env: { ELECTRON_RUN_AS_NODE: '1', PATH: '/usr/bin:/bin' },
      cwd: lease.root,
      timeout: 30_000,
      maxBuffer: 4 * 1024 * 1024,
    }
  );
  const result: unknown = JSON.parse(stdout.trim());
  if (!result || typeof result !== 'object' || !('ok' in result) || result.ok !== true)
    throw new DesignError('无法读取或保存设计版本。');
  return result;
}

function dispose(lease: Lease) {
  leases.delete(lease.token);
  previewSites.delete(lease.token);
  if (lease.cacheKey) releaseVettaPreview(lease.cacheKey);
}

export function registerVettaDesignHandlers(): void {
  protocol.handle(VETTA_DESIGN_SCHEME, serveVettaPreview);
  app.on('before-quit', () => {
    for (const lease of leases.values()) dispose(lease);
  });
  ipcMain.handle(VETTA_DESIGN_CHANNEL, async (event, raw: unknown): Promise<VettaDesignResult> => {
    if (
      !event.senderFrame ||
      event.senderFrame !== event.sender.mainFrame ||
      localMainContents()?.id !== event.sender.id ||
      !raw ||
      typeof raw !== 'object' ||
      Array.isArray(raw)
    )
      return fail('画布请求不可用。');
    const row = Object.fromEntries(Object.entries(raw));
    try {
      if (['pick', 'list', 'open', 'forget'].includes(row.action)) {
        const sessionId = row.sessionId;
        const allowed = ['action', 'sessionId'];
        if (row.action === 'open') allowed.push('designId');
        if (row.action === 'forget') allowed.push('sourceId');
        if (!canvasId(sessionId) || Object.keys(row).some((k) => !allowed.includes(k)))
          return fail('无效的画布请求。');
        const sourceRoot = scope(sessionId);
        const projectId = getSourceAuthorityRegistry()?.conversation(sessionId)?.projectId;
        if (!projectId) return fail('项目不可用。');
        const root = await realpath(sourceRoot);
        const store = getExternalSources(projectId, root);
        const active = () =>
          !event.sender.isDestroyed() &&
          event.senderFrame === event.sender.mainFrame &&
          localMainContents()?.id === event.sender.id &&
          getSourceAuthorityRegistry()?.conversation(sessionId)?.projectId === projectId &&
          scope(sessionId) === sourceRoot;
        if (!active()) return fail('项目已切换。');
        if (row.action === 'forget') {
          if (!isVettaDesignId(row.sourceId) || !(await store.forget(row.sourceId, active)))
            return fail('来源不存在或已被移除。');
          for (const lease of leases.values())
            if (lease.external === store && lease.sourceId === row.sourceId) dispose(lease);
          return ok();
        }
        if (row.action === 'pick') {
          const owner = BrowserWindow.fromWebContents(event.sender);
          const options: OpenDialogOptions = {
            title: '选择外部 Vetta 设计目录',
            properties: ['openDirectory'],
          };
          const picked = owner
            ? await dialog.showOpenDialog(owner, options)
            : await dialog.showOpenDialog(options);
          if (picked.canceled || !picked.filePaths[0]) return ok({ cancelled: true });
          if (!active() || (await realpath(sourceRoot)) !== root) return fail('项目已切换。');
          const items = await store.register([picked.filePaths[0]], active);
          return items.length
            ? ok()
            : fail('未发现可新增的外部 .vetd。请检查目录、重复稿件或 64 份上限。');
        }
        if (row.action === 'open' && !isVettaDesignId(row.designId))
          return fail('请从当前项目选择设计稿。');
        const [local, external] = await Promise.all([
          scanVettaDesigns(root),
          store.entries().catch(() => []),
        ]);
        if (!active()) return fail('项目已切换。');
        const catalog = [...local, ...external];
        if (row.action === 'list') return ok(catalog);
        const design = catalog.find((item) => item.id === row.designId);
        if (!design) return fail('这份设计不在当前项目中。');
        const designRoot =
          design.source === 'external'
            ? await store.resolve(design.id)
            : path.join(root, design.relativePath);
        if (!designRoot) return fail('外部设计目录已移动或删除，请重新选择。');
        const { resolved } = await inspect(
          design.source === 'external' ? designRoot : root,
          design.source === 'external' ? '' : design.relativePath
        );
        const owner = event.sender.id;
        if (!active()) return fail('会话已关闭。');
        if ([...leases.values()].filter((lease) => lease.owner === owner).length >= 4)
          return fail('同时打开的设计稿过多。');
        const token = randomBytes(16).toString('hex');
        const lease: Lease = {
          token,
          owner,
          root: resolved,
          sessionId,
          projectId,
          projectRoot: root,
          designId: design.id,
          external: design.source === 'external' ? store : undefined,
          sourceId: design.sourceId,
        };
        leases.set(token, lease);
        if (!watchedOwners.has(owner)) {
          watchedOwners.add(owner);
          event.sender.once('destroyed', () => {
            watchedOwners.delete(owner);
            for (const openLease of leases.values())
              if (openLease.owner === owner) dispose(openLease);
          });
        }
        return ok({ lease: token, design });
      }
      const lease = isVettaLease(row.lease) ? leases.get(row.lease) : undefined;
      if (!lease || lease.owner !== event.sender.id) return fail('设计稿已关闭。');
      if (row.action === 'close') {
        dispose(lease);
        return ok();
      }
      const scoped = await realpath(scope(lease.sessionId));
      const relative = path.relative(scoped, lease.root).split(path.sep).join('/');
      if (
        scoped !== lease.projectRoot ||
        getSourceAuthorityRegistry()?.conversation(lease.sessionId)?.projectId !==
          lease.projectId ||
        (lease.external && (await lease.external.resolve(lease.designId)) !== lease.root) ||
        (!lease.external && (!relative || !isVettaEntryKey(relative))) ||
        (await realpath(lease.root)) !== lease.root ||
        leases.get(lease.token) !== lease
      )
        return fail('设计稿已离开当前项目。');
      if (row.action === 'build') {
        if (lease.building) return fail('画板正在构建。');
        lease.building = true;
        try {
          const built = await buildVettaPreviewCached(lease.root);
          const stillAllowed = await Promise.resolve()
            .then(() => realpath(scope(lease.sessionId)))
            .then(
              (dir) => dir === lease.projectRoot,
              () => false
            );
          if (
            !stillAllowed ||
            getSourceAuthorityRegistry()?.conversation(lease.sessionId)?.projectId !==
              lease.projectId ||
            leases.get(lease.token) !== lease
          ) {
            releaseVettaPreview(built.key);
            return fail('设计稿已关闭。');
          }
          if (lease.cacheKey) releaseVettaPreview(lease.cacheKey);
          lease.work = built.work;
          lease.cacheKey = built.key;
          lease.version = undefined;
          previewSites.set(lease.token, built.site);
          const document = createHash('sha256')
            .update(`${lease.projectId}\0${scoped}\0${lease.designId}`)
            .digest('hex');
          return ok({ cacheHit: built.cacheHit, rasterKey: `dusk:${document}:${built.key}` });
        } catch (error) {
          console.warn('[设计画布] 编译失败', error instanceof Error ? error.message : error);
          return fail('无法编译这份 .vetd，请检查设计源码及随包引擎。');
        } finally {
          lease.building = false;
        }
      }
      if (row.action === 'review') {
        if (lease.external) return fail('外部稿件只在本地画布中使用，不关联项目工单。');
        if (
          !lease.work ||
          lease.building ||
          Object.keys(row).some((k) => !['action', 'lease', 'request'].includes(k))
        )
          return fail('请等待画布载入。');
        const request = parseReview(row.request);
        if (row.request !== undefined && !request) return fail('无效的验收操作。');
        const staging = lease.work;
        const staged = path.join(staging, 'source');
        const version = lease.version ?? (await designRevision(staged));
        lease.version = version;
        let label: string | undefined;
        if (request?.step === 'return') {
          const { resolved, info } = await inspect(lease.root, '.notes.json');
          if (!info.isFile() || info.size > maxBytes) return fail('批注文件不可读。');
          const handle = await open(
            resolved,
            constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
          );
          try {
            const notes: unknown = JSON.parse(await handle.readFile('utf8'));
            if (
              !notes ||
              typeof notes !== 'object' ||
              !('notes' in notes) ||
              !Array.isArray(notes.notes)
            )
              return fail('批注未保存。');
            const frames = (await readdir(path.join(staged, 'frames')))
              .filter((f) => f.endsWith('.tsx'))
              .map((f) => f.slice(0, -4));
            const matches = notes.notes.filter((n) => n?.id === request.note);
            label = matches.length === 1 ? reviewNote(matches[0], frames) : undefined;
            if (!label || label !== request.comment)
              return fail('批注已变化、无法定位或含敏感内容，请核对后重试。');
          } finally {
            await handle.close();
          }
        }
        if (request && (await designRevision(lease.root)) !== version)
          return fail('磁盘稿件已变化，请重新载入后再审阅。');
        const sourceRoot = scope(lease.sessionId);
        if ((await realpath(sourceRoot)) !== scoped) return fail('设计项目已切换。');
        return await handleDesignReview(
          lease.sessionId,
          lease.designId,
          relative,
          version,
          () =>
            leases.get(lease.token) === lease &&
            lease.work === staging &&
            !lease.building &&
            scope(lease.sessionId) === sourceRoot,
          request ?? undefined,
          label
        );
      }
      if (row.action === 'history') return ok(await runHistory(lease, row.request));
      if (row.action === 'save') {
        if (
          typeof row.name !== 'string' ||
          row.name !== path.basename(row.name) ||
          row.name.length > 180 ||
          typeof row.content !== 'string' ||
          row.content.length > maxBytes
        )
          return fail('导出数据无效。');
        const win = BrowserWindow.fromWebContents(event.sender);
        const options = { defaultPath: row.name };
        const result = await (win
          ? dialog.showSaveDialog(win, options)
          : dialog.showSaveDialog(options));
        if (result.canceled || !result.filePath) return ok(null);
        await writeFile(result.filePath, Buffer.from(row.content, 'base64'));
        return ok(result.filePath);
      }
      if (!isVettaEntryKey(row.key)) return fail('设计条目标识无效。');
      const key = row.key;
      if (row.action === 'directory' || row.action === 'scan')
        return ok(await entries(lease.root, key, row.action === 'scan'));
      if (row.action === 'mkdir' || row.action === 'remove' || row.action === 'write') {
        if (!key || !editable(key)) return fail('不允许修改这个设计条目。');
        const folder = path.posix.dirname(key);
        if (row.action === 'mkdir') {
          await ensureFolder(lease.root, key);
          return ok();
        }
        if (row.action === 'remove') {
          const { resolved, info } = await inspect(lease.root, key);
          if (!info.isFile()) return fail('不可删除目录。');
          await rm(resolved);
          return ok();
        }
        if (
          typeof row.content !== 'string' ||
          Buffer.byteLength(row.content) > maxBytes ||
          (row.encoding !== undefined && row.encoding !== 'base64')
        )
          return fail('设计内容无效或过大。');
        await ensureFolder(lease.root, folder === '.' ? '' : folder);
        const dest = path.join(lease.root, key);
        const temp = `${dest}.${randomUUID()}.tmp`;
        try {
          await writeFile(temp, Buffer.from(row.content, row.encoding ?? 'utf8'), {
            flag: 'wx',
            mode: 0o600,
          });
          await rename(temp, dest);
          return ok();
        } finally {
          await rm(temp, { force: true });
        }
      }
      if (!['stat', 'read', 'binary'].includes(row.action)) return fail('不支持此画布请求。');
      try {
        const { resolved, info } = await inspect(lease.root, key);
        if (row.action === 'stat')
          return ok({
            kind: info.isDirectory() ? 'directory' : 'file',
            size: info.size,
            mtimeMs: info.mtimeMs,
          });
        if (!info.isFile() || info.size > maxBytes) return fail('设计文件过大或不可读。');
        const file = await open(
          resolved,
          constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
        );
        try {
          return ok({
            content: (await file.readFile()).toString(row.action === 'binary' ? 'base64' : 'utf8'),
          });
        } finally {
          await file.close();
        }
      } catch (error) {
        if (
          row.action === 'stat' &&
          error instanceof Error &&
          'code' in error &&
          error.code === 'ENOENT'
        )
          return ok(null);
        throw error;
      }
    } catch (error) {
      return fail(error instanceof DesignError ? error.message : '无法访问设计稿或预览。');
    }
  });
}
