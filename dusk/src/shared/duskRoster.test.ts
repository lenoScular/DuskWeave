import { describe, expect, it } from 'vitest';
import {
  addDuskInvites,
  DUSK_DESIGN_ID,
  DUSK_DEVELOPMENT_ID,
  DUSK_DEVELOPMENT_SECOND_ID,
  DUSK_YUNSHEN_ID,
  defaultDuskTeam,
  duskActor,
  parseDuskAddress,
  resolveDuskRoster,
  resolveDuskTeam,
} from './duskRoster';

const roster = resolveDuskRoster(undefined);

describe('暮色正式名册', () => {
  it('个人覆盖只保留受邀集群的普通成员，剔除代表、跨组角色和凭据；人员变化后再收窄', () => {
    const group = roster.parties.find((p) => p.id === DUSK_DESIGN_ID)!;
    const [a, b, c] = group.members.filter((m) => m.id !== group.representativeId);
    const model = { providerId: 'p', modelId: 'model-A' };
    const byMember = {
      [group.representativeId!]: { model },
      [DUSK_YUNSHEN_ID]: { model },
      [a.id]: { model: { ...model, apiKey: 'drop' }, tools: 'all' },
      [b.id]: { thinkingLevel: 'high' },
      [c.id]: { thinkingLevel: 'bad' },
      unknown: { model },
    };
    const input = {
      invitedIds: [group.id, DUSK_YUNSHEN_ID],
      partnerModels: { [group.id]: { members: {}, byMember }, [DUSK_YUNSHEN_ID]: { byMember } },
    };
    const saved = resolveDuskTeam(input, roster.parties);
    expect(saved.partnerModels).toEqual({
      [group.id]: {
        members: {},
        byMember: { [a.id]: { model }, [b.id]: { thinkingLevel: 'high' } },
      },
    });
    expect(
      resolveDuskTeam(saved, [{ ...group, representativeId: a.id, members: [a] }]).partnerModels
    ).toEqual({ [group.id]: { members: {} } });
    expect(
      resolveDuskTeam({ ...saved, invitedIds: [] }, roster.parties).partnerModels
    ).toBeUndefined();
  });
  it('预置三个集群，成员编制和代表与原型一致', () => {
    expect(roster.parties.map((party) => party.name)).toEqual([
      '云深',
      '不知',
      '开发第一集群',
      '开发第二集群',
      '设计集群',
    ]);
    const dev = roster.parties.find((party) => party.id === DUSK_DEVELOPMENT_ID)!;
    const design = roster.parties.find((party) => party.id === DUSK_DESIGN_ID)!;
    const second = roster.parties.find((party) => party.id === DUSK_DEVELOPMENT_SECOND_ID)!;
    expect(dev.members.map(({ name }) => name)).toEqual([
      '衡木',
      '穗灯',
      '白榆',
      '折羽',
      '石苔',
      '渡岩',
      '松锚',
      '远岫',
      '伏泉',
      '照径',
    ]);
    expect(second.members.map(({ name }) => name)).toEqual([
      '尺岚',
      '织柯',
      '雁翎',
      '杉芽',
      '笺禾',
      '泊舟',
      '山弦',
      '槐序',
      '墨线',
      '铃雀',
    ]);
    expect(duskActor(second)?.name).toBe('尺岚');
    const members = [...dev.members, ...second.members, ...design.members];
    expect(new Set(members.map(({ id }) => id)).size).toBe(29);
    expect(members.every((member) => member.profile?.gender === '女性')).toBe(true);
    expect(design.members).toHaveLength(9);
    expect(duskActor(dev)?.name).toBe('衡木');
    expect(duskActor(design)?.name).toBe('银梢');
  });

  it('迁移旧编制时保留角色编辑和原邀请，不自动邀请第二集群', () => {
    const first = roster.parties.find((party) => party.id === DUSK_DEVELOPMENT_ID)!;
    const second = roster.parties.find((party) => party.id === DUSK_DEVELOPMENT_SECOND_ID);
    const base = second?.members[0] ?? first.members[1];
    const moved = {
      ...base,
      name: '尺岚改名',
      profile: { ...base.profile, gender: '男性', hobby: '自定义爱好' },
      promptId: '57bd18ab-dda3-4ff5-b6b4-8cdba27fdb10',
      model: { providerId: 'p', modelId: 'm' },
    };
    const custom = {
      id: '7d58c216-b32d-4de3-be4b-2218604c434f',
      name: '巡溪',
      role: '自建成员',
      note: '',
      profile: { gender: '男性' },
    };
    const legacy = {
      ...first,
      name: '开发集群',
      members: [
        ...first.members.filter((member) => member.id !== moved.id),
        moved,
        ...(second?.members.slice(1) ?? []),
        custom,
      ],
      representativeId: moved.id,
    };
    const migrated = resolveDuskRoster({ entries: [legacy], defaultLegendId: null });
    const a = migrated.parties.find((party) => party.id === first.id)!;
    const b = migrated.parties.find((party) => party.id === DUSK_DEVELOPMENT_SECOND_ID)!;
    expect(a.name).toBe('开发第一集群');
    expect(a.members).toContainEqual(custom);
    expect(a.members.some((member) => member.id === moved.id)).toBe(false);
    expect(duskActor(a)?.name).toBe('衡木');
    expect(duskActor(b)).toMatchObject({ ...moved, profile: { ...moved.profile, gender: '女性' } });
    expect(migrated.config.defaultLegendId).toBeNull();
    expect(resolveDuskRoster(migrated.config)).toEqual(migrated);
    expect(resolveDuskTeam({ invitedIds: [first.id] }, migrated.parties).invitedIds).toEqual([
      first.id,
    ]);
  });

  it('旧版自建集群与新增内置名称重合时保留其档案和邀请 ID', () => {
    const first = roster.parties.find(({ id }) => id === DUSK_DEVELOPMENT_ID)!;
    const own = {
      ...first,
      id: '7d58c216-b32d-4de3-be4b-2218604c434f',
      name: '开发第二集群',
      members: [
        { id: '57bd18ab-dda3-4ff5-b6b4-8cdba27fdb10', name: '巡溪', role: '自建成员', note: '' },
      ],
      representativeId: '57bd18ab-dda3-4ff5-b6b4-8cdba27fdb10',
    };
    const reservedSuffix = {
      ...own,
      id: '6d58c216-b32d-4de3-be4b-2218604c434f',
      name: '开发第二集群（原档案）',
      members: [],
      representativeId: undefined,
    };
    const migrated = resolveDuskRoster({ entries: [own, reservedSuffix] });
    expect(migrated.parties.find(({ id }) => id === own.id)).toEqual({
      ...own,
      name: '开发第二集群（原档案 2）',
    });
    expect(resolveDuskTeam({ invitedIds: [own.id] }, migrated.parties).invitedIds).toEqual([
      own.id,
    ]);
    expect(resolveDuskRoster(migrated.config)).toEqual(migrated);
  });

  it('新版仍可主动编辑已更新角色的性别', () => {
    const second = roster.parties.find(({ id }) => id === DUSK_DEVELOPMENT_SECOND_ID)!;
    const card = {
      ...second.members[0],
      profile: { ...second.members[0].profile, gender: '男性' },
    };
    const { parties } = resolveDuskRoster({
      ...roster.config,
      entries: [{ ...second, members: [card, ...second.members.slice(1)] }],
    });
    expect(parties.find(({ id }) => id === second.id)?.members[0]).toEqual(card);
  });

  it('默认主控仅用于新会话；取消默认不会自动挑人', () => {
    expect(defaultDuskTeam(roster)).toEqual({
      leaderId: DUSK_YUNSHEN_ID,
      invitedIds: [DUSK_YUNSHEN_ID],
    });
    expect(defaultDuskTeam(resolveDuskRoster({ defaultLegendId: null }))).toEqual({
      leaderId: null,
      invitedIds: [],
    });
    expect(resolveDuskTeam(undefined, roster.parties)).toEqual({ leaderId: null, invitedIds: [] });
  });

  it('混合邀请是去重的会话名单；普通成员、空集群和未知 ID 不可单独受邀', () => {
    const base = defaultDuskTeam(roster);
    const dev = roster.parties.find((party) => party.id === DUSK_DEVELOPMENT_ID)!;
    expect(
      addDuskInvites(
        base,
        [DUSK_DEVELOPMENT_ID, DUSK_DESIGN_ID, DUSK_DEVELOPMENT_ID, dev.members[0].id, 'other'],
        roster.parties
      )
    ).toEqual({
      leaderId: DUSK_YUNSHEN_ID,
      invitedIds: [DUSK_YUNSHEN_ID, DUSK_DEVELOPMENT_ID, DUSK_DESIGN_ID],
    });
    expect(
      resolveDuskTeam(
        { leaderId: DUSK_DEVELOPMENT_ID, invitedIds: [DUSK_DEVELOPMENT_ID] },
        roster.parties
      ).leaderId
    ).toBeNull();
  });

  it('保留每位受邀伙伴的独立用模和档位，不接收未受邀对象、凭据或非法档位', () => {
    const base = {
      leaderId: DUSK_YUNSHEN_ID,
      invitedIds: [DUSK_YUNSHEN_ID, DUSK_DEVELOPMENT_ID, DUSK_DESIGN_ID],
      modelExplicit: true,
    };
    const model = { providerId: 'anthropic', modelId: 'claude' };
    expect(
      resolveDuskTeam(
        {
          ...base,
          partnerModels: {
            [DUSK_YUNSHEN_ID]: { model: { ...model, apiKey: 'never keep' }, thinkingLevel: 'high' },
            [DUSK_DEVELOPMENT_ID]: { thinkingLevel: 'low' },
            [DUSK_DESIGN_ID]: {
              model: { providerId: false, modelId: 'invalid' },
              thinkingLevel: 'ultra',
            },
            unknown: { model, thinkingLevel: 'max' },
          },
        },
        roster.parties
      )
    ).toEqual({
      ...base,
      partnerModels: {
        [DUSK_YUNSHEN_ID]: { model, thinkingLevel: 'high' },
        [DUSK_DEVELOPMENT_ID]: { thinkingLevel: 'low' },
      },
    });
  });

  it('点名只匹配在场的人或集群，不把未知对象交给默认主控', () => {
    const invited = roster.parties.filter((party) =>
      [DUSK_YUNSHEN_ID, DUSK_DEVELOPMENT_ID].includes(party.id)
    );
    expect(parseDuskAddress('＠开发集群：核对目录', invited)).toEqual({
      addressed: true,
      id: DUSK_DEVELOPMENT_ID,
      text: '核对目录',
    });
    expect(parseDuskAddress('@设计集群 核对目录', invited)).toEqual({
      addressed: true,
      id: null,
      text: '',
    });
    expect(parseDuskAddress('@开发集群备用', invited)).toEqual({
      addressed: true,
      id: null,
      text: '',
    });
    expect(parseDuskAddress('请核对目录', invited)).toEqual({
      addressed: false,
      text: '请核对目录',
    });
  });

  it('两个用模档仅属于受邀集群，保存时收窄模型引用和思考档', () => {
    const model = { providerId: 'anthropic', modelId: 'claude' };
    const team = resolveDuskTeam(
      {
        invitedIds: [DUSK_YUNSHEN_ID, DUSK_DEVELOPMENT_ID, DUSK_DESIGN_ID],
        partnerModels: {
          [DUSK_YUNSHEN_ID]: { members: { model } },
          [DUSK_DEVELOPMENT_ID]: {
            members: { model: { ...model, apiKey: 'discard' }, thinkingLevel: 'high' },
          },
          [DUSK_DESIGN_ID]: { model, members: {} },
          unknown: { members: { model } },
        },
      },
      roster.parties
    );
    expect(team.partnerModels).toEqual({
      [DUSK_DEVELOPMENT_ID]: { members: { model, thinkingLevel: 'high' } },
      [DUSK_DESIGN_ID]: { model, members: {} },
    });
    expect(resolveDuskTeam(JSON.parse(JSON.stringify(team)), roster.parties)).toEqual(team);
  });
});
