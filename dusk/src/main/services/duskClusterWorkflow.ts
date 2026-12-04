import { DUSK_REVIEW_IMAGE_LIMIT } from '@shared/duskReviewImages';
import { type DuskCard, type DuskParty, duskActor } from '@shared/duskRoster';
import { DUSK_CLUSTER_MEMBER_LIMIT } from '@shared/maxActiveCoworkers';
import type { AttachedImage } from '@shared/types/agent';
import { parseDuskClusterPlan } from './duskClusterPlan';
import { type DuskMemberReport, parseDuskClusterReview } from './duskClusterReview';

export class DuskClusterError extends Error {}
export type DuskClusterStage = 'request' | 'plan' | 'review' | 'error';

/** 以实际父会话代际和集群 ID 去重；允许不同集群并行，不与主控轮次争单。 */
export class DuskClusterSlots {
  private readonly active = new Map<
    string,
    { parent: SessionIdentity; controller: AbortController }
  >();

  claim(parent: SessionIdentity, clusterId: string) {
    const key = JSON.stringify([parent.sessionId, parent.generation, clusterId]);
    if (this.active.has(key)) return;
    const slot = { parent, controller: new AbortController() };
    this.active.set(key, slot);
    return {
      signal: slot.controller.signal,
      release: () => {
        if (this.active.get(key) === slot) this.active.delete(key);
      },
    };
  }

  cancel(parent?: SessionIdentity) {
    for (const slot of this.active.values()) {
      if (
        !parent ||
        (slot.parent.sessionId === parent.sessionId && slot.parent.generation === parent.generation)
      )
        slot.controller.abort();
    }
  }
}

export interface DuskClusterPorts {
  complete(
    system: string,
    input: string,
    maxTokens: number,
    signal: AbortSignal,
    reviewImages?: readonly AttachedImage[]
  ): Promise<string>;
  loadReviewImage(path: string): Promise<AttachedImage | null>;
  runMember(member: DuskCard, task: string, signal: AbortSignal): Promise<DuskMemberReport>;
  record(stage: DuskClusterStage, speaker: string, text: string): void;
  current(): boolean;
}

