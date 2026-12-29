import type { DuskJob } from '@shared/duskFlow';
import { emptyMind } from '@shared/mind';
import type { TeamRequest, TeamSnapshot } from '@shared/teamMemory';
import type { AgentSessionCustomEntry } from '@shared/types/agent';
import { parseHTML } from 'linkedom';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { taskRows } from '../chat/duskTaskRows';
import { DuskWorkPanel } from './DuskWorkPanel';

vi.mock('../app/DuskRosterArt', () => ({ DuskStamp: () => null, useDuskArtLibrary: () => ({}) }));
vi.mock('../chat/Markdown', () => ({ Markdown: () => null }));

it('无历史工单时也能从工作状态审阅，只整理当前范围的草稿，确认后发布与遗忘', async () => {
  const { window: win, document } = parseHTML('<html><body><div id="app"></div></body></html>');
  const base = { source: 's', cluster: 'c', at: 100, draft: true, kind: 'delivery' as const };
  const data: TeamSnapshot = {
    scope: 'stamp',
    provider: 'A',
    project: 'p',
    model: 'model-A',
    clusters: [{ id: 'c', name: '创作组', members: [{ id: 'm', name: '拾径' }] }],
    items: [
      { ...base, id: 'd', text: '全书约定' },
      { ...base, id: 'extra', source: 'old', text: '不发送这一条' },
      { ...base, id: 'p', member: 'm', text: '个人交稿' },
    ],
  };
  const teamMemory = vi.fn(async (req: TeamRequest) => {
    if (req.op === 'dream') data.items[0] = { ...data.items[0], id: 'new', suggestion: '仅建议' };
    if (req.op === 'save')
      data.items[0] = {
        ...data.items[0],
        id: 'published',
        text: req.text,
        draft: false,
        suggestion: undefined,
      };
    if (req.op === 'forget') data.items = data.items.filter((i) => i.id !== req.key);
    return { ok: true, value: structuredClone(data) };
  });
  const mind = async () => ({ ok: true, value: { state: emptyMind('project'), rows: [] } });
  const onChanged = vi.fn((_callback: (projection: unknown) => void) => () => {});
  vi.stubGlobal('document', document);
  vi.stubGlobal(
    'window',
    Object.assign(win, {
      electronAPI: { agent: { mind, teamMemory }, sourceAuthority: { onChanged } },
    })
  );
  vi.stubGlobal('HTMLElement', win.HTMLElement);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const box = document.getElementById('app')!;
  const root = createRoot(box);
  async function click(label: string) {
    const el = Array.from(box.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === label
    );
    expect(el, label).toBeTruthy();
    await act(async () => el!.click());
  }
  try {
    await act(async () => root.render(createElement(DuskWorkPanel, { id: 's', memory: {} })));
    expect(teamMemory).not.toHaveBeenCalled();
    await click('协作记忆');
    expect(box.textContent).toContain('全书约定');
    expect(box.textContent).not.toContain('个人交稿');
    await click('AI 整理');
    expect(box.textContent).toContain('model-A');
    expect(teamMemory).toHaveBeenCalledOnce();
    expect(box.textContent).toContain('确认整理 2 条');
    await click('不发送这一条');
    await click('确认整理 1 条');
    expect(teamMemory).toHaveBeenLastCalledWith({
      op: 'dream',
      id: 's',
      scope: 'stamp',
      keys: ['d'],
    });
    expect(box.textContent).toContain('仅建议');
    expect(box.textContent).toContain('全书约定');
    await click('审阅');
    expect(teamMemory).toHaveBeenCalledTimes(2);
    await click('确认发布');
    expect(teamMemory).toHaveBeenLastCalledWith({
      op: 'save',
      id: 's',
      scope: 'stamp',
      key: 'new',
      kind: 'delivery',
      cluster: 'c',
      text: '仅建议',
    });
    await click('遗忘');
    expect(teamMemory).toHaveBeenCalledTimes(3);
    await click('确认遗忘');
    expect(teamMemory).toHaveBeenLastCalledWith({
      op: 'forget',
      id: 's',
      scope: 'stamp',
      key: 'published',
    });
    expect(box.textContent).not.toContain('仅建议');
    await click('审阅');
    expect(box.querySelector('textarea[aria-label="协作记忆内容"]')).toBeTruthy();
    data.items = data.items.filter((i) => i.source !== 'old');
    await act(async () =>
      onChanged.mock.calls.at(-1)?.[0]({
        conversations: [
          {
            conversationId: 's',
            projectId: 'p',
            lifecycle: 'ready',
            selection: { providerId: 'A', modelId: 'model-A' },
          },
        ],
      })
    );
    expect(box.textContent).not.toContain('不发送这一条');
    expect(box.querySelector('textarea[aria-label="协作记忆内容"]')).toBeFalsy();
    data.provider = 'B';
    data.items = [{ ...base, id: 'new-provider', text: '不同服务商的记忆' }];
    await act(async () =>
      onChanged.mock.calls.at(-1)?.[0]({
        conversations: [
          {
            conversationId: 's',
            projectId: 'p',
            lifecycle: 'ready',
            selection: { providerId: 'B', modelId: 'model-A' },
          },
        ],
      })
    );
    expect(box.textContent).toContain('不同服务商的记忆');
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});

it('中断后右栏与顶部一致，保留已提交项，未交稿和等前置的成员不再显示仍在工作', () => {
  const states: DuskJob['status'][] = ['ready_for_review', 'running', 'waiting'];
  const jobs = states.map((status, i) => ({
    memberId: String(i),
    name: `成员${i}`,
    status,
    task: `任务${i}`,
    optional: false,
    after: i === 2 ? ['0', '1'] : [],
  }));
  const labels = (stage: 'progress' | 'error') => {
    const entries: AgentSessionCustomEntry[] = [
      {
        id: 'event',
        kind: 'dusk-cluster-note',
        speaker: '代表',
        cluster: '写作',
        at: 1,
        stage,
        text: '分章',
        flow: { runId: 'run', phase: stage === 'error' ? 'error' : 'working', jobs },
      },
    ];
    const html = renderToStaticMarkup(
      createElement(DuskWorkPanel, { id: 'test', memory: {}, entries })
    );
    const rows = parseHTML(html).document.querySelectorAll('.dm-member-job');
    const panel = Array.from(rows, (r) => r.lastElementChild?.textContent);
    expect(panel).toEqual(
      taskRows('test', entries, [], new Set())
        .slice(1)
        .map((r) => r.label)
    );
    return panel;
  };
  expect(labels('progress')).toEqual(['已提交', '处理中', '等待前置']);
  expect(labels('error')).toEqual(['已提交', '已中断', '已中断']);
});
