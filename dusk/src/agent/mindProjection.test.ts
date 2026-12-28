import { convertToLlm, SessionManager } from '@earendil-works/pi-coding-agent';
import { emptyMind, parseMindRequest, searchMind } from '@shared/mind';
import { describe, expect, it } from 'vitest';
import { estimateMessageTokens } from './ensoCompact/budget';
import { applyMind, planMind, recallMind } from './mindProjection';

function conversation() {
  const m = SessionManager.inMemory();
  const ask = (content: string) => m.appendMessage({ role: 'user', content, timestamp: 1 });
  const answer = (text: string) =>
    m.appendMessage({
      role: 'assistant',
      timestamp: 2,
      content: [{ type: 'text', text }],
      stopReason: 'stop',
    } as never);
  const first = ask('重复的问题');
  m.appendMessage({
    role: 'assistant',
    content: [
      { type: 'thinking', thinking: '隐藏思考' },
      { type: 'toolCall', id: '1', name: 'read', arguments: {} },
    ],
    stopReason: 'toolUse',
    timestamp: 1,
  } as never);
  m.appendMessage({
    role: 'toolResult',
    toolCallId: '1',
    toolName: 'read',
    content: [{ type: 'text', text: '工具内部返回'.repeat(400) }],
    isError: false,
    timestamp: 2,
  });
  const end = answer('重要决定');
  const next = ask('重复的问题');
  answer('保持原文');
  return { m, ask, answer, first, end, next };
}

