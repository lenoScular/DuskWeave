import { lstatSync } from 'node:fs';
import path from 'node:path';
import type { InlineExtension } from '@earendil-works/pi-coding-agent';
import { isJobFiles } from '@shared/duskJobs';
import type { DuskParallelScope } from './duskParallel';
import { expandPiToolPath } from './protectedActions';
import { extractWriteTargetPaths } from './writeScope';

const safe = new Set(['read', 'ls', 'find', 'grep', 'image_view', 'turn_recall']);
const writes = new Set(['edit', 'write', 'apply_patch']);
function key(value: string) {
  return value.normalize('NFC').toLowerCase();
}

/** 并行工单故意不开放 shell、codemode 及未知工具。既有审批与工具权限仍然生效。 */
export function permittedDuringJob(
  mode: 'member' | 'lead',
  cwd: string,
  files: DuskParallelScope,
  tool: string,
  input: unknown
) {
  if (safe.has(tool) || (mode === 'lead' && ['todo', 'ask_user', 'task_output'].includes(tool)))
    return true;
  if (files === 'writing' || !writes.has(tool)) return false;
  try {
    const targets = extractWriteTargetPaths(tool, input);
    return (
      targets.length > 0 &&
      targets.every((target) => {
        const resolved = tool === 'apply_patch' ? target : expandPiToolPath(target);
        const relative = path.relative(cwd, path.resolve(cwd, resolved)).split(path.sep).join('/');
        if (!isJobFiles([relative])) return false;
        let prefix = cwd;
        for (const part of relative.split('/')) {
          prefix = path.join(prefix, part);
          const stat = lstatSync(prefix, { throwIfNoEntry: false });
          if (stat?.isSymbolicLink() || (stat?.isFile() && stat.nlink > 1)) return false;
        }
        if (mode === 'member') return files.includes(relative);
        const id = key(relative);
        return !files.some(
          (file) =>
            key(file) === id || key(file).startsWith(`${id}/`) || id.startsWith(`${key(file)}/`)
        );
      })
    );
  } catch {
    return false;
  }
}

export function memberBoundary(cwd: string, files: readonly string[]): InlineExtension {
  return {
    name: 'dusk-member-scope',
    hidden: true,
    factory(pi) {
      pi.on('tool_call', (event) => {
        if (!permittedDuringJob('member', cwd, files, event.toolName, event.input))
          return {
            block: true,
            reason: '仅允许只读检查及本工单声明的文件编辑。命令、代写或未声明的修改请报告主控。',
          };
      });
    },
  };
}
