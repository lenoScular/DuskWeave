import { isUuid } from './builtinAgents';
import { DUSK_CLUSTER_MEMBER_LIMIT } from './maxActiveCoworkers';

/** 已拆好的通用工单。writes 是要求交付的项目相对文件，缺省只读。 */
export interface DuskOrder {
  memberId: string;
  task: string;
  after?: string[];
  writes?: string[];
}
const readTools = new Set(['read', 'ls', 'find', 'grep', 'image_view', 'turn_recall']);
const writeTools = new Set(['edit', 'write', 'apply_patch']);
/** 与 worker 一起取原工具的子集，不能只做 UI 隐藏，避免后台命令、MCP 或脚本越出声明范围。 */
export function jobToolNames(allowed: readonly string[], files: readonly string[]) {
  return allowed.filter(
    (name) => readTools.has(name) || (files.length > 0 && writeTools.has(name))
  );
}

export function isJobFiles(files: unknown): files is string[] {
  return (
    Array.isArray(files) &&
    files.length <= 16 &&
    files.every(
      (file) =>
        typeof file === 'string' &&
        file.length > 0 &&
        file.length <= 320 &&
        file.trim() === file &&
        !/^[@~]/u.test(file) &&
        !/[\\:*?"<>|\p{Cc}]/u.test(file) &&
        file
          .split('/')
          .every(
            (part) =>
              !!part &&
              !/[. ]$/.test(part) &&
              !/^\.git$/i.test(part) &&
              !/^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(part)
          )
    )
  );
}

export function parseDuskJobs(input: unknown): DuskOrder[] | null {
  if (!Array.isArray(input) || !input.length || input.length > DUSK_CLUSTER_MEMBER_LIMIT)
    return null;
  const members = new Set<string>(),
    paths: string[] = [];
  const orders: DuskOrder[] = [];
  for (const value of input as unknown[]) {
    if (
      !value ||
      typeof value !== 'object' ||
      Array.isArray(value) ||
      Object.keys(value).some((k) => !['memberId', 'task', 'after', 'writes'].includes(k)) ||
      !('memberId' in value) ||
      !isUuid(value.memberId) ||
      members.has(value.memberId) ||
      !('task' in value) ||
      typeof value.task !== 'string' ||
      !value.task.trim() ||
      value.task.length > 3000
    )
      return null;
    const order: DuskOrder = { memberId: value.memberId, task: value.task.trim() };
    if ('after' in value) {
      const ids = value.after;
      if (
        !Array.isArray(ids) ||
        !ids.length ||
        ids.length > members.size ||
        new Set(ids).size !== ids.length ||
        !ids.every((id) => members.has(id))
      )
        return null;
      order.after = [...ids];
    }
    if ('writes' in value) {
      if (!isJobFiles(value.writes)) return null;
      for (const file of value.writes) {
        const key = file.normalize('NFC').toLowerCase();
        if (paths.some((p) => key === p || key.startsWith(`${p}/`) || p.startsWith(`${key}/`)))
          return null;
        paths.push(key);
      }
      order.writes = [...value.writes];
    }
    members.add(order.memberId);
    orders.push(order);
  }
  return JSON.stringify(orders).length <= 24000 ? orders : null;
}
