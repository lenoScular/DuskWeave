import { isUuid } from './builtinAgents';
import { DUSK_CLUSTER_MEMBER_LIMIT } from './maxActiveCoworkers';
import type { AgentSessionCustomEntry } from './types/agent';

export const directTag = '【本条：主控直接写，不委托集群】\n';
export const teamTag = '【本条：分工协作】\n';
export function directBody(text: string) {
  return text.startsWith(directTag) && text.length > directTag.length
    ? text.slice(directTag.length)
    : undefined;
}
export function forDuskMode(text: string, mode: 'auto' | 'direct' | 'team') {
  if (!text.trim() || /^\s*[/@＠]/u.test(text) || mode === 'auto') return text;
  return `${mode === 'direct' ? directTag : teamTag}${text}`;
}

type FlowEntry = Extract<AgentSessionCustomEntry, { kind: 'dusk-cluster-note' }> & {
  flow: DuskFlow;
};
export function latestFlows(entries: readonly AgentSessionCustomEntry[]) {
  const seen = new Set<string>();
  const result: FlowEntry[] = [];
  for (let i = entries.length - 1; i >= 0; i--) {
    const e = entries[i];
    if (e.kind !== 'dusk-cluster-note' || !e.flow || seen.has(e.flow.runId)) continue;
    seen.add(e.flow.runId);
    result.push({ ...e, flow: e.flow });
  }
  return result;
}

export const jobLabels = {
  waiting: '等待前置',
  running: '处理中',
  ready_for_review: '已提交',
  needs_clarification: '待澄清',
  unverified: '待核实',
  blocked: '受阻',
  failed: '失败',
  omitted: '未纳入',
};
export const phaseLabels = {
  planning: '代表分工中',
  working: '分工执行中',
  checking: '代表验收中',
  accepted: '代表已验收',
  needs_clarification: '待澄清',
  needs_revision: '待修订',
  direct: '代表自答',
  error: '未完成',
};
export interface DuskJob {
  memberId: string;
  name: string;
  task: string;
  status: keyof typeof jobLabels;
  optional: boolean;
  after: string[];
}
export interface DuskFlow {
  runId: string;
  phase: keyof typeof phaseLabels;
  jobs: DuskJob[];
}

/** 来自实时事件或旧会话日志；不包含模型正文、命令或磁盘路径。 */
export function isDuskFlow(input: unknown): input is DuskFlow {
  if (
    !input ||
    typeof input !== 'object' ||
    Object.keys(input).length !== 3 ||
    !('runId' in input) ||
    !isUuid(input.runId) ||
    !('phase' in input) ||
    typeof input.phase !== 'string' ||
    !Object.hasOwn(phaseLabels, input.phase) ||
    !('jobs' in input) ||
    !Array.isArray(input.jobs) ||
    input.jobs.length > DUSK_CLUSTER_MEMBER_LIMIT
  )
    return false;
  const seen = new Set<string>();
  const required = new Set<string>();
  for (const job of input.jobs as unknown[]) {
    if (
      !job ||
      typeof job !== 'object' ||
      Object.keys(job).length !== 6 ||
      !('memberId' in job) ||
      !isUuid(job.memberId) ||
      seen.has(job.memberId) ||
      !('name' in job) ||
      typeof job.name !== 'string' ||
      !job.name.trim() ||
      job.name.length > 120 ||
      !('task' in job) ||
      typeof job.task !== 'string' ||
      !job.task.trim() ||
      job.task.length > 3000 ||
      !('status' in job) ||
      typeof job.status !== 'string' ||
      !Object.hasOwn(jobLabels, job.status) ||
      !('optional' in job) ||
      typeof job.optional !== 'boolean' ||
      !('after' in job) ||
      !Array.isArray(job.after) ||
      job.after.length > required.size ||
      new Set(job.after).size !== job.after.length ||
      !job.after.every((id) => required.has(id))
    )
      return false;
    seen.add(job.memberId);
    if (!job.optional) required.add(job.memberId);
  }
  return !seen.size || required.size > 0;
}
