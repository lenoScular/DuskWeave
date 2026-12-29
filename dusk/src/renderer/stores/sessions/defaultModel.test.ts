import type { OauthCredentialAvailability } from '@shared/defaultModel';
import type { ModelProvider } from '@shared/types';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as OauthStoreModule from '@/stores/oauthCredentials';
import { useOauthCredentialStore } from '@/stores/oauthCredentials';
import type * as SettingsModule from '../settings';
import type * as SessionsModule from './index';

const spawn = vi.fn(async () => ({ ok: true }));
let conversationCounter = 0;
let sourceProjection = {
  projects: [
    {
      projectId: 'project',
      canonicalPath: '/workspace',
      state: 'active' as const,
      version: 1,
    },
  ],
  conversations: [] as Array<{
    conversationId: string;
    projectId: string;
    kind: 'root';
    lifecycle: 'draft';
    version: number;
  }>,
};

vi.stubGlobal('navigator', { language: 'en-US' });
vi.stubGlobal('document', {
  documentElement: {
    dataset: {},
    lang: 'en',
    classList: { toggle: vi.fn() },
    style: { setProperty: vi.fn(), removeProperty: vi.fn() },
  },
});
vi.stubGlobal('window', {
  matchMedia: () => ({ matches: false, addEventListener: vi.fn() }),
  electronAPI: {
    settings: {
      read: vi.fn(async () => null),
      readConversations: vi.fn(async () => ({ value: null, seq: 0 })),
      writeKey: vi.fn(async () => undefined),
      onChanged: vi.fn(),
    },
    instructions: { delete: vi.fn(async () => ({ ok: true })) },
    capabilities: {
      onAsk: vi.fn(),
      respond: vi.fn(async () => ({ ok: true, accepted: true })),
    },
    agent: {
      onFocusSession: vi.fn(),
      onEvent: vi.fn(),
      requestSnapshot: vi.fn(async () => ({ ok: true })),
      spawn,
      prompt: vi.fn(async () => ({ ok: true })),
    },
    agentDispatch: { onEvent: vi.fn() },
    sourceAuthority: {
      read: vi.fn(async () => sourceProjection),
      onChanged: vi.fn(() => vi.fn()),
      selectProject: vi.fn(async () => ({
        accepted: true,
        value: sourceProjection.projects[0],
      })),
      selectConversation: vi.fn(async (request: { conversationId: string }) => ({
        accepted: true,
        value: sourceProjection.conversations.find(
          (conversation) => conversation.conversationId === request.conversationId
        ),
      })),
      createConversation: vi.fn(async () => {
        const value = {
          conversationId: `conversation-${++conversationCounter}`,
          projectId: 'project',
          kind: 'root' as const,
          lifecycle: 'draft' as const,
          version: 1,
        };
        sourceProjection.conversations.push(value);
        return { accepted: true, value };
      }),
      updateConversationSelection: vi.fn(async () => ({ accepted: true })),
    },
  },
});

let sessionsModule: typeof SessionsModule;
let settingsModule: typeof SettingsModule;

function provider(id: string, overrides: Partial<ModelProvider> = {}): ModelProvider {
  return {
    id,
    name: id,
    api: 'openai-completions',
    apiKey: `key-${id}`,
    baseUrl: 'https://example.test/v1',
    enabled: true,
    models: [{ id: 'model' }],
    ...overrides,
  };
}

function setSnapshot(revision: number, availability: OauthCredentialAvailability) {
  const snapshot: OauthStoreModule.OauthCredentialSnapshot = { revision, availability };
  useOauthCredentialStore.setState({ snapshot });
}

async function resumableConversation(
  lastProviderId?: string,
  lastModelId?: string
): Promise<string> {
  const id = await sessionsModule.useSessionsStore.getState().newConversation('project');
  if (!id) throw new Error('conversation authority was not created');
  const conversation = sessionsModule.useSessionsStore.getState().conversations[id];
  sessionsModule.useSessionsStore.setState({
    conversations: {
      [id]: {
        ...conversation,
        title: 'resumable',
        sessionFile: '/tmp/session.jsonl',
        ...(lastProviderId ? { lastProviderId } : {}),
        ...(lastModelId ? { lastModelId } : {}),
      },
    },
    order: [id],
    activeId: id,
  });
  return id;
}

