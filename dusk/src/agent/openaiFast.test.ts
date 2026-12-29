import { zstdDecompressSync } from 'node:zlib';
import { type Model, normalizeContext } from '@earendil-works/pi-ai';
import { stream as codexStream } from '@earendil-works/pi-ai/api/openai-codex-responses';
import { expect, it, vi } from 'vitest';
import { fastPayload } from './openaiFast';

const ref = { providerId: 'account-a', modelId: 'gpt-5.4' };
const body = {
  model: ref.modelId,
  reasoning: { effort: 'high' },
  stream: true,
  store: false,
  prompt_cache_key: 'route',
};
it.each(['openai-responses', 'openai-codex-responses', 'openai-completions'])(
  'Fast %s 仅在请求副本上指定优先通道，不污染原始选项或降档',
  (api) => {
    const model = { api, id: ref.modelId };
    const next = fastPayload(body, model, ref, ref);
    expect(next).toEqual({ ...body, service_tier: 'priority' });
    expect(body).not.toHaveProperty('service_tier');
    expect(fastPayload(body, model, ref, undefined)).toBeUndefined();
    expect(fastPayload(body, model, ref, { ...ref, providerId: 'b' })).toBeUndefined();
    expect(fastPayload(body, model, ref, { ...ref, modelId: 'gpt-5' })).toBeUndefined();
    expect(fastPayload(body, { ...model, id: 'gpt-5' }, ref, ref)).toBeUndefined();
    expect(fastPayload({ ...body, service_tier: 'flex' }, model, ref, ref)).toBeUndefined();
  }
);
it('无可核实的当前模型、运行协议或投递目标不注入', () => {
  expect(fastPayload(body, undefined, ref, ref)).toBeUndefined();
  expect(
    fastPayload(body, { api: 'anthropic-messages', id: ref.modelId }, ref, ref)
  ).toBeUndefined();
  expect(fastPayload(null, { api: 'openai-responses', id: ref.modelId }, ref, ref)).toBeUndefined();
});
it('仅允许绑定同一设置项的 ChatGPT 订阅池透传，普通虚拟路由不透传', () => {
  const pool = { id: ref.modelId, api: 'virtual', provider: `enso-codex-pool:${ref.providerId}` };
  expect(fastPayload(body, pool, ref, ref)).toMatchObject({ service_tier: 'priority' });
  expect(
    fastPayload(body, { ...pool, provider: 'enso-codex-pool:other' }, ref, ref)
  ).toBeUndefined();
  expect(fastPayload(body, { ...pool, provider: 'enso-virtual' }, ref, ref)).toBeUndefined();
  expect(fastPayload({ ...body, model: 'gpt-5-mini' }, pool, ref, ref)).toBeUndefined();
});

it('Codex 订阅序列化后发送 priority，关闭时回到原协议，不改变 effort 和缓存键', async () => {
  const model: Model<'openai-codex-responses'> = {
    name: 'test',
    id: ref.modelId,
    provider: 'openai-codex',
    api: 'openai-codex-responses',
    baseUrl: 'https://codex.example.invalid/backend-api',
    reasoning: true,
    input: ['text'],
    contextWindow: 128000,
    maxTokens: 8000,
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  };
  const claims = Buffer.from(
    JSON.stringify({ 'https://api.openai.com/auth': { chatgpt_account_id: 'local-fixture' } })
  ).toString('base64');
  const bodies: Record<string, unknown>[] = [];
  const capture: typeof fetch = async (_input, init) => {
    const raw = init?.body;
    if (typeof raw === 'string') bodies.push(JSON.parse(raw));
    else if (
      raw instanceof Uint8Array &&
      new Headers(init?.headers).get('content-encoding') === 'zstd'
    )
      bodies.push(JSON.parse(zstdDecompressSync(raw).toString()));
    else throw Error('unknown Codex request encoding');
    return new Response('test: no upstream', { status: 400 });
  };
  vi.stubGlobal('fetch', capture);
  try {
    for (const [i, selected] of [ref, undefined].entries()) {
      const result = await codexStream(
        model,
        normalizeContext({ messages: [{ role: 'user', content: 'synthetic', timestamp: 1 }] }),
        {
          apiKey: `test.${claims}.test`,
          sessionId: 'synthetic-session',
          transport: 'sse',
          reasoningEffort: 'high',
          fetch: capture,
          onPayload: (payload) => fastPayload(payload, model, ref, selected),
        }
      ).result();
      expect(bodies, result.errorMessage).toHaveLength(i + 1);
    }
    expect(bodies[0]).toMatchObject({
      service_tier: 'priority',
      reasoning: { effort: 'high' },
      prompt_cache_key: 'synthetic-session',
      store: false,
    });
    expect(bodies[1]).not.toHaveProperty('service_tier');
    expect(bodies[0]).toEqual({ ...bodies[1], service_tier: 'priority' });
  } finally {
    vi.unstubAllGlobals();
  }
});
