import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cardsFor, revise, advance, batchView } from './dusk-workspace-light.vetd/components/collaboration.ts';

const scope = { project: 'p', provider: 'one', cluster: 'group', member: '' };
const note = { id: 'a', source: '第一章', text: '已交付', kind: '交付', draft: true, ...scope };
const other = { ...note, id: 'b', member: 'one' };

test('共享和成员条目在同项目的下一会话仍可审阅；不按同名项目或同名成员匹配', () => {
  const shelf = [note, other];
  assert.deepEqual(cardsFor(shelf, scope), [note]);
  assert.deepEqual(cardsFor(shelf, { ...scope, member: 'one' }), [other]);
  for (const key of ['project', 'provider', 'cluster', 'member']) {
    assert.deepEqual(cardsFor(shelf, { ...scope, [key]: 'else' }), []);
  }
});

test('整理只影响所选范围的草稿；采纳、修改和遗忘不会触碰其他成员或改写来源', () => {
  const shelf = [note, other, { ...note, id: 'c' }];
  const suggestions = revise(shelf, scope, { op: 'organize', ids: ['a', 'b'] });
  assert.ok(suggestions[0].suggestion);
  assert.equal(suggestions[0].text, note.text);
  assert.equal(suggestions[0].draft, true);
  assert.deepEqual(suggestions.slice(1), shelf.slice(1));
  const publish = { op: 'publish', id: 'a', text: '  修订稿  ', kind: '经验', source: '其他会话' };
  const result = revise(suggestions, scope, publish);
  assert.deepEqual(result[0], { ...note, text: '修订稿', kind: '经验', draft: false });
  assert.deepEqual(revise(result, scope, { op: 'forget', id: 'b' }), result);
  assert.deepEqual(revise(result, scope, { op: 'forget', id: 'a' }), shelf.slice(1));
  assert.deepEqual(revise(result, scope, { ...publish, text: '   ' }), result);
  assert.deepEqual(revise(result, scope, { ...publish, text: '字'.repeat(401) }), result);
});

test('两章都核实才开始统稿，代表验收后仍须主控复核', () => {
  let stage = 'writing';
  for (const next of ['merging', 'review', 'lead', 'accepted']) {
    assert.equal(batchView(stage).accepted, false);
    stage = advance(stage, 'next');
    assert.equal(stage, next);
  }
  assert.equal(batchView(stage).accepted, true);
  assert.equal(advance(stage, 'stop'), 'accepted');
});

test('中断保留已提交项；正文不匹配阻塞统稿，不能继续或自动重派', () => {
  assert.deepEqual(batchView('writing').labels, ['已提交', '处理中', '等待前置']);
  const stopped = advance('writing', 'stop');
  assert.deepEqual(batchView(stopped).labels, ['已提交', '已中断', '已中断']);
  const failed = advance('writing', 'mismatch');
  assert.deepEqual(batchView(failed).labels, ['已提交', '未核实', '前置阻塞']);
  for (const phase of [stopped, failed]) {
    assert.equal(advance(phase, 'next'), phase);
    assert.equal(batchView(phase).accepted, false);
    assert.equal(advance(phase, 'reset'), 'writing');
  }
});