describe('resumeConversation model resolution', () => {
  beforeAll(async () => {
    // Both stores bind Electron/browser globals at module load; import after this test installs stubs.
    settingsModule = await import('../settings');
    sessionsModule = await import('./index');
  });

  beforeEach(() => {
    spawn.mockClear();
    conversationCounter = 0;
    sourceProjection = {
      projects: [
        {
          projectId: 'project',
          canonicalPath: '/workspace',
          state: 'active',
          version: 1,
        },
      ],
      conversations: [],
    };
    sessionsModule.useSessionsStore.setState({ conversations: {}, order: [], activeId: null });
    settingsModule.useSettingsStore.setState({
      providers: [],
      defaultModel: null,
      projects: [{ id: 'project', name: 'Project', path: '/workspace' }],
      loadLocalSkills: true,
    });
    setSnapshot(1, { status: 'ready', authenticatedAccountKeys: new Set() });
  });

  it('新暮色会话记住创建时的工作区默认模型，不改早先会话或跟随项目覆盖', async () => {
    const models = settingsModule.useSettingsStore;
    const sessions = sessionsModule.useSessionsStore;
    const team = { leaderId: null, invitedIds: [] };
    const invokeNew = () => sessions.getState().newConversation('project', { duskTeam: team });
    models.setState({
      providers: [provider('global-a'), provider('global-b'), provider('project-model')],
      defaultModel: { providerId: 'global-a', modelId: 'model' },
      projects: [
        {
          id: 'project',
          name: 'Project',
          path: '/workspace',
          defaultModel: { providerId: 'project-model', modelId: 'model' },
        },
      ],
    });
    const first = (await invokeNew())!;
    models.getState().setDefaultModel({ providerId: 'global-b', modelId: 'model' });
    const second = (await invokeNew())!;
    expect(sessions.getState().conversations[first]).toMatchObject({
      lastProviderId: 'global-a',
      lastModelId: 'model',
    });
    expect(sessions.getState().conversations[second]).toMatchObject({
      lastProviderId: 'global-b',
      lastModelId: 'model',
    });
    await sessions.getState().resumeConversation(first, { fresh: true });
    expect(spawn).toHaveBeenCalledWith(
      expect.objectContaining({ providerId: 'global-a', modelId: 'model' })
    );
  });

  it('keeps a still-usable remembered session model ahead of the global default', async () => {
    const remembered = provider('remembered');
    const global = provider('global');
    settingsModule.useSettingsStore.setState({
      providers: [global, remembered],
      defaultModel: { providerId: global.id, modelId: 'model' },
    });
    const id = await resumableConversation(remembered.id, 'model');

    await sessionsModule.useSessionsStore.getState().resumeConversation(id);
    expect(spawn).toHaveBeenCalledWith(
      expect.objectContaining({ providerId: remembered.id, modelId: 'model' })
    );
  });

  it('uses the explicit global default when an imported conversation has no last model', async () => {
    const first = provider('first');
    const global = provider('global');
    settingsModule.useSettingsStore.setState({
      providers: [first, global],
      defaultModel: { providerId: global.id, modelId: 'model' },
    });
    const id = await resumableConversation();

    await sessionsModule.useSessionsStore.getState().resumeConversation(id);
    expect(spawn).toHaveBeenCalledWith(
      expect.objectContaining({ providerId: global.id, modelId: 'model' })
    );
  });

  it('does not silently spawn a global fallback after the remembered OAuth account logs out', async () => {
    const oauth = provider('oauth', { apiKey: '', oauthAccountKey: 'anthropic' });
    const global = provider('global');
    settingsModule.useSettingsStore.setState({
      providers: [oauth, global],
      defaultModel: { providerId: global.id, modelId: 'model' },
    });
    const id = await resumableConversation(oauth.id, 'model');

    await sessionsModule.useSessionsStore.getState().resumeConversation(id);
    expect(spawn).not.toHaveBeenCalled();
    expect(sessionsModule.useSessionsStore.getState().conversations[id].started).toBe(false);
  });

  it('fails closed while remembered OAuth credentials are loading instead of using API fallback', async () => {
    const oauth = provider('oauth', { apiKey: '', oauthAccountKey: 'anthropic' });
    const global = provider('global');
    settingsModule.useSettingsStore.setState({
      providers: [oauth, global],
      defaultModel: { providerId: global.id, modelId: 'model' },
    });
    setSnapshot(2, { status: 'loading' });
    const id = await resumableConversation(oauth.id, 'model');

    await sessionsModule.useSessionsStore.getState().resumeConversation(id);
    expect(spawn).not.toHaveBeenCalled();
  });

  it('starts a never-sent conversation with the default model only when a fresh start is requested', async () => {
    const global = provider('global');
    settingsModule.useSettingsStore.setState({
      providers: [global],
      defaultModel: { providerId: global.id, modelId: 'model' },
    });
    const id = await sessionsModule.useSessionsStore.getState().newConversation('project');
    if (!id) throw new Error('conversation authority was not created');

    await sessionsModule.useSessionsStore.getState().resumeConversation(id);
    expect(spawn).not.toHaveBeenCalled();

    await sessionsModule.useSessionsStore.getState().resumeConversation(id, { fresh: true });
    expect(spawn).toHaveBeenCalledTimes(1);
    expect(spawn).toHaveBeenCalledWith(
      expect.objectContaining({ providerId: global.id, modelId: 'model', resumeFile: undefined })
    );
    expect(sessionsModule.useSessionsStore.getState().conversations[id].started).toBe(true);
  });

  it('keeps lastProviderId and lastModelId in the restart persistence projection', async () => {
    const id = await resumableConversation('remembered', 'model');
    const partialize = sessionsModule.useSessionsStore.persist.getOptions().partialize;
    expect(partialize).toBeTypeOf('function');
    const persisted = partialize?.(sessionsModule.useSessionsStore.getState()) as {
      conversations: Record<string, { lastProviderId?: string; lastModelId?: string }>;
    };
    expect(persisted.conversations[id]).toMatchObject({
      lastProviderId: 'remembered',
      lastModelId: 'model',
    });
  });
});

