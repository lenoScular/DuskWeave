import type { InlineExtension } from '@earendil-works/pi-coding-agent';
import { loadMind } from './mindFiles';
import { applyMind } from './mindProjection';

export function mindExtension(root: string, id: string): InlineExtension {
  return {
    name: 'dusk-session-mind',
    hidden: true,
    factory: (pi) => {
      pi.on('context', (event, ctx) => {
        try {
          const state = loadMind(root, id);
          if (state) return { messages: applyMind(ctx.sessionManager, state, event.messages) };
        } catch {
          // 不允许损坏的旁路文件阻断主对话，更不能回写被裁剪的历史。
          console.warn('[dusk-mind] context unavailable, preserving original messages');
        }
      });
    },
  };
}
