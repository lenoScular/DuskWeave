import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DUSK_DESIGN_ID, resolveDuskRoster } from '@shared/duskRoster';
import type { ProjectedMessage } from '@shared/types/agent';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { runDuskCluster } from './duskClusterWorkflow';
import { verifiedDuskMemberReply } from './duskMemberReceipt';

let cwd: string;
beforeEach(() => {
  cwd = mkdtempSync(path.join(os.tmpdir(), 'dusk-manuscript-'));
});
afterEach(() => rmSync(cwd, { recursive: true, force: true }));

const user = { role: 'user', content: [] };
function patch(file: string, oldText: string, newText: string): ProjectedMessage {
  return {
    role: 'toolResult',
    toolName: 'apply_patch',
    content: [],
    isError: false,
    fileChanges: [{ path: file, type: oldText ? 'update' : 'add', oldText, newText }],
  };
}
const check = (messages: ProjectedMessage[], strict = false) =>
  verifiedDuskMemberReply([user, ...messages], 'scratch', cwd, true, strict);

it('更名后需要唯一、连续的本轮原稿和消失的旧路径；不能替严格工单转移授权', () => {
  const old = patch('一　启航.md', '', '旧版');
  const edited = patch('一-启航.md', '旧版', '修订');
  const files = [old, edited];
  writeFileSync(path.join(cwd, '一-启航.md'), '修订');
  expect(check(files)).toMatchObject({
    files: ['一-启航.md'],
    written: [{ rel: '一-启航.md', content: '修订' }],
  });
  expect(check(files, true).written).toEqual([]);
  expect(check([patch('二.md', '', '旧版'), ...files]).written).toEqual([]);
  expect(check([patch('../一.md', '', '旧版'), edited]).written).toEqual([]);
  expect(check([patch('一.md', '', '不同'), edited]).written).toEqual([]);
  writeFileSync(path.join(cwd, '一　启航.md'), '旧版');
  expect(check(files).written).toEqual([{ rel: '一　启航.md', content: '旧版' }]);
});

it('磁盘内容只作比对，尾部换行、同字节数替换、未落盘或非写作都不回传正文', () => {
  const messages = [patch('一.md', '', '稿'), patch('一.md', '稿', '成稿')];
  expect(check(messages).written).toEqual([]);
  for (const text of ['成稿\n', '别稿']) {
    writeFileSync(path.join(cwd, '一.md'), text);
    expect(check(messages).written).toEqual([]);
  }
  writeFileSync(path.join(cwd, '一.md'), '成稿');
  expect(
    verifiedDuskMemberReply([user, ...messages], 'scratch', cwd, false, false).written
  ).toBeUndefined();
});

it('非法 UTF-8 解码后的替代字符不等于原始字节；密钥不能夹带进稿件', () => {
  const file = path.join(cwd, '一.md');
  writeFileSync(file, Buffer.from([0xf0, 0x9f, 0x91]));
  expect(check([patch('一.md', '', '\uFFFD')]).written).toEqual([]);
  const text = 'password=not-a-real-credential';
  writeFileSync(file, text);
  expect(check([patch('一.md', '', text)]).written).toEqual([]);
});

it('五章中三章改名再修、两章原地修订，逐稿审校与统稿、代表和主控都拿到最后全文', async () => {
  const party = resolveDuskRoster({}).parties.find((p) => p.id === DUSK_DESIGN_ID)!;
  const ids = party.members
    .filter((m) => m.id !== party.representativeId)
    .slice(0, 6)
    .map((m) => m.id);
  const chapters = ids.slice(0, 5).map((_, i) => `第${i + 1}章`);
  const final = chapters.map((chapter) => `${chapter}修订完成。\n`);
  const editorial = vi.fn(
    async (_id: string, _data: string) => '{"pass":true,"reason":"核对无误"}'
  );
  const lead = vi.fn(async (_data: string) => '{"status":"accepted","summary":"可交稿"}');
  const complete = vi.fn(async (_system: string, _data: string) =>
    JSON.stringify({
      status: 'accepted',
      summary: '核对完成',
      reviews: ids.map((memberId) => ({ memberId, status: 'accepted', text: '核对无误' })),
    })
  );
  const runMember = vi.fn(async (member: { id: string }, _task: string) => {
    const i = ids.indexOf(member.id);
    const report = { status: 'ready_for_review' as const, text: '核对完毕', images: [] };
    if (i === 5) return report;
    const rel = `${chapters[i]}.md`;
    const first = i < 3 ? `${chapters[i]}　初稿.md` : rel;
    writeFileSync(path.join(cwd, rel), final[i]);
    const { written, files } = check([
      patch(first, '', '开篇'),
      patch(rel, '开篇', '中间版'),
      patch(path.join(cwd, rel), '中间版', final[i]),
    ]);
    return { ...report, files, written };
  });
  const result = await runDuskCluster(
    party,
    '每章写入文件。',
    '',
    {
      writing: { chapters, review: '统一时间', memberIds: ids },
      runMember,
      editorial,
      complete,
      lead,
      record: vi.fn(),
      current: () => true,
      loadReviewImage: async () => null,
    },
    new AbortController().signal
  );
  expect(result.assigned.map((r) => r.status)).toEqual(Array(6).fill('ready_for_review'));
  expect(editorial.mock.calls.map(([, data]) => JSON.parse(data).body)).toEqual(final);
  expect(runMember).toHaveBeenCalledTimes(6);
  for (const data of [
    runMember.mock.calls[5][1],
    complete.mock.calls[0][1],
    lead.mock.calls[0][0],
  ]) {
    for (const text of final) expect(data).toContain(JSON.stringify(text));
    expect(data).not.toContain('中间版');
  }
  expect(result.acceptance.status).toBe('accepted');
});
