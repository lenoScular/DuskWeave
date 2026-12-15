import type { ContextOccupancy } from '@shared/types/agent';
import { describe, expect, it } from 'vitest';
import { contextGroups, mapLayout } from './contextMap';

const usage: ContextOccupancy = {
  used: 500,
  contextWindow: 2000,
  estimated: false,
  compactedMessageCount: 0,
  compactionModelMismatch: false,
  buckets: {
    system: 100,
    tools: 200,
    instructions: 50,
    skills: 50,
    reminders: 30,
    projectMemory: 0,
    conversation: 550,
    compaction: 20,
  },
};

describe('上下文矩形图', () => {
  it('worker 汇总过的尾部不与图内小项重复展示，点击分组可还原所属条目', () => {
    const tools = [
      { tag: 'more', name: 'other', n: 10, tokens: 100 },
      ...Array.from({ length: 8 }, (_, i) => ({ tag: '', name: `tool${i}`, tokens: 20 })),
    ];
    const tiles = mapLayout([{ fixed: true, kind: 'tools', tokens: 260, items: tools }], 240, 60);
    const others = tiles.filter((c) => c.item?.tag === 'more');
    expect(others).toHaveLength(1);
    expect(others[0].item?.n).toBe(10 + 8 - (tiles.length - 1));
    expect(others[0].members?.reduce((sum, i) => sum + i.tokens, 0)).toBe(others[0].tokens);
    expect(others[0].members).toContain(tools[0]);
  });

  it('旧快照：固定提示不包含临时提醒，分类估算高于已用时剩余面积仍以窗口实报为准', () => {
    const groups = contextGroups(usage);
    expect(groups.filter((g) => g.fixed).reduce((n, g) => n + g.tokens, 0)).toBe(400);
    expect(groups.find((g) => g.kind === 'reminders')?.tokens).toBe(30);
    expect(groups.find((g) => g.kind === 'chat')?.tokens).toBe(570);
    const cells = mapLayout(groups, 800, 200, usage.used / usage.contextWindow!);
    const free = cells.find((c) => c.kind === 'free');
    expect(free).toMatchObject({ x: 200, y: 0, w: 600, h: 200 });
    expect(cells.filter((c) => c.kind !== 'free').reduce((n, c) => n + c.tokens, 0)).toBe(1000);
    expect(mapLayout(groups, 800, 200).some((c) => c.kind === 'free')).toBe(false);
  });

  it('实际明细保留次数与完整路径；空桶不占位；小项可合并但不能丢失 Token', () => {
    const groups = contextGroups({
      ...usage,
      parts: [
        {
          kind: 'memory',
          tokens: 80,
          items: [
            { name: 'reminders', tag: 'reminder', tokens: 30 },
            { name: 'AGENTS.md', tag: 'project', tokens: 50 },
          ],
        },
        {
          kind: 'files',
          tokens: 200,
          items: [{ name: '/repo/src/file.ts', tag: 'read', tokens: 200 }],
        },
        {
          kind: 'results',
          tokens: 350,
          items: [{ name: 'bash', tag: 'result', tokens: 350, n: 75 }],
        },
        { kind: 'chat', tokens: 20, items: [{ name: 'summary', tag: 'compacted', tokens: 20 }] },
      ],
    });
    expect(groups.find((g) => g.kind === 'memory')?.items.map((i) => i.name)).toEqual([
      'AGENTS.md',
    ]);
    for (const width of [320, 870]) {
      const cells = mapLayout(groups, width, 180);
      expect(cells.find((c) => c.kind === 'results')?.item).toMatchObject({ name: 'bash', n: 75 });
      expect(cells.find((c) => c.kind === 'files')?.item?.name).toBe('/repo/src/file.ts');
      expect(cells.reduce((n, c) => n + c.w * c.h, 0)).toBeCloseTo(width * 180);
      for (const [idx, c] of cells.entries()) {
        expect(c.w * c.h).toBeGreaterThan(0);
        for (const b of cells.slice(idx + 1))
          expect(
            c.x + c.w <= b.x + 1e-6 ||
              b.x + b.w <= c.x + 1e-6 ||
              c.y + c.h <= b.y + 1e-6 ||
              b.y + b.h <= c.y + 1e-6
          ).toBe(true);
      }
    }
  });

  it('零容量、饱和、无明细和密集数据都可用', () => {
    expect(mapLayout([], 0, 200)).toEqual([]);
    expect(mapLayout([], 300, 100, 0)).toMatchObject([{ kind: 'free', w: 300 }]);
    const groups = contextGroups({
      ...usage,
      parts: [
        {
          kind: 'tools',
          tokens: 240,
          items: Array.from({ length: 24 }, (_, i) => ({ tag: '', name: `tool${i}`, tokens: 10 })),
        },
      ],
    });
    const cells = mapLayout(groups, 180, 100, 1.2);
    expect(cells.some((c) => c.kind === 'free')).toBe(false);
    expect(cells.filter((c) => c.kind === 'tools').length).toBeLessThan(24);
    expect(cells.filter((c) => c.kind === 'tools').reduce((n, c) => n + c.tokens, 0)).toBe(240);
  });
});
