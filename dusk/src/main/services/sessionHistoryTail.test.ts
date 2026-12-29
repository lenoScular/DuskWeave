import path from 'node:path';
import type { ProjectedMessage } from '@shared/types/agent';
import { describe, expect, it, vi } from 'vitest';
import * as projection from '../../agent/projection';
import {
  projectDuskClusterEntries,
  projectDuskMemberReply,
  projectParentHistoryAll,
  projectParentHistoryPage,
  projectParentHistoryTail,
  resolveParentHistoryFile,
} from './sessionHistoryTail';

const sessionDir = '/tmp/agent/sessions';

it('冷历史仍保留暮色作者与成员的真实回复，其他自定义条目不混入', () => {
  const id = '00000000-0000-4000-8000-000000000001';
  const marker = { kind: 'dusk-chat-speaker', speaker: { id, name: '云深' }, at: 10 };
  const reply = {
    kind: 'agent-completed',
    child: {
      typeKey: `dusk:${id}`,
      instanceId: id,
      sessionId: 'child',
      instanceName: '拾径',
      generation: id,
    },
    receiptSummary: '成员原文',
    duskReceiptStatus: 'ready_for_review',
    receiptImages: [
      path.resolve('scratch/session-id/imagegen-00000000-0000-4000-8000-000000000001.png'),
    ],
    at: 30,
  };
  const unrelated = { ...reply, child: { ...reply.child, typeKey: 'builtin:scout' } };
  const custom = (data: unknown) => ({
    type: 'custom' as const,
    customType: 'enso-agent-session',
    data,
    id: 'entry',
    parentId: null,
    timestamp: '2026-01-01T00:00:00Z',
  });
  const report = {
    kind: 'dusk-cluster-note',
    id,
    speaker: '银梢',
    speakerId: id,
    cluster: '设计集群',
    text: '验收通过，提请传奇复核',
    at: 40,
  };
  const oldSummary = { ...report, stage: 'summary' };
  const review = { ...report, stage: 'review' };
  expect(
    projectDuskClusterEntries([
      custom(marker),
      custom(unrelated),
      custom(reply),
      custom(oldSummary),
      custom(review),
    ])
  ).toEqual([marker, reply, oldSummary, review]);
});

it('成员产物只来自当前轮内置生图回执，不采用正文或任意其他工具路径', () => {
  const scratch = path.resolve('scratch');
  const image = path.join(
    scratch,
    'session-id',
    'imagegen-00000000-0000-4000-8000-000000000001.png'
  );
  const previous = path.join(
    scratch,
    'old-session',
    'imagegen-00000000-0000-4000-8000-000000000002.png'
  );
  expect(
    projectDuskMemberReply(
      [
        { role: 'toolResult', toolName: 'ImageGen', generatedImages: [previous], content: [] },
        { role: 'user', content: [] },
        { role: 'toolResult', toolName: 'other', generatedImages: [previous], content: [] },
        {
          role: 'toolResult',
          toolName: 'ImageGen',
          generatedImages: [image, image, '/outside.png'],
          content: [],
        },
        { role: 'assistant', content: [{ type: 'text', text: '验收回执' }] },
      ],
      scratch
    )
  ).toEqual({ text: '验收回执', images: [image] });
});

it('文稿仅来自本轮成功写入的全文，后续编辑让旧稿失效', () => {
  const cwd = path.resolve('work');
  const messages = [
    { role: 'user', content: [] },
    {
      role: 'assistant',
      content: [
        {
          type: 'toolCall' as const,
          id: 'w',
          name: 'write',
          arguments: { path: '正文.md', content: '正文末句' },
        },
      ],
    },
    { role: 'toolResult', toolName: 'write', toolCallId: 'w', content: [] },
  ];
  expect(projectDuskMemberReply(messages, 'scratch', cwd)).toMatchObject({
    written: [{ rel: '正文.md', content: '正文末句' }],
  });
  expect(
    projectDuskMemberReply(
      [
        ...messages,
        {
          role: 'assistant',
          content: [{ type: 'toolCall', id: 'e', name: 'edit', arguments: { path: '正文.md' } }],
        },
        { role: 'toolResult', toolCallId: 'e', toolName: 'edit', content: [] },
      ],
      'scratch',
      cwd
    ).written
  ).toEqual([]);
});

