import {
  DUSK_DEVELOPMENT_ID,
  DUSK_DEVELOPMENT_SECOND_ID,
  DUSK_YUNSHEN_ID,
  resolveDuskRoster,
} from '@shared/duskRoster';
import { describe, expect, it, vi } from 'vitest';
import {
  duskClusterMemberDefinition,
  duskDispatchTarget,
  duskManualDefinition,
  duskRootPrompt,
} from './duskRosterRuntime';

const data = vi.hoisted(() => ({
  settings: {} as Record<string, unknown>,
  row: null as Record<string, unknown> | null,
}));
vi.mock('../ipc/settings', () => ({
  readSettingsState: () => data.settings,
  readPersistedConversation: () => data.row,
}));
vi.mock('./systemPromptStore', () => ({
  readStoredSystemPrompt: () => ({ ok: false, content: '' }),
}));
const dev = `dusk:${DUSK_DEVELOPMENT_ID}` as const;
const team = { invitedIds: [DUSK_DEVELOPMENT_ID, DUSK_YUNSHEN_ID], leaderId: DUSK_YUNSHEN_ID };

describe('暮色手工派发 Main 校验', () => {
  it('不能绕过持久化邀请名单或从子会话继续派活', () => {
    expect(duskDispatchTarget({}, { duskTeam: { invitedIds: [] } }, dev)).toBeUndefined();
    expect(duskDispatchTarget({}, { parentId: 'parent', duskTeam: team }, dev)).toBeUndefined();
    expect(duskDispatchTarget({}, { duskTeam: team }, dev)?.actor.name).toBe('衡木');
  });

  it('第二集群独立授权，旧邀请不能派发第二集群的成员', () => {
    const second = resolveDuskRoster({}).parties.find(
      ({ id }) => id === DUSK_DEVELOPMENT_SECOND_ID
    )!;
    const member = second.members[1];
    data.settings = {};
    data.row = { duskTeam: team };
    expect(duskDispatchTarget({}, data.row, `dusk:${second.id}`)).toBeUndefined();
    expect(duskClusterMemberDefinition(DUSK_DEVELOPMENT_ID, member.id, 'parent')).toBeUndefined();
    data.row = { duskTeam: { ...team, invitedIds: [second.id] } };
    expect(duskDispatchTarget({}, data.row, `dusk:${second.id}`)?.actor.name).toBe('尺岚');
    expect(duskClusterMemberDefinition(second.id, member.id, 'parent')?.definition.name).toBe(
      member.name
    );
  });

  it('代表和工具权限由 Main 决定，改代表后只影响新任务', () => {
    const entry = resolveDuskRoster({}).parties.find((party) => party.id === DUSK_DEVELOPMENT_ID)!;
    data.row = { duskTeam: team };
    data.settings = {
      duskRoster: { entries: [{ ...entry, representativeId: entry.members[1].id }] },
    };
    expect(duskManualDefinition(dev, 'parent')).toMatchObject({
      candidate: { displayName: '穗灯（开发第一集群）' },
      definition: { name: '穗灯', tools: 'readonly', modelMode: 'follow' },
    });
  });

  it('仅受邀集群的真实成员获得执行权限并向代表提交验收', () => {
    const party = resolveDuskRoster({}).parties.find((entry) => entry.id === DUSK_DEVELOPMENT_ID)!;
    const member = party.members.find((entry) => entry.id !== party.representativeId)!;
    data.settings = {};
    data.row = { duskTeam: team };
    expect(duskClusterMemberDefinition(party.id, member.id, 'parent')?.definition).toMatchObject({
      tools: 'all',
      systemPrompt: expect.stringContaining('向集群代表'),
    });
    expect(
      duskClusterMemberDefinition(party.id, party.representativeId!, 'parent')
    ).toBeUndefined();
    data.row = { duskTeam: { invitedIds: [] } };
    expect(duskClusterMemberDefinition(party.id, member.id, 'parent')).toBeUndefined();
  });

  it('显式设置主控后读取正式角色，不改写未迁移历史', () => {
    data.settings = {};
    data.row = { duskTeam: team };
    expect(duskRootPrompt('parent')).toMatchObject({
      ok: true,
      prompt: expect.stringContaining('会话主控「云深」'),
    });
    data.row = {};
    expect(duskRootPrompt('parent')).toEqual({ ok: true });
    data.row = { duskTeam: { invitedIds: [], leaderId: null } };
    expect(duskRootPrompt('parent')).toEqual({ ok: true, prompt: null });
  });
});
