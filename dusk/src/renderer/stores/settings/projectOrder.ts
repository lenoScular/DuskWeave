/**
 * 项目自定义排序的纯函数。顺序存渲染侧 localStorage(enso-project-order),
 * 是投影(authority projection)之上的展示层偏好:savedIds 命中的按其顺序,
 * 新项目按投影原序追加末尾,已删除项目的 id 自动失效。
 */

interface HasId {
  id: string;
}

/** 新项目默认放末尾，会话可选放最前。失效及重复的已存 id 忽略。不修改入参。 */
export function applyProjectOrder<T extends HasId>(
  projects: readonly T[],
  savedIds: readonly string[],
  newItems: 'first' | 'last' = 'last'
): T[] {
  const byId = new Map(projects.map((project) => [project.id, project]));
  const ordered: T[] = [];
  for (const id of savedIds) {
    const project = byId.get(id);
    if (project) {
      ordered.push(project);
      byId.delete(id);
    }
  }
  const rest = [...byId.values()];
  return newItems === 'first' ? [...rest, ...ordered] : [...ordered, ...rest];
}

/** 只在当前组的可见槽位之间重排，搜索/隐藏的项不随动；过期目标或顺序未变时不写偏好。 */
export function moveVisibleRow(
  all: readonly string[],
  visible: readonly string[],
  source: string,
  target: string,
  edge: 'before' | 'after'
): string[] | undefined {
  if (source === target) return;
  const slots = new Set(visible);
  const rows = all.filter((id) => slots.has(id));
  const from = rows.indexOf(source);
  if (from < 0) return;
  rows.splice(from, 1);
  const over = rows.indexOf(target);
  if (over < 0) return;
  const to = edge === 'before' ? over : over + 1;
  if (to === from) return;
  rows.splice(to, 0, source);
  let i = 0;
  return all.map((id) => (slots.has(id) ? rows[i++] : id));
}

/** 把 activeId 移动到 overId 当前的位置,返回移动后的完整 id 顺序(供落盘)。 */
export function moveProject<T extends HasId>(
  projects: readonly T[],
  savedIds: readonly string[],
  activeId: string,
  overId: string
): string[] {
  const ids = applyProjectOrder(projects, savedIds).map((project) => project.id);
  const from = ids.indexOf(activeId);
  const to = ids.indexOf(overId);
  if (from === -1 || to === -1 || from === to) return ids;
  ids.splice(from, 1);
  ids.splice(to, 0, activeId);
  return ids;
}

/** 置顶项目按 pinnedIds 顺序排前，其余保持原相对顺序。失效 id 忽略。不修改入参。 */
export function partitionPinnedProjects<T extends HasId>(
  projects: readonly T[],
  pinnedIds: readonly string[]
): { pinned: T[]; rest: T[] } {
  const byId = new Map(projects.map((project) => [project.id, project]));
  const pinned: T[] = [];
  const used = new Set<string>();
  for (const id of pinnedIds) {
    const project = byId.get(id);
    if (!project) continue;
    pinned.push(project);
    used.add(id);
  }
  return { pinned, rest: projects.filter((project) => !used.has(project.id)) };
}

/** 未置顶则插到最前，已置顶则移除。 */
export function togglePinnedProjectId(pinnedIds: readonly string[], id: string): string[] {
  return pinnedIds.includes(id) ? pinnedIds.filter((entry) => entry !== id) : [id, ...pinnedIds];
}

/** 两边都置顶则重排置顶序；两边都未置顶则重排项目序；跨越边界不排。 */
export function projectReorderScope(
  activeId: string,
  overId: string,
  pinnedIds: readonly string[]
): 'pinned' | 'order' | null {
  const activePinned = pinnedIds.includes(activeId);
  const overPinned = pinnedIds.includes(overId);
  if (activePinned && overPinned) return 'pinned';
  if (!activePinned && !overPinned) return 'order';
  return null;
}
