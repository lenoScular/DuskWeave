import type { ProjectedMessage } from '@shared/types/agent';
import { describe, expect, it } from 'vitest';
import { nextDuskMemberActivity } from './duskMemberActivity';

describe('主会话成员动态', () => {
  it('显示真实工具和文件名，结算后显示复核而不是继续声称在执行', () => {
    const call: ProjectedMessage = {
      role: 'assistant',
      content: [
        { type: 'toolCall', id: 'read-1', name: 'read', arguments: { path: '/project/story.md' } },
      ],
    };
    const reading = nextDuskMemberActivity(undefined, call, 2, 9);
    expect(reading?.text).toBe('正在查阅 story.md');
    const done: ProjectedMessage = {
      role: 'toolResult',
      toolName: 'read',
      toolCallId: 'read-1',
      content: [{ type: 'text', text: '不显示工具正文' }],
    };
    const checked = nextDuskMemberActivity(reading, done, 3, 10);
    expect(checked?.text).toBe('已查阅 story.md，正在整理结果');
    expect(nextDuskMemberActivity(checked, call, 2, 9)).toBe(checked);
  });

  it('不投影内部思考、完整命令、工具输出或凭据', () => {
    expect(
      nextDuskMemberActivity(
        undefined,
        { role: 'assistant', content: [{ type: 'thinking', text: '私有信息' }] },
        2,
        4
      )
    ).toBeUndefined();
    const exec: ProjectedMessage = {
      role: 'assistant',
      content: [
        {
          type: 'toolCall',
          id: 'cmd',
          name: 'bash',
          arguments: { command: ' sensitive command ' },
        },
      ],
    };
    expect(nextDuskMemberActivity(undefined, exec, 2, 5)?.text).toBe('正在运行命令');
  });
});
