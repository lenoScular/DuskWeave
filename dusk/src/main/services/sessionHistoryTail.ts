import path from 'node:path';
import { type SessionEntry, sessionEntryToContextMessages } from '@earendil-works/pi-coding-agent';
import { DUSK_RECEIPT_FILE_LIMIT, isDuskReceiptFile } from '@shared/duskReceiptFiles';
import { takeSnapshotTail } from '@shared/snapshotTail';
import {
  type AgentSessionCustomEntry,
  type ProjectedMessage,
  parseAgentSessionCustomEntry,
} from '@shared/types/agent';
import { projectMessage } from '../../agent/projection';
import { withPrivacyMask, withUserEntryIds } from '../../agent/transcript';

export interface HistoryProjectionOptions {
  /** 每条消息带上 jsonl entry id（任意角色）；秘书跨分页定位用，渲染层历史不带 */
  messageIds?: boolean;
}

function displayMessages(
  branch: readonly SessionEntry[],
  options: HistoryProjectionOptions = {}
): unknown[] {
  const raw = branch.flatMap(sessionEntryToContextMessages);
  const shown = withPrivacyMask(withUserEntryIds(raw, branch), branch);
  if (!options.messageIds) return shown;
  const ids = new Map<unknown, string>();
  for (const entry of branch)
    if (entry.type === 'message' && entry.id) ids.set(entry.message, entry.id);
  // 上面两步都是逐条 map，按位置对回原始消息对象再查 id
  return shown.map((message, i) => {
    const messageId = ids.get(raw[i]);
    return messageId && typeof message === 'object' && message !== null
      ? { ...message, messageId }
      : message;
  });
}

export function resolveParentHistoryFile(
  sessionDir: string,
  sessionFile: string | undefined
): string | null {
  if (!sessionFile) return null;
  const root = path.resolve(sessionDir);
  const resolved = path.resolve(sessionFile);
  const within = resolved === root || resolved.startsWith(`${root}${path.sep}`);
  return within ? resolved : null;
}

function projectWindow(
  raw: unknown[],
  endIndex: number
): {
  messages: ProjectedMessage[];
  baseIndex: number;
} {
  const end = Math.max(0, Math.min(endIndex, raw.length));
  if (end === 0) return { messages: [], baseIndex: 0 };
  const window = takeSnapshotTail(raw, end);
  return {
    messages: window.messages
      .map(projectMessage)
      .filter((message): message is ProjectedMessage => message !== null),
    baseIndex: window.baseIndex,
  };
}

export function projectParentHistoryPage(
  branch: readonly SessionEntry[],
  beforeIndex: number,
  options?: HistoryProjectionOptions
): {
  messages: ProjectedMessage[];
  baseIndex: number;
} {
  return projectWindow(displayMessages(branch, options), beforeIndex);
}

export function projectParentHistoryTail(
  branch: readonly SessionEntry[],
  options?: HistoryProjectionOptions
): {
  messages: ProjectedMessage[];
  baseIndex: number;
} {
  const raw = displayMessages(branch, options);
  return projectWindow(raw, raw.length);
}

/** 全量投影：worker 无投影的会话合成快照用（分页由快照链路按绝对 index 切） */
export function projectParentHistoryAll(
  branch: readonly SessionEntry[],
  options?: HistoryProjectionOptions
): ProjectedMessage[] {
  return displayMessages(branch, options)
    .map(projectMessage)
    .filter((message): message is ProjectedMessage => message !== null);
}

/** 全量投影里按 jsonl entry id（优先）或绝对下标取一条；取不到返回 null */
export function findHistoryMessage(
  messages: readonly ProjectedMessage[],
  target: { entryId: string } | { index: number }
): { index: number; message: ProjectedMessage } | null {
  const index =
    'entryId' in target
      ? messages.findIndex((message) => message.messageId === target.entryId)
      : target.index;
  const message = messages[index];
  return message ? { index, message } : null;
}

