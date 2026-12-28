import { jobLabels, latestFlows, phaseLabels } from '@shared/duskFlow';
import type { AgentSessionCustomEntry } from '@shared/types/agent';
import { ArrowRight, CheckCircle2, Clock3, GitFork, MessageSquareText } from 'lucide-react';
import { useMemo, useState } from 'react';
import { DuskStamp, useDuskArtLibrary } from '../app/DuskRosterArt';
import type { PanelMemory } from '../app/duskRecent';
import { Markdown } from '../chat/Markdown';
import { WorkState } from './WorkState';

export function DuskWorkPanel({
  id,
  memory,
  entries,
  onMemory,
}: {
  id: string;
  memory: PanelMemory;
  entries?: readonly AgentSessionCustomEntry[];
  onMemory?: () => void;
}) {
  const flows = useMemo(() => latestFlows(entries ?? []), [entries]);
  const [selected, setSelected] = useState(memory.work);
  const current = flows.find((e) => e.flow.runId === selected?.run) ?? flows[0];
  const notes = <WorkState id={id} onMemory={onMemory} />;
  if (!current) return notes;
  const { runId, phase, jobs } = current.flow;
  const waiting = jobs.filter((j) => !j.optional && ['waiting', 'running'].includes(j.status));
  const focus = jobs.find((j) => j.memberId === selected?.member) ?? waiting[0] ?? jobs[0];
  const goals = selected?.notes ?? false;
  const finished = current.stage === 'review' || current.stage === 'error';
  function select(run: string, notes: boolean, member?: string) {
    const next = { run, notes, member };
    memory.work = next;
    setSelected(next);
  }
  return (
    <>
      <div className="dm px-4 pt-4">
        <div className="dm-tabs">
          <button
            type="button"
            aria-pressed={!goals}
            onClick={() => select(runId, false, focus?.memberId)}
          >
            <GitFork />
            分工进度
          </button>
          <button
            type="button"
            aria-pressed={goals}
            onClick={() => select(runId, true, focus?.memberId)}
          >
            目标与笔记
          </button>
        </div>
      </div>
      {goals ? (
        notes
      ) : (
        <section className="dm dm-work p-4" aria-label="分工进度">
          {flows.length > 1 && (
            <select
              className="dm-field mb-3 w-full"
              aria-label="选择协作任务"
              value={runId}
              onChange={(e) => select(e.target.value, false)}
            >
              {flows.map((e) => (
                <option key={e.id} value={e.flow.runId}>
                  {e.cluster} · {new Date(e.at).toLocaleString()} · {phaseLabels[e.flow.phase]}
                </option>
              ))}
            </select>
          )}
          <div className="dm-row">
            <h3>{current.cluster}</h3>
            <span className="dm-pill ml-auto">
              {phase === 'error' && !jobs.length ? '分工失败' : phaseLabels[phase]}
            </span>
          </div>
          <p className="dm-note">
            {current.speaker} · 代表　{new Date(current.at).toLocaleTimeString()} 更新
          </p>
          {phase === 'planning' && current.stage === 'progress' && (
            <p className="dm-note" role="status">
              {current.text}
            </p>
          )}
          {jobs.length > 0 && (
            <Members
              jobs={jobs}
              focus={focus?.memberId}
              finished={finished}
              select={(member) => select(runId, false, member)}
            />
          )}
          {focus && (
            <div className="dm-box mt-3">
              <h3>{focus.name} · 分工</h3>
              <p className="mt-1 whitespace-pre-wrap">{focus.task}</p>
              {!!focus.after.length && (
                <small className="mt-2 flex items-center gap-1">
                  {focus.after.map((id) => jobs.find((j) => j.memberId === id)?.name).join('、')}
                  <ArrowRight /> {focus.name}
                </small>
              )}
              {focus.optional && <p className="dm-note">必要项齐备时截止，晚到不改定稿。</p>}
            </div>
          )}
          {finished ? (
            <div className="dm-box mt-3">
              <h3>
                <MessageSquareText />
                {phase === 'error' && !jobs.length
                  ? '未启动成员'
                  : phase === 'direct'
                    ? '代表自答 · 无成员验收'
                    : '代表反馈'}
              </h3>
              <div className="my-2">
                <Markdown text={current.text} />
              </div>
              {phase === 'accepted' && (
                <small>仅表示代表验收。主控是否已复核，以主控实际回复为准。</small>
              )}
            </div>
          ) : (
            <p className="dm-note" role="status">
              {waiting.length
                ? `等待必要回执：${waiting.map((j) => j.name).join('、')}`
                : phaseLabels[phase]}
              。以最近回报为准。
            </p>
          )}
        </section>
      )}
    </>
  );
}

function Members({
  jobs,
  focus,
  finished,
  select,
}: {
  jobs: import('@shared/duskFlow').DuskJob[];
  focus?: string;
  finished: boolean;
  select: (id: string) => void;
}) {
  const art = useDuskArtLibrary();
  return (
    <div className="grid gap-1.5">
      {jobs.map((job) => {
        const done = job.status === 'ready_for_review';
        const running = !finished && (job.status === 'waiting' || job.status === 'running');
        return (
          <button
            type="button"
            key={job.memberId}
            className="dm-item dm-member-job"
            aria-pressed={job.memberId === focus}
            onClick={() => select(job.memberId)}
          >
            <DuskStamp card={{ id: job.memberId, name: job.name }} library={art} />
            <b className="truncate" title={job.name}>
              {job.name}
            </b>
            <span className="flex min-w-0 flex-1 items-center gap-1.5 text-muted-foreground">
              <span
                className={`h-px min-w-0 flex-1 border-t ${job.optional ? 'border-dashed' : ''}`}
              />
              <small className="shrink-0">{job.optional ? '可选' : '必要'}</small>
              <span
                className={`h-px min-w-0 flex-1 border-t ${job.optional ? 'border-dashed' : ''}`}
              />
            </span>
            <span className="inline-flex shrink-0 items-center gap-1">
              {done ? <CheckCircle2 /> : running && <Clock3 />}
              {jobLabels[job.status]}
            </span>
          </button>
        );
      })}
    </div>
  );
}