describe('分章文件按本轮成功回执衔接全文', () => {
  const cwd = path.resolve('work');
  const user = { role: 'user', content: [] };
  const rel = '章节/一.md';
  const patch = (oldText: string, newText: string, file = rel): ProjectedMessage => ({
    role: 'toolResult',
    toolName: 'apply_patch',
    content: [],
    fileChanges: [{ path: file, type: oldText ? 'update' : 'add', oldText, newText }],
  });
  const added = patch('', '开场。\n');
  const revise = patch('开场。\n', '抵达。\n', path.join(cwd, rel));
  const project = (...messages: ProjectedMessage[]) =>
    projectDuskMemberReply([user, ...messages], 'scratch', cwd);

  it('相对和绝对路径的连续补丁只交最后一版，不把旧稿或中间稿交给审校', () => {
    expect(project(added, revise, patch('抵达。\n', '归港。\n'))).toMatchObject({
      files: [rel],
      written: [{ rel, content: '归港。\n' }],
    });
  });

  it('edit 有前后完整快照时续接本轮稿件，没有全文时不能沿用旧稿', () => {
    const edit = {
      role: 'assistant',
      content: [{ type: 'toolCall' as const, name: 'edit', id: 'e', arguments: { path: rel } }],
    };
    const result = { role: 'toolResult', toolName: 'edit', toolCallId: 'e', content: [] };
    const editDiff = { oldText: '开场。\n', newText: '去港口。' };
    expect(project(added, edit, { ...result, editDiff }).written).toEqual([
      { rel, content: '去港口。' },
    ]);
    expect(project(added, edit, result).written).toEqual([]);
    expect(project(added, edit, { ...result, editDiff, isError: true }).written).toEqual([]);
  });

  it('既有文件、跨轮、断链、删除、截断、部分失败和超长文稿均不冒充已验全文', () => {
    const truncated = (p: ProjectedMessage) => ({
      ...p,
      fileChanges: p.fileChanges?.map((change) => ({ ...change, truncated: true as const })),
    });
    const partial = {
      ...revise,
      applyPatchOutcome: {
        status: 'partial' as const,
        applied: [rel],
        failed: ['b.md'],
        unattempted: [],
        uncertain: [],
      },
    };
    for (const rows of [
      [revise],
      [added, user, revise],
      [added, patch('开场。', '未记录的修改')],
      [added, patch('其他内容', '抵达。\n'), patch('抵达。\n', '结束')],
      [added, { ...revise, isError: true }],
      [added, partial],
      [truncated(added)],
      [added, truncated(revise)],
      [added, patch('开场。\n', ' '.repeat(5))],
      [added, patch('开场。\n', '甲'.repeat(32001))],
      [
        added,
        {
          ...revise,
          fileChanges: [{ path: rel, type: 'delete' as const, oldText: '开场。\n', newText: '' }],
        },
      ],
    ])
      expect(project(...rows).written).toEqual([]);
  });

  it('失败或写入结果未知的路径没有 fileChanges 也要撤销旧凭证', () => {
    for (const key of ['failed', 'uncertain'] as const) {
      const failure = {
        role: 'toolResult',
        toolName: 'apply_patch',
        content: [],
        isError: true,
        applyPatchOutcome: {
          status: 'failed' as const,
          applied: [],
          failed: [],
          uncertain: [],
          unattempted: [],
          [key]: [rel],
        },
      };
      expect(project(added, failure).written).toEqual([]);
      expect(projectDuskMemberReply([user, added, failure], 'scratch', cwd, true).files).toEqual(
        []
      );
    }
  });
});

it('明确工单不能用失败的补丁、部分写入或上一次成功的同文件调用通过验收', () => {
  const patch = (isError: boolean) => ({
    role: 'toolResult',
    toolCallId: 'patch',
    toolName: 'apply_patch',
    isError,
    content: [],
    fileChanges: [{ path: 'a.ts', type: 'add' as const, oldText: '', newText: 'a' }],
  });
  const rows = [{ role: 'user', content: [] }, patch(false), patch(true)];
  expect(projectDuskMemberReply(rows, 'scratch', path.resolve('work'), true).files).toEqual([]);
  expect(
    projectDuskMemberReply([...rows, patch(false)], 'scratch', path.resolve('work'), true).files
  ).toEqual(['a.ts']);
});

