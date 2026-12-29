import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { getModel } from '@earendil-works/pi-ai/compat';
import { createAssistantMessageEventStream } from '@earendil-works/pi-ai/utils/event-stream';
import {
  createAgentSession,
  DefaultResourceLoader,
  ModelRuntime,
  SessionManager,
  SettingsManager,
} from '@earendil-works/pi-coding-agent';
import { emptyMind } from '@shared/mind';
import { expect, it, vi } from 'vitest';
import { writeJsonAtomic } from '../main/services/bots/files';
import { mindExtension } from './mindExtension';
import { mindFile } from './mindFiles';
import { planMind } from './mindProjection';
import { createTurnDiscardState, createTurnDiscardTools } from './turnDiscard';

it.each(['openai', 'anthropic'] as const)(
  '真实 Pi 会话 + %s 模型描述：只注入已确认摘要，模拟按编号调用才回查原文',
  async (provider) => {
    const root = mkdtempSync(path.join(tmpdir(), 'dusk-mind-'));
    const model =
      provider === 'openai'
        ? getModel('openai', 'gpt-4o-mini')!
        : getModel('anthropic', 'claude-haiku-4-5')!;
    const runtime = await ModelRuntime.create({
      authPath: path.join(root, 'auth.json'),
      modelsPath: path.join(root, 'models.json'),
      refreshOnCreate: false,
    });
    vi.spyOn(runtime, 'hasConfiguredAuth').mockReturnValue(true);
    const requests: string[] = [];
    vi.spyOn(runtime, 'streamSimple').mockImplementation((_m, ctx) => {
      requests.push(JSON.stringify(ctx.messages));
      const stream = createAssistantMessageEventStream();
      const recall = requests.length === 3;
      stream.push({
        type: 'done',
        reason: 'stop',
        message: {
          role: 'assistant',
          api: model.api,
          model: model.id,
          provider: model.provider,
          content: [
            recall
              ? {
                  type: 'toolCall',
                  id: 'recall_1',
                  name: 'turn_recall',
                  arguments: { id: '#0001', purpose: '核对原文中确定的时间' },
                }
              : { type: 'text', text: `reply-${requests.length}` },
          ],
          stopReason: recall ? 'toolUse' : 'stop',
          timestamp: Date.now(),
          usage: {
            input: 0,
            output: 0,
            totalTokens: 0,
            cacheRead: 0,
            cacheWrite: 0,
            cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
          },
        },
      });
      return stream;
    });
    const loader = new DefaultResourceLoader({
      cwd: root,
      agentDir: root,
      noSkills: true,
      noExtensions: true,
      noPromptTemplates: true,
      noContextFiles: true,
      noThemes: true,
      extensionFactories: [mindExtension(root, 'a')],
    });
    await loader.reload();
    const manager = SessionManager.create(root, path.join(root, 'sessions'));
    const { session } = await createAgentSession({
      cwd: root,
      agentDir: root,
      modelRuntime: runtime,
      model,
      resourceLoader: loader,
      sessionManager: manager,
      noTools: 'builtin',
      customTools: createTurnDiscardTools(createTurnDiscardState(), { root, id: 'a' }),
      settingsManager: SettingsManager.inMemory({
        compaction: { enabled: false },
        retry: { enabled: false },
      }),
    });
    try {
      await session.prompt('原文甲');
      await session.prompt('原文乙');
      const state = emptyMind('project');
      state.work.goal = '我的目标';
      state.folds.push({
        key: planMind(manager, state).groups[0].key,
        summary: '压缩后的决定',
        refs: [1],
        state: 'applied',
      });
      writeJsonAtomic(mindFile(root, 'session', 'a'), state);
      await session.prompt('新请求');
      expect(requests[2]).toContain('我的目标');
      expect(requests[2]).toContain('压缩后的决定');
      expect(requests[2]).not.toContain('原文甲');
      expect(requests[2]).toContain('原文乙');
      expect(requests[3]).toContain('原文甲');
      expect(requests[3]).toContain('仅供核对的历史原文');
      expect(requests[3].match(/原文甲/g)).toHaveLength(1);
      const original = planMind(manager, state).rows.find((row) => row.no === 1);
      expect(original?.recalledAt).toEqual([5]);
      expect(original?.recalls).toEqual([
        {
          id: expect.any(String),
          request: 5,
          range: '#0001',
          purpose: '核对原文中确定的时间',
          tokens: expect.any(Number),
        },
      ]);
      expect(planMind(manager, state).rows.find((row) => row.no === 2)?.recalledAt).toBeUndefined();
      expect(JSON.stringify(manager.getBranch())).not.toContain('我的目标');
      expect(JSON.stringify(manager.getBranch())).toContain('原文甲');
    } finally {
      session.dispose();
      rmSync(root, { recursive: true, force: true });
    }
  }
);
