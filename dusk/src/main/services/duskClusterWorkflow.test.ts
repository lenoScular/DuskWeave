import { DUSK_DESIGN_ID, DUSK_DEVELOPMENT_ID, resolveDuskRoster } from '@shared/duskRoster';
import { describe, expect, it, vi } from 'vitest';
import type { DuskMemberReport } from './duskClusterReview';
import { DuskClusterSlots, runDuskCluster } from './duskClusterWorkflow';

const parties = resolveDuskRoster({}).parties;
const design = parties.find((party) => party.id === DUSK_DESIGN_ID)!;
const expandedDevelopment = {
  ...parties.find((party) => party.id === DUSK_DEVELOPMENT_ID)!,
  members: parties
    .filter((party) => party.kind === 'cluster' && party.id !== DUSK_DESIGN_ID)
    .flatMap((party) => party.members),
};
const [one, two] = design.members.filter((member) => member.id !== design.representativeId);
const signal = new AbortController().signal;

it('同代的两个不同集群可同时占位，同一集群不重入，停止只影响目标会话', () => {
  const slots = new DuskClusterSlots();
  const parent = { sessionId: 'a', generation: 'current' };
  const other = { ...parent, generation: 'previous' };
  const first = slots.claim(parent, DUSK_DESIGN_ID);
  const second = slots.claim(parent, DUSK_DEVELOPMENT_ID);
  const previous = slots.claim(other, DUSK_DESIGN_ID);
  expect(first && second && previous).toBeTruthy();
  expect(slots.claim(parent, DUSK_DESIGN_ID)).toBeUndefined();
  slots.cancel(parent);
  expect(first?.signal.aborted).toBe(true);
  expect(second?.signal.aborted).toBe(true);
  expect(previous?.signal.aborted).toBe(false);
  first?.release();
  expect(slots.claim(parent, DUSK_DESIGN_ID)?.signal.aborted).toBe(false);
});

function harness(
  assignments: unknown,
  review: unknown = { status: 'accepted', summary: '可用纯文字交付', reviews: [] }
) {
  return {
    complete: vi
      .fn()
      .mockResolvedValueOnce(JSON.stringify({ assignments }))
      .mockResolvedValueOnce(JSON.stringify(review)),
    runMember: vi.fn(),
    loadReviewImage: vi.fn(async (_path: string) => ({ mimeType: 'image/png', data: 'AAAA' })),
    record: vi.fn(),
    current: () => true,
  };
}

