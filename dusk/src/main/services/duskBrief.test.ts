import { emptyMind, type MindGroup, type MindRow } from '@shared/mind';
import { describe, expect, it } from 'vitest';
import { briefMaterial } from './duskBrief';

const source = (message: string): MindRow => ({
  role: 'user',
  tokens: 10,
  time: 1,
  id: 'p',
  text: message,
  group: 'g',
  no: 1,
});
const last: MindRow = { ...source('检查前端订单'), no: 3, id: 'now' };
const group: MindGroup = {
  kind: 'eligible',
  key: 'g',
  title: 't',
  tokens: 20,
  after: 18,
  refs: [],
  first: 1,
  last: 3,
};
const state = emptyMind('project');
describe('限定分工材料', () => {
  it('主会话里的项目文件、主控角色和系统包装不可冒充原始用户消息', () => {
    const original = {
      ...last,
      text: '<role>内部档案</role>\n\n本轮原话\n<mentioned-file path="a">不得传送的文件内容</mentioned-file>',
    };
    const brief = briefMaterial({ rows: [original], groups: [group] }, state, '只读核查', 'now');
    expect(brief?.text).toContain('本轮原话');
    expect(brief?.text).not.toMatch(/内部档案|不得传送的文件内容/);
  });
  it('保留长讨论中的约束，不夹带整篇历史或草稿；用户已经逐字写入总工单时不重复', () => {
    const huge = `${'重复内容'.repeat(600)}。注意：不要改动数据库。${'附录'.repeat(1500)}`;
    const brief = briefMaterial(
      { rows: [source(huge), last], groups: [{ ...group, summary: '未采用' }] },
      state,
      '用户原话：检查前端订单，任务如下',
      'now'
    );
    expect(brief?.text).toContain('不要改动数据库');
    expect(brief?.text).not.toMatch(/未采用|重复内容|检查前端订单|附录/);
  });
  it('不还原已退出投影的要求或内嵌通知，项目规则按需求挑选，不让无关材料淹没提问', () => {
    const snapshot = {
      ...state,
      knowledge: {
        version: 1,
        rules: [
          { id: '1', source: 's', title: '示例', text: '订单接口地址以 v2 为准', refs: [] },
          { id: '2', source: 's', title: '示例', text: '长篇小说设定示例', refs: [] },
        ],
      },
    };
    const brief = briefMaterial(
      { rows: [{ ...source('禁止换配色'), visibility: 'omitted' }, last], groups: [group] },
      snapshot,
      '检查订单接口',
      'now'
    );
    expect(brief?.text).toContain('订单接口地址');
    expect(brief?.text).not.toMatch(/禁止换配色|长篇小说设定/);
  });
  it('按任务级预算筛选；已发布规则和摘要均不能注入带凭据的原文', () => {
    const s = {
      ...state,
      knowledge: {
        version: 2,
        rules: Array.from({ length: 40 }, (_, i) => ({
          id: String(i),
          source: 's',
          title: 't',
          text: `要求 ${i}：必须检查 token=abcdefg123456；${'条目'.repeat(160)}`,
          refs: [],
        })),
      },
    };
    const input = briefMaterial({ rows: [last], groups: [group] }, s, '订单', 'now')!;
    expect(input.text.length).toBeLessThan(5500);
    expect(input.text).not.toContain('abcdefg123456');
  });
});
