import { useState, type ReactNode } from 'react';
import { useWorkspace } from '../frames/_layout';
import { TeamMemory } from './TeamMemory';
import './mind.css';

export function WorkTabs({ children, progress, startMemory = false }: {
  children: ReactNode; progress?: ReactNode; startMemory?: boolean;
}) {
  const { session, sessions, parties, chatModelFor, leader } = useWorkspace();
  const [view, setView] = useState(startMemory ? '协作记忆' : progress ? '分工进度' : '目标与笔记');
  const current = view === '分工进度' && !progress ? '目标与笔记' : view;
  const tabs = progress ? ['分工进度', '目标与笔记', '协作记忆'] : ['目标与笔记', '协作记忆'];
  const model = chatModelFor(leader);
  const groups = parties.filter(p => p.kind === 'cluster' && session.party.includes(p.id)).map(p => ({
    id: p.id, name: p.name,
    members: p.members.slice(1).flatMap(m => m.key ? [{ id: m.key, name: m.name }] : []),
  }));
  return <>
    <div role="group" aria-label="工作状态视图" className="mx-4 mt-4 flex gap-1 rounded-xl bg-raised p-1 text-xs text-muted">
      {tabs.map(tab => <button key={tab} aria-pressed={current === tab} onClick={() => setView(tab)}
        className="min-w-0 flex-1 rounded-lg px-1 py-1.5 aria-pressed:bg-panel aria-pressed:font-semibold aria-pressed:text-primary">{tab}</button>)}
    </div>
    {current === '协作记忆' ? <TeamMemory groups={groups} project={session.folderId} provider={model?.service} model={model?.name} source={session.id} sessions={sessions} />
      : current === '分工进度' ? progress : children}
  </>;
}
