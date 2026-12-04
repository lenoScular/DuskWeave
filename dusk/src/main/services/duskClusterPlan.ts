export interface DuskAssignment {
  memberId: string;
  task: string;
}

export function parseDuskClusterPlan(
  text: string,
  memberIds: ReadonlySet<string>,
  limit: number
): DuskAssignment[] | null {
  if (text.length > 24_000) return null;
  try {
    const json = text.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1');
    const parsed: unknown = JSON.parse(json);
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !('assignments' in parsed) ||
      Object.keys(parsed).length !== 1 ||
      !Array.isArray(parsed.assignments) ||
      parsed.assignments.length > limit
    )
      return null;
    const seen = new Set<string>();
    const assignments: DuskAssignment[] = [];
    for (const row of parsed.assignments as unknown[]) {
      if (
        !row ||
        typeof row !== 'object' ||
        !('memberId' in row) ||
        !('task' in row) ||
        Object.keys(row).length !== 2 ||
        typeof row.memberId !== 'string' ||
        typeof row.task !== 'string'
      )
        return null;
      const task = row.task.trim();
      if (!task || task.length > 3_000 || !memberIds.has(row.memberId) || seen.has(row.memberId))
        return null;
      seen.add(row.memberId);
      assignments.push({ memberId: row.memberId, task });
    }
    return assignments;
  } catch {
    return null;
  }
}
