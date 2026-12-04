import path from 'node:path';
import { app, ipcMain } from '@platform';
import {
  type DuskCanvasResponse,
  parseDuskBoard,
  parseDuskCanvasRequest,
} from '@shared/duskCanvas';
import { IPC_CHANNELS } from '@shared/types';
import { completeText, resolveModelSelection } from '../services/agentHost';
import { DuskCanvasError, DuskCanvasStore } from '../services/duskCanvas';
import { readStoredOauthCredentialKeys } from '../services/oauthProviders';
import { isMainRenderer } from '../services/renderers';
import { getSourceAuthorityRegistry } from './agent';

const generating = new Set<string>();

function activeRoot(id: string): boolean {
  const authority = getSourceAuthorityRegistry();
  const session = authority?.conversation(id);
  const project = session && authority?.project(session.projectId);
  return Boolean(
    session &&
      session.lifecycle !== 'ended' &&
      !session.bot &&
      project?.state === 'active' &&
      project.kind !== 'secretary'
  );
}

const designPrompt = `你负责把暮色会话的设计需求转成可预览的界面画板。只输出 JSON，不要格式说明、代码、HTML、URL 或脚本。
结构：{"title":"页面标题","description":"简短界面说明","layout":"stack 或 split","sections":[{"heading":"区块名称","body":"该区块可见文案","action":{"label":"按钮文字","result":"点击后展示的状态文字"}}]}。
sections 必须有 1 至 6 项；action 可省略，不得增加字段。title 最长 72 字、description 最长 300 字、heading 最长 64 字、body 最长 480 字、label 最长 30 字、result 最长 240 字。以需求为准，不编造真实指标、用户或权限。修订应保留未被要求改动的内容。`;

export function registerDuskCanvasHandlers(): void {
  const store = new DuskCanvasStore(path.join(app.getPath('userData'), 'agent', 'sessions'));
  ipcMain.handle(
    IPC_CHANNELS.DUSK_CANVAS,
    async (event, input: unknown): Promise<DuskCanvasResponse> => {
      const request = parseDuskCanvasRequest(input);
      if (!isMainRenderer(event.sender.id) || !request || !activeRoot(request.sessionId)) {
        return { ok: false, error: '请先开启一个会话，再打开设计画布。' };
      }
      const id = request.sessionId;
      try {
        switch (request.action) {
          case 'read':
            return { ok: true, document: store.read(id) };
          case 'annotate':
            return {
              ok: true,
              document: store.annotate(id, request.version, request.target, request.text),
            };
          case 'restore':
            return { ok: true, document: store.restore(id, request.base, request.version) };
          case 'generate': {
            if (generating.has(id)) throw new DuskCanvasError('当前会话已有一份画板正在生成。');
            generating.add(id);
            try {
              const doc = store.read(id);
              store.assertBase(doc, request.base);
              const keys = await readStoredOauthCredentialKeys();
              const model = resolveModelSelection(
                request.model.providerId,
                request.model.modelId,
                keys
              );
              if (!model.ok) throw new DuskCanvasError('请在会话底部选择可用的对话模型。');
              if (!activeRoot(id) || event.sender.isDestroyed())
                throw new DuskCanvasError('会话已关闭。');
              const raw = await completeText({
                systemPrompt: designPrompt,
                userText: JSON.stringify({
                  brief: request.brief,
                  previous: doc.versions.at(-1)?.board,
                  notes: doc.notes
                    .filter((note) => note.version === request.base)
                    .slice(-12)
                    .map(({ target, text }) => ({ target, text })),
                }),
                candidates: [model.selection.config],
                timeoutMs: 85_000,
                maxTokens: 3800,
              });
              const board = parseDuskBoard(raw);
              if (!board)
                throw new DuskCanvasError('模型没有返回有效画板，可缩短描述或更换模型后重试。');
              if (!activeRoot(id) || event.sender.isDestroyed())
                throw new DuskCanvasError('会话已关闭，未保存画板。');
              return { ok: true, document: store.append(id, request.base, request.brief, board) };
            } finally {
              generating.delete(id);
            }
          }
        }
      } catch (error) {
        return {
          ok: false,
          error:
            error instanceof DuskCanvasError
              ? error.message
              : '画板未能生成或保存，请检查模型与本地存储后重试。',
        };
      }
    }
  );
}
