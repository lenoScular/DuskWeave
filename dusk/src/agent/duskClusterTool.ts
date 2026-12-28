import type { ToolDefinition } from '@earendil-works/pi-coding-agent';
import { directTag } from '@shared/duskFlow';
import { parseDuskReviewImages } from '@shared/duskReviewImages';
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
  return fields;
}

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
    promptSnippet:
      '用户请你找某个集群时，先调用 dusk_cluster(operation:list)，再用返回的集群 ID 调用 delegate。不要找通用代理代做。若集群未受邀，请用户先邀请。以传奇身份复核代表呈交的 acceptance：工具调用成功不等于验收通过。若有待澄清事项，先核对会话能否回答；不能确定时把具体问题合并向用户询问，不自行猜测或自动重跑生图等有成本的任务。只有确认交付要求满足，才向用户说明你验收通过；如未通过说明欠缺项，不冒领成员成果。',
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
      if (!result.ok) throw new Error(result.error);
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
