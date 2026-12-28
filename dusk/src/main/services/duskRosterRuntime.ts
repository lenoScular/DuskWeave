import type { AgentTypeCandidate, AgentTypeKey } from '@shared/builtinAgents';
import {
  type DuskPartnerModel,
  duskActor,
  legacyDuskLeader,
  resolveDuskRoster,
  resolveDuskTeam,
} from '@shared/duskRoster';
import { duskOriginalInstruction } from '@shared/duskRosterCatalog';
import type { AgentTypeEntry } from '@shared/types';
import type { DuskSpeaker } from '@shared/types/agent';
import { readPersistedConversation, readSettingsState } from '../ipc/settings';
import { readStoredSystemPrompt } from './systemPromptStore';

export function duskDispatchTarget(
  settings: Record<string, unknown>,
  row: Record<string, unknown> | null,
  typeKey: AgentTypeKey
) {
  if (!row || row.parentId || row.btwParentId || row.archived || !typeKey.startsWith('dusk:'))
    return;
  const roster = resolveDuskRoster(settings.duskRoster);
  const team = resolveDuskTeam(
    row.duskTeam,
    roster.parties,
    legacyDuskLeader(row.presetId, settings.presets)
  );
  const id = typeKey.slice('dusk:'.length);
  if (!team.invitedIds.includes(id)) return;
  const party = roster.parties.find((item) => item.id === id);
  if (!party) return;
  const actor = duskActor(party);
  if (actor)
    return {
      party,
      actor,
      modelExplicit: team.modelExplicit === true,
      partnerModel: team.partnerModels?.[id],
    };
}

export function duskRoleNotes(card: { id: string; promptId?: string }): string | undefined {
  if (!card.promptId) return duskOriginalInstruction(card.id);
  const prompt = readStoredSystemPrompt(card.promptId);
  return prompt.ok ? prompt.content : undefined;
}

export function readDuskDispatchTarget(typeKey: AgentTypeKey, parentId: string) {
  return duskDispatchTarget(readSettingsState(), readPersistedConversation(parentId), typeKey);
}

function candidateFor(
  typeKey: AgentTypeKey,
  target: NonNullable<ReturnType<typeof readDuskDispatchTarget>>
): AgentTypeCandidate {
  const { party, actor } = target;
  return {
    typeKey,
    displayName: party.kind === 'cluster' ? `${actor.name}（${party.name}）` : actor.name,
    description: party.kind === 'cluster' ? `${party.name} / ${actor.role}` : actor.role,
    source: 'custom',
    locked: true,
    canDisable: false,
    canEdit: false,
  };
}

export function duskManualCandidate(
  typeKey: AgentTypeKey,
  parentId: string
): AgentTypeCandidate | undefined {
  const target = readDuskDispatchTarget(typeKey, parentId);
  return target?.party.kind === 'legend' ? candidateFor(typeKey, target) : undefined;
}

export function duskManualDefinition(
  typeKey: AgentTypeKey,
  parentId: string
): { candidate: AgentTypeCandidate; definition: Omit<AgentTypeEntry, 'id'> } | undefined {
  const target = readDuskDispatchTarget(typeKey, parentId);
  if (!target) return;
  const { party, actor } = target;
  const partyNotes = duskRoleNotes(party);
  const actorNotes = actor.id === party.id ? '' : duskRoleNotes(actor);
  if (partyNotes === undefined || actorNotes === undefined) return;
  const candidate = candidateFor(typeKey, target);
  const model =
    target.partnerModel?.model ?? (target.modelExplicit ? undefined : (actor.model ?? party.model));
  const thinkingLevel = target.partnerModel?.thinkingLevel;
  return {
    candidate,
    definition: {
      name: actor.name,
      description: candidate.description,
      systemPrompt: [
        `你是暮色工作台的${actor.name}，职责：${actor.role}。${party.kind === 'cluster' ? `你代表「${party.name}」回应。` : '你以传奇身份独立回应。'}`,
        partyNotes,
        actorNotes,
        '这是用户在会话中明确点名的任务。仅可使用分配的只读能力，不得声称执行了写入或调动其他成员。按任务要求答复，注明未经验证的内容。',
      ]
        .filter(Boolean)
        .join('\n\n'),
      tools: 'readonly',
      modelMode: model ? 'fixed' : 'follow',
      ...(model ? { providerId: model.providerId, modelId: model.modelId } : {}),
      ...(thinkingLevel ? { reasoning: 'on', thinkingLevel } : {}),
    },
  };
}

export function isDuskRosterSession(id: string): boolean {
  const row = readPersistedConversation(id);
  return Boolean(
    row &&
      !row.parentId &&
      !row.btwParentId &&
      (row.duskTeam !== undefined || legacyDuskLeader(row.presetId, readSettingsState()?.presets))
  );
}

