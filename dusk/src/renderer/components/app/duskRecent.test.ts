import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  closeTabs,
  hideTaskLabel,
  type RecentTab,
  readHiddenTaskLabels,
  reconcileTabs,
  visibleTabs,
} from './duskRecent';

describe('暮色最近打开，而非最近活跃', () => {
  const open = (tabs: RecentTab[], id?: string) => reconcileTabs(tabs, id, () => 'project');
  it('顺序稳定、按访问回退、溢出可见，批量关闭不删除固定项', () => {
    let tabs: RecentTab[] = [];
    for (const id of ['a', 'b', 'c', 'd', 'b', 'd']) tabs = open(tabs, id);
    expect(tabs.map((t) => t.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(visibleTabs(tabs, 'd', 2).map((t) => t.id)).toEqual(['a', 'd']);
    expect(closeTabs(tabs, 'd', 'one').fallback).toBe('b');
    tabs[1].pinned = true;
    expect(closeTabs(tabs, 'c', 'others').tabs.map((t) => t.id)).toEqual(['b', 'c']);
    expect(closeTabs(tabs, 'a', 'right').tabs.map((t) => t.id)).toEqual(['a', 'b']);
    expect(closeTabs(tabs, 'b', 'one').tabs).toEqual(tabs);
  });
  it('视图按会话和所属项目隔离，关闭、移除和切换项目丢弃对应记录', () => {
    const a = open([], 'a');
    a[0].panel.width = 412;
    const b = open(a, 'b');
    expect(b[1].panel.width).toBeUndefined();
    expect(open(b, 'a')[0].panel.width).toBe(412);
    expect(open(closeTabs(b, 'a', 'one').tabs, 'a')[1].panel.width).toBeUndefined();
    expect(
      reconcileTabs(b, 'a', (k) => (k === 'a' ? 'changed' : undefined)).map((t) => t.panel.width)
    ).toEqual([undefined]);
    expect(open(b, 'b')).toBe(b);
  });
});

describe('任务标签收起偏好', () => {
  let values: Map<string, string>;

  beforeEach(() => {
    values = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('按会话持久化已收起的任务键，重复收起不重复写入，其他会话不受影响', () => {
    expect(readHiddenTaskLabels('session-a')).toEqual(new Set());

    hideTaskLabel('session-a', 'run-1/member-a');
    hideTaskLabel('session-a', 'run-1/member-a');
    hideTaskLabel('session-a', 'run-1/member-b');
    hideTaskLabel('session-b', 'run-2/member-a');

    expect(readHiddenTaskLabels('session-a')).toEqual(
      new Set(['run-1/member-a', 'run-1/member-b'])
    );
    expect(readHiddenTaskLabels('session-b')).toEqual(new Set(['run-2/member-a']));
    expect(JSON.parse(values.values().next().value as string)).toEqual({
      'session-a': ['run-1/member-a', 'run-1/member-b'],
      'session-b': ['run-2/member-a'],
    });
  });

  it('坏的本地数据和超长键不阻塞会话，恢复时只接受字符串数组', () => {
    values.set('dusk-hidden-task-labels-v1', '{not-json');
    expect(readHiddenTaskLabels('session-a')).toEqual(new Set());
    values.set(
      'dusk-hidden-task-labels-v1',
      JSON.stringify({ 'session-a': ['ok', 1, null], invalid: 'not-array' })
    );
    expect(readHiddenTaskLabels('session-a')).toEqual(new Set(['ok']));
    hideTaskLabel('session-a', 'x'.repeat(500));
    expect(readHiddenTaskLabels('session-a')).toEqual(new Set(['ok']));
  });
});
