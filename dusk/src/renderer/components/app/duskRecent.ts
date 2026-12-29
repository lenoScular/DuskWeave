export type ActivityTab = 'partners' | 'design' | 'files' | 'browser' | 'android' | 'work';
export type DesignView = 'list' | 'canvas' | 'vetta';
export type FilePanelPreview = {
  rel: string;
  name: string;
  mode: 'markdown' | 'text';
  owner?: { run: string; member: string };
};
export interface VettaPosition {
  id: string;
  canvas?: { x: number; y: number; zoom: number };
  selection?: string[];
  interaction?: boolean;
  frame?: string;
}

/** 随本窗口的标签释放。只记定位信息，不能保存正文、WebContents、引擎租约或审批框。 */
export interface PanelMemory {
  view?: ActivityTab | null;
  last?: ActivityTab;
  width?: number;
  browserTab?: string;
  preview?: FilePanelPreview;
  reader?: { rel: string; top: number; size: number };
  folders?: Set<string>;
  designView?: DesignView;
  design?: string;
  position?: VettaPosition;
  work?: { run: string; member?: string; notes: boolean };
  hiddenTasks?: Set<string>;
}

export interface RecentTab {
  id: string;
  project: string;
  pinned: boolean;
  visit: number;
  panel: PanelMemory;
}
export type CloseKind = 'one' | 'others' | 'right';

export function reconcileTabs(
  tabs: RecentTab[],
  active: string | undefined,
  project: (id: string) => string | undefined
) {
  const live = tabs.filter((t) => project(t.id) === t.project);
  const current = active && project(active);
  if (active && current) {
    const last = live.reduce((n, t) => Math.max(n, t.visit), 0);
    const index = live.findIndex((t) => t.id === active);
    if (index < 0)
      return [...live, { id: active, project: current, visit: last + 1, pinned: false, panel: {} }];
    if (live[index].visit !== last) {
      live[index] = { ...live[index], visit: last + 1 };
      return live;
    }
  }
  return tabs.length === live.length ? tabs : live;
}

export function tabOrder(tabs: RecentTab[]) {
  return [...tabs.filter((t) => t.pinned), ...tabs.filter((t) => !t.pinned)];
}
export function visibleTabs(tabs: RecentTab[], active: string, limit: number) {
  const order = tabOrder(tabs);
  const shown = order.slice(0, limit);
  const current = order.find((t) => t.id === active);
  if (current && !shown.includes(current) && shown.length) shown[shown.length - 1] = current;
  return shown;
}
export function closeTabs(tabs: RecentTab[], id: string, kind: CloseKind) {
  const order = tabOrder(tabs);
  const pos = order.findIndex((t) => t.id === id);
  const remove = new Set(
    order.filter(
      (t, i) =>
        pos >= 0 &&
        !t.pinned &&
        (kind === 'one' ? i === pos : kind === 'right' ? i > pos : i !== pos)
    )
  );
  const keep = tabs.filter((t) => !remove.has(t));
  return { tabs: keep, fallback: keep.toSorted((a, b) => b.visit - a.visit)[0]?.id };
}