it('成员交付仅收集成功调用确认的工作区文件，不采信模型自述或越界路径', () => {
  const tool = (id: string, name: string, file: string) => ({
    type: 'toolCall' as const,
    id,
    name,
    arguments: { path: file },
  });
  const result = (id: string, name: string, isError = false) => ({
    role: 'toolResult',
    toolName: name,
    toolCallId: id,
    content: [],
    isError,
  });
  const cwd = path.resolve('work');
  expect(
    projectDuskMemberReply(
      [
        { role: 'user', content: [] },
        {
          role: 'assistant',
          content: [
            tool('good', 'write', '稿件/notes.md'),
            tool('bad', 'write', '../outside.md'),
            tool('failed', 'edit', 'no.txt'),
          ],
        },
        result('good', 'write'),
        result('bad', 'write'),
        result('failed', 'edit', true),
        {
          ...result('patch', 'apply_patch', true),
          fileChanges: [
            { path: path.join(cwd, 'image.png'), type: 'add', oldText: '', newText: '' },
          ],
        },
        { role: 'assistant', content: [{ type: 'text', text: '也修改了 claim.ts' }] },
      ],
      path.resolve('scratch'),
      cwd
    )
  ).toMatchObject({ files: ['稿件/notes.md', 'image.png'] });
});

describe('resolveParentHistoryFile', () => {
  it('accepts a file inside the sessions directory', () => {
    expect(
      resolveParentHistoryFile(sessionDir, path.join(sessionDir, '2026-01-01T00-00-00-000Z.jsonl'))
    ).toBe(path.resolve(sessionDir, '2026-01-01T00-00-00-000Z.jsonl'));
  });

  it('rejects traversal and missing files', () => {
    expect(
      resolveParentHistoryFile(sessionDir, path.join(sessionDir, '../escape.jsonl'))
    ).toBeNull();
    expect(resolveParentHistoryFile(sessionDir, undefined)).toBeNull();
    expect(resolveParentHistoryFile(sessionDir, '')).toBeNull();
  });
});

const makeBranch = (count: number, text = (i: number) => `m${i}`) =>
  Array.from({ length: count }, (_, i) => ({
    type: 'message',
    message: { role: 'user', content: [{ type: 'text', text: text(i) }], timestamp: i },
  }));

describe('projectParentHistoryPage', () => {
  it('只投影 beforeIndex 之前的短历史', () => {
    const page = projectParentHistoryPage(makeBranch(3) as never, 1);
    expect(page).toEqual({
      baseIndex: 0,
      messages: [{ role: 'user', content: [{ type: 'text', text: 'm0' }], timestamp: 0 }],
    });
  });
  it('80 条历史在 beforeIndex=20 时只返回前 20 条', () => {
    const page = projectParentHistoryPage(makeBranch(80) as never, 20);
    expect(page.baseIndex).toBe(0);
    expect(page.messages).toHaveLength(20);
    expect(page.messages.at(-1)).toHaveProperty('timestamp', 19);
  });
  it('按 60 条预算先截页再投影，不扫整卷', () => {
    expect(projectParentHistoryPage).toBeTypeOf('function');
    const spy = vi.spyOn(projection, 'projectMessage');
    const page = projectParentHistoryPage(makeBranch(80) as never, 70);
    expect(page.baseIndex).toBe(10);
    expect(page.messages).toHaveLength(60);
    expect(spy).toHaveBeenCalledTimes(60);
    spy.mockRestore();
  });
  it('同时遵守 600KB 字节预算', () => {
    const page = projectParentHistoryPage(makeBranch(3, () => 'x'.repeat(300_000)) as never, 3);
    expect(page.baseIndex).toBe(2);
    expect(page.messages).toHaveLength(1);
  });
  it('beforeIndex 不大于 0 或历史为空时返回空页', () => {
    for (const beforeIndex of [-1, 0])
      expect(projectParentHistoryPage(makeBranch(2) as never, beforeIndex)).toEqual({
        messages: [],
        baseIndex: 0,
      });
    expect(projectParentHistoryPage([] as never, 10)).toEqual({ messages: [], baseIndex: 0 });
  });
});

