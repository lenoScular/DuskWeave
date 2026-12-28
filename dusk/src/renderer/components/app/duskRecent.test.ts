import { describe, expect, it } from 'vitest';
import { closeTabs, type RecentTab, reconcileTabs, visibleTabs } from './duskRecent';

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
