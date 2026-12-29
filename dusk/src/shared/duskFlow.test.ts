import { expect, it } from 'vitest';
import * as flow from './duskFlow';

it('差异只包含改动原句，不拆开代理对，重复文字按唯一位置比较', () => {
  expect(flow.changedWords('前一段。\n🌔晚风。', '前一段。\n🌕春风。')).toEqual({
    before: '🌔晚',
    after: '🌕春',
  });
  expect(flow.changedWords('前后', '前之间后')).toEqual({ before: '', after: '之间' });
});

it('气泡只解析正文开头完整的单条模式标记，不删除用户文中的引用', () => {
  const raw = '文章提到【本条：主控直接写，不委托集群】\n下一句';
  expect(flow.directBody(flow.forDuskMode(raw, 'direct'))).toBe(raw);
  expect(flow.directBody(raw)).toBeUndefined();
  expect(flow.directBody(flow.directTag)).toBeUndefined();
});

it('一次性偏好不劫持斜杠、点名或普通自动消息', () => {
  expect(flow.forDuskMode('润色两句', 'direct')).toBe('【本条：主控直接写，不委托集群】\n润色两句');
  expect(flow.forDuskMode('写作', 'team')).toBe('【本条：分工协作】\n写作');
  for (const text of ['@代表 交付', '  ＠云深 你好', '/vetd', ' /compact', ''])
    expect(flow.forDuskMode(text, 'team')).toBe(text);
  expect(flow.forDuskMode('保持原话', 'auto')).toBe('保持原话');
});

it('按运行标识归并，同名集群多轮不串，旧日志不假造进度', () => {
  const make = (id: string, runId: string, phase: 'planning' | 'checking') => ({
    kind: 'dusk-cluster-note' as const,
    id,
    cluster: '文稿组',
    speaker: '青禾',
    text: '更新',
    at: 12,
    stage: 'plan' as const,
    flow: { runId, phase, jobs: [] },
  });
  const items = [
    make('first', 'a', 'planning'),
    make('middle', 'b', 'planning'),
    make('last', 'a', 'checking'),
  ];
  expect(
    flow.latestFlows([...items, { ...items[0], flow: undefined }]).map((row) => row.id)
  ).toEqual(['last', 'middle']);
});
