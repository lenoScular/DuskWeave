import type { SourceAuthorityProjection } from '@shared/types/agent';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  bindSessionProjection,
  installSessionGlobals,
  loadSessionModules,
  removeConversations,
  resetSessionHarness,
  sessionsModule,
} from './index.testUtils';

let sourceProjection: SourceAuthorityProjection = { projects: [], conversations: [] };
let nextConversationId = 'parent';
bindSessionProjection({
  get sourceProjection() {
    return sourceProjection;
  },
  set sourceProjection(value) {
    sourceProjection = value;
  },
  get nextConversationId() {
    return nextConversationId;
  },
  set nextConversationId(value) {
    nextConversationId = value;
  },
});
installSessionGlobals();

const end = window.electronAPI.sourceAuthority.endConversation;
const remove = window.electronAPI.sourceAuthority.removeConversation;
const read = () => sessionsModule.useSessionsStore.getState();
const removeParent = () => read().deleteConversation('parent');

beforeAll(loadSessionModules);
beforeEach(async () => {
  await resetSessionHarness();
  removeConversations.mockClear().mockResolvedValue(true);
  vi.mocked(end)
    .mockReset()
    .mockImplementation(async () => {
      const row = sourceProjection.conversations[0];
      if (!row) return { accepted: false, error: 'missing' };
      const ended = { ...row, lifecycle: 'ended' as const, version: row.version + 1 };
      sourceProjection = { ...sourceProjection, conversations: [ended] };
      return { accepted: true, value: ended };
    });
  vi.mocked(remove)
    .mockReset()
    .mockImplementation(async () => {
      const row = sourceProjection.conversations[0];
      if (!row) return { accepted: false, error: 'missing' };
      sourceProjection = { ...sourceProjection, conversations: [] };
      return { accepted: true, value: row };
    });
});

describe('暮色确认删除会话', () => {
  it('等待权威删除和元数据回执，再移除最后一条会话', async () => {
    let accept!: (value: boolean) => void;
    removeConversations.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          accept = resolve;
        })
    );
    const deleting = removeParent();
    await vi.waitFor(() => expect(removeConversations).toHaveBeenCalledWith(['parent']));
    expect(read().conversations.parent).toBeDefined();
    accept(true);
    await expect(deleting).resolves.toBeNull();
    expect(read().conversations.parent).toBeUndefined();
    expect(read().activeId).toBeNull();
    expect(sourceProjection.conversations).toEqual([]);
  });

  it('权威拒绝时保留会话，并且不删除元数据', async () => {
    vi.mocked(remove).mockResolvedValueOnce({ accepted: false, error: 'stale' });
    expect(await removeParent()).toEqual(expect.any(String));
    expect(read().conversations.parent).toBeDefined();
    expect(read().conversations.parent.workspaceMigrating).toBeFalsy();
    expect(removeConversations).not.toHaveBeenCalled();
  });

  it('元数据删除失败后保留记录，重试可补齐', async () => {
    removeConversations.mockResolvedValueOnce(false);
    expect(await removeParent()).toEqual(expect.any(String));
    expect(read().conversations.parent).toBeDefined();
    await expect(removeParent()).resolves.toBeNull();
    expect(read().conversations.parent).toBeUndefined();
  });

  it.each([true, false])(
    '只在删除当前会话时选择同项目的另一条历史（当前：%s）',
    async (removeActive) => {
      sessionsModule.useSessionsStore.setState((state) => ({
        conversations: {
          ...state.conversations,
          peer: { ...state.conversations.parent, id: 'peer', title: '同项目会话' },
          other: {
            ...state.conversations.parent,
            id: 'other',
            projectId: 'other-project',
            title: '另一个项目',
          },
        },
        order: ['other', 'parent', 'peer'],
        activeId: removeActive ? 'parent' : 'other',
      }));
      await expect(removeParent()).resolves.toBeNull();
      expect(read().activeId).toBe(removeActive ? 'peer' : 'other');
      expect(read().order).toEqual(['other', 'peer']);
    }
  );

  it('不会删除尚在运行的会话', async () => {
    sessionsModule.useSessionsStore.setState((state) => ({
      conversations: {
        ...state.conversations,
        parent: { ...state.conversations.parent, status: 'running' },
      },
    }));
    expect(await removeParent()).toEqual(expect.any(String));
    expect(read().conversations.parent).toBeDefined();
    expect(remove).not.toHaveBeenCalled();
    expect(removeConversations).not.toHaveBeenCalled();
  });
});
