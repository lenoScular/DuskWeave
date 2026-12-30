import { realpathSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ProjectedMessage } from '@shared/types/agent';

const PATH_MAX = 4096;
const WRITE_TOOLS = new Set(['write', 'edit']);

/**
 * 默认仅允许普通文件。桌面端明确请求定位目录时才接收目录，且必须再确认。
 */
export function resolveExternalRevealTarget(
  input: unknown,
  allowDirectory = false
): { ok: true; real: string } | { ok: false; error: 'invalid-path' } {
  if (typeof input === 'string' && /^~[\\/]/.test(input))
    input = path.join(os.homedir(), input.slice(2));
  if (
    typeof input !== 'string' ||
    input.length > PATH_MAX ||
    /[\p{Cc}]/u.test(input) ||
    /^[/\\]{2}/.test(input) ||
    (process.platform === 'win32' &&
      (!/^[a-z]:[\\/]/i.test(input) || input.slice(2).includes(':'))) ||
    !path.isAbsolute(input)
  ) {
    return { ok: false, error: 'invalid-path' };
  }
  try {
    const real = realpathSync(input);
    const info = statSync(real);
    return info.isFile() || (allowDirectory && info.isDirectory())
      ? { ok: true, real }
      : { ok: false, error: 'invalid-path' };
  } catch {
    return { ok: false, error: 'invalid-path' };
  }
}

function lexicalOf(cwd: string, raw: string): string | null {
  const trimmed = raw.trim().replace(/^@/, '');
  if (!trimmed) return null;
  const expanded =
    trimmed === '~' || trimmed.startsWith('~/')
      ? path.join(os.homedir(), trimmed.slice(1))
      : trimmed;
  return path.resolve(cwd, expanded);
}

function realOf(cwd: string, raw: string): string | null {
  const lexical = lexicalOf(cwd, raw);
  if (!lexical) return null;
  try {
    return realpathSync(lexical);
  } catch {
    return null;
  }
}

/**
 * 本会话写入类工具（write / edit / apply_patch）成功写过、现仍存在的文件真实路径。
 */
export function sessionWrittenFiles(
  messages: readonly ProjectedMessage[],
  cwd: string
): Set<string> {
  return collectWritten(messages, (raw) => realOf(cwd, raw));
}

/** 同上，但按工具参数的词法绝对路径收集（不解析符号链接），供 files.read 先做词法比对。 */
export function sessionWrittenPaths(
  messages: readonly ProjectedMessage[],
  cwd: string
): Set<string> {
  return collectWritten(messages, (raw) => lexicalOf(cwd, raw));
}

function collectWritten(
  messages: readonly ProjectedMessage[],
  map: (raw: string) => string | null
): Set<string> {
  const succeeded = new Set<string>();
  for (const message of messages) {
    if (message.role === 'toolResult' && message.toolCallId && !message.isError)
      succeeded.add(message.toolCallId);
  }
  const written = new Set<string>();
  const add = (raw: unknown) => {
    const mapped = typeof raw === 'string' ? map(raw) : null;
    if (mapped) written.add(mapped);
  };
  for (const message of messages) {
    if (message.role === 'toolResult' && message.toolName === 'apply_patch') {
      for (const change of message.fileChanges ?? [])
        if (change.type !== 'delete') add(change.path);
      continue;
    }
    if (message.role !== 'assistant') continue;
    for (const part of message.content) {
      if (part.type !== 'toolCall' || !WRITE_TOOLS.has(part.name) || !succeeded.has(part.id))
        continue;
      const args = part.arguments as Record<string, unknown> | null | undefined;
      add(args?.path ?? args?.file_path);
    }
  }
  return written;
}
