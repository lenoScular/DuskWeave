import { expect, it } from 'vitest';
import { parseTeamRequest } from './teamMemory';

it('只接受协作记忆的明确操作；拒绝伪造来源、身份、磁盘路径、模型及越界的整理范围', () => {
  const read = { op: 'read', id: 'a' };
  const save = {
    op: 'save',
    id: 'a',
    cluster: 'c',
    member: 'm',
    scope: 's',
    text: '约束',
    kind: 'rule',
  };
  const dream = { op: 'dream', id: 'a', scope: 's', keys: ['k'] };
  for (const valid of [read, save, dream, { op: 'forget', id: 'a', key: 'k', scope: 's' }])
    expect(parseTeamRequest(valid)).toEqual(valid);
  for (const bad of [
    null,
    { ...read, path: '/tmp' },
    { ...save, member: '../m' },
    { ...save, project: 'p' },
    { ...save, provider: 'q' },
    { ...save, source: 'other' },
    { ...save, kind: 'system' },
    { ...save, run: 'forged' },
    { ...save, text: 'x'.repeat(401) },
    { ...dream, keys: [] },
    { ...dream, keys: ['k', 'k'] },
    { ...dream, keys: Array(13).fill('k') },
    { ...dream, model: 'q' },
    { ...dream, keys: [1] },
    { op: 'publish', id: 'a' },
  ])
    expect(parseTeamRequest(bad)).toBeNull();
});
