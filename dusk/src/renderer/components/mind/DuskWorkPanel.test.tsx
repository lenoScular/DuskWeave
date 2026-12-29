import type { DuskJob } from '@shared/duskFlow';
import type { AgentSessionCustomEntry } from '@shared/types/agent';
import { parseHTML } from 'linkedom';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { taskRows } from '../chat/duskTaskRows';
import { DuskWorkPanel } from './DuskWorkPanel';

vi.mock('../app/DuskRosterArt', () => ({ DuskStamp: () => null, useDuskArtLibrary: () => ({}) }));
vi.mock('../chat/Markdown', () => ({ Markdown: () => null }));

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
