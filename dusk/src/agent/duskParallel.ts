import type { AgentControlToolResponse, AgentSessionCustomEntry } from '@shared/types/agent';

/** 写作没有互斥文件清单，不能用 []（通用只读工单，允许主控独立写入）代替。 */
export type DuskParallelScope = readonly string[] | 'writing';

interface Pending {
  runId: string;
  origin: string;
  controller: AbortController;
  scope: DuskParallelScope;
  result: Promise<AgentControlToolResponse>;
  ready: boolean;
}

export function accepted(response: AgentControlToolResponse) {
  if (!response.ok) return false;
  const v = response.value;
  return (
    !!v &&
    typeof v === 'object' &&
    'acceptance' in v &&
    !!v.acceptance &&
    typeof v.acceptance === 'object' &&
    'status' in v.acceptance &&
    v.acceptance.status === 'accepted'
  );
}

/** 每个主会话实例一个收件箱。Main 仍然持有真实 runId、子会话与原始验收记录。 */
export class DuskParallel {
  private pending?: Pending;
  failedOrigin?: string;
  get scope() {
    return this.pending?.scope;
  }
  get ready() {
    return !!this.pending?.ready;
  }

  start(
    runId: string,
    origin: string,
    scope: DuskParallelScope,
    invoke: (signal: AbortSignal) => Promise<AgentControlToolResponse>
  ) {
    if (this.pending) throw Error('当前已有协作，先汇合现有结果。');
    const controller = new AbortController();
    const result = invoke(controller.signal).catch(
      (): AgentControlToolResponse => ({
        ok: false,
        code: 'runtime-unavailable',
        error: '协作中断，不能当作已交付。',
      })
    );
    const job: Pending = { runId, origin, scope, controller, result, ready: false };
    this.pending = job;
    void result.then((value) => {
      if (this.pending !== job) return;
      job.ready = true;
      if (!accepted(value)) this.failedOrigin = origin;
    });
  }

  /** 首份必要项被否决时即保护，不等慢单或整批结束。 */
  observe(entry: AgentSessionCustomEntry) {
    const current = this.pending;
    if (!current || entry.kind !== 'dusk-cluster-note' || entry.flow?.runId !== current.runId)
      return;
    if (
      entry.stage === 'error' ||
      entry.proof?.kind === 'needs_revision' ||
      entry.proof?.kind === 'needs_clarification' ||
      entry.proof?.kind === 'lead_hold' ||
      entry.flow.jobs.some(
        (j) =>
          !j.optional &&
          ['blocked', 'failed', 'unverified', 'needs_clarification'].includes(j.status)
      )
    )
      this.failedOrigin = current.origin;
  }

  async take() {
    const job = this.pending;
    if (!job) return;
    const result = await job.result;
    if (this.pending !== job) return;
    this.pending = undefined;
    // 分章的逐项否决可能在同批内经原作者局部返修、统稿复验后转为通过。
    if (job.scope === 'writing' && this.failedOrigin === job.origin && accepted(result))
      this.failedOrigin = undefined;
    return result;
  }

  abort() {
    const job = this.pending;
    this.pending = undefined;
    job?.controller.abort();
  }
}