describe('setModel follow-last default', () => {
  beforeAll(async () => {
    settingsModule = await import('../settings');
    sessionsModule = await import('./index');
  });

  beforeEach(() => {
    conversationCounter = 0;
    sourceProjection = {
      projects: [
        {
          projectId: 'project',
          canonicalPath: '/workspace',
          state: 'active',
          version: 1,
        },
      ],
      conversations: [],
    };
    sessionsModule.useSessionsStore.setState({ conversations: {}, order: [], activeId: null });
    settingsModule.useSettingsStore.setState({
      providers: [],
      defaultModel: null,
      defaultModelFollowLast: false,
      projects: [{ id: 'project', name: 'Project', path: '/workspace' }],
      loadLocalSkills: true,
    });
    setSnapshot(1, { status: 'ready', authenticatedAccountKeys: new Set() });
  });

  it('updates the global default when follow-last is on', async () => {
    const first = provider('first');
    const next = provider('next');
    settingsModule.useSettingsStore.setState({
      providers: [first, next],
      defaultModel: { providerId: first.id, modelId: 'model' },
      defaultModelFollowLast: true,
    });
    const id = await sessionsModule.useSessionsStore.getState().newConversation('project');
    if (!id) throw new Error('conversation authority was not created');

    sessionsModule.useSessionsStore.getState().setModel(id, next.id, 'model');
    expect(settingsModule.useSettingsStore.getState()).toMatchObject({
      defaultModel: { providerId: next.id, modelId: 'model' },
      defaultModelFollowLast: true,
    });
  });

  it('does not change a pinned default when follow-last is off', async () => {
    const first = provider('first');
    const next = provider('next');
    settingsModule.useSettingsStore.setState({
      providers: [first, next],
      defaultModel: { providerId: first.id, modelId: 'model' },
      defaultModelFollowLast: false,
    });
    const id = await sessionsModule.useSessionsStore.getState().newConversation('project');
    if (!id) throw new Error('conversation authority was not created');

    sessionsModule.useSessionsStore.getState().setModel(id, next.id, 'model');
    expect(settingsModule.useSettingsStore.getState().defaultModel).toEqual({
      providerId: first.id,
      modelId: 'model',
    });
  });

  it('Fast 是当前会话的模型绑定，切换账号或模型后清除，不改默认模型、思考或另一会话', async () => {
    const store = sessionsModule.useSessionsStore;
    const ref = { providerId: 'first', modelId: 'gpt-5.4' };
    settingsModule.useSettingsStore.setState({
      providers: [provider('first'), provider('other')],
      defaultModelFollowLast: true,
      defaultModel: ref,
    });
    const a = await resumableConversation('first', ref.modelId);
    const b = await store.getState().newConversation('project');
    if (!a || !b) throw Error('missing conversation');
    expect(a).not.toBe(b);
    const level = store.getState().conversations[a].thinkingLevel;
    store.getState().setFastModel(a, ref);
    expect(store.getState().conversations[a].fastModel).toEqual(ref);
    expect(store.getState().conversations[b].fastModel).toBeUndefined();
    expect(store.getState().conversations[a].thinkingLevel).toBe(level);
    expect(settingsModule.useSettingsStore.getState().defaultModel).toEqual(ref);
    store.getState().setModel(a, 'other', ref.modelId);
    expect(store.getState().conversations[a].fastModel).toBeUndefined();
  });

  it('切换会话开关只改变下一轮 prompt 的优先通道标识，关闭后保持旧接口', async () => {
    const store = sessionsModule.useSessionsStore;
    const model = { providerId: 'first', modelId: 'gpt-5.4' };
    const id = await resumableConversation(model.providerId, model.modelId);
    store.setState((state) => ({
      conversations: {
        ...state.conversations,
        [id]: { ...state.conversations[id], started: true },
      },
    }));
    const prompt = vi.mocked(window.electronAPI.agent.prompt);
    prompt.mockClear();
    store.getState().setFastModel(id, model);
    const persisted = store.persist.getOptions().partialize?.(store.getState());
    expect(persisted).toMatchObject({ conversations: { [id]: { fastModel: model } } });
    await store.getState().send('第一条', { ...model, cwd: '/workspace' }, [], id);
    expect(prompt).toHaveBeenLastCalledWith(id, '第一条', [], expect.any(String), model);
    store.getState().setFastModel(id, undefined);
    await store.getState().send('第二条', { ...model, cwd: '/workspace' }, [], id);
    expect(prompt).toHaveBeenLastCalledWith(id, '第二条', [], expect.any(String));
  });

  it('updates global reasoning defaults when follow-last is on', async () => {
    settingsModule.useSettingsStore.setState({
      providers: [provider('first')],
      defaultModelFollowLast: true,
      defaultReasoningEnabled: true,
      defaultThinkingLevel: 'medium',
    });
    const id = await sessionsModule.useSessionsStore.getState().newConversation('project');
    if (!id) throw new Error('conversation authority was not created');

    sessionsModule.useSessionsStore.getState().setThinking(id, 'high');
    expect(settingsModule.useSettingsStore.getState()).toMatchObject({
      defaultThinkingLevel: 'high',
      defaultModelFollowLast: true,
    });

    sessionsModule.useSessionsStore.getState().setReasoning(id, false);
    expect(settingsModule.useSettingsStore.getState()).toMatchObject({
      defaultReasoningEnabled: false,
      defaultModelFollowLast: true,
    });
  });

  it('does not change pinned reasoning when follow-last is off', async () => {
    settingsModule.useSettingsStore.setState({
      providers: [provider('first')],
      defaultModelFollowLast: false,
      defaultReasoningEnabled: true,
      defaultThinkingLevel: 'medium',
    });
    const id = await sessionsModule.useSessionsStore.getState().newConversation('project');
    if (!id) throw new Error('conversation authority was not created');

    sessionsModule.useSessionsStore.getState().setThinking(id, 'high');
    sessionsModule.useSessionsStore.getState().setReasoning(id, false);
    expect(settingsModule.useSettingsStore.getState()).toMatchObject({
      defaultReasoningEnabled: true,
      defaultThinkingLevel: 'medium',
    });
  });
});
