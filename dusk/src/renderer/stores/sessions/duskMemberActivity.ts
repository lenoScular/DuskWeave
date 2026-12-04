import type { ProjectedMessage } from '@shared/types/agent';

export interface DuskMemberActivity {
  text: string;
  seq: number;
  index: number;
  call?: { id: string; name: string; file: string };
}

const actions: Record<string, readonly [string, string]> = {
  read: ['查阅', '查阅'],
  grep: ['检索', '检索'],
  find: ['查找文件', '查找文件'],
  ls: ['查看目录', '查看目录'],
  edit: ['修改', '修改'],
  write: ['写入', '写入'],
  apply_patch: ['应用补丁', '应用补丁'],
  ImageGen: ['生成图片', '生成图片'],
  bash: ['运行命令', '运行命令'],
  powershell: ['运行命令', '运行命令'],
  web_search: ['搜索资料', '搜索资料'],
  web_fetch: ['查阅网页', '查阅网页'],
  codemode: ['运行工具', '运行工具'],
  task_output: ['查看后台任务结果', '查看后台任务结果'],
};

function action(name: string) {
  return Object.hasOwn(actions, name) ? actions[name] : ['使用工具', '使用工具'];
}

function filename(name: string, args: unknown): string {
  if (
    !['read', 'edit', 'write'].includes(name) ||
    !args ||
    typeof args !== 'object' ||
    !('path' in args) ||
    typeof args.path !== 'string'
  )
    return '';
  const part = args.path.split(/[/\\]/).at(-1) ?? '';
  return part &&
    !/\s{2,}|[?=:]/u.test(part) &&
    ![...part].some((character) => character.charCodeAt(0) < 32)
    ? ` ${part.slice(0, 72)}`
    : '';
}

/** 不保留正文、路径前缀或工具参数。只是当前动作，不是新的会话消息。 */
export function nextDuskMemberActivity(
  previous: DuskMemberActivity | undefined,
  message: ProjectedMessage,
  index: number,
  seq: number
): DuskMemberActivity | undefined {
  if (previous && (seq <= previous.seq || index < previous.index)) return previous;
  if (message.role === 'toolResult' && message.toolName) {
    const call = previous?.call?.id === message.toolCallId ? previous?.call : undefined;
    const operation = action(message.toolName)[1] + (call?.file ?? '');
    return {
      index,
      seq,
      text: message.isError ? `${operation}未完成，等待下一步处理` : `已${operation}，正在整理结果`,
    };
  }
  if (message.role !== 'assistant') return previous;
  const tool = message.content.findLast((part) => part.type === 'toolCall');
  if (tool) {
    const file = filename(tool.name, tool.arguments);
    const text = `正在${action(tool.name)[0]}${file}`;
    if (previous?.index === index && previous.text === text && previous.call?.id === tool.id)
      return previous;
    return { index, seq, text, call: { id: tool.id, name: tool.name, file } };
  }
  if (message.content.some((part) => part.type === 'text' && part.text.trim())) {
    if (previous?.index === index && previous.text === '正在整理回执') return previous;
    return { index, seq, text: '正在整理回执' };
  }
  return previous;
}
