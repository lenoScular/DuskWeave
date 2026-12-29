import { describe, expect, it } from 'vitest';
import { jobToolNames, parseDuskJobs } from './duskJobs';
import { parseAgentControlToolRequest } from './types/agent';

const a = '8587263a-4cf8-4cb6-a5e8-dcb6a7378d82',
  b = '80ed2689-a9b3-4a73-9000-d02010000001';
const first = { memberId: a, task: '前端：确认标题一致', writes: ['src/app.ts'] };
const second = { memberId: b, task: '核对入口', after: [a] };
const base = { operation: 'dusk-cluster-delegate', clusterId: b, task: '按职责核对' };
describe('通用工单', () => {
  it('父会话召回只接受可核实的编号参数，不能传任意来源和文件', () => {
    const ok = { operation: 'dusk-parent-recall', range: '#0001–#0003' };
    expect(parseAgentControlToolRequest(ok)).toEqual(ok);
    for (const fields of [
      { session: 'other' },
      { source: 'parent' },
      { range: '1' },
      { range: '#2,3' },
      { range: '#2\n' },
      { path: '/a' },
    ])
      expect(parseAgentControlToolRequest({ ...ok, ...fields })).toBeNull();
  });
  it('只读工单不携带无效写工具和插件；写入工单只保留已授权文件工具', () => {
    const allowed = [
      'codemode',
      'read',
      'find',
      'apply_patch',
      'bash',
      'ImageGen',
      'turn_recall',
      'mcp_file',
      'task_stop',
    ];
    expect(jobToolNames(allowed, [])).toEqual(['read', 'find', 'turn_recall']);
    expect(jobToolNames(allowed, ['a.md'])).toEqual(['read', 'find', 'apply_patch', 'turn_recall']);
    expect(jobToolNames(['read'], ['x'])).toEqual(['read']);
  });
  it('只保留明确的角色、独立交付范围和拓扑依赖，允许没有写权限的辅助工单', () => {
    expect(parseDuskJobs([{ ...first, task: `  ${first.task} ` }, second])).toEqual([
      first,
      second,
    ]);
    const r = { ...base, jobs: [first, second], background: true };
    expect(parseAgentControlToolRequest(r)).toEqual(r);
    expect(parseAgentControlToolRequest({ ...base, background: true })).toBeNull();
    expect(parseAgentControlToolRequest({ ...r, writing: { chapters: ['一'] } })).toBeNull();
    expect(parseAgentControlToolRequest({ ...r, background: 'yes' })).toBeNull();
  });
  it('恶意路径、冲突、重复成员、无效依赖不能漏到派单层', () => {
    for (const value of [
      [],
      null,
      {},
      [first, first],
      [second, first],
      [{ ...first, tools: 'all' }],
      [{ ...first, task: ' ' }],
      [first, { ...second, after: [a, a] }],
      [first, { ...second, writes: ['src/APP.ts'] }],
      [first, { ...second, writes: ['src/app.ts/child'] }],
      [{ ...first, writes: ['src/文件', 'src/文件'] }],
      [{ ...first, task: 'a'.repeat(3001) }],
    ])
      expect(parseDuskJobs(value)).toBeNull();
    for (const file of [
      '/outside',
      '../x',
      './a',
      '~/.env',
      'src/../a',
      '@x',
      'src\\a',
      'D:/a',
      '.git/config',
      'dir/*',
      'a//b',
      'a/b.',
      '\u0000',
    ])
      expect(parseDuskJobs([{ ...first, writes: [file] }])).toBeNull();
  });
});
