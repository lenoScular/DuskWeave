import { describe, expect, it } from 'vitest';
import { parseVettaOpenIntent } from './DuskVettaDesign';

describe('当前会话的设计稿打开命令', () => {
  it.each([
    ['打开设计画布', ''],
    ['请在暮色里打开这个项目里的设计画板。', ''],
    ['加载 vetd', ''],
    ['打开设计画板，加载 dusk-workspace-light.vetd', 'dusk-workspace-light.vetd'],
    ['/vetd dusk/design/dusk-workspace-light.vetd', 'dusk/design/dusk-workspace-light.vetd'],
  ])('识别 %s', (input, expected) => {
    expect(parseVettaOpenIntent(input)).toBe(expected);
  });

  it.each(['为什么打不开设计画布？', '打开设计画布后帮我改成深色', '解释一下 /vetd'])(
    '保留普通聊天 %s',
    (input) => {
      expect(parseVettaOpenIntent(input)).toBeNull();
    }
  );
});
