import type { InlineExtension } from '@earendil-works/pi-coding-agent';
import { CODEX_POOL_PREFIX } from '@shared/oauthAccountPool';
import { supportsOpenAiFast } from '@shared/openaiFast';
import type { ModelRef } from '@shared/types/agent';

/** OpenAI Fast 与 priority 等价；沿用 Codex 和旧版兼容网关识别的 priority。 */
export function fastPayload(
  payload: unknown,
  model: { id: string; api: string; provider?: string } | undefined,
  current: ModelRef,
  selected: ModelRef | undefined
) {
  if (
    !selected ||
    !model ||
    selected.providerId !== current.providerId ||
    selected.modelId !== current.modelId ||
    model.id !== current.modelId ||
    !payload ||
    typeof payload !== 'object' ||
    Array.isArray(payload) ||
    ('service_tier' in payload && payload.service_tier !== undefined) ||
    ('model' in payload && payload.model !== model.id)
  )
    return;
  // Pi 的订阅池在会话层是虚拟模型，只有该设置项的池会路由到同名 Codex 模型。
  const pool = model.provider?.startsWith(CODEX_POOL_PREFIX);
  if (pool && model.provider !== CODEX_POOL_PREFIX + current.providerId) return;
  if (!supportsOpenAiFast(pool ? { api: 'openai-codex-responses' } : model, model.id)) return;
  return { ...payload, service_tier: 'priority' };
}

export interface FastRequestState {
  model: ModelRef;
  requested?: ModelRef;
}

/** 只装在主会话的 Agent 请求钩子，不改共享 provider、压缩模型或独立 complete。 */
export function fastRequestExtension(state: FastRequestState): InlineExtension {
  return {
    name: 'dusk-openai-fast',
    hidden: true,
    factory(pi) {
      pi.on('before_provider_request', (event, ctx) =>
        fastPayload(event.payload, ctx.model, state.model, state.requested)
      );
    },
  };
}
