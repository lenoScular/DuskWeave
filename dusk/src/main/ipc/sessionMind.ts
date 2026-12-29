import { ipcMain } from '@platform';
import { type MindResult, parseMindRequest } from '@shared/mind';
import type { SourceAuthorityProjection } from '@shared/types/agent';
import { IPC_CHANNELS } from '@shared/types/ipc';
import { MindError, type MindSource, SessionMind } from '../services/sessionMind';

export function registerSessionMind(options: {
  root: string;
  projection: () => SourceAuthorityProjection;
  sender: (id: number) => boolean;
  persisted: (id: string) => Record<string, unknown> | null;
  busy: (id: string) => boolean;
  complete: (id: string, system: string, text: string, signal: AbortSignal) => Promise<string>;
}) {
  function sources(): MindSource[] {
    const { projects, conversations } = options.projection();
    const active = new Map(
      projects
        .filter(
          (p) => p.state === 'active' && (!p.kind || p.kind === 'local' || p.kind === 'scratch')
        )
        .map((p) => [p.projectId, p])
    );
    return conversations.flatMap((c) => {
      const p = active.get(c.projectId);
      if (!p || c.bot || c.lifecycle === 'ended') return [];
      return [
        {
          id: c.conversationId,
          project: c.projectId,
          file: c.sessionFile,
          model: c.selection,
          cwd: p.canonicalPath,
          temporary: p.kind === 'scratch',
          get title() {
            const name = options.persisted(c.conversationId)?.title;
            return typeof name === 'string' && name ? name : `会话 ${c.conversationId.slice(0, 8)}`;
          },
        },
      ];
    });
  }
  const mind = new SessionMind({ ...options, sources });
  const windows = new Map<
    string,
    { generation: string; seq: number; used: number; contextWindow?: number }
  >();
  ipcMain.handle(IPC_CHANNELS.AGENT_MIND, async (event, raw: unknown): Promise<MindResult> => {
    try {
      const request = parseMindRequest(raw);
      if (!request || !options.sender(event.sender.id))
        return { ok: false, error: '无效的记忆请求。' };
      return { ok: true, value: await mind.execute(request) };
    } catch (e) {
      return {
        ok: false,
        error: e instanceof MindError ? e.message : '读取会话记忆失败，请检查历史文件与本地存储。',
      };
    }
  });
  const warn = () => console.warn('[dusk-mind] skipped unavailable session state');
  const reconcile = () => {
    try {
      mind.reconcile();
    } catch {
      warn();
    }
  };
  reconcile();
  const timer = setInterval(() => {
    void mind.tick(new Date()).catch(warn);
  }, 60000);
  timer.unref();
  return {
    clusterBrief: mind.clusterBrief.bind(mind),
    designReviews: mind.designReviews.bind(mind),
    reconcile,
    dispose: () => {
      windows.clear();
      clearInterval(timer);
    },
    window(
      id: string,
      generation: string,
      seq: number,
      value?: { used: number; contextWindow?: number }
    ) {
      const last = windows.get(id);
      if (last?.generation === generation && last.seq >= seq) return;
      if (value)
        windows.set(id, { generation, seq, used: value.used, contextWindow: value.contextWindow });
      else windows.delete(id);
    },
    ready(id: string) {
      try {
        mind.ready(id);
      } catch {
        warn();
      }
    },
    settled(id: string, generation: string, seq: number) {
      const reading = windows.get(id);
      const valid = reading?.generation === generation && reading.seq < seq;
      if (valid) windows.delete(id);
      queueMicrotask(() => {
        void mind.settled(id, valid ? reading : undefined).catch(warn);
      });
    },
  };
}
