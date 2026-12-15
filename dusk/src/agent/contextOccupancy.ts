import { getCurrentSystemMessage, getSystemMessageText } from '@earendil-works/pi-ai';
import { estimateTokens } from '@earendil-works/pi-coding-agent';
import {
  charsToTokens,
  estimatePromptTokens,
  type OccupancySkill,
  type OccupancyTool,
  skillOccupancyText,
  toolOccupancyText,
} from '@shared/occupancy';
import {
  CONTEXT_OCCUPANCY_BUCKETS,
  type ContextOccupancy,
  type ContextOccupancyBuckets,
} from '@shared/types/agent';

export type { ContextOccupancy, ContextOccupancyBuckets, OccupancySkill, OccupancyTool };
export { CONTEXT_OCCUPANCY_BUCKETS, charsToTokens };

export interface ContextOccupancyInput {
  systemText: string;
  instructionText: string;
  skillTexts: readonly string[];
  toolDefinitionTexts: readonly string[];
  conversationTokens: number;
  compactionTokens: number;
  compactedMessageCount: number;
  projectMemoryText: string;
  projectMemoryEnabled: boolean;
  reminderText: string;
  currentModelFamily: string;
  compactionModelFamily?: string;
  contextWindow?: number;
  compactionEntryId?: string;
  /** 最近一次压缩保留下来（firstKept 起、压缩条目之前）的消息 token */
  compactionKeptTokens?: number;
  usedOverride?: number;
  anchored?: boolean;
}

function modelFamily(value: string | undefined): string {
  return (value ?? '').trim().toLowerCase();
}

export interface OccupancyCompactionEntry {
  type: 'compaction';
  id: string;
  firstKeptEntryId: string;
  summary: string;
}

export interface OccupancyBranchEntry {
  type: string;
  id: string;
  parentId?: string | null;
  timestamp?: string;
  firstKeptEntryId?: string;
  summary?: string;
  tokensBefore?: number;
  message?: unknown;
}

export interface CollectContextOccupancyInput {
  systemPrompt: string;
  agentsFiles: ReadonlyArray<{ path: string; content: string }>;
  skills: readonly OccupancySkill[];
  tools: readonly OccupancyTool[];
  contextMessages: readonly unknown[];
  branch: readonly OccupancyBranchEntry[];
  currentModelFamily: string;
  compactionModelFamily?: string;
  contextWindow?: number;
  pendingTaskReminders?: readonly string[];
  projectMemoryText?: string;
  projectMemoryEnabled?: boolean;
  estimateMessageTokens?: (message: unknown) => number;
}

function latestCompaction(
  branch: readonly OccupancyBranchEntry[]
): OccupancyCompactionEntry | undefined {
  for (let i = branch.length - 1; i >= 0; i--) {
    const entry = branch[i];
    if (entry.type === 'compaction' && typeof entry.summary === 'string') {
      return {
        type: 'compaction',
        id: entry.id,
        firstKeptEntryId: entry.firstKeptEntryId ?? '',
        summary: entry.summary,
      };
    }
  }
  return undefined;
}

function compactedCount(
  branch: readonly OccupancyBranchEntry[],
  compaction: OccupancyCompactionEntry | undefined
): number {
  if (!compaction) return 0;
  const kept = compaction.firstKeptEntryId
    ? branch.findIndex((entry) => entry.id === compaction.firstKeptEntryId)
    : -1;
  const compactionIndex = branch.findIndex((entry) => entry.id === compaction.id);
  const cut = kept >= 0 && (compactionIndex < 0 || kept < compactionIndex) ? kept : compactionIndex;
  return cut >= 0 ? cut : 0;
}

/** firstKept 起、压缩条目之前的消息：压缩后仍留在上下文里 */
function keptTokens(
  branch: readonly OccupancyBranchEntry[],
  compaction: OccupancyCompactionEntry,
  estimate: (message: unknown) => number
): number {
  const compactionIndex = branch.findIndex((entry) => entry.id === compaction.id);
  const kept = compaction.firstKeptEntryId
    ? branch.findIndex((entry) => entry.id === compaction.firstKeptEntryId)
    : -1;
  if (kept < 0 || compactionIndex < 0 || kept > compactionIndex) return 0;
  let tokens = 0;
  for (const entry of branch.slice(kept, compactionIndex)) {
    if (entry.type === 'message' && entry.message) tokens += Math.max(0, estimate(entry.message));
  }
  return tokens;
}

function defaultEstimate(message: unknown): number {
  const record = (message ?? {}) as Record<string, unknown>;
  const role = typeof record.role === 'string' ? record.role : '';
  if (role === 'compactionSummary' && typeof record.summary === 'string') {
    return charsToTokens(record.summary.length);
  }
  if (typeof record.content === 'string') return charsToTokens(record.content.length);
  if (!Array.isArray(record.content)) return 0;
  let chars = 0;
  for (const part of record.content) {
    if (!part || typeof part !== 'object') continue;
    const block = part as Record<string, unknown>;
    if (typeof block.text === 'string') chars += block.text.length;
    if (typeof block.thinking === 'string') chars += block.thinking.length;
  }
  return charsToTokens(chars);
}

