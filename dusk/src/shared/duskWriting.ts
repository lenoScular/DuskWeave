import { isUuid } from './builtinAgents';
import { DUSK_CLUSTER_MEMBER_LIMIT } from './maxActiveCoworkers';

/** 主控已拆好的工单。索引即顺序，最后一个名额留给可选指定的统稿人（指定后属于必要项）。 */
export interface DuskWriting {
  chapters: string[];
  review?: string;
  memberIds?: string[];
}

export function parseDuskWriting(input: unknown): DuskWriting | null {
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    Object.keys(input).some((key) => !['chapters', 'review', 'memberIds'].includes(key)) ||
    !('chapters' in input) ||
    !Array.isArray(input.chapters) ||
    !input.chapters.length ||
    input.chapters.length > DUSK_CLUSTER_MEMBER_LIMIT
  )
    return null;
  const chapters: string[] = [];
  for (const task of input.chapters) {
    if (
      typeof task !== 'string' ||
      !task.trim() ||
      task.length > 2000 ||
      chapters.includes(task.trim())
    )
      return null;
    chapters.push(task.trim());
  }
  const review = 'review' in input ? input.review : undefined;
  if (
    review !== undefined &&
    (typeof review !== 'string' || !review.trim() || review.length > 1400)
  )
    return null;
  const size = chapters.length + (review ? 1 : 0);
  if (size > DUSK_CLUSTER_MEMBER_LIMIT || chapters.join('').length + (review?.length ?? 0) > 12000)
    return null;
  const memberIds: string[] = [];
  if ('memberIds' in input) {
    if (!Array.isArray(input.memberIds) || input.memberIds.length !== size) return null;
    for (const id of input.memberIds) {
      if (!isUuid(id) || memberIds.includes(id)) return null;
      memberIds.push(id);
    }
  }
  return {
    chapters,
    ...(review ? { review: review.trim() } : {}),
    ...(memberIds.length ? { memberIds } : {}),
  };
}
