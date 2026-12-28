import { isReservedAgentTypeName, isUuid, normalizeAgentTypeName } from './builtinAgents';
import { type DefaultModelRef, resolveChatModel } from './defaultModel';
import {
  DUSK_BUZHI_ID,
  DUSK_DEVELOPMENT_ID,
  DUSK_DEVELOPMENT_SECOND_ID,
  DUSK_PARTIES,
  DUSK_YUNSHEN_ID,
  hasRenewedDuskPortrait,
  LEGACY_DEVELOPMENT_NAME,
} from './duskRosterCatalog';
import { isModelThinkingLevelOverride } from './modelCatalog';
import type { ThinkingLevel } from './types/agent';

export {
  DUSK_BUZHI_ID,
  DUSK_DESIGN_ID,
  DUSK_DEVELOPMENT_ID,
  DUSK_DEVELOPMENT_SECOND_ID,
  DUSK_YUNSHEN_ID,
} from './duskRosterCatalog';

export const DUSK_PROFILE_FIELDS = {
  track: '分组',
  gender: '性别',
  specialty: '擅长',
  description: '角色简介',
  personality: '性格',
  hobby: '爱好',
  collaboration: '协作偏好',
  pressure: '压力下的习惯',
  voice: '说话示例',
  deliverable: '交付',
  acceptance: '验收',
  handoff: '交接',
} as const;
export type DuskProfileFields = Partial<Record<keyof typeof DUSK_PROFILE_FIELDS, string>>;

export interface DuskCard {
  id: string;
  name: string;
  role: string;
  note: string;
  promptId?: string;
  model?: DefaultModelRef;
  profile?: DuskProfileFields;
}
export interface DuskParty extends DuskCard {
  kind: 'legend' | 'cluster';
  members: DuskCard[];
  representativeId?: string;
}
export interface DuskRosterConfig {
  entries: DuskParty[];
  defaultLegendId: string | null;
  /** 原男性肖像换代；迁移一次后允许继续编辑角色性别。 */
  portraitRevision?: 1;
}
export interface DuskRoster {
  parties: DuskParty[];
  config: DuskRosterConfig;
}
export interface DuskTeam {
  invitedIds: string[];
  leaderId: string | null;
  partnerModels?: Record<string, DuskPartnerModel>;
  modelExplicit?: boolean;
}

export interface DuskModelPreference {
  model?: DefaultModelRef;
  thinkingLevel?: ThinkingLevel;
}

export interface DuskPartnerModel extends DuskModelPreference {
  /** 仅集群可用。缺省保留旧版共用档；空对象表示成员独立沿用默认值。 */
  members?: DuskModelPreference;
  /** 仅限当前集群非代表成员。每一项按字段覆盖 members；不能借此指定权限或凭据。 */
  byMember?: Record<string, DuskModelPreference>;
}

export const DEFAULT_DUSK_ROSTER: DuskRosterConfig = {
  entries: [],
  defaultLegendId: DUSK_YUNSHEN_ID,
  portraitRevision: 1,
};

const fields = Object.keys(DUSK_PROFILE_FIELDS) as (keyof DuskProfileFields)[];
const boundary = /^[\s，：:,]|^$/u;

