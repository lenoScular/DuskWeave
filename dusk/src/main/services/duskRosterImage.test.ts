import { existsSync } from 'node:fs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { generateDuskRosterImage } from './duskRosterImage';

const fixtures = vi.hoisted(() => ({ generate: vi.fn(), settings: vi.fn(), providers: vi.fn() }));
vi.mock('./renderers', () => ({ localMainContents: () => ({ id: 7 }) }));
vi.mock('./agentHost', () => ({
  readSettingsState: fixtures.settings,
  providersFromSettings: fixtures.providers,
}));
vi.mock('../../agent/imageGeneration/engine', () => ({ generate: fixtures.generate }));

const model = { providerId: 'images', modelId: 'paint' };
const request = { slot: 'portrait', ...model, description: '整理资料的拾叶', confirmed: true };
const provider = {
  id: 'images',
  enabled: true,
  api: 'openai-completions',
  apiKey: 'fixture-secret',
  baseUrl: 'https://example.invalid/v1',
  models: [{ id: 'paint', imageGeneration: true }],
};
const data =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jhFUAAAAASUVORK5CYII=';
const response = {
  items: [{ status: 'success', index: 1, path: '/private/image.png', mimeType: 'image/png' }],
  diagnostics: ['fixture-secret'],
  images: [{ type: 'image', data, mimeType: 'image/png' }],
};
beforeEach(() => {
  fixtures.settings.mockReturnValue({ imageGenerationModel: model });
  fixtures.providers.mockReturnValue([provider]);
  fixtures.generate.mockResolvedValue(response);
});
afterEach(() => vi.resetAllMocks());

it.each([
  ['avatar', '1:1'],
  ['portrait', '4:5'],
])('%s 只用权威独立模型文生一张，回传图片字节，清理临时目录', async (slot, ratio) => {
  const result = await generateDuskRosterImage(7, { ...request, slot });
  expect(result).toEqual({
    ok: true,
    mimeType: 'image/png',
    bytes: Uint8Array.from(Buffer.from(data, 'base64')),
  });
  const [config, args, deps] = fixtures.generate.mock.calls[0];
  expect(config).toMatchObject({ ...model, apiKey: provider.apiKey });
  expect(args).toEqual({ prompt: expect.stringContaining(ratio), count: 1, referenceImages: [] });
  expect(args.prompt).toContain(request.description);
  await expect(deps.confirmOutside()).rejects.toThrow();
  expect(deps.homeDir).toBeTruthy();
  expect(existsSync(deps.homeDir)).toBe(false);
});

it('拒绝非本地主窗、未确认、密钥、任意文件/端点、越界数量、坏参数与过期模型，不调引擎', async () => {
  expect((await generateDuskRosterImage(8, request)).ok).toBe(false);
  for (const patch of [
    { confirmed: false },
    { confirmed: 'true' },
    { description: ' ' },
    { description: 'a'.repeat(301) },
    { description: 'sk-abcdefghijklmnopqrstuvwxyz' },
    { description: 'test fixture-secret' },
    { slot: 'bad' },
    { providerId: 'bad' },
    { modelId: 'other' },
    { count: 2 },
    { apiKey: 'other' },
    { referenceImages: ['/private'] },
    { path: '/private' },
    { baseUrl: 'https://example.invalid' },
  ])
    expect((await generateDuskRosterImage(7, { ...request, ...patch })).ok).toBe(false);
  for (const raw of [null, [], 'bad', undefined])
    expect((await generateDuskRosterImage(7, raw)).ok).toBe(false);
  expect(fixtures.generate).not.toHaveBeenCalled();
});

it('工具关闭、模型未启用或配置失效、非安全传输不回退到聊天模型', async () => {
  fixtures.settings.mockReturnValueOnce({
    imageGenerationModel: model,
    disabledBuiltinTools: ['image_generation'],
  });
  expect((await generateDuskRosterImage(7, request)).ok).toBe(false);
  for (const patch of [
    { enabled: false },
    { apiKey: '' },
    { models: [{ id: 'paint' }] },
    { baseUrl: 'http://example.invalid' },
  ]) {
    fixtures.providers.mockReturnValue([{ ...provider, ...patch }]);
    expect((await generateDuskRosterImage(7, request)).ok).toBe(false);
  }
  expect(fixtures.generate).not.toHaveBeenCalled();
});

it('拒绝并发计费、取消/无效图片与带密钥异常；不自动重试，显式重试可恢复', async () => {
  const pending = Promise.withResolvers<unknown>();
  fixtures.generate
    .mockReturnValueOnce(pending.promise)
    .mockRejectedValueOnce(new Error(provider.apiKey))
    .mockResolvedValueOnce({ ...response, images: [{ ...response.images[0], data: 'YWJj' }] });
  const first = generateDuskRosterImage(7, request);
  expect(await generateDuskRosterImage(7, request)).toEqual({ ok: false, error: 'busy' });
  pending.resolve({ ...response, items: [{ status: 'cancelled' }] });
  expect(await first).toEqual({ ok: false, error: 'failed' });
  expect(await generateDuskRosterImage(7, request)).toEqual({ ok: false, error: 'failed' });
  expect(await generateDuskRosterImage(7, request)).toEqual({ ok: false, error: 'failed' });
  expect(fixtures.generate).toHaveBeenCalledTimes(3);
  expect((await generateDuskRosterImage(7, request)).ok).toBe(true);
});
