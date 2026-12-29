import { createHash } from 'node:crypto';
import { lstatSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { previewImageMime } from '@shared/markdownPreviewImage';
import type { AgentSessionCustomEntry, ProjectedMessage } from '@shared/types/agent';
import type { DuskSessionArtifact } from '@shared/types/filesWorkspace';
import { isSecretFilePath, isUnderSecretDirectory } from '../../agent/protectedActions';
import { sessionWrittenPaths } from './externalFileReveal';

const ARTIFACT_LIMIT = 100;

function inside(root: string, file: string): boolean {
  const rel = path.relative(root, file);
  return rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
}

function writtenBySession(messages: readonly ProjectedMessage[], cwd: string) {
  const calls = new Map<string, string>();
  return sessionWrittenPaths(
    messages.filter((message) => {
      if (message.role === 'assistant') {
        for (const part of message.content)
          if (part.type === 'toolCall') calls.set(part.id, part.name);
      }
      if (message.role !== 'toolResult') return true;
      return (
        !message.isError &&
        (message.toolName === 'apply_patch' ||
          (message.toolCallId !== undefined && calls.get(message.toolCallId) === message.toolName))
      );
    }),
    cwd
  );
}

export function listDuskSessionArtifacts(input: {
  generatedOnly?: boolean;
  conversationId: string;
  cwd: string;
  imageRoot: string;
  messages: readonly ProjectedMessage[];
  duskEntries: readonly AgentSessionCustomEntry[];
}): { item: DuskSessionArtifact; file: string }[] {
  const { conversationId, cwd, imageRoot, messages, duskEntries } = input;
  const paths = new Set<string>();
  const addGenerated = (images: readonly string[]) => {
    for (const image of images) {
      const rel = path.relative(imageRoot, image).split(path.sep);
      if (
        path.isAbsolute(image) &&
        rel.length === 2 &&
        /^[A-Za-z0-9_-]{1,128}$/.test(rel[0]) &&
        /^imagegen-[0-9a-f-]{36}\.(?:png|jpg|webp)$/iu.test(rel[1])
      )
        paths.add(path.resolve(image));
    }
  };
  for (const entry of duskEntries) {
    if (entry.kind === 'agent-completed') addGenerated(entry.receiptImages ?? []);
  }
  for (const message of messages) {
    if (
      message.role === 'toolResult' &&
      !message.isError &&
      (message.toolName === 'ImageGen' || message.toolName === 'codemode')
    ) {
      addGenerated(message.generatedImages ?? []);
    }
  }
  if (!input.generatedOnly) for (const file of writtenBySession(messages, cwd)) paths.add(file);
  const result = [];
  for (const candidate of paths) {
    try {
      if (inside(cwd, candidate) || !lstatSync(candidate).isFile()) continue;
      const file = realpathSync(candidate);
      if (
        file !== candidate || // 不允许产物或其上层目录被符号链接重定向。
        isSecretFilePath(file) ||
        isUnderSecretDirectory(file)
      )
        continue;
      result.push({
        file,
        item: {
          id: createHash('sha256').update(conversationId).update('\0').update(file).digest('hex'),
          name: path.basename(file),
          kind: previewImageMime(file) ? ('image' as const) : ('file' as const),
        },
      });
      if (result.length >= ARTIFACT_LIMIT) break;
    } catch {
      // 产物可能已删除、移走或无法访问；不能用旧记录放行路径。
    }
  }
  return result;
}
