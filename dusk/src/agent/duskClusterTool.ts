import type { InlineExtension, ToolDefinition } from '@earendil-works/pi-coding-agent';
import { directTag } from '@shared/duskFlow';
import { parseDuskReviewImages } from '@shared/duskReviewImages';
import { parseDuskWriting } from '@shared/duskWriting';
import { DUSK_CLUSTER_MEMBER_LIMIT } from '@shared/maxActiveCoworkers';
import { toolParameters } from '@shared/tools/portableSchema';
import {
  type AgentControlToolRequest,
  type AgentControlToolResponse,
  parseAgentControlToolRequest,
} from '@shared/types/agent';

function normalized(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const fields = { ...value } as Record<string, unknown>;
  for (const key of ['operation', 'clusterId', 'task']) {
    if (typeof fields[key] === 'string') fields[key] = fields[key].trim();
  }
  if (typeof fields.writing === 'string' && fields.writing.length <= 24000) {
    try {
      fields.writing = JSON.parse(fields.writing);
    } catch {
      /* 保留无效值，交给 schema 拒绝 */
    }
  }
  if (fields.writing !== undefined)
    fields.writing = parseDuskWriting(fields.writing) ?? fields.writing;
  return fields;
}

const pause =
  '委托失败，本条不要代写、代执行或自动重派。说明已完成与未启动的部分，等用户确认重试或改为直接写。';

/** 只作用于暮色主控的本条用户消息，不能用旧轮次的错误锁住新轮次。 */
export const duskDelegationGuard = {
  name: 'dusk-delegation-guard',
  hidden: true,
  factory(pi) {
    let blocked: string | undefined;
    pi.on('tool_result', (event, ctx) => {
      if (event.toolName !== 'dusk_cluster' || event.input?.operation !== 'delegate') return;
      const data: unknown = event.details;
      const review =
        data && typeof data === 'object' && 'acceptance' in data ? data.acceptance : undefined;
      const pending =
        review && typeof review === 'object' && 'status' in review && review.status !== 'accepted';
      if (!event.isError && !pending) return;
      blocked = ctx.sessionManager
        .getBranch()
        .findLast((e) => e.type === 'message' && e.message.role === 'user')?.id;
    });
    pi.on('tool_call', (event, ctx) => {
      if (!blocked) return;
      const user = ctx.sessionManager
        .getBranch()
        .findLast((e) => e.type === 'message' && e.message.role === 'user');
      if (user?.id !== blocked) {
        blocked = undefined;
        return;
      }
      if (
        ![
          'ask_user',
          'read',
          'ls',
          'grep',
          'find',
          'image_view',
          'todo',
          'task_output',
          'task_stop',
          'task_settle',
        ].includes(event.toolName)
      )
        return { block: true, reason: pause };
    });
  },
} satisfies InlineExtension;

export function createDuskClusterTool(
  invoke: (
    request: AgentControlToolRequest,
    signal?: AbortSignal
  ) => Promise<AgentControlToolResponse>
): ToolDefinition {
  return {
    name: 'dusk_cluster',
    label: '集群协作',
    description:
      '查询当前会话已受邀的集群，或把任务交给集群代表分工。成员向代表提交作品或问题，代表逐项验收后向传奇呈交。返回验收结论和实际产物；不能委托未受邀的集群。',
    promptSnippet: `用户请你找某个集群时，先调用 dusk_cluster(operation:list)，再用受邀集群 ID 调用 delegate。未受邀先请用户邀请。多章独立写作使用 writing.chapters，一章一项，并把统一设定及总要求放 task；需统稿时加 writing.review。不要用通用代理代做。${pause}复核 acceptance 和实际成果，工具成功不等于通过；不冒领成员成果。未解决的问题合并问用户，不自动重跑生图等付费任务。`,
    parameters: toolParameters({
      type: 'object',
      properties: {
        operation: { type: 'string', enum: ['list', 'delegate'] },
        clusterId: { type: 'string', description: 'delegate 必填，由 list 返回的集群 UUID' },
        task: {
          type: 'string',
          description: 'delegate 必填，原任务目标和交付要求',
          minLength: 1,
          maxLength: 12000,
        },
        writing: {
          type: 'object',
          description:
            '可独立写作的分章工单，直接派给不同成员，不重复规划。不要为同一稿件或同一文件分派多个主笔。',
          properties: {
            chapters: {
              type: 'array',
              items: { type: 'string', minLength: 1, maxLength: 2000 },
              minItems: 1,
              maxItems: DUSK_CLUSTER_MEMBER_LIMIT,
              description: '每名主笔一项，写清章节编号、提要、衔接、独立交付范围。',
            },
            review: {
              type: 'string',
              minLength: 1,
              maxLength: 1400,
              description: '需要独立统稿时填写，额外占一位，收到全部稿件才执行。',
            },
            memberIds: {
              type: 'array',
              items: { type: 'string', minLength: 36, maxLength: 36 },
              minItems: 1,
              maxItems: DUSK_CLUSTER_MEMBER_LIMIT,
              description: '可省略。指定时用 list.workers 的成员 ID，按章节顺序，统稿人最后。',
            },
          },
          required: ['chapters'],
          additionalProperties: false,
        },
      },
      required: ['operation'],
      additionalProperties: false,
    }),
    prepareArguments: normalized as ToolDefinition['prepareArguments'],
    async execute(_id, value, signal, _onUpdate, ctx) {
      const fields = normalized(value);
      const request = parseAgentControlToolRequest({
        ...fields,
        operation:
          typeof fields.operation === 'string' ? `dusk-cluster-${fields.operation}` : undefined,
      });
      if (!request) throw new Error('请使用 list，或携带集群 ID 和任务调用 delegate。');
      if (request.operation === 'dusk-cluster-delegate') {
        const latest = ctx.sessionManager
          ?.getBranch()
          .findLast((e) => e.type === 'message' && e.message.role === 'user');
        if (latest?.type === 'message' && latest.message.role === 'user') {
          const content = latest.message.content;
          const text =
            typeof content === 'string' ? content : content.find((c) => c.type === 'text')?.text;
          if (text?.startsWith(directTag)) throw new Error('本条要求主控直接写，不委托集群。');
        }
      }
      const result = await invoke(request, signal);
      if (!result.ok)
        throw new Error(
          request.operation === 'dusk-cluster-delegate' ? `${result.error}\n${pause}` : result.error
        );
      const payload = result.value;
      const { reviewImages, ...feedback } =
        payload && typeof payload === 'object' && 'reviewImages' in payload
          ? Object.fromEntries(Object.entries(payload))
          : { reviewImages: undefined };
      const report = reviewImages === undefined ? payload : feedback;
      const attachments =
        request.operation === 'dusk-cluster-delegate'
          ? (parseDuskReviewImages(reviewImages) ?? [])
          : [];
      return {
        content: [
          { type: 'text', text: JSON.stringify(report) },
          ...attachments.map(({ data, mimeType }) => ({ type: 'image' as const, data, mimeType })),
        ],
        details: report,
      };
    },
  };
}