describe('projectParentHistoryTail', () => {
  it('tail and page carry distinct persisted IDs even for identical user text', () => {
    const branch = makeBranch(3, () => 'continue').map((entry, i) => ({
      ...entry,
      id: `entry-${i}`,
    }));
    expect(
      projectParentHistoryTail(branch as never).messages.map((message) => message.entryId)
    ).toEqual(['entry-0', 'entry-1', 'entry-2']);
    expect(
      projectParentHistoryPage(branch as never, 2).messages.map((message) => message.entryId)
    ).toEqual(['entry-0', 'entry-1']);
    expect(branch[0].message).not.toHaveProperty('entryId');
  });
  it('projects and windows from the end', () => {
    const branch = [
      {
        type: 'message',
        message: { role: 'user', content: [{ type: 'text', text: 'hi' }], timestamp: 1 },
      },
      {
        type: 'message',
        message: { role: 'assistant', content: [{ type: 'text', text: 'ok' }], timestamp: 2 },
      },
      { type: 'custom', customType: 'other', data: {} },
    ];
    const tail = projectParentHistoryTail(branch as never);
    expect(tail.baseIndex).toBe(0);
    expect(tail.messages).toEqual([
      { role: 'user', content: [{ type: 'text', text: 'hi' }], timestamp: 1 },
      { role: 'assistant', content: [{ type: 'text', text: 'ok' }], timestamp: 2 },
    ]);
  });

  it('drops unprojected fields', () => {
    const tail = projectParentHistoryTail([
      {
        type: 'message',
        message: {
          role: 'user',
          content: [{ type: 'text', text: 'hi' }],
          providerData: { secret: true },
        },
      },
    ] as never);
    expect(tail.messages[0]).not.toHaveProperty('providerData');
  });

  it('先截尾窗再投影，不扫整卷', () => {
    const spy = vi.spyOn(projection, 'projectMessage');
    const branch = Array.from({ length: 80 }, (_, i) => ({
      type: 'message',
      message: { role: 'user', content: [{ type: 'text', text: `m${i}` }], timestamp: i },
    }));
    const tail = projectParentHistoryTail(branch as never);
    expect(tail.baseIndex).toBe(20);
    expect(tail.messages).toHaveLength(60);
    expect(spy).toHaveBeenCalledTimes(60);
    spy.mockRestore();
  });
});

describe('privacy mask history', () => {
  it('冷读历史时把脱敏记录挂到其后的 assistant 消息', () => {
    const assistant = { role: 'assistant', content: [{ type: 'text', text: 'ok' }], timestamp: 2 };
    const report = { hits: [], blocked: false, restored: 1 };
    const branch = [
      ...makeBranch(1),
      {
        type: 'custom',
        customType: 'enso-privacy-mask',
        data: { at: 1, provider: 'p', model: 'm', source: 'session', report },
      },
      { type: 'message', message: assistant },
    ];
    expect(projectParentHistoryTail(branch as never).messages[1]).toMatchObject({
      role: 'assistant',
      privacyMask: report,
    });
  });
});

describe('messageIds 选项', () => {
  const branch = [
    {
      type: 'message',
      id: 'u1',
      message: { role: 'user', content: [{ type: 'text', text: 'hi' }], timestamp: 1 },
    },
    {
      type: 'message',
      id: 'a1',
      message: { role: 'assistant', content: [{ type: 'text', text: 'ok' }], timestamp: 2 },
    },
    {
      type: 'message',
      id: 't1',
      message: {
        role: 'toolResult',
        toolCallId: 'c1',
        toolName: 'bash',
        content: [{ type: 'text', text: 'out' }],
        timestamp: 3,
      },
    },
  ];

  it('开启后每种角色都带 jsonl entry id，分页与全量口径一致', () => {
    const ids = (messages: { messageId?: string }[]) => messages.map((m) => m.messageId);
    expect(ids(projectParentHistoryAll(branch as never, { messageIds: true }))).toEqual([
      'u1',
      'a1',
      't1',
    ]);
    expect(ids(projectParentHistoryTail(branch as never, { messageIds: true }).messages)).toEqual([
      'u1',
      'a1',
      't1',
    ]);
    expect(
      ids(projectParentHistoryPage(branch as never, 2, { messageIds: true }).messages)
    ).toEqual(['u1', 'a1']);
    expect(projectParentHistoryAll(branch as never, { messageIds: true })[0]?.entryId).toBe('u1');
  });

  it('默认不带，渲染层的历史投影不变', () => {
    for (const message of projectParentHistoryAll(branch as never))
      expect(message).not.toHaveProperty('messageId');
  });
});
