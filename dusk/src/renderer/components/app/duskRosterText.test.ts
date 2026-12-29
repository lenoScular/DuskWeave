import { afterEach, expect, it, vi } from 'vitest';
import { requestRoleDraft } from './duskRosterText';

const model = { providerId: 'provider', modelId: 'chat', apiKey: 'private' };
const text = { name: '拾叶', role: '核对资料', note: '核对出处。', instruction: '不要编造。' };
const prompt = vi.fn();
afterEach(() => {
  prompt.mockReset();
  vi.unstubAllGlobals();
});

it('请求按字段投影而不是直接序列化角色，包含密钥、超长或空白的设定不离开本机', async () => {
  vi.stubGlobal('window', { electronAPI: { btw: { prompt } } });
  const card = {
    ...text,
    profile: { hobby: 'private' },
    apiKey: 'private',
    members: [{ name: 'private' }],
  };
  prompt.mockResolvedValue({ ok: true, text: ['```json', JSON.stringify(text), '```'].join('\n') });
  for (const brief of ['   ', 'sk-abcdefghijklmnopqrstuvwxyz', 'a'.repeat(301)]) {
    expect(await requestRoleDraft('id', 'card', model, 'generate', brief, card)).toBeUndefined();
  }
  expect(
    await requestRoleDraft('id', 'card', model, 'polish', '', {
      ...card,
      note: 'token=secret-value',
    })
  ).toBeUndefined();
  expect(prompt).not.toHaveBeenCalled();
  expect(await requestRoleDraft('id', 'card', model, 'polish', '', card)).toEqual(text);
  expect(JSON.stringify(prompt.mock.calls)).not.toContain('private');
});

it('不采用保留名称、空职责、过长字段、脏类型或内嵌图片', async () => {
  vi.stubGlobal('window', { electronAPI: { btw: { prompt } } });
  for (const patch of [
    { name: 'enso' },
    { name: '云，深' },
    { role: '' },
    { note: 'a'.repeat(241) },
    { instruction: {} },
    { instruction: 'data:image/png;base64,QUFB' },
  ]) {
    prompt.mockResolvedValue({ ok: true, text: JSON.stringify({ ...text, ...patch }) });
    expect(await requestRoleDraft('id', 'card', model, 'polish', '', text)).toBeUndefined();
  }
});
