import { isCodexAccountKey } from './oauthAccountPool';

/** 这里只判断能否请求 Fast，不代表服务商或订阅一定授予优先档。 */
export function supportsOpenAiFast(
  provider: { api: string; oauthAccountKey?: string | null } | undefined,
  modelId: string
) {
  if (!provider || !modelId || modelId.startsWith('ft:')) return false;
  if (provider.oauthAccountKey) {
    if (!isCodexAccountKey(provider.oauthAccountKey)) return false;
  } else if (
    !['openai-responses', 'openai-completions', 'openai-codex-responses'].includes(provider.api)
  )
    return false;
  // 兼容网关在模型 ID 前添加的分组名，不对所有 OpenAI 兼容模型下发计费参数。
  const id = modelId.slice(modelId.lastIndexOf('/') + 1);
  return (
    /^(?:gpt-(?:4o|4\.1|[5-9]\d*(?:\.\d+)?)|o[34])(?:-|$)/i.test(id) &&
    !/(?:^|-)(?:image|audio|tts|transcribe|realtime|embedding|spark)(?:-|$)/i.test(id)
  );
}