function duskWrittenFiles(
  turn: readonly ProjectedMessage[],
  cwd: string,
  strict: boolean,
  missing?: (rel: string) => boolean
) {
  const observed = new Map<string, { name: string; file: string; content?: string }>();
  const drafts = new Map<string, string>();
  const files = new Set<string>();
  const relativeFile = (file: string) => {
    if (path.win32.isAbsolute(file) && !path.isAbsolute(file)) return;
    const relative = path.relative(cwd, path.resolve(cwd, file)).split(path.sep).join('/');
    return isDuskReceiptFile(relative) ? relative : undefined;
  };
  const invalidate = (file: string) => {
    const relative = relativeFile(file);
    if (!relative) return;
    drafts.delete(relative);
    if (strict) files.delete(relative);
  };
  const update = (file: string, deleted: boolean, content?: string, previous?: string) => {
    const relative = relativeFile(file);
    if (!relative) return;
    // 只延续本轮完整写入的稿件。对已有文件的局部编辑不能把未授权的原文带入验收。
    let continuous = previous === undefined || drafts.get(relative) === previous;
    // 成员可能先更名再修稿。不能解析 shell 命令猜路径，也不能凭相同文件名认领。
    if (!continuous && missing && !strict && !files.has(relative) && content && previous) {
      const sources = [...drafts].filter(([, body]) => body === previous);
      if (sources.length === 1 && missing(sources[0][0])) {
        const [source] = sources[0];
        drafts.delete(source);
        files.delete(source);
        continuous = true;
      }
    }
    drafts.delete(relative);
    if (
      !deleted &&
      continuous &&
      content?.trim() &&
      content.length <= 32000 &&
      /\.(?:md|txt|markdown)$/iu.test(relative)
    )
      drafts.set(relative, content);
    if (deleted) files.delete(relative);
    else files.add(relative);
  };
  for (const message of turn) {
    if (message.role === 'assistant') {
      for (const part of message.content) {
        if (part.type !== 'toolCall' || !['write', 'edit'].includes(part.name)) continue;
        const args = part.arguments;
        if (args && typeof args === 'object' && 'path' in args && typeof args.path === 'string')
          observed.set(part.id, {
            name: part.name,
            file: args.path,
            content:
              part.name === 'write' && 'content' in args && typeof args.content === 'string'
                ? args.content
                : undefined,
          });
      }
    }
    if (message.role !== 'toolResult') continue;
    if (message.toolName === 'apply_patch') {
      const outcome = message.applyPatchOutcome;
      const success = !message.isError && (!outcome || outcome.status === 'success');
      if (outcome && !success) {
        for (const file of [...outcome.failed, ...outcome.uncertain]) invalidate(file);
      }
      for (const change of message.fileChanges ?? [])
        update(
          change.path,
          change.type === 'delete' || (strict && !success),
          success && !change.truncated && (change.type !== 'add' || !change.oldText)
            ? change.newText
            : undefined,
          change.type === 'update' ? change.oldText : undefined
        );
    }
    const call = message.toolCallId ? observed.get(message.toolCallId) : undefined;
    if (call && call.name === message.toolName) {
      observed.delete(message.toolCallId!);
      if (message.isError) {
        invalidate(call.file);
        continue;
      }
      const diff = call.name === 'edit' ? message.editDiff : undefined;
      update(call.file, false, diff?.newText ?? call.content, diff?.oldText);
    }
  }
  const confirmed = [...files].slice(0, DUSK_RECEIPT_FILE_LIMIT);
  return {
    files: confirmed,
    written: confirmed.flatMap((rel) => {
      const content = drafts.get(rel);
      return content ? [{ rel, content }] : [];
    }),
  };
}

/** 只采用本轮工具真实回执；候选不可来自模型正文。 */
export function projectDuskMemberReply(
  messages: readonly ProjectedMessage[],
  scratchRoot: string,
  cwd?: string,
  strict = false,
  missing?: (rel: string) => boolean
) {
  const start = messages.findLastIndex((message) => message.role === 'user');
  const turn = start >= 0 ? messages.slice(start + 1) : [];
  const text = turn
    .findLast((message) => message.role === 'assistant')
    ?.content.flatMap((part) => (part.type === 'text' ? [part.text] : []))
    .join('\n');
  const images = [
    ...new Set(
      turn.flatMap((message) => {
        if (
          message.role !== 'toolResult' ||
          (message.toolName !== 'ImageGen' && message.toolName !== 'codemode')
        )
          return [];
        return (message.generatedImages ?? []).filter((image) => {
          const key = path.relative(scratchRoot, image);
          const relative = key.split(path.sep);
          return (
            relative.length === 2 &&
            relative[0] !== '..' &&
            !path.isAbsolute(key) &&
            /^imagegen-[0-9a-f-]{36}\.(?:png|jpg|webp)$/iu.test(relative[1])
          );
        });
      })
    ),
  ].slice(0, 10);
  return { text, images, ...(cwd ? duskWrittenFiles(turn, cwd, strict, missing) : {}) };
}

/** 暮色协作记录是主会话的普通 custom 条目，冷启动也应恢复。 */
export function projectDuskClusterEntries(
  branch: readonly SessionEntry[]
): AgentSessionCustomEntry[] {
  return branch.flatMap<AgentSessionCustomEntry>((entry) => {
    if (entry.type !== 'custom' || entry.customType !== 'enso-agent-session') return [];
    const value = parseAgentSessionCustomEntry(entry.data);
    if (!value) return [];
    if (value.kind === 'dusk-cluster-note' || value.kind === 'dusk-chat-speaker') return [value];
    if (
      (value.kind === 'agent-dispatch' ||
        value.kind === 'agent-completed' ||
        value.kind === 'agent-failed') &&
      value.child.typeKey.startsWith('dusk:')
    )
      return [value];
    return [];
  });
}