describe('受邀集群真实协作', () => {
  it('依赖校对文稿的成员不能被提示成第二位主笔', async () => {
    const ports = harness([
      { memberId: one.id, task: '撰写正文', draft: true },
      { memberId: two.id, task: '审校撰写好的文稿', after: [one.id] },
    ]);
    ports.runMember.mockResolvedValue({ status: 'ready_for_review', text: '完整段落', images: [] });
    await runDuskCluster(design, '撰写故事并审校', '', ports, signal);
    expect(ports.runMember.mock.calls[1][1]).not.toContain('你是这份正文的唯一主笔');
  });
  it('直接委托只显示代表验收；没有主控在等待时不生成提请复核通知', async () => {
    const ports = {
      ...harness([{ memberId: one.id, task: '撰写' }], {
        status: 'accepted',
        summary: '交付',
        reviews: [{ memberId: one.id, status: 'accepted', text: '通过' }],
      }),
      manual: true,
    };
    ports.runMember.mockResolvedValue({ status: 'ready_for_review', text: '正文', images: [] });
    const result = await runDuskCluster(design, '撰写', '', ports, signal);
    expect(result.requiresLeadReview).toBe(false);
    expect(ports.record.mock.calls.at(-1)?.[2]).not.toContain('提请传奇复核');
  });
  it('缺文本的写稿任务即使代表省略 draft 也不能只凭路径验收', async () => {
    const ports = harness([{ memberId: one.id, task: '写正文并保存为稿件.md' }], {
      status: 'accepted',
      summary: '通过',
      reviews: [{ memberId: one.id, status: 'accepted', text: '写完' }],
    });
    ports.runMember.mockResolvedValue({
      status: 'ready_for_review',
      text: '已完成',
      images: [],
      files: ['稿件.md'],
    });
    const result = await runDuskCluster(design, '续写小说并写入文件', '', ports, signal);
    expect(result.acceptance.status).toBe('needs_revision');
  });
  it('用户强制分工时拒绝空计划，附件或执行任务不能自答', async () => {
    const ports = harness([]);
    await expect(
      runDuskCluster(design, '【本条：分工协作】\n润色这一句', '', ports, signal)
    ).rejects.toThrow('分工');
    expect(ports.complete).toHaveBeenCalledTimes(1);
    const attachments = harness([]);
    await expect(
      runDuskCluster(design, '润色这一句', '', { ...attachments, hasAttachments: true }, signal)
    ).rejects.toThrow();
    await expect(
      runDuskCluster(design, '把正文写入文件', '', harness([]), signal)
    ).rejects.toThrow();
  });
  it('纯文字短改由代表一次自答，不冒充成员验收；写文件或独立审校不能走捷径', async () => {
    const direct = { answer: '春潮初至。', check: '保留原意，只有一句。' };
    const ports = harness([]);
    ports.complete.mockReset().mockResolvedValue(JSON.stringify(direct));
    const result = await runDuskCluster(design, '润色一句话：春潮刚到。', '', ports, signal);
    expect(result.acceptance.summary).toContain('春潮初至');
    expect(result.assigned).toEqual([]);
    expect(ports.complete).toHaveBeenCalledTimes(1);
    expect(ports.runMember).not.toHaveBeenCalled();
    expect(ports.record.mock.calls.at(-1)?.[2]).toContain('代表自答');
    for (const request of ['润色并写入文件', '生成图片', '润色一句，另外独立审校']) {
      await expect(runDuskCluster(design, request, '', ports, signal)).rejects.toThrow();
    }
  });
  it('主稿先交，审校只等主稿；明确可选的纯建议不拦验收，晚到不污染定稿', async () => {
    const third = design.members.find(
      (m) => ![one.id, two.id, design.representativeId].includes(m.id)
    )!;
    const extra = '有余力再想个旧物线索';
    const assignments = [
      { memberId: one.id, task: '唯一主笔', draft: true },
      { memberId: two.id, task: '核对时间', after: [one.id] },
      { memberId: third.id, task: extra, optional: true },
    ];
    const review = {
      status: 'accepted',
      summary: '核对通过',
      reviews: assignments
        .slice(0, 2)
        .map(({ memberId }) => ({ memberId, status: 'accepted', text: '已核对' })),
    };
    const pending = Promise.withResolvers<DuskMemberReport>();
    const slow = Promise.withResolvers<string>();
    const ports = { ...harness(assignments, review), suggest: vi.fn(() => slow.promise) };
    ports.runMember
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValueOnce({ status: 'ready_for_review', text: '与第三章相符', images: [] });
    const run = runDuskCluster(design, `续写第七章，核对时间，${extra}。`, '', ports, signal);
    await vi.waitFor(() => expect(ports.runMember).toHaveBeenCalledTimes(1));
    expect(ports.suggest).toHaveBeenCalledOnce();
    pending.resolve({ status: 'ready_for_review', text: '正文和完整结尾', images: [] });
    const result = await run;
    expect(result.acceptance).toEqual(review);
    expect(ports.runMember.mock.calls[1][1]).toContain('正文和完整结尾');
    expect(ports.complete.mock.calls[1][1]).toContain('唯一主笔');
    expect(result.assigned).toHaveLength(2);
    expect(JSON.stringify(result)).toContain('未纳入');
    const before = JSON.stringify(result);
    slow.resolve('晚到的建议');
    await Promise.resolve();
    expect(JSON.stringify(result)).toBe(before);
  });
  it('必要项不能被模型降成可选；上游阻塞时不启动依赖者', async () => {
    const a = { memberId: one.id, task: '撰写' };
    const b = { memberId: two.id, task: '校对' };
    const forged = harness([a, { ...b, optional: true }]);
    await expect(runDuskCluster(design, '撰写并校对', '', forged, signal)).rejects.toThrow();
    expect(forged.runMember).not.toHaveBeenCalled();
    const blocked = harness([a, { ...b, after: [one.id] }]);
    blocked.runMember.mockResolvedValue({
      status: 'needs_clarification',
      text: '缺少设定',
      images: [],
    });
    const result = await runDuskCluster(design, '撰写并校对', '', blocked, signal);
    expect(blocked.runMember).toHaveBeenCalledOnce();
    expect(result.acceptance.status).toBe('needs_clarification');
    expect(result.assigned[1].status).toBe('blocked');
  });
  it('只拿到文件路径不能视作读过主稿，验收输入包含分工和确认的文件清单', async () => {
    const plan = [{ memberId: one.id, task: '第七章', draft: true }];
    const review = {
      status: 'accepted',
      summary: '验收通过',
      reviews: [{ memberId: one.id, status: 'accepted', text: '读完了' }],
    };
    const ports = harness(plan, review);
    ports.runMember.mockResolvedValue({
      status: 'ready_for_review',
      text: '已交付',
      images: [],
      files: ['第七章.md'],
    });
    const result = await runDuskCluster(design, '续写第七章并存为文件', '', ports, signal);
    expect(result.acceptance.status).toBe('needs_revision');
    expect(ports.complete.mock.calls[1][1]).toContain('第七章.md');
  });
  it('成员并行回报成果和问题，代表逐项验收后交给传奇', async () => {
    const review = {
      status: 'needs_clarification',
      summary: '第一份可验收，第二份需要传奇确认画面角度。',
      reviews: [
        { memberId: one.id, status: 'accepted', text: '构图验证完成' },
        { memberId: two.id, status: 'needs_clarification', text: '请传奇确认画幅' },
      ],
    };
    const ports = harness(
      [
        { memberId: one.id, task: '构思' },
        { memberId: two.id, task: '独立复核' },
      ],
      review
    );
    const pending = Promise.withResolvers<DuskMemberReport>();
    ports.runMember.mockReturnValueOnce(pending.promise).mockResolvedValueOnce({
      status: 'needs_clarification',
      text: '需要横幅还是方形？',
      images: [],
    });
    const run = runDuskCluster(design, '设计一个故事', '', ports, signal);
    await vi.waitFor(() => expect(ports.runMember).toHaveBeenCalledTimes(2));
    expect(ports.complete).toHaveBeenCalledTimes(1);
    pending.resolve({
      status: 'ready_for_review',
      text: '成员一的结果',
      images: ['/scratch/result.png'],
    });
    await expect(run).resolves.toMatchObject({
      representative: '银梢',
      acceptance: review,
      requiresLeadReview: true,
      assigned: [
        { member: one.name, status: 'ready_for_review', images: ['/scratch/result.png'] },
        { member: two.name, status: 'needs_clarification' },
      ],
    });
    expect(ports.complete.mock.calls[1][1]).toContain('成员一的结果');
    expect(ports.complete.mock.calls[1][1]).toContain('"imageNumbers":[1]');
    expect(ports.complete.mock.calls[1][4]).toHaveLength(1);
    expect(ports.record.mock.calls.map(([stage]) => stage)).toEqual(['request', 'plan', 'review']);
    expect(ports.record.mock.calls[2][2]).toContain('需要横幅还是方形？');
  });

  it('十位成员同时运行，收齐十份回执后才验收', async () => {
    const cluster = expandedDevelopment;
    const members = cluster.members
      .filter((member) => member.id !== cluster.representativeId)
      .slice(0, 10);
    const assignments = members.map(({ id: memberId }) => ({ memberId, task: '独立验收任务' }));
    const review = {
      status: 'accepted',
      summary: '十份均通过',
      reviews: assignments.map(({ memberId }) => ({
        memberId,
        status: 'accepted',
        text: '已核对',
      })),
    };
    const ports = harness(assignments, review);
    const pending = Promise.withResolvers<DuskMemberReport>();
    ports.runMember.mockImplementation(async (member: (typeof members)[number]) => ({
      ...(await pending.promise),
      images: [`/scratch/${member.id}.png`],
    }));
    const run = runDuskCluster(cluster, '并行完成十项', '', ports, signal);
    const outcome = run.then(
      (result) => ({ result }),
      (error: unknown) => ({ error })
    );
    try {
      await vi.waitFor(() => expect(ports.runMember).toHaveBeenCalledTimes(10));
      expect(ports.complete).toHaveBeenCalledTimes(1);
    } finally {
      pending.resolve({ status: 'ready_for_review', text: '已完成', images: [] });
      await expect(outcome).resolves.toMatchObject({ result: { acceptance: review } });
    }
    expect(ports.complete.mock.calls[1][4]).toHaveLength(10);
  });

  it('代表派十一人时拒绝启动任何子任务', async () => {
    const cluster = expandedDevelopment;
    const assignments = cluster.members
      .filter((member) => member.id !== cluster.representativeId)
      .slice(0, 11)
      .map(({ id: memberId }) => ({ memberId, task: '超限任务' }));
    expect(assignments).toHaveLength(11);
    const ports = harness(assignments);
    await expect(runDuskCluster(cluster, '试派十一人', '', ports, signal)).rejects.toThrow(
      '未启动任何成员'
    );
    expect(ports.runMember).not.toHaveBeenCalled();
  });

  it('代表验收失败仍把成员的原始问题交给传奇，不误报通过', async () => {
    const ports = harness([{ memberId: one.id, task: '提出澄清' }]);
    ports.complete
      .mockReset()
      .mockResolvedValueOnce(
        JSON.stringify({ assignments: [{ memberId: one.id, task: '提出澄清' }] })
      )
      .mockRejectedValueOnce(new Error('review timeout'));
    ports.runMember.mockResolvedValueOnce({
      status: 'needs_clarification',
      text: '角色有几个视角？',
      images: [],
    });
    await expect(runDuskCluster(design, '设计角色', '', ports, signal)).resolves.toMatchObject({
      acceptance: { status: 'needs_clarification', reviews: [] },
      assigned: [{ status: 'needs_clarification', text: '角色有几个视角？' }],
      requiresLeadReview: true,
    });
    expect(ports.record.mock.calls[2][2]).toContain('角色有几个视角？');
    expect(ports.runMember).toHaveBeenCalledTimes(1);
  });

  it('代表可选择零名成员直接交付，非法分工不做降级替代', async () => {
    const own = harness([]);
    await expect(runDuskCluster(design, '一句话创意', '', own, signal)).resolves.toMatchObject({
      assigned: [],
    });
    expect(own.runMember).not.toHaveBeenCalled();
    const bad = harness([{ memberId: design.representativeId, task: '冒充子代理' }]);
    await expect(runDuskCluster(design, '一句话创意', '', bad, signal)).rejects.toThrow(
      '未启动任何成员'
    );
    expect(bad.runMember).not.toHaveBeenCalled();
  });
});