export async function runDuskCluster(
  party: DuskParty,
  task: string,
  persona: string,
  ports: DuskClusterPorts,
  signal: AbortSignal
) {
  const representative = duskActor(party);
  if (!representative || party.kind !== 'cluster')
    throw new DuskClusterError('这个集群没有可用代表。');
  const members = party.members.filter((member) => member.id !== representative.id);
  const roster = members.map(({ id, name, role, profile }) => ({
    id,
    name,
    role,
    specialty: profile?.specialty,
  }));
  const limit = Math.min(DUSK_CLUSTER_MEMBER_LIMIT, members.length);
  function assertCurrent() {
    if (signal.aborted || !ports.current())
      throw new DuskClusterError('协作已停止，或集群邀请发生了变化。');
  }
  assertCurrent();
  ports.record('request', representative.name, task);
  const raw = await ports.complete(
    `你是「${party.name}」的代表${representative.name}，职责：${representative.role}。${persona}\n你负责分工，并验收成员回报后向传奇呈交结果或待澄清事项。纯文字且无需工具的简单任务可以自己完成（0 人）。出图、改文件、运行命令等执行任务必须派给成员。只有互不依赖的工单才并发；不要让多名成员改同一文件，需要协调时交给同一成员。分工须写明目标、可修改范围和验收标准。仅输出 JSON：{"assignments":[{"memberId":"名单中的 id","task":"独立的简短分工"}]}。至多 ${limit} 人，同一人只出现一次。`,
    JSON.stringify({ task, members: roster }),
    Math.max(2200, limit * 420),
    signal
  );
  assertCurrent();
  const plan = parseDuskClusterPlan(raw, new Set(members.map((member) => member.id)), limit);
  if (!plan) throw new DuskClusterError('代表未返回可执行的分工，未启动任何成员。');
  const work = plan.map(({ memberId, task }) => ({
    member: members.find((member) => member.id === memberId)!,
    task,
  }));
  ports.record(
    'plan',
    representative.name,
    work.length
      ? `邀请 ${work.length} 位成员并行处理：\n${work.map(({ member, task }) => `· ${member.name}：${task}`).join('\n')}`.slice(
          0,
          12_000
        )
      : '代表选择不另派成员，将直接呈交结论。'
  );
  const replies = await Promise.all(
    work.map(async ({ member, task: assignment }) => {
      let report: DuskMemberReport;
      try {
        assertCurrent();
        report = await ports.runMember(
          member,
          `会话交给集群的任务：${task}\n\n代表交给你的分工：${assignment}\n\n做完向集群代表提交验收。有不理解或冲突的要求，向代表报告具体问题，不要擅自猜测。`,
          signal
        );
      } catch (error) {
        report = {
          status: 'failed',
          text: error instanceof DuskClusterError ? error.message : '成员没有返回验收回执。',
          images: [],
        };
      }
      return { memberId: member.id, member: member.name, ...report };
    })
  );
  assertCurrent();
  const reviewImages: AttachedImage[] = [];
  const received = new Map<string, number>();
  // 先给各成员一个预览名额，避免排在前面的多图回执用完额度。
  const imageOrder = replies.flatMap((reply) => reply.images.slice(0, 1));
  for (const reply of replies) imageOrder.push(...reply.images.slice(1));
  for (const image of [...new Set(imageOrder)].slice(0, DUSK_REVIEW_IMAGE_LIMIT)) {
    const imageData = await ports.loadReviewImage(image).catch(() => null);
    assertCurrent();
    if (imageData) received.set(image, reviewImages.push(imageData));
  }
  const prepared = replies.map((reply) => ({
    ...reply,
    imageNumbers: reply.images.map((image) => received.get(image) ?? null),
  }));
  const rawReview = await ports
    .complete(
      `你是「${party.name}」的代表${representative.name}。${persona}\n先核对每位成员的实际回报、交付要求和工具产物，再把验收结论向传奇呈交。对未完成或未经验证的部分说明理由；对不懂的事项保留原问题并说明需要传奇确认什么，不能记为通过。按 imageNumbers 对照附图检查任务要求；编号为 null 的图片未附上，不能声称看过。任务要求产生图片但回报没有真实图片时不能验收通过。若未派成员，只能直接交付纯文字内容；若需要工具，标记待补做。仅输出 JSON：{"status":"accepted|needs_clarification|needs_revision","summary":"向传奇呈交的验收结论、已交付及待澄清事项","reviews":[{"memberId":"成员 ID","status":"accepted|needs_clarification|needs_revision","text":"验收意见或具体问题"}]}。每位实际成员有且只有一条。`,
      JSON.stringify({ task, replies: prepared }),
      Math.max(3600, replies.length * 600),
      signal,
      reviewImages
    )
    .catch(() => '');
  assertCurrent();
  const checked = parseDuskClusterReview(rawReview, replies);
  // 一旦有产物没能送去检视，不接受该交付的「通过」判定。
  const usable =
    checked &&
    !checked.reviews.some(
      (review) =>
        review.status === 'accepted' &&
        prepared.find((reply) => reply.memberId === review.memberId)?.imageNumbers.includes(null)
    );
  const review = (usable ? checked : null) ?? {
    status: replies.some((reply) => reply.status === 'needs_clarification')
      ? ('needs_clarification' as const)
      : ('needs_revision' as const),
    summary: '代表未给出完整有效的验收结论；成员回执可以查阅，但不能视为通过。',
    reviews: [],
  };
  const label = {
    accepted: '代表验收通过，提请传奇复核',
    needs_clarification: '待传奇澄清',
    needs_revision: '未通过验收，待补做',
  }[review.status];
  const details = replies.map((reply) => {
    const row = review.reviews.find((entry) => entry.memberId === reply.memberId);
    const issue = reply.status === 'needs_clarification' ? `原问题：${reply.text}` : '';
    return `- **${reply.member}**：${row?.text ?? reply.text}${issue && row ? `\n  ${issue}` : ''}`;
  });
  ports.record(
    'review',
    representative.name,
    [`**${label}**`, review.summary, ...details].join('\n\n').slice(0, 12_000)
  );
  return {
    cluster: party.name,
    representative: representative.name,
    assigned: prepared.map(({ memberId, member, status, text, images, imageNumbers }) => ({
      memberId,
      member,
      status,
      text,
      images,
      imageNumbers,
    })),
    acceptance: review,
    reviewImages,
    requiresLeadReview: true,
  };
}

import type { SessionIdentity } from '@shared/builtinAgents';
