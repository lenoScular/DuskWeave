import { latestFlows, phaseLabels, proofLabels } from '@shared/duskFlow';
import type { AgentSessionCustomEntry } from '@shared/types/agent';

export type TaskPosition = { run: string; member: string };
export function readingList(entries: readonly AgentSessionCustomEntry[], run: string) {
  const current = latestFlows(entries).find((e) => e.flow.runId === run);
  if (!current) return [];
  const evidence = entries.flatMap((e) =>
    e.kind === 'dusk-cluster-note' && e.flow?.runId === run && e.proof ? [e.proof] : []
  );
  const lead = evidence.findLast((p) => p.memberId === run);
  const final =
    current.stage === 'review' &&
    current.flow.phase === 'accepted' &&
    (lead?.kind === 'lead_pass' || lead?.kind === 'manual');
  return current.flow.jobs.flatMap((job) => {
    const rows = evidence.filter((p) => p.memberId === job.memberId);
    const first = rows.find((r) => r.kind === 'draft' || r.kind === 'report');
    if (!first) return [];
    const files = first.files ?? [];
    const draft =
      files.length === 1 && first.body.startsWith(`${files[0]}\n`)
        ? first.body.slice(files[0].length + 1)
        : first.body;
    const issue = rows.findLast((r) => r.kind === 'issue')?.body;
    const revision = rows.findLast((r) => r.kind === 'revision')?.body;
    const decision = rows.findLast((r) =>
      ['accepted', 'needs_revision', 'needs_clarification'].includes(r.kind)
    );
    const status = final
      ? first.kind === 'draft'
        ? '定稿'
        : '已验收'
      : current.flow.phase === 'accepted' && lead?.kind === 'lead_hold'
        ? '主控未通过'
        : phaseLabels[current.flow.phase];
    return [
      {
        run,
        member: job.memberId,
        job,
        files,
        draft,
        revision,
        issue,
        status,
        final,
        isChapter: first.kind === 'draft',
        decision: decision ? `${proofLabels[decision.kind]} · ${decision.body}` : '等待逐项验收',
        lead: lead?.body,
      },
    ];
  });
}
export type Chapter = ReturnType<typeof readingList>[number];

export function fileChapter(
  entries: readonly AgentSessionCustomEntry[],
  rel: string,
  body?: string,
  owner?: TaskPosition
) {
  for (const e of latestFlows(entries)) {
    if (owner && owner.run !== e.flow.runId) continue;
    const chapter = readingList(entries, e.flow.runId).find(
      (c) => c.files.includes(rel) && (!owner || c.member === owner.member)
    );
    if (chapter)
      return {
        ...chapter,
        exact:
          chapter.isChapter &&
          chapter.files.length === 1 &&
          body !== undefined &&
          chapter.draft === body,
      };
  }
}

/** 差异按码点比较，禁止用同名段落或猜测匹配的位置作核对依据。 */
export function markedPassage(
  draft: string,
  revision: string | undefined,
  issue: string | undefined,
  showNew: boolean
) {
  if (revision !== undefined && revision !== draft) {
    const before = Array.from(draft),
      after = Array.from(revision),
      selected = showNew ? after : before;
    let l = 0,
      r = 0;
    const n = Math.min(before.length, after.length);
    while (l < n && before[l] === after[l]) l++;
    while (l + r < n && before.at(-1 - r) === after.at(-1 - r)) r++;
    return [
      selected.slice(0, l).join(''),
      selected.slice(l, selected.length - r).join(''),
      selected.slice(selected.length - r).join(''),
    ];
  }
  const quote = issue?.match(/\n原句：([\s\S]+)\n仅补派原主笔处理这处。$/)?.[1];
  if (!quote) return;
  const i = draft.indexOf(quote);
  if (i < 0 || draft.lastIndexOf(quote) !== i) return;
  return [draft.slice(0, i), quote, draft.slice(i + quote.length)];
}