describe('会话记忆来源', () => {
  it('分支空号不参与摘要的编号范围，投影视图标题只使用第一行', () => {
    const { m, first, ask, answer } = conversation();
    const state = emptyMind('p');
    m.branch(first);
    answer('新的分支');
    ask('当前轮\n正文细节');
    const p = planMind(m, state);
    state.folds = [{ key: p.groups[0].key, state: 'applied', summary: '新决定', refs: [1, 5] }];
    const input = applyMind(m, state, p.visible)[0];
    expect(input.role === 'user' && input.content).toContain('#0001、#0005');
    expect(p.groups[1].title).toBe('当前轮');
    expect(() => recallMind(m, state, '#0001-#0005')).toThrow();
  });
  it('草稿不计为节省，应用后投影与请求副本一致，工具占用不算作消息正文', () => {
    const { m } = conversation();
    const state = emptyMind('p');
    const raw = planMind(m, state).groups[0];
    state.folds = [{ key: raw.key, state: 'draft', summary: '保留决定', refs: [1, 2, 2, 4, 77] }];
    const draft = planMind(m, state).groups[0];
    expect(draft.projected).toBe(raw.tokens);
    expect(draft.after).toBeLessThan(draft.tokens);
    expect(draft.refs).toEqual([1, 2]);
    expect(draft.toolTokens).toBeGreaterThan(300);
    state.folds[0].state = 'applied';
    const projected = planMind(m, state);
    const wire = applyMind(m, state, projected.visible);
    expect(projected.groups[0].projected).toBe(estimateMessageTokens(wire[0]));
    expect(projected.groups.reduce((sum, g) => sum + g.projected!, 0)).toBe(
      wire.reduce((sum, x) => sum + estimateMessageTokens(x), 0)
    );
  });
  it('整窗摘要采用 Pi 封装的真实大小，不继承旧分段的依据，合并区间不能跨过整窗边界', () => {
    const { m, next, ask } = conversation();
    const state = emptyMind('p');
    ask('另一轮');
    const keys = planMind(m, state)
      .groups.slice(0, 2)
      .map((g) => g.key);
    m.appendCompaction('窗口压缩', next, 7000);
    state.bundles = [keys];
    const p = planMind(m, state);
    expect(p.groups.map((g) => g.kind)).toEqual(['native', 'eligible', 'recent']);
    expect(p.groups[0].projected).toBe(estimateMessageTokens(convertToLlm(p.visible)[0]));
    state.folds = [{ key: keys[0], state: 'applied', summary: '失效分段', refs: [2] }];
    expect(planMind(m, state).groups[0].refs).toEqual([]);
  });
  it('一对一替换和删除都不能冒充原文，不覆盖已改写内容，已移除的消息不会被按号查回', () => {
    const { m, first, end } = conversation();
    const state = emptyMind('p');
    const segment = planMind(m, state).groups[0];
    state.folds = [{ key: segment.key, state: 'applied', summary: '旧摘要', refs: [1] }];
    m.appendContextEdit(first, { content: '替代的文字' });
    let p = planMind(m, state);
    expect(p.groups[0].kind).toBe('excluded');
    expect(p.rows[0].visibility).toBe('edited');
    expect(p.spans).toEqual([]);
    expect(p.groups[0].refs).toEqual([]);
    expect(applyMind(m, state, p.visible)).toEqual(p.visible);
    expect(() => recallMind(m, state, '#1')).toThrow();
    m.appendContextEdit(end, null);
    p = planMind(m, state);
    expect(p.rows[1].visibility).toBe('omitted');
    expect(p.groups[0].projected).toBe(
      p.visible.slice(0, 3).reduce((n, m) => n + estimateMessageTokens(m), 0)
    );
    expect(JSON.stringify(p.rows)).not.toContain('替代的文字');
  });
  it('一轮被全部移除后投影为零；相同跨度的空白摘要不能获得回查权限', () => {
    const { m, next } = conversation();
    const state = emptyMind('p');
    const original = planMind(m, state);
    state.folds = [{ key: original.groups[0].key, state: 'applied', summary: '  ', refs: [1] }];
    expect(planMind(m, state).groups[0].kind).toBe('eligible');
    m.appendContextEdit(next, null);
    m.appendContextEdit(original.rows.at(-1)!.id, null);
    expect(planMind(m, state).groups[1]).toMatchObject({ kind: 'excluded', projected: 0 });
  });
  it('恢复时 Pi 在轮间追加系统消息，旧轮仍按原编号压缩，合并段不跨错工具或覆盖后续消息', () => {
    const { m, end, ask, answer } = conversation();
    const state = emptyMind('p');
    const originalKey = planMind(m, state).groups[0].key;
    m.branch(end);
    m.appendMessage({ role: 'system', content: '工具声明变更', timestamp: 3 });
    ask('新问题');
    answer('新决定');
    ask('保留最后一轮');
    const visible = m.buildSessionProjection().messages.filter((msg) => msg.role !== 'system');
    const keys = planMind(m, state)
      .groups.slice(0, 2)
      .map((g) => g.key);
    expect(keys[0]).toBe(originalKey);
    state.folds = [{ key: originalKey, summary: '恢复前结论', refs: [2], state: 'applied' }];
    const out = applyMind(m, state, visible);
    expect(JSON.stringify(out)).not.toContain('工具内部返回');
    expect(JSON.stringify(out)).toContain('恢复前结论');
    expect(out.slice(1)).toEqual(visible.slice(-3));
    state.folds = [];
    state.bundles = [keys];
    const merged = planMind(m, state).groups[0];
    expect(merged.kind).toBe('eligible');
    state.folds = [{ key: merged.key, summary: '两轮结论', refs: [2], state: 'applied' }];
    const combined = applyMind(m, state, visible);
    expect(combined).toHaveLength(2);
    expect(JSON.stringify(combined)).toContain('两轮结论');
    expect(combined.at(-1)).toEqual(visible.at(-1));
    expect(m.getBranch().some((e) => e.type === 'message' && e.message.role === 'system')).toBe(
      true
    );
  });

  it('按号回查仅限本分支已压缩的可读原文，限制范围并屏蔽工具与思考', () => {
    const { m } = conversation();
    const state = emptyMind('p');
    expect(() => recallMind(m, state, '#0001')).toThrow();
    state.folds = [
      { key: planMind(m, state).groups[0].key, state: 'applied', summary: '确认', refs: [1] },
    ];
    const value = recallMind(m, state, '#0001-#0002');
    expect(value).toContain('重复的问题');
    expect(value).toContain('重要决定');
    expect(value).not.toMatch(/隐藏思考|工具内部返回/);
    for (const s of ['#0003', '#0001-#0003', '#1-#100', '#7/#1', '#0', '#2-#1', '#?'])
      expect(() => recallMind(m, state, s)).toThrow();
  });
  it('连续多个完整轮合并为一个区间，只发一次摘要；锁定中间轮使合并失效', () => {
    const { m, ask } = conversation();
    ask('最新轮');
    const data = emptyMind('p');
    const plan = planMind(m, data);
    const keys = plan.groups.slice(0, 2).map((g) => g.key);
    data.bundles = [keys];
    const merged = planMind(m, data);
    expect(merged.groups).toHaveLength(2);
    expect(merged.groups[0]).toMatchObject({ first: 1, last: 4 });
    data.folds.push({
      key: merged.groups[0].key,
      summary: '合并结论',
      refs: [1, 4],
      state: 'applied',
    });
    const out = applyMind(m, data, m.buildSessionProjection().messages);
    expect(out).toHaveLength(2);
    expect(JSON.stringify(out)).toContain('合并结论');
    data.pinned = [keys[1]];
    expect(planMind(m, data).groups).toHaveLength(3);
    expect(JSON.stringify(applyMind(m, data, m.buildSessionProjection().messages))).not.toContain(
      '合并结论'
    );
  });
  it('即使时间戳相同，角色相同，正文变动时也不替换原消息', () => {
    const { m } = conversation();
    const data = emptyMind('p');
    data.folds.push({
      key: planMind(m, data).groups[0].key,
      summary: '失效摘要',
      refs: [],
      state: 'applied',
    });
    const messages = m.buildSessionProjection().messages;
    messages[0] = { role: 'user', content: '新的上游上下文', timestamp: 1 };
    expect(applyMind(m, data, messages)).toEqual(messages);
  });
  it('只将完整的旧轮投影成摘要，不拆工具对，不写回原始历史', () => {
    const { m, first, next } = conversation();
    const data = emptyMind('p');
    const plan = planMind(m, data);
    expect(plan.rows.map((r) => r.no)).toEqual([1, 2, 3, 4]);
    expect(plan.rows.map((r) => r.id)).toContain(next);
    expect(JSON.stringify(plan.rows)).not.toMatch(/隐藏思考|工具内部返回/);
    expect(plan.groups.map((g) => g.kind)).toEqual(['eligible', 'recent']);
    expect(plan.groups[0].key).toContain(first);
    data.folds.push({
      key: plan.groups[0].key,
      summary: '已确认重要决定',
      refs: [2],
      state: 'applied',
    });
    const original = m.buildSessionProjection().messages;
    const out = applyMind(m, data, structuredClone(original));
    expect(out.map((x) => x.role)).toEqual(['user', 'user', 'assistant']);
    expect(JSON.stringify(out)).toContain('已确认重要决定');
    expect(JSON.stringify(out)).not.toContain('工具内部返回');
    expect(JSON.stringify(m.buildSessionProjection().messages)).toContain('工具内部返回');
    expect(applyMind(m, data, original.slice(1))).toEqual(original.slice(1));
    expect(planMind(m, data).groups.map((g) => g.kind)).toEqual(['summary', 'recent']);
  });
  it('回退不重编旧编号，失效摘要不复用；原生压缩后的历史不声称原文可见', () => {
    const { m, ask, answer, first, next } = conversation();
    const data = emptyMind('p');
    data.folds.push({
      key: planMind(m, data).groups[0].key,
      summary: '不应出现',
      state: 'applied',
      refs: [],
    });
    m.branch(first);
    answer('新分支');
    ask('后续问题');
    expect(planMind(m, data).rows.map((r) => r.no)).toEqual([1, 5, 6]);
    expect(JSON.stringify(applyMind(m, data, m.buildSessionProjection().messages))).not.toContain(
      '不应出现'
    );
    m.branch(next);
    m.appendCompaction('全局摘要', next, 7000);
    const plan = planMind(m, data);
    expect(plan.groups[0].kind).toBe('native');
    expect(plan.groups[0].summary).toBe('全局摘要');
    expect(searchMind(plan.rows, '#0001–#0002').map((r) => r.no)).toEqual([1, 2]);
    expect(searchMind(plan.rows, '#0020-#0001')).toHaveLength(0);
    expect(searchMind(plan.rows, '重复的')).toHaveLength(2);
  });
  it('目标、待办和已发布项目知识独立注入；不把草稿和未接受的建议送入', () => {
    const { m } = conversation();
    const data = emptyMind('p');
    data.work = {
      goal: '只做原型',
      locked: true,
      todos: [{ text: '核对按钮', done: false }],
      note: '重要经验',
    };
    data.knowledge = {
      version: 1,
      rules: [{ id: 'z', source: 'old', text: '不要自动重试', title: '旧会话', refs: [] }],
    };
    const original = m.buildSessionProjection().messages;
    const wire = JSON.stringify(applyMind(m, data, original));
    for (const text of ['只做原型', '核对按钮', '重要经验', '不要自动重试'])
      expect(wire).toContain(text);
    expect(JSON.stringify(original)).not.toContain('只做原型');
  });
  it('拒绝路径、篡改的摘要、越界定时任务和非法状态', () => {
    expect(parseMindRequest({ op: 'read', id: 'a' })).toBeTruthy();
    expect(parseMindRequest({ op: 'read', id: 'a', path: '/tmp' })).toBeNull();
    expect(parseMindRequest({ op: 'apply', id: 'a', key: 'b', summary: '替换' })).toBeNull();
    expect(
      parseMindRequest({ op: 'schedule', id: 'a', enabled: true, time: '25:00', idle: 0 })
    ).toBeNull();
    expect(parseMindRequest({ op: 'work', id: 'a', work: { goal: 1 } })).toBeNull();
  });
});
