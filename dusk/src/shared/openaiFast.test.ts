import { describe, expect, it } from 'vitest';
import { supportsOpenAiFast } from './openaiFast';
import { parseAgentCommand } from './types/agent';
import { child, parent } from './types/agent.testUtils';

describe('Fast 限定所选 OpenAI 会话模型', () => {
  it('识别 Responses、Chat、带前缀的中转模型以及 Codex 订阅的实际协议', () => {
    expect(supportsOpenAiFast({ api: 'openai-responses' }, 'gpt-5.4')).toBe(true);
    expect(supportsOpenAiFast({ api: 'openai-completions' }, 'gateway/gpt-6.3-astra')).toBe(true);
    expect(
      supportsOpenAiFast(
        { api: 'openai-completions', oauthAccountKey: 'openai-codex#2' },
        'gpt-5.3-codex'
      )
    ).toBe(true);
    expect(supportsOpenAiFast({ api: 'openai-codex-responses' }, 'gpt-6.2-sol')).toBe(true);
  });
  it('协议兼容不等于模型支持，不误开微调、嵌入、图片、代理或非 OpenAI 账号', () => {
    for (const id of [
      'deepseek-v4',
      'claude-sonnet',
      'ft:gpt-4o:org:1',
      'gpt-image-1',
      'text-embedding-3-small',
      'gpt-oss-20b',
      'not-gpt-5.4',
      '',
    ])
      expect(supportsOpenAiFast({ api: 'openai-completions' }, id)).toBe(false);
    expect(supportsOpenAiFast({ api: 'anthropic-messages' }, 'gpt-5.4')).toBe(false);
    expect(
      supportsOpenAiFast({ api: 'openai-completions', oauthAccountKey: 'other#2' }, 'gpt-5.4')
    ).toBe(false);
    expect(supportsOpenAiFast(undefined, 'gpt-5.4')).toBe(false);
    expect(
      supportsOpenAiFast(
        { api: 'openai-completions', oauthAccountKey: 'openai-codex#oops' },
        'gpt-5.4'
      )
    ).toBe(false);
  });
  it('prompt 只接受主会话的服务商与模型标识，不接受自造档位或额外凭证', () => {
    const fastModel = { providerId: 'p', modelId: 'gpt-5.4' };
    const command = { type: 'prompt', identity: parent, text: 'test', deliveryId: 'd', fastModel };
    expect(parseAgentCommand(command)).toEqual(command);
    for (const bad of [
      true,
      'fast',
      null,
      { ...fastModel, modelId: '' },
      { ...fastModel, key: 'not-allowed' },
    ])
      expect(parseAgentCommand({ ...command, fastModel: bad })).toBeNull();
    expect(parseAgentCommand({ ...command, identity: child })).toBeNull();
    expect(parseAgentCommand({ ...command, type: 'steer' })).toBeNull();
  });
});
