import {
  DUSK_BUZHI_ID,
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
  it('个人模型和思考分别继承成员档，不继承代表；旧会话仍沿用原共用设置', () => {
    const party = resolveDuskRoster({}).parties.find((p) => p.id === DUSK_DEVELOPMENT_ID)!;
    const [writer, editor, other] = party.members.filter((m) => m.id !== party.representativeId);
    const model = { providerId: 'rep', modelId: 'rep-model' };
    const all = { providerId: 'all', modelId: 'common' };
    const own = { providerId: 'one', modelId: 'writer' };
    data.settings = {};
    data.row = {
      duskTeam: {
        ...team,
        partnerModels: {
          [party.id]: {
            model,
            thinkingLevel: 'low',
            members: { model: all, thinkingLevel: 'high' },
            byMember: { [writer.id]: { model: own }, [editor.id]: { thinkingLevel: 'medium' } },
          },
        },
      },
    };
    const snapshot = duskDispatchTarget({}, data.row, dev)?.partnerModel;
    expect(duskManualDefinition(dev, 'parent')?.definition).toMatchObject({
      ...model,
      thinkingLevel: 'low',
    });
    data.row = {
      duskTeam: { ...team, partnerModels: { [party.id]: { model, thinkingLevel: 'low' } } },
    };
    const config = (id: string) =>
      duskClusterMemberDefinition(party.id, id, 'parent', snapshot)?.definition;
    expect(config(writer.id)).toMatchObject({ ...own, thinkingLevel: 'high' });
    expect(config(editor.id)).toMatchObject({ ...all, thinkingLevel: 'medium' });
    expect(config(other.id)).toMatchObject({ ...all, thinkingLevel: 'high' });
    expect(config(party.representativeId!)).toBeUndefined();
    expect(duskClusterMemberDefinition(party.id, writer.id, 'parent')?.definition).toMatchObject({
      ...model,
      thinkingLevel: 'low',
    });
    data.row = { duskTeam: { invitedIds: [] } };
    expect(config(writer.id)).toBeUndefined();
  });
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
    expect(duskRootPrompt('parent')).toMatchObject({ prompt: expect.stringContaining('一位主笔') });
    data.row = {};
    expect(duskRootPrompt('parent')).toEqual({ ok: true });
    data.row = { duskTeam: { invitedIds: [], leaderId: null } };
    expect(duskRootPrompt('parent')).toEqual({ ok: true, prompt: null });
  });

  it('同一会话的主控、另一位传奇和集群分别使用自己的模型和思考档', () => {
    const party = resolveDuskRoster({}).parties.find(({ id }) => id === DUSK_DEVELOPMENT_ID)!;
    const member = party.members.find(({ id }) => id !== party.representativeId)!;
    const leadModel = { providerId: 'anthropic', modelId: 'claude' };
    const otherModel = { providerId: 'openai', modelId: 'o3' };
    const clusterModel = { providerId: 'google', modelId: 'gemini' };
    data.settings = { duskRoster: { entries: [{ ...party, model: otherModel }] } };
    data.row = {
      duskTeam: {
        ...team,
        invitedIds: [...team.invitedIds, DUSK_BUZHI_ID],
        modelExplicit: true,
        partnerModels: {
          [DUSK_YUNSHEN_ID]: { model: leadModel, thinkingLevel: 'high' },
          [DUSK_BUZHI_ID]: { model: otherModel, thinkingLevel: 'medium' },
          [party.id]: { model: clusterModel, thinkingLevel: 'low' },
        },
      },
    };
    expect(duskRootPrompt('parent')).toMatchObject({
      partnerModel: { model: leadModel, thinkingLevel: 'high' },
    });
    expect(duskManualDefinition(`dusk:${DUSK_BUZHI_ID}`, 'parent')?.definition).toMatchObject({
      ...otherModel,
      modelMode: 'fixed',
      reasoning: 'on',
      thinkingLevel: 'medium',
      tools: 'readonly',
    });
    expect(duskDispatchTarget(data.settings, data.row, dev)?.partnerModel).toEqual({
      model: clusterModel,
      thinkingLevel: 'low',
    });
    expect(duskClusterMemberDefinition(party.id, member.id, 'parent')?.definition).toMatchObject({
      ...clusterModel,
      modelMode: 'fixed',
      reasoning: 'on',
      thinkingLevel: 'low',
      tools: 'all',
    });
  });

  it('只设思考档仍继承原模型；移除邀请后配置不能继续派活', () => {
    data.settings = {};
    const configured = {
      ...team,
      partnerModels: { [DUSK_YUNSHEN_ID]: { thinkingLevel: 'low' } },
    };
    data.row = { duskTeam: configured };
    const key = `dusk:${DUSK_YUNSHEN_ID}` as const;
    expect(duskManualDefinition(key, 'parent')?.definition).toMatchObject({
      modelMode: 'follow',
      reasoning: 'on',
      thinkingLevel: 'low',
    });
    data.row = { duskTeam: { ...configured, invitedIds: [DUSK_DEVELOPMENT_ID] } };
    expect(duskManualDefinition(key, 'parent')).toBeUndefined();
    expect(duskRootPrompt('parent')).toEqual({ ok: true, prompt: null });
  });

  it('代表分工与验收使用代表档，其余成员统一使用另一家模型与思考档', () => {
    const party = resolveDuskRoster({}).parties.find(({ id }) => id === DUSK_DEVELOPMENT_ID)!;
    const members = party.members.filter(({ id }) => id !== party.representativeId);
    const representativeModel = { providerId: 'anthropic', modelId: 'claude' };
    const memberModel = { providerId: 'openai', modelId: 'gpt' };
    data.settings = {};
    const configured = {
      model: representativeModel,
      thinkingLevel: 'high' as const,
      members: { model: memberModel, thinkingLevel: 'low' as const },
    };
    data.row = { duskTeam: { ...team, partnerModels: { [party.id]: configured } } };
    const target = duskDispatchTarget(data.settings, data.row, dev);
    expect(target?.partnerModel).toMatchObject({
      model: representativeModel,
      thinkingLevel: 'high',
    });
    expect(duskManualDefinition(dev, 'parent')?.definition).toMatchObject({
      ...representativeModel,
      thinkingLevel: 'high',
    });
    for (const member of members) {
      expect(
        duskClusterMemberDefinition(party.id, member.id, 'parent', target?.partnerModel)?.definition
      ).toMatchObject({ ...memberModel, modelMode: 'fixed', thinkingLevel: 'low', tools: 'all' });
    }
  });

  it('成员显式沿用默认时，不继承代表模型，也不各自挑不同的角色默认', () => {
    const party = resolveDuskRoster({}).parties.find(({ id }) => id === DUSK_DEVELOPMENT_ID)!;
    const cardModel = { providerId: 'old', modelId: 'per-member' };
    const clusterModel = { providerId: 'google', modelId: 'gemini' };
    data.settings = {
      duskRoster: {
        entries: [
          {
            ...party,
            model: clusterModel,
            members: party.members.map((m) => ({ ...m, model: cardModel })),
          },
        ],
      },
    };
    data.row = {
      duskTeam: {
        ...team,
        partnerModels: {
          [party.id]: {
            model: { providerId: 'anthropic', modelId: 'claude' },
            thinkingLevel: 'high',
            members: {},
          },
        },
      },
    };
    for (const member of party.members.filter(({ id }) => id !== party.representativeId)) {
      const definition = duskClusterMemberDefinition(party.id, member.id, 'parent')?.definition;
      expect(definition).toMatchObject(clusterModel);
      expect(definition?.thinkingLevel).toBeUndefined();
    }
  });
});