// 冷会话尚无 system 消息，只有 Pi 渲染好的基础文本。按整段边界拆分，先取外层项目段。
function splitBasePrompt(input: CollectContextOccupancyInput) {
  let systemText = input.systemPrompt;
  function take(name: string) {
    const start = `<${name}>\n`;
    const end = `\n</${name}>`;
    const from = systemText.startsWith(start) ? 0 : systemText.indexOf(`\n\n${start}`);
    if (from < 0) return;
    const to = systemText.indexOf(end, from + start.length);
    if (to < 0) return;
    const section = systemText.slice(from, to + end.length).trimStart();
    systemText = systemText.slice(0, from) + systemText.slice(to + end.length);
    return section;
  }
  const project = take('project_context');
  const skills = take('skills');
  return {
    systemText,
    systemSections: undefined,
    instructionText: project ?? input.agentsFiles.map((file) => file.content).join('\n'),
    skillTexts: skills ? [skills] : input.skills.map(skillOccupancyText),
    tools: input.tools,
  };
}

/** Pi 在轮次结束后重置 session.systemPrompt。回放实际发出的 section / tool 增量，而非再加一份 loader 内容。 */
export function promptOccupancy(input: CollectContextOccupancyInput) {
  const system = getCurrentSystemMessage(
    input.contextMessages.filter(
      (message): message is { role: 'system' } =>
        !!message && typeof message === 'object' && 'role' in message && message.role === 'system'
    )
  );
  if (!system) return splitBasePrompt(input);
  const { project_context, skills, ...sections } = system.sections ?? {};
  return {
    systemText: getSystemMessageText({ ...system, sections }),
    systemSections: [
      ['base', getSystemMessageText({ ...system, sections: {} })] as const,
      ...Object.entries(sections),
    ],
    instructionText: project_context ?? '',
    skillTexts: skills ? [skills] : [],
    tools: system.toolsAdded ?? [],
  };
}

export function collectContextOccupancy(
  input: CollectContextOccupancyInput,
  prompt = promptOccupancy(input)
): ContextOccupancy {
  const compaction = latestCompaction(input.branch);
  const estimate = input.estimateMessageTokens ?? defaultEstimate;
  let conversationTokens = 0;
  for (const message of input.contextMessages) {
    const role = (message as { role?: string } | null)?.role;
    if (role === 'compactionSummary' || role === 'system') continue;
    conversationTokens += Math.max(0, estimate(message));
  }
  return summarizeContextOccupancy({
    systemText: prompt.systemText,
    instructionText: prompt.instructionText,
    skillTexts: prompt.skillTexts,
    toolDefinitionTexts: prompt.tools.map(toolOccupancyText),
    conversationTokens,
    compactionTokens: compaction ? charsToTokens(compaction.summary.length) : 0,
    compactedMessageCount: compactedCount(input.branch, compaction),
    ...(compaction ? { compactionKeptTokens: keptTokens(input.branch, compaction, estimate) } : {}),
    projectMemoryText: input.projectMemoryText ?? '',
    projectMemoryEnabled: input.projectMemoryEnabled ?? true,
    reminderText: (input.pendingTaskReminders ?? []).join('\n'),
    currentModelFamily: input.currentModelFamily,
    compactionModelFamily: input.compactionModelFamily,
    contextWindow: input.contextWindow,
    compactionEntryId: compaction?.id,
  });
}

/** Pi system 消息承载系统提示与工具定义，已计入 system/tools 桶，不算对话。 */
export function estimateConversationTokens(message: unknown): number {
  if ((message as { role?: string } | undefined)?.role === 'system') return 0;
  try {
    return estimateTokens(message as never);
  } catch {
    return 0;
  }
}

export function summarizeContextOccupancy(input: ContextOccupancyInput): ContextOccupancy {
  const buckets: ContextOccupancyBuckets = {
    system: estimatePromptTokens(input.systemText),
    instructions: estimatePromptTokens(input.instructionText),
    skills: estimatePromptTokens(...input.skillTexts),
    tools: estimatePromptTokens(...input.toolDefinitionTexts),
    conversation: Math.max(0, Math.round(input.conversationTokens)),
    compaction: Math.max(0, Math.round(input.compactionTokens)),
    projectMemory:
      input.projectMemoryEnabled && input.projectMemoryText.trim().length > 0
        ? estimatePromptTokens(input.projectMemoryText)
        : 0,
    reminders: estimatePromptTokens(input.reminderText),
  };
  const bucketSum = CONTEXT_OCCUPANCY_BUCKETS.reduce((sum, id) => sum + buckets[id], 0);
  const overhead = bucketSum - buckets.conversation;
  const used =
    input.usedOverride !== undefined ? Math.max(0, Math.round(input.usedOverride)) : bucketSum;
  if (input.usedOverride !== undefined) {
    const others = bucketSum - buckets.conversation;
    buckets.conversation = Math.max(0, used - others);
  }
  const current = modelFamily(input.currentModelFamily);
  const compacted = modelFamily(input.compactionModelFamily);
  const compactionModelMismatch = Boolean(compacted) && Boolean(current) && compacted !== current;
  const window = input.contextWindow && input.contextWindow > 0 ? input.contextWindow : undefined;
  return {
    buckets,
    used,
    estimated: input.anchored !== true,
    compactedMessageCount: Math.max(0, Math.round(input.compactedMessageCount)),
    compactionModelMismatch,
    ...(window !== undefined ? { contextWindow: window } : {}),
    ...(window !== undefined ? { percent: Math.min(100, Math.round((used / window) * 100)) } : {}),
    ...(input.compactionEntryId ? { compactionEntryId: input.compactionEntryId } : {}),
    ...(input.compactionKeptTokens !== undefined
      ? {
          compactionTokensAfter: overhead + Math.max(0, Math.round(input.compactionKeptTokens)),
        }
      : {}),
  };
}
