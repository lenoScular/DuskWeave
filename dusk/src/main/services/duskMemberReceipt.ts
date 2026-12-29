import { lstatSync, readFileSync, realpathSync, statSync } from 'node:fs';
import type { ProjectedMessage } from '@shared/types/agent';
import { resolveLocalUnderCwd } from './filesWorkspace';
import { redactSecrets } from './memory/distill';
import { projectDuskMemberReply } from './sessionHistoryTail';

/** 磁盘只用于核对本轮成功写入的回执，不把磁盘内容作为模型的新输入。 */
export function verifiedDuskMemberReply(
  messages: readonly ProjectedMessage[],
  scratch: string,
  cwd: string,
  draft: boolean,
  strict: boolean
) {
  const missing = (rel: string) => {
    const file = resolveLocalUnderCwd(cwd, rel);
    try {
      return !!file && !lstatSync(file, { throwIfNoEntry: false });
    } catch {
      return false;
    }
  };
  const reply = projectDuskMemberReply(messages, scratch, cwd, strict, draft ? missing : undefined);
  return {
    ...reply,
    written: draft
      ? reply.written?.filter(({ rel, content }) => {
          const file = resolveLocalUnderCwd(cwd, rel);
          if (!file || redactSecrets(content) !== content) return false;
          try {
            const stat = lstatSync(file);
            return (
              stat.isFile() &&
              stat.size === Buffer.byteLength(content) &&
              readFileSync(file).equals(Buffer.from(content))
            );
          } catch {
            return false;
          }
        })
      : undefined,
    files: (reply.files ?? []).filter((relative) => {
      const target = resolveLocalUnderCwd(cwd, relative);
      try {
        return target !== null && statSync(target, { throwIfNoEntry: false })?.isFile();
      } catch {
        return false;
      }
    }),
    images: reply.images.filter((image) => {
      try {
        return lstatSync(image).isFile() && realpathSync(image) === image;
      } catch {
        return false;
      }
    }),
  };
}