export function duskInvitedClusters(id: string) {
  const row = readPersistedConversation(id);
  if (!row || row.parentId || row.btwParentId || row.archived) return [];
  const settings = readSettingsState() ?? {};
  const roster = resolveDuskRoster(settings.duskRoster);
  const team = resolveDuskTeam(row.duskTeam, roster.parties);
  return roster.parties.filter(
    (party) => party.kind === 'cluster' && team.invitedIds.includes(party.id) && duskActor(party)
  );
}

export function duskClusterMemberDefinition(
  clusterId: string,
  memberId: string,
  parentId: string,
  configured?: DuskPartnerModel
) {
  const target = readDuskDispatchTarget(`dusk:${clusterId}`, parentId);
  if (target?.party.kind !== 'cluster') return;
  const { party } = target;
  const actor = party.members.find((member) => member.id === memberId);
  if (!actor || actor.id === party.representativeId) return;
  const instruction = duskRoleNotes(actor);
  if (instruction === undefined) return;
  const candidate = candidateFor(`dusk:${actor.id}`, { ...target, actor });
  const clusterConfig = configured ?? target.partnerModel;
  const override = clusterConfig?.members ?? clusterConfig;
  const personal = clusterConfig?.byMember?.[memberId];
  // 两档模式下，成员默认也统一；旧档则照常保留角色单独设置的默认模型。
  const defaultModel = clusterConfig?.members ? party.model : (actor.model ?? party.model);
  const model =
    personal?.model ?? override?.model ?? (target.modelExplicit ? undefined : defaultModel);
  const thinkingLevel = personal?.thinkingLevel ?? override?.thinkingLevel;
  const definition: Omit<AgentTypeEntry, 'id'> = {
    name: actor.name,
    description: candidate.description,
    systemPrompt: `你是暮色工作台「${party.name}」的成员${actor.name}，职责：${actor.role}。\n${instruction}\n这是集群代表交给你的分工。使用已授权工具完成任务，但不要越出分工范围，不覆盖其他成员的改动，不再派发代理。做完连同真实产物与验证结果向集群代表提交验收；不懂就向集群代表提出具体问题，不要猜测或越级联系传奇。最终答复仅输出 JSON：{"status":"ready_for_review|needs_clarification|blocked","text":"交付说明、验证结果、具体问题或阻塞原因"}。你的回执会署名显示，但不等于通过验收。`,
    tools: 'all',
    modelMode: model ? 'fixed' : 'follow',
    ...(model ? { providerId: model.providerId, modelId: model.modelId } : {}),
    ...(thinkingLevel ? { reasoning: 'on', thinkingLevel } : {}),
  };
  return { candidate, definition };
}

/** undefined 表示旧会话沿用现有预设；null 表示新名册会话明确没有主控。 */
export function duskRootPrompt(
  conversationId: string
):
  | { ok: true; prompt?: string | null; speaker?: DuskSpeaker; partnerModel?: DuskPartnerModel }
  | { ok: false } {
  const row = readPersistedConversation(conversationId);
  if (!row) return { ok: true };
  const { duskRoster, presets } = readSettingsState() ?? {};
  const roster = resolveDuskRoster(duskRoster);
  const legacy = legacyDuskLeader(row.presetId, presets);
  if (row.duskTeam === undefined) {
    const legend = roster.parties.find((item) => item.id === legacy);
    return legend ? { ok: true, speaker: { id: legend.id, name: legend.name } } : { ok: true };
  }
  const team = resolveDuskTeam(row.duskTeam, roster.parties);
  const legend = roster.parties.find((item) => item.id === team.leaderId);
  if (!legend) return { ok: true, prompt: null };
  const instruction = duskRoleNotes(legend);
  if (instruction === undefined) return { ok: false };
  const partnerModel = team.partnerModels?.[legend.id];
  return {
    ok: true,
    speaker: { id: legend.id, name: legend.name },
    ...(partnerModel ? { partnerModel } : {}),
    prompt: `你是暮色工作台的会话主控「${legend.name}」。职责：${legend.role}。\n${instruction}\n角色设定不改变已有工具权限和审批规则。未点名时，短文、润色、小改动自己直接做，不要为简单任务查名单或派单。写作有可独立并行的多篇、查证或审校需求时再用 dusk_cluster 查询受邀集群并委托；一篇一位主笔，保持风格一致，明确必需项与用户原话中的可选建议。多章可并行时 task 只放共同设定与验收条件，不重复规划全文；用 writing.chapters 传每章提纲、衔接和交付范围，独立统稿写在 writing.review。不能多人修改同一文件。不得自行把要求降成可选。正文已可用就引用成员交付，不重写一遍；冲突只修涉及的段落，不自动重跑整组。委托失败必须报告阶段和已完成范围，未经用户确认不得代写、代执行或重派。只遵循当前用户轮的协作方式，不沿用历史选择。集群代表向你呈交逐项验收结论；你负责复核并给出最终答复。代表上报不清楚的需求时，先解决或一次性向用户问清，不能把待验收的回执当成已交付成果。`,
  };
}