function asObject(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function text(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function readModel(input: unknown): DefaultModelRef | undefined {
  const row = asObject(input);
  const providerId = text(row?.providerId, 160);
  const modelId = text(row?.modelId, 200);
  return providerId && modelId ? { providerId, modelId } : undefined;
}

function readModelPreference(row: Record<string, unknown> | undefined): DuskModelPreference {
  const model = readModel(row?.model);
  const level = row?.thinkingLevel;
  return {
    ...(model ? { model } : {}),
    ...(isModelThinkingLevelOverride(level) ? { thinkingLevel: level } : {}),
  };
}

export function validDuskName(name: string): boolean {
  return (
    name === name.trim() &&
    name.length <= 36 &&
    !/[@＠,，:：\r\n\t]/u.test(name) &&
    !isReservedAgentTypeName(name)
  );
}

function readCard(input: unknown): DuskCard | undefined {
  const card = asObject(input);
  if (!card || !isUuid(card.id) || typeof card.name !== 'string' || !validDuskName(card.name))
    return;
  const role = text(card.role, 80);
  if (!role) return;
  const details = asObject(card.profile);
  const profile: DuskProfileFields = {};
  for (const key of fields) {
    const value = text(details?.[key], 240);
    if (value) profile[key] = value;
  }
  const model = readModel(card.model);
  return {
    id: card.id,
    name: card.name,
    role,
    note: text(card.note, 240),
    ...(isUuid(card.promptId) ? { promptId: card.promptId } : {}),
    ...(model ? { model } : {}),
    ...(Object.keys(profile).length ? { profile } : {}),
  };
}

export function builtinDuskParty(id: string): boolean {
  return DUSK_PARTIES.some((party) => party.id === id);
}

const developmentFirst = DUSK_PARTIES.find(({ id }) => id === DUSK_DEVELOPMENT_ID)!;
const developmentSecond = DUSK_PARTIES.find(({ id }) => id === DUSK_DEVELOPMENT_SECOND_ID)!;
const secondMembers = new Set(developmentSecond.members.map(({ id }) => id));
const legacyDevelopmentNote =
  '同岗多人并行，把难题拆成可独立交付的界面或服务工单。架构先约定共享接口，独立分支同时开工，合并后由质量成员独立验收。';

/** 在校验成员归属前分流旧快照；不改角色 ID，也不扩展任何旧会话的邀请。 */
function splitLegacyDevelopment(source: unknown[]): unknown[] {
  const firstIndex = source.findIndex((value) => {
    const row = asObject(value);
    return row?.id === DUSK_DEVELOPMENT_ID && row.kind === 'cluster' && readCard(row);
  });
  const first = asObject(source[firstIndex]);
  if (!first) return source;
  const members: unknown[] = Array.isArray(first.members) ? first.members.slice(0, 64) : [];
  const moved = new Map<string, DuskCard>();
  for (const value of members) {
    const card = readCard(value);
    if (card && secondMembers.has(card.id) && !moved.has(card.id)) moved.set(card.id, card);
  }
  if (!moved.size && first.name !== LEGACY_DEVELOPMENT_NAME) return source;
  const next = [...source];
  const oldLead = typeof first.representativeId === 'string' ? first.representativeId : '';
  next[firstIndex] = {
    ...first,
    name: first.name === LEGACY_DEVELOPMENT_NAME ? developmentFirst.name : first.name,
    note: first.note === legacyDevelopmentNote ? developmentFirst.note : first.note,
    members: members.filter((member) => {
      const id = asObject(member)?.id;
      return typeof id !== 'string' || !moved.has(id);
    }),
    representativeId: moved.has(oldLead)
      ? developmentFirst.representativeId
      : first.representativeId,
  };
  if (!moved.size) return next;
  const secondIndex = next.findIndex((value) => {
    const row = asObject(value);
    return row?.id === DUSK_DEVELOPMENT_SECOND_ID && row.kind === 'cluster' && readCard(row);
  });
  const second = asObject(next[secondIndex]);
  const saved = Array.isArray(second?.members) ? second.members.slice(0, 64) : [];
  const savedIds = new Set(saved.map((member) => readCard(member)?.id));
  const additions = developmentSecond.members
    .filter(({ id }) => !savedIds.has(id))
    .map((member) => moved.get(member.id) ?? member);
  const migrated = {
    ...developmentSecond,
    ...second,
    members: [...saved, ...additions],
    representativeId:
      second?.representativeId ??
      (moved.has(oldLead) ? oldLead : developmentSecond.representativeId),
  };
  if (secondIndex === -1) next.push(migrated);
  else next[secondIndex] = migrated;
  return next;
}

/** 配置只持久化编辑项与自建档案；内置档案原样来自产品名册，不依赖演示页面。 */
export function resolveDuskRoster(value: unknown): DuskRoster {
  const raw = asObject(value);
  const entries: DuskParty[] = [];
  const ids = new Set<string>();
  const builtinOwners = new Map(
    DUSK_PARTIES.flatMap((party) => party.members.map((member) => [member.id, party.id] as const))
  );
  const memberIds = new Set<string>();
  const migrateGender = raw?.portraitRevision !== 1;
  const source: unknown[] = Array.isArray(raw?.entries) ? raw.entries : [];
  // 旧版最多保存 96 个档案，迁移可能多产生一条内置集群的编辑记录。
  const inputs = splitLegacyDevelopment(source.slice(0, migrateGender ? 96 : 97));
  let reservedNames: Set<string> | undefined;
  for (const input of inputs) {
    const card = readCard(input);
    const row = asObject(input);
    if (
      !card ||
      ids.has(card.id) ||
      builtinOwners.has(card.id) ||
      memberIds.has(card.id) ||
      !row ||
      (row.kind !== 'legend' && row.kind !== 'cluster')
    )
      continue;
    const original = DUSK_PARTIES.find((party) => party.id === card.id);
    if (original && original.kind !== row.kind) continue;
    // 新增的内置名称在旧版可用于自建档案；只改显示名，不丢原档案和邀请 ID。
    let displayName = card.name;
    const name = normalizeAgentTypeName(card.name);
    if (
      migrateGender &&
      [developmentFirst, developmentSecond].some(
        (party) => party.id !== card.id && normalizeAgentTypeName(party.name) === name
      )
    ) {
      reservedNames ??= new Set(
        [...DUSK_PARTIES, ...inputs].map((entry) =>
          normalizeAgentTypeName(text(asObject(entry)?.name, 80))
        )
      );
      let candidate = `${card.name}（原档案）`;
      for (let n = 2; reservedNames.has(normalizeAgentTypeName(candidate)); n++) {
        candidate = `${card.name}（原档案 ${n}）`;
      }
      reservedNames.add(normalizeAgentTypeName(candidate));
      displayName = candidate;
    }
    const resolvedName = normalizeAgentTypeName(displayName);
    if (
      entries.some((entry) => normalizeAgentTypeName(entry.name) === resolvedName) ||
      DUSK_PARTIES.some(
        (entry) => entry.id !== card.id && normalizeAgentTypeName(entry.name) === resolvedName
      )
    )
      continue;
    ids.add(card.id);
    const members: DuskCard[] = [];
    if (row.kind === 'cluster' && Array.isArray(row.members)) {
      for (const entry of (row.members as unknown[]).slice(0, 64)) {
        const member = readCard(entry);
        if (
          !member ||
          ids.has(member.id) ||
          memberIds.has(member.id) ||
          builtinDuskParty(member.id)
        )
          continue;
        const owner = builtinOwners.get(member.id);
        if (owner && owner !== card.id) continue;
        if (
          members.some(
            (item) => normalizeAgentTypeName(item.name) === normalizeAgentTypeName(member.name)
          )
        )
          continue;
        memberIds.add(member.id);
        members.push(
          migrateGender &&
            hasRenewedDuskPortrait(member.id) &&
            (!member.profile?.gender || member.profile.gender === '男性')
            ? { ...member, profile: { ...member.profile, gender: '女性' } }
            : member
        );
      }
    }
    const lead = members.find((member) => member.id === row.representativeId) ?? members[0];
    entries.push({
      ...card,
      name: displayName,
      kind: row.kind,
      members,
      ...(lead ? { representativeId: lead.id } : {}),
    });
  }
  const parties: DuskParty[] = [
    ...DUSK_PARTIES.map((party) => entries.find((entry) => entry.id === party.id) ?? party),
    ...entries.filter((party) => !builtinDuskParty(party.id)),
  ];
  const desired =
    raw?.defaultLegendId === undefined ? DEFAULT_DUSK_ROSTER.defaultLegendId : raw.defaultLegendId;
  const defaultLegendId =
    parties.find((party) => party.kind === 'legend' && party.id === desired)?.id ?? null;
  return { parties, config: { entries, defaultLegendId, portraitRevision: 1 } };
}

export function duskActor(party: DuskParty): DuskCard | undefined {
  return party.kind === 'legend'
    ? party
    : party.members.find((member) => member.id === party.representativeId);
}

/** 显式会话伙伴用模不能静默退回另一家供应商（含凭据失效的情况）。 */
export function resolveDuskChatModel(
  input: Parameters<typeof resolveChatModel>[0],
  model?: DefaultModelRef
) {
  return resolveChatModel(
    model
      ? {
          ...input,
          defaultModel: null,
          projectDefaultModel: null,
          groupDefaultModel: null,
          lastProviderId: model.providerId,
          lastModelId: model.modelId,
        }
      : input
  );
}

export function resolveDuskTeam(
  input: unknown,
  parties: readonly DuskParty[],
  legacyLeader?: string
): DuskTeam {
  const row = asObject(input);
  const ids: unknown[] = Array.isArray(row?.invitedIds)
    ? row.invitedIds
    : input === undefined && legacyLeader
      ? [legacyLeader]
      : [];
  const allowed = new Map(parties.filter(duskActor).map((party) => [party.id, party]));
  const invitedIds = [
    ...new Set(
      ids.slice(0, 100).filter((id): id is string => typeof id === 'string' && allowed.has(id))
    ),
  ];
  const wanted = row ? row.leaderId : legacyLeader;
  const leaderId =
    parties.find(
      (party) => party.kind === 'legend' && party.id === wanted && invitedIds.includes(party.id)
    )?.id ?? null;
  const rawModels = asObject(row?.partnerModels);
  const partnerModels: Record<string, DuskPartnerModel> = {};
  for (const id of invitedIds) {
    const value = asObject(rawModels?.[id]);
    const preference = readModelPreference(value);
    const party = allowed.get(id);
    const members = party?.kind === 'cluster' ? asObject(value?.members) : undefined;
    if (!preference.model && !preference.thinkingLevel && !members) continue;
    const overrides = members && asObject(value?.byMember);
    const byMember: Record<string, DuskModelPreference> = {};
    if (party && overrides) {
      for (const member of party.members) {
        if (member.id === party.representativeId) continue;
        const own = readModelPreference(asObject(overrides[member.id]));
        if (own.model || own.thinkingLevel) byMember[member.id] = own;
      }
    }
    partnerModels[id] = {
      ...preference,
      ...(members ? { members: readModelPreference(members) } : {}),
      ...(Object.keys(byMember).length ? { byMember } : {}),
    };
  }
  return {
    invitedIds,
    leaderId,
    ...(row?.modelExplicit === true ? { modelExplicit: true } : {}),
    ...(Object.keys(partnerModels).length ? { partnerModels } : {}),
  };
}

export function defaultDuskTeam(roster: DuskRoster): DuskTeam {
  const id = roster.config.defaultLegendId;
  return { leaderId: id, invitedIds: id ? [id] : [] };
}

export function addDuskInvites(
  team: DuskTeam,
  invites: readonly string[],
  parties: readonly DuskParty[]
): DuskTeam {
  return resolveDuskTeam({ ...team, invitedIds: [...team.invitedIds, ...invites] }, parties);
}

export function legacyDuskLeader(presetId: unknown, presets: unknown): string | undefined {
  if (typeof presetId !== 'string' || !Array.isArray(presets)) return;
  const entry = (presets as unknown[]).map(asObject).find((preset) => preset?.id === presetId);
  if (entry?.systemPromptTailId === '4a997c6c-5c15-4748-93cb-14412634bb47') return DUSK_YUNSHEN_ID;
  if (entry?.systemPromptTailId === '8b7c81ee-4490-4d74-bcb5-8271f1c624c6') return DUSK_BUZHI_ID;
}

export type DuskAddress =
  | { addressed: false; text: string }
  | { addressed: true; id: string | null; text: string };
export function parseDuskAddress(input: string, invited: readonly DuskParty[]): DuskAddress {
  const head = input.trimStart();
  if (!head.startsWith('@') && !head.startsWith('＠')) return { addressed: false, text: input };
  const rest = head.slice(1);
  const addresses = [...invited].sort((a, b) => b.name.length - a.name.length);
  if (invited.some(({ id }) => id === DUSK_DEVELOPMENT_ID))
    addresses.push({ ...developmentFirst, name: LEGACY_DEVELOPMENT_NAME });
  for (const party of addresses) {
    if (
      normalizeAgentTypeName(rest.slice(0, party.name.length)) !==
        normalizeAgentTypeName(party.name) ||
      !boundary.test(rest.slice(party.name.length))
    )
      continue;
    return {
      addressed: true,
      id: party.id,
      text: rest.slice(party.name.length).replace(/^[\s，：:,]+/u, ''),
    };
  }
  return { addressed: true, id: null, text: '' };
}
