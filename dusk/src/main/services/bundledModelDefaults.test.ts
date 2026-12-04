import { describe, expect, it } from 'vitest';
import { applyBundledModelDefaults } from './bundledModelDefaults';

const chat = {
  baseUrl: 'http://127.0.0.1:3425/v1',
  apiKey: 'test-key',
  modelIds: ['astra', 'sol'],
};
const image = { baseUrl: 'http://192.0.2.4:8310/v1', apiKey: 'test-image-key' };
const bundle = { version: 1, chat, image };

function preferences(result: ReturnType<typeof applyBundledModelDefaults>) {
  return result?.['enso-settings'];
}

describe('随包初始化模型', () => {
  it('只在没有配置模型时预填，并保留全部其他设置和会话', () => {
    const existing = {
      'enso-settings': {
        version: 18,
        state: { language: 'zh', providers: [], defaultModel: null },
      },
      'enso-conversations': { state: { activeId: 'existing-conversation' } },
    };
    const next = applyBundledModelDefaults(existing, bundle);
    expect(next?.['enso-conversations']).toBe(existing['enso-conversations']);
    expect(preferences(next)).toMatchObject({
      version: 18,
      state: {
        language: 'zh',
        defaultModel: { providerId: 'dusk-bundled-chat', modelId: 'astra' },
        providers: [
          {
            id: 'dusk-bundled-chat',
            enabled: true,
            autoFetchModels: false,
            models: [{ id: 'astra' }, { id: 'sol' }],
          },
          { id: 'dusk-bundled-image', enabled: false, autoFetchModels: false, models: [] },
        ],
      },
    });
    expect(existing['enso-settings'].state.providers).toEqual([]);
    expect(applyBundledModelDefaults(next, bundle)).toBeUndefined();
  });

  it('已有模型的用户保留原配置，之后清空模型也不重新导入', () => {
    const settings = {
      version: 18,
      state: { providers: [{ id: 'personal' }], defaultModel: null },
    };
    const next = applyBundledModelDefaults({ 'enso-settings': settings }, bundle);
    expect(next).toBeDefined();
    expect(preferences(next)).toBe(settings);
    expect(
      applyBundledModelDefaults({ ...next, 'enso-settings': { state: { providers: [] } } }, bundle)
    ).toBeUndefined();
  });

  it('HTTP 与 HTTPS 的生图预设都必须有明确的模型 ID 才启用', () => {
    const verify = (baseUrl: string, modelId?: string) =>
      preferences(
        applyBundledModelDefaults(
          {},
          {
            ...bundle,
            image: { ...image, baseUrl, modelId },
          }
        )
      );
    expect(verify('http://192.0.2.4:8310/v1', 'image-1')).toMatchObject({
      state: {
        providers: [
          expect.any(Object),
          { enabled: true, baseUrl: image.baseUrl, apiKey: image.apiKey },
        ],
        imageGenerationModel: { providerId: 'dusk-bundled-image', modelId: 'image-1' },
      },
    });
    expect(verify('https://image.example/v1')).toMatchObject({
      state: { providers: [expect.any(Object), { enabled: false }] },
    });
    expect(verify('https://image.example/v1', 'image-1')).toMatchObject({
      state: {
        providers: [
          expect.any(Object),
          { enabled: true, models: [{ id: 'image-1', imageGeneration: true }] },
        ],
        imageGenerationModel: { providerId: 'dusk-bundled-image', modelId: 'image-1' },
      },
    });
  });

  it.each([
    null,
    { ...bundle, version: 2 },
    { ...bundle, chat: { ...chat, baseUrl: 'http://not-local.example/v1' } },
    { ...bundle, chat: { ...chat, baseUrl: 'http://user:pass@127.0.0.1:3425/v1' } },
    { ...bundle, chat: { ...chat, modelIds: ['astra', 'astra'] } },
    { ...bundle, image: { ...image, apiKey: 'bad\nvalue' } },
  ])('坏配置不写入或标记完成', (input) => {
    expect(applyBundledModelDefaults({}, input)).toBeUndefined();
  });
});
