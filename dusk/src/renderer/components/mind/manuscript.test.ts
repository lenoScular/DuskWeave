import type { DuskFlow, DuskProof } from '@shared/duskFlow';
import { isDuskProof } from '@shared/duskFlow';
import type { AgentSessionCustomEntry } from '@shared/types/agent';
import { expect, it } from 'vitest';
import { fileChapter, markedPassage, readingList } from './manuscript';

const jobs = ['a', 'b'].map((memberId) => ({
  memberId,
  name: memberId,
  task: `填写${memberId}章`,
  optional: false,
  after: [],
  status: 'ready_for_review' as const,
}));
const flow: DuskFlow = { jobs, phase: 'accepted', runId: 'r' };
it('非正文的材料回执不标成定稿；同路径不能把任意回报当作已核验文件正文', () => {
  const entries = [
    note('report', { kind: 'report', memberId: 'a', body: '路径相同', files: ['doc.md'] }),
    note('accept', { kind: 'manual', body: '已通过', memberId: 'r' }),
    note('end'),
  ];
  expect(fileChapter(entries, 'doc.md', '路径相同')).toMatchObject({
    exact: false,
    status: '已验收',
  });
});
function note(id: string, proof?: DuskProof, runId = 'r'): AgentSessionCustomEntry {
  return {
    kind: 'dusk-cluster-note',
    id,
    stage: proof ? 'progress' : 'review',
    flow: { ...flow, runId },
    at: 100,
    cluster: '写作',
    speaker: '代表',
    text: '结论',
    proof,
  };
}
it('只接受实际稿件的受限文件清单，禁止路径穿越及跨工单', () => {
  const proof = { kind: 'draft', body: '正文', memberId: 'a', files: ['书/章.md'] };
  expect(isDuskProof(proof, flow)).toBe(true);
  for (const file of ['../外部.md', '/根目录', 'C:/bad', 'a/../b'])
    expect(isDuskProof({ ...proof, files: [file] }, flow)).toBe(false);
  expect(isDuskProof({ ...proof, kind: 'accepted' }, flow)).toBe(false);
});
it('交稿乱序时仍按计划排序，分代过滤，主控通过前不冒充定稿，关联文件核对内容', () => {
  const entries = [
    note('b', { kind: 'draft', memberId: 'b', body: 'b' }),
    note('a', { kind: 'draft', memberId: 'a', files: ['a.md'], body: 'a.md\n正午。' }),
    note('other', { kind: 'revision', memberId: 'a', body: '别场' }, 'r2'),
  ];
  const first = readingList(entries, 'r');
  expect(first.map((c) => c.job.name)).toEqual(['a', 'b']);
  expect(first[0].final).toBe(false);
  expect(first[0].draft).toBe('正午。');
  expect(first[0].revision).toBeUndefined();
  entries.push(
    note('accepted', { kind: 'lead_pass', memberId: 'r', body: '确认' }),
    note('review')
  );
  expect(fileChapter(entries, 'a.md', '正午。')).toMatchObject({
    run: 'r',
    final: true,
    exact: true,
  });
  expect(fileChapter(entries, 'a.md', '改动')).toMatchObject({ exact: false });
  expect(fileChapter(entries, 'b.md', '改动')).toBeUndefined();
});
it('精确的单段冲突位置、修订前后高亮，不误定位重复句、不拆 emoji', () => {
  expect(
    markedPassage('前。原句。尾。', undefined, '原因\n原句：原句。\n仅补派原主笔处理这处。', false)
  ).toEqual(['前。', '原句。', '尾。']);
  expect(
    markedPassage('原句。原句。', undefined, '原因\n原句：原句。\n仅补派原主笔处理这处。', false)
  ).toBeUndefined();
  expect(markedPassage('前🌑晚风', '前🌕春风', undefined, true)).toEqual(['前', '🌕春', '风']);
});
