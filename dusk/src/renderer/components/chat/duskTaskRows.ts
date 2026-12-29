import { jobLabels, latestFlows, phaseLabels } from '@shared/duskFlow';
import type { AgentSessionCustomEntry, SafeChildRef } from '@shared/types/agent';
export interface TaskRow {
  key: string;
  name: string;
  label: string;
  hint: string;
  child?: string;
  history?: string;
  run?: string;
  member?: string;
  live: boolean;
  closable: boolean;
}
export interface TaskChild {
  id: string;
  parentId?: string;
  generation?: string;
  status?: string;
  coworkerName?: string;
  spawning?: boolean;
  started?: boolean;
  ended?: boolean;
}

/** 中止快照保留最后一刻的分工，不能把其中未收尾的状态继续显示成活跃任务。 */
export function taskJobLabel(status: keyof typeof jobLabels, finished: boolean, spawning = false) {
  if (finished && (status === 'running' || status === 'waiting')) return '已中断';
  return spawning ? '启动中' : jobLabels[status];
}

/** 派单记录给出真实子会话代际，不能按同名角色打开上一次的对话。 */
export function taskRows(
  parent: string,
  entries: readonly AgentSessionCustomEntry[],
  children: TaskChild[],
  hidden: Set<string>
): TaskRow[] {
  const rows: TaskRow[] = [];
  const refs = new Map<string, SafeChildRef>();
  const pending = new Map<string, string>();
  const leadPassed = new Set<string>();
  const childMap = new Map(children.filter((c) => c.parentId === parent).map((c) => [c.id, c]));
  for (const entry of entries) {
    if (entry.kind === 'dusk-cluster-note' && entry.flow) {
      if (entry.proof?.memberId === entry.flow.runId) {
        if (entry.proof.kind === 'lead_pass') leadPassed.add(entry.flow.runId);
        else leadPassed.delete(entry.flow.runId);
      }
      for (const job of entry.flow.jobs) {
        if (job.optional) continue;
        const key = `${entry.flow.runId}/${job.memberId}`;
        if (job.status === 'running' && entry.stage !== 'error' && !refs.has(key))
          pending.set(job.memberId, key);
        else if (pending.get(job.memberId) === key) pending.delete(job.memberId);
      }
    }
    if (entry.kind === 'agent-dispatch' && entry.child.typeKey.startsWith('dusk:')) {
      const member = entry.child.typeKey.slice(5);
      const key = pending.get(member);
      if (key) {
        refs.set(key, entry.child);
        pending.delete(member);
      }
    }
  }
  const latest = new Set<string>();
  for (const entry of latestFlows(entries)) {
    const { runId, phase, jobs } = entry.flow;
    const finished = entry.stage === 'review' || entry.stage === 'error';
    const speaker = entry.speakerId ?? entry.cluster;
    if (latest.has(speaker)) continue;
    latest.add(speaker);
    rows.push({
      key: runId,
      run: runId,
      name: entry.speaker,
      live: !finished,
      closable: finished,
      label:
        phase === 'error' && jobs.length === 0
          ? '分工失败'
          : entry.stage === 'review' && phase === 'accepted' && leadPassed.has(runId)
            ? '主控复核通过'
            : phaseLabels[phase],
      hint: `${entry.cluster} · 查看分工与验收`,
    });
    for (const job of jobs) {
      const key = `${runId}/${job.memberId}`;
      const ref = refs.get(key);
      const assigned = ref && childMap.get(ref.sessionId);
      const child = assigned?.generation === ref?.generation ? assigned : undefined;
      if (child) childMap.delete(child.id);
      const running = job.status === 'running';
      rows.push({
        key,
        run: runId,
        member: job.memberId,
        child: child?.id,
        history: !assigned && (finished || !running) ? ref?.sessionId : undefined,
        name: job.name,
        live: running && !finished && !child?.ended,
        closable: finished && !child?.spawning,
        label: taskJobLabel(job.status, finished, child?.spawning),
        hint: job.task,
      });
    }
  }
  for (const child of childMap.values()) {
    if (!child.coworkerName) continue;
    const live = !child.ended && (child.spawning || child.status === 'running');
    const label =
      child.status === 'failed'
        ? '失败'
        : child.ended
          ? '已结束'
          : child.spawning
            ? '启动中'
            : live
              ? '处理中'
              : '任务记录';
    rows.push({
      key: `${child.id}/${child.generation}`,
      child: child.id,
      name: child.coworkerName.replace(/-[0-9a-f]{8}$/u, ''),
      live,
      closable: !live,
      label,
      hint: child.coworkerName,
    });
  }
  return rows.filter((r) => !r.closable || !hidden.has(r.key));
}
