import { type MindRow, type MindSnapshot, searchMind } from '@shared/mind';

type Rule = { id: string; text: string; prior?: string };
export function versionDiff(previous: Rule[], current: Rule[]) {
  const changes: { type: string; before?: string; after?: string }[] = [];
  for (const r of current) {
    if (previous.some((v) => v.id === r.id)) continue;
    const old = previous.find((v) => r.prior === v.id || v.prior === r.id);
    changes.push(
      old ? { type: '修订', before: old.text, after: r.text } : { type: '新增', after: r.text }
    );
  }
  for (const r of previous)
    if (!current.some((v) => r.id === v.id || r.prior === v.id || v.prior === r.id))
      changes.push({ type: '移除', before: r.text });
  return changes;
}

/** 不建跨项目全文索引。逐场往返已授权的 history，至多保留 100 条摘录。 */
export async function searchProject(
  sessions: MindSnapshot['sessions'],
  query: string,
  load: (source: string) => Promise<MindRow[]>,
  signal: AbortSignal
) {
  const matches: { source: string; title: string; no: number; snippet: string; rowId: string }[] =
    [];
  let unavailable = 0;
  for (const session of sessions) {
    if (signal.aborted || !query.trim()) break;
    try {
      const rows = await load(session.id);
      if (signal.aborted) break;
      for (const r of searchMind(rows, query)) {
        const start = Math.max(0, r.text.toLowerCase().indexOf(query.trim().toLowerCase()) - 40);
        matches.push({
          source: session.id,
          title: session.title,
          no: r.no,
          rowId: r.id,
          snippet: (start ? '…' : '') + r.text.slice(start, start + 164),
        });
        if (matches.length === 100) return { matches, unavailable, limited: true };
      }
    } catch {
      unavailable++;
    }
  }
  return { matches, unavailable, limited: false };
}
