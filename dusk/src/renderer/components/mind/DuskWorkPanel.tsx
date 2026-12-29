import {
  changedWords,
  type DuskProof,
  latestFlows,
  phaseLabels,
  proofLabels,
} from '@shared/duskFlow';
import type { AgentSessionCustomEntry } from '@shared/types/agent';
import { ArrowRight, CheckCircle2, Clock3, GitFork, MessageSquareText } from 'lucide-react';
import { useMemo, useState } from 'react';
import { DuskStamp, useDuskArtLibrary } from '../app/DuskRosterArt';
import type { PanelMemory } from '../app/duskRecent';
import { taskJobLabel } from '../chat/duskTaskRows';
import { Markdown } from '../chat/Markdown';
import { type ReadingActions, ReadingLinks } from './ManuscriptReader';
import { readingList } from './manuscript';
import { TeamMemoryPanel } from './TeamMemoryPanel';
import { WorkState } from './WorkState';

export function DuskWorkPanel({
  id,
  memory,
  entries,
  onMemory,
  reading,
}: {
  id: string;
  memory: PanelMemory;
  entries?: readonly AgentSessionCustomEntry[];
  onMemory?: () => void;
  reading?: ReadingActions;
}) {
  const flows = useMemo(() => latestFlows(entries ?? []), [entries]);
  const [selected, setSelected] = useState(memory.work);
  const [team, setTeam] = useState(false);
  const current = flows.find((e) => e.flow.runId === selected?.run) ?? flows[0];
  const goals = !current || selected?.notes;
  const tabs = (
    <div className="dm px-4 pt-4">
      <div className="dm-tabs">
        {current && (
          <button
            type="button"
            aria-pressed={!goals && !team}
            onClick={() => select(current.flow.runId, false, focus?.memberId)}
          >
            <GitFork />
            分工进度
          </button>
        )}
        <button
          type="button"
          aria-pressed={!!goals && !team}
          onClick={() =>
            current ? select(current.flow.runId, true, focus?.memberId) : setTeam(false)
          }
        >
          目标与笔记
        </button>
        <button type="button" aria-pressed={team} onClick={() => setTeam(true)}>
          协作记忆
        </button>
      </div>
    </div>
  );
  const notes = goals && (
    <div hidden={team}>
      <WorkState id={id} onMemory={onMemory} />
    </div>
  );
  const records = team && <TeamMemoryPanel key={id} id={id} run={current?.flow.runId} />;
  if (!current)
    return (
      <>
        {tabs}
        {notes}
        {records}
      </>
    );
  const { runId, phase, jobs } = current.flow;
  const waiting = jobs.filter((j) => !j.optional && ['waiting', 'running'].includes(j.status));
  const focus = jobs.find((j) => j.memberId === selected?.member) ?? waiting[0] ?? jobs[0];
  const chapters = readingList(entries ?? [], runId);
  const chapter = chapters.find((c) => c.member === focus?.memberId);
  const finished = current.stage === 'review' || current.stage === 'error';
  const evidence = (entries ?? []).flatMap((e) =>
    e.kind === 'dusk-cluster-note' && e.flow?.runId === runId && e.proof
      ? [{ ...e.proof, id: e.id }]
      : []
  );
  const lead = evidence.findLast((p) => p.memberId === runId);
  const delivered =
    finished && phase === 'accepted' && (lead?.kind === 'lead_pass' || lead?.kind === 'manual');
  function select(run: string, notes: boolean, member?: string) {
    setTeam(false);
    const next = { run, notes, member };
    memory.work = next;
    setSelected(next);
  }
  return (
    <>
      {tabs}
      {notes}
      {records}
      {!team && !goals && (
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
              {phase === 'error' && !jobs.length
                ? '分工失败'
                : delivered && lead?.kind === 'lead_pass'
                  ? '主控复核通过'
                  : phaseLabels[phase]}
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
              {reading && chapter && <ReadingLinks actions={reading} chapter={chapter} />}
              {reading &&
                chapters
                  .filter((c) => focus.after.includes(c.member))
                  .map((c) => (
                    <div key={c.member} className="dm-rule">
                      <small>前置依据 · {c.job.name}</small>
                      <ReadingLinks actions={reading} chapter={c} />
                    </div>
                  ))}
              <Manuscript
                key={`${runId}/${focus.memberId}`}
                records={evidence.filter((p) => p.memberId === focus.memberId)}
                delivered={delivered}
              />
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
              {evidence.length > 0 && (
                <>
                  <h3>逐项验收</h3>
                  {jobs
                    .filter((j) => !j.optional)
                    .map((j) => {
                      const last = evidence.findLast(
                        (p) =>
                          p.memberId === j.memberId &&
                          ['accepted', 'needs_revision', 'needs_clarification'].includes(p.kind)
                      );
                      return (
                        <button
                          className="dm-item w-full text-left"
                          key={j.memberId}
                          type="button"
                          onClick={() => select(runId, false, j.memberId)}
                        >
                          {j.name} · {last ? proofLabels[last.kind] : '未取得结论'}
                        </button>
                      );
                    })}
                  {lead && (
                    <p className="dm-note mt-2">
                      <b>{proofLabels[lead.kind]}</b> · {lead.body}
                    </p>
                  )}
                </>
              )}
              {phase === 'accepted' && !lead && (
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

function Manuscript({
  records,
  delivered,
}: {
  records: (DuskProof & { id: string })[];
  delivered: boolean;
}) {
  const draft = records.find((p) => p.kind === 'draft');
  const revision = records.find((p) => p.kind === 'revision');
  const diff = draft && revision ? changedWords(draft.body, revision.body) : undefined;
  const final = delivered && (revision ?? draft);
  return (
    <>
      {records.map((p) => (
        <details className="mt-2 border-t pt-2" key={p.id}>
          <summary className="cursor-pointer">{proofLabels[p.kind]}</summary>
          <p className="max-h-72 overflow-auto whitespace-pre-wrap wrap-anywhere select-text py-2">
            {p.body}
          </p>
        </details>
      ))}
      {diff && (
        <div className="dm-note mt-2 whitespace-pre-wrap wrap-anywhere">
          <p>
            修改前　<del className="text-destructive">{diff.before || '（新增）'}</del>
          </p>
          <p>
            修改后　<ins className="text-primary">{diff.after || '（删除）'}</ins>
          </p>
        </div>
      )}
      {final && (
        <details className="mt-2 border-t pt-2">
          <summary className="cursor-pointer font-medium">定稿 · {revision ? 'v2' : 'v1'}</summary>
          <p className="max-h-80 overflow-auto whitespace-pre-wrap wrap-anywhere select-text py-2">
            {final.body}
          </p>
        </details>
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
              {taskJobLabel(job.status, finished)}
            </span>
          </button>
        );
      })}
    </div>
  );
}
