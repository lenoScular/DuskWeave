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
  it.each(['pass', 'manual', 'hold', 'broken-store'] as const)(
    '共同约定进入验收，个人资料只进入本人工单；按最终验收生成短记草稿：%s',
    async (mode) => {
      const jobs = [
        { memberId: one.id, task: '核实钟楼' },
        { memberId: two.id, task: '核实灯塔' },
      ];
      const memory = {
        shared: '旧港共识',
        personal: (id: string) => (id === one.id ? '本人甲的经验' : '本人乙的纠正'),
        record: vi.fn(() => {
          if (mode === 'broken-store') throw Error('磁盘写入失败');
        }),
      };
      const ports = {
        ...harness([]),
        jobs,
        runId: 'r',
        manual: mode === 'manual',
        memories: () => memory,
        lead: vi.fn(async (_input: string) =>
          JSON.stringify({
            status: mode === 'hold' ? 'needs_revision' : 'accepted',
            summary: '核对原件',
          })
        ),
      };
      ports.complete.mockReset().mockImplementation(async (_s: string, input: string) =>
        JSON.stringify({
          status: 'accepted',
          summary: '已核对',
          reviews: JSON.parse(input).replies.map((r: { memberId: string }) => ({
            memberId: r.memberId,
            status: 'accepted',
            text: '已核实位置',
          })),
        })
      );
      ports.runMember.mockResolvedValue({
        status: 'ready_for_review',
        text: '本次实际交付正文',
        images: [],
      });
      const result = await runDuskCluster(design, '雾港', '', ports, signal);
      const [first, second] = ports.runMember.mock.calls.map((c) => c[1]);
      expect(first).toContain('旧港共识');
      expect(first).toContain('本人甲的经验');
      expect(first).not.toContain('本人乙');
      expect(second).toContain('本人乙的纠正');
      expect(second).not.toContain('本人甲');
      expect(ports.complete.mock.calls[0][1]).toContain('旧港共识');
      expect(
        JSON.stringify([
          ports.lead.mock.calls,
          ports.complete.mock.calls,
          ports.record.mock.calls,
          result,
        ])
      ).not.toMatch(/本人甲|本人乙/);
      if (mode === 'hold') {
        expect(result.acceptance.status).toBe('needs_revision');
        expect(memory.record).not.toHaveBeenCalled();
      } else {
        expect(result.acceptance.status).toBe('accepted');
        expect(memory.record).toHaveBeenCalledOnce();
        expect(memory.record).toHaveBeenCalledWith({
          run: 'r',
          summary: expect.any(String),
          deliveries: jobs.map((j) => ({
            member: j.memberId,
            assignment: j.task,
            review: '已核实位置',
          })),
        });
        expect(JSON.stringify(memory.record.mock.calls)).not.toContain('本次实际交付正文');
      }
    }
  );
  it('相近时间到达的独立工单共用一次代表验收；少量工作不放大调用量', async () => {
    const jobs = [
      { memberId: one.id, task: '核对 A' },
      { memberId: two.id, task: '核对 B' },
    ];
    const ports = {
      ...harness([]),
      jobs,
      lead: vi.fn(async () => '{"status":"accepted","summary":"两项通过"}'),
    };
    ports.complete.mockReset().mockImplementation(async (_s: string, input: string) =>
      JSON.stringify({
        status: 'accepted',
        summary: '已核对',
        reviews: JSON.parse(input).replies.map((r: { memberId: string }) => ({
          memberId: r.memberId,
          status: 'accepted',
          text: '已核实',
        })),
      })
    );
    ports.runMember.mockImplementation(
      () =>
        new Promise((resolve) =>
          setTimeout(() => resolve({ status: 'ready_for_review', images: [], text: '测试' }), 10)
        )
    );
    const result = await runDuskCluster(design, '核对两个模块', '', ports, signal);
    expect(result.acceptance.status).toBe('accepted');
    expect(ports.complete).toHaveBeenCalledOnce();
    expect(ports.lead).toHaveBeenCalledOnce();
  });
  it('每批只生成一次上下文，前置只交给依赖成员，代表、成员和主控不重复规划', async () => {
    const ports = {
      ...harness([]),
      brief: vi.fn(() => '原文：只调研，不发布'),
      jobs: [
        { memberId: one.id, task: '读配置' },
        { memberId: two.id, task: '查证', after: [one.id] },
      ],
    };
    ports.runMember.mockResolvedValue({ status: 'ready_for_review', text: '验收材料', images: [] });
    await runDuskCluster(design, '需求', '', ports, signal);
    expect(ports.brief).toHaveBeenCalledOnce();
    expect(ports.brief).toHaveBeenCalledWith([one.id, two.id]);
    for (const call of ports.runMember.mock.calls)
      expect(call[1].match(/只调研，不发布/g)).toHaveLength(1);
    expect(ports.runMember.mock.calls[0][1]).not.toContain('验收材料');
    expect(ports.runMember.mock.calls[1][1]).toContain('验收材料');
    expect(ports.complete.mock.calls[0][1]).toContain('只调研，不发布');
  });
  it('主控明确分工时零规划，快单先验且不触发整批重复验收；慢单结束后主控仍复核全部', async () => {
    const slow = Promise.withResolvers<DuskMemberReport>();
    const jobs = [
      { memberId: one.id, task: '核对排版' },
      { memberId: two.id, task: '核对用词' },
    ];
    const lead = vi.fn(async () => JSON.stringify({ status: 'accepted', summary: '两条已核实' }));
    const ports = { ...harness([]), jobs, lead, proof: vi.fn() };
    ports.runMember.mockImplementation(async (m: typeof one) =>
      m.id === one.id ? { status: 'ready_for_review', text: '快单证据', images: [] } : slow.promise
    );
    ports.complete.mockReset().mockImplementation(async (_s: string, input: string) =>
      JSON.stringify({
        status: 'accepted',
        summary: '核实',
        reviews: JSON.parse(input).replies.map((r: { memberId: string }) => ({
          memberId: r.memberId,
          status: 'accepted',
          text: '已检查',
        })),
      })
    );
    const result = runDuskCluster(design, '两人检查正文', '', ports, signal);
    try {
      await vi.waitFor(() =>
        expect(ports.proof).toHaveBeenCalledWith(
          expect.objectContaining({ kind: 'accepted', memberId: one.id })
        )
      );
      expect(lead).not.toHaveBeenCalled();
    } finally {
      slow.resolve({ status: 'ready_for_review', text: '慢单证据', images: [] });
    }
    const done = await result;
    expect(done.acceptance.status).toBe('accepted');
    expect(done.assigned.map((r) => r.text)).toEqual(['快单证据', '慢单证据']);
    expect(ports.complete.mock.calls.map((c) => c[5])).toEqual(['review', 'review']);
    expect(lead).toHaveBeenCalledOnce();
    expect(lead.mock.calls[0]).toEqual([expect.stringMatching(/快单证据.*慢单证据/)]);
  });
  it('受邀范围、授权和依赖在启动前校验，非法工单不回落重规划', async () => {
    for (const jobs of [
      [{ memberId: design.representativeId!, task: '不合法' }],
      [{ memberId: one.id, task: '不合法', after: [two.id] }],
    ]) {
      const ports = { ...harness([]), jobs };
      await expect(runDuskCluster(design, '执行', '', ports, signal)).rejects.toThrow();
      expect(ports.runMember).not.toHaveBeenCalled();
      expect(ports.complete).not.toHaveBeenCalled();
    }
  });
  it('验收不通过不放行下游，不允许后续汇总改写结论', async () => {
    const jobs = [
      { memberId: one.id, task: '读配置' },
      { memberId: two.id, task: '读前置证据', after: [one.id] },
    ];
    const ports = { ...harness([]), jobs, lead: vi.fn() };
    ports.runMember.mockResolvedValue({ status: 'ready_for_review', text: '材料', images: [] });
    ports.complete.mockReset().mockResolvedValue(
      JSON.stringify({
        status: 'needs_revision',
        summary: '缺证据',
        reviews: [{ memberId: one.id, status: 'needs_revision', text: '缺少文件' }],
      })
    );
    const result = await runDuskCluster(design, '检查配置', '', ports, signal);
    expect(result.acceptance.status).toBe('needs_revision');
    expect(result.assigned[1].status).toBe('blocked');
    expect(ports.runMember).toHaveBeenCalledOnce();
    expect(ports.lead).not.toHaveBeenCalled();
  });
  it('声明写文件的成员只回报成功但缺写入证据，不能当作完成', async () => {
    const jobs = [{ memberId: one.id, task: '修改文件', writes: ['a.ts'] }];
    const ports = { ...harness([]), jobs, lead: vi.fn() };
    ports.runMember.mockResolvedValue({ status: 'ready_for_review', text: '已修改', images: [] });
    const result = await runDuskCluster(design, '修改文件', '', ports, signal);
    expect(result.assigned[0].status).toBe('unverified');
    expect(result.acceptance.status).not.toBe('accepted');
  });
  it('非正文的成功回执可以打开真实依据文件，但不将文件名冒充已读内容', async () => {
    const ports = { ...harness([{ memberId: one.id, task: '校验关联资料' }]), proof: vi.fn() };
    ports.runMember.mockResolvedValue({
      status: 'ready_for_review',
      text: '依据是章节表',
      files: ['资料/章节表.md'],
      images: [],
    });
    await runDuskCluster(design, '核对资料', '', ports, signal);
    expect(ports.proof).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'report', files: ['资料/章节表.md'], body: '依据是章节表' })
    );
  });
  it('定点退回仅投给经 Main 核实的原负责人，禁止代表重新分配', async () => {
    const ports = { ...harness([]), returnTo: two.id, manual: true };
    ports.runMember.mockResolvedValue({ status: 'ready_for_review', text: '已修正', images: [] });
    await runDuskCluster(design, '修改画板颜色', '', ports, signal);
    expect(ports.runMember).toHaveBeenCalledTimes(1);
    expect(ports.runMember.mock.calls[0][0].id).toBe(two.id);
    await expect(
      runDuskCluster(design, '修改', '', { ...ports, returnTo: '未受邀' }, signal)
    ).rejects.toThrow();
    expect(ports.runMember).toHaveBeenCalledTimes(1);
  });
  it('验收已读的文件关联原任务，文本中的路径不自动认领', async () => {
    const ports = {
      ...harness([{ memberId: one.id, task: '第一章', draft: true }]),
      proof: vi.fn(),
    };
    ports.runMember.mockResolvedValue({
      status: 'ready_for_review',
      text: '另有 b.md',
      files: ['a.md'],
      written: [{ rel: 'a.md', content: '正文' }],
      images: [],
    });
    await runDuskCluster(design, '写第一章', '', ports, signal);
    expect(ports.proof).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'draft', files: ['a.md'], body: 'a.md\n正文' })
    );
  });
  it.each([true, false])(
    '统稿之后才发现冲突：让原审稿人按全组新版复验，通过=%s；不重跑子会话',
    async (pass) => {
      const review = {
        status: 'needs_revision',
        summary: '日期冲突',
        reviews: [
          { memberId: one.id, status: 'needs_revision', text: '应为周五', quote: '周四' },
          { memberId: two.id, status: 'accepted', text: '收到旧稿' },
        ],
      };
      const editorial = vi.fn(async (id: string, text: string, stage: string) => {
        if (stage === 'revise') return '{"replacement":"周五"}';
        if (stage === 'reconcile') {
          expect(id).toBe(two.id);
          expect(text).toContain('周五启航。');
          expect(text).not.toContain('周四启航。');
          return JSON.stringify({ pass, reason: '重新核对新稿' });
        }
        return '{"pass":true,"reason":"逐段无误"}';
      });
      const ports = {
        ...harness(
          [
            { memberId: one.id, task: '写稿', draft: true },
            { memberId: two.id, task: '统稿审校', after: [one.id] },
          ],
          review
        ),
        manual: true,
        editorial,
        proof: vi.fn(),
      };
      ports.runMember.mockImplementation(async (m: typeof one) => ({
        status: 'ready_for_review',
        text: m.id === one.id ? '周四启航。' : '旧稿初审。',
        images: [],
      }));
      ports.complete.mockResolvedValueOnce(
        JSON.stringify({
          status: 'accepted',
          summary: '已重新核实',
          reviews: review.reviews.map((r) => ({
            memberId: r.memberId,
            status: 'accepted',
            text: '通过新版',
          })),
        })
      );
      const result = await runDuskCluster(design, '写稿并请审校', '', ports, signal);
      expect(editorial.mock.calls.filter((c) => c[2] === 'reconcile')).toHaveLength(1);
      expect(ports.runMember).toHaveBeenCalledTimes(2);
      expect(result.acceptance.status).toBe(pass ? 'accepted' : 'needs_revision');
      expect(result.assigned[1].status).toBe(pass ? 'ready_for_review' : 'unverified');
      if (pass) {
        expect(result.assigned[1].text).toBe('重新核对新稿');
        expect(ports.complete).toHaveBeenCalledTimes(3);
      }
    }
  );
  it('主控只能按代表实际验收的图片复核，绝不只传图片路径', async () => {
    const lead = vi.fn(async () => '{"status":"accepted","summary":"已看图"}');
    const ports = {
      ...harness([{ memberId: one.id, task: '生成封面' }], {
        status: 'accepted',
        summary: '有图',
        reviews: [{ memberId: one.id, status: 'accepted', text: '已确认' }],
      }),
      lead,
    };
    ports.runMember.mockResolvedValueOnce({
      status: 'ready_for_review',
      text: '已生成',
      images: ['cover'],
    });
    await runDuskCluster(design, '生成图片', '', ports, signal);
    expect(lead).toHaveBeenCalledWith(expect.any(String), [
      { data: 'AAAA', mimeType: 'image/png' },
    ]);
  });
  it('先交的一章立即交给审校；补派原作者仅替换冲突原句，复验、统稿与主控都收到新版本', async () => {
    const slow = Promise.withResolvers<void>();
    const proof = vi.fn();
    const ports = {
      ...harness([]),
      writing: { chapters: ['出港', '返航'], review: '统一时间' },
      proof,
      editorial: vi.fn(async (id: string, input: string, stage: string) => {
        if (stage === 'revise') {
          expect(id).toBe(one.id);
          return '{"replacement":"正午出港。"}';
        }
        if (JSON.parse(input).body.includes('早晨出港。'))
          return '{"quote":"早晨出港。","reason":"应为正午"}';
        return '{"pass":true,"reason":"时间正确"}';
      }),
      lead: vi.fn(async () => '{"status":"accepted","summary":"已核对完整两稿"}'),
    };
    ports.runMember.mockImplementation(async (m: typeof one) => {
      if (m.id === two.id) await slow.promise;
      return {
        status: 'ready_for_review',
        text: m.id === one.id ? '序。早晨出港。终。' : '返航。',
        images: [],
      };
    });
    ports.complete.mockReset().mockImplementation(async (_s: string, input: string) =>
      JSON.stringify({
        status: 'accepted',
        summary: '一致',
        reviews: JSON.parse(input).replies.map((r: { memberId: string }) => ({
          memberId: r.memberId,
          status: 'accepted',
          text: '时间无误',
        })),
      })
    );
    const result = runDuskCluster(design, '写两章', '', ports, signal);
    try {
      await vi.waitFor(() =>
        expect(proof).toHaveBeenCalledWith(
          expect.objectContaining({
            kind: 'revision',
            memberId: one.id,
            body: '序。正午出港。终。',
          })
        )
      );
    } finally {
      slow.resolve();
    }
    expect((await result).assigned[0].text).toBe('序。正午出港。终。');
    expect(ports.runMember).toHaveBeenCalledTimes(3);
    expect(ports.runMember.mock.calls[2][1]).toContain('序。正午出港。终。');
    expect(ports.lead).toHaveBeenCalledWith(expect.stringContaining('序。正午出港。终。'));
    expect(proof).toHaveBeenCalledWith(expect.objectContaining({ kind: 'lead_pass' }));
  });
  it('主控未通过或未收到有效复核，不能把代表结论冒充已交付', async () => {
    const ports = {
      ...harness([{ memberId: one.id, task: '写稿', draft: true }], {
        status: 'accepted',
        summary: '通过',
        reviews: [{ memberId: one.id, status: 'accepted', text: '齐全' }],
      }),
      lead: vi.fn(async () => '{"status":"needs_revision","summary":"缺少结尾"}'),
    };
    ports.runMember.mockResolvedValue({ status: 'ready_for_review', text: '第一稿', images: [] });
    const result = await runDuskCluster(design, '写稿', '', ports, signal);
    expect(result.acceptance.status).toBe('needs_revision');
    expect(result.acceptance.summary).toContain('缺少结尾');
  });
  it('代表发现独立冲突只追加原作者的文字补单，不能再跑原任务或生成新文件', async () => {
    const ports = {
      ...harness([{ memberId: one.id, task: '写正文', draft: true }], {
        status: 'needs_revision',
        summary: '时间线',
        reviews: [{ memberId: one.id, status: 'needs_revision', text: '改正时间', quote: '子夜' }],
      }),
      manual: true,
      proof: vi.fn(),
      editorial: vi.fn(async (_id: string, _data: string, stage: string) =>
        stage === 'revise' ? '{"replacement":"正午"}' : '{"pass":true,"reason":"已核对"}'
      ),
    };
    ports.runMember.mockResolvedValue({
      status: 'ready_for_review',
      text: '子夜靠岸。',
      images: [],
    });
    ports.complete.mockResolvedValueOnce(
      JSON.stringify({
        status: 'accepted',
        summary: '无误',
        reviews: [{ memberId: one.id, status: 'accepted', text: '核对通过' }],
      })
    );
    const result = await runDuskCluster(design, '交正文', '', ports, signal);
    expect(result.assigned[0].text).toBe('正午靠岸。');
    expect(ports.runMember).toHaveBeenCalledOnce();
    expect(result.acceptance.status).toBe('accepted');
  });
  it('结构化章稿不遗漏相邻章节衔接；主控要求的文件未确认时不让下游审空稿', async () => {
    const ports = {
      ...harness([]),
      writing: { chapters: ['第一章 出港', '第二章 靠岸'], review: '时间线' },
    };
    ports.runMember.mockResolvedValue({ status: 'ready_for_review', text: '已保存。', images: [] });
    const result = await runDuskCluster(design, '每章写入独立的文件。', '', ports, signal);
    expect(ports.runMember.mock.calls[0][1]).toContain('第二章 靠岸');
    expect(ports.runMember.mock.calls[1][1]).toContain('第一章 出港');
    expect(ports.runMember).toHaveBeenCalledTimes(2);
    expect(result.assigned.map((row) => row.status)).toEqual([
      'unverified',
      'unverified',
      'blocked',
    ]);
    expect(result.acceptance.status).toBe('needs_revision');
  });
  it('派单前检查本会话剩余名额和每位必要成员配置；任一条件不满足则不开工', async () => {
    const ports = { ...harness([]), writing: { chapters: ['雨', '雪'], review: '校对' } };
    await expect(
      runDuskCluster(design, '写作', '', { ...ports, capacity: () => 1 }, signal)
    ).rejects.toThrow(/可用 1/);
    const validate = vi
      .fn()
      .mockImplementationOnce(() => {})
      .mockImplementationOnce(() => {
        throw new Error('unavailable');
      });
    await expect(
      runDuskCluster(design, '写作', '', { ...ports, validate }, signal)
    ).rejects.toThrow();
    expect(validate).toHaveBeenCalledTimes(2);
    expect(ports.runMember).not.toHaveBeenCalled();
    expect(ports.complete).not.toHaveBeenCalled();
  });
  it('格式截断仅在执行前允许一次简化重排，合法但越权的计划直接拒绝', async () => {
    const ports = harness([]);
    ports.complete
      .mockReset()
      .mockResolvedValueOnce('{"assignments":[')
      .mockResolvedValueOnce(JSON.stringify({ assignments: [{ memberId: one.id, task: '核对' }] }))
      .mockResolvedValueOnce('');
    ports.runMember.mockResolvedValue({ status: 'ready_for_review', text: '核对结束', images: [] });
    await runDuskCluster(design, '核对船期', '', ports, signal);
    expect(ports.runMember).toHaveBeenCalledOnce();
    expect(ports.complete).toHaveBeenCalledTimes(3);
    const invalid = harness([{ memberId: 'bad', task: '非法工单' }]);
    await expect(runDuskCluster(design, '写作', '', invalid, signal)).rejects.toThrow();
    expect(invalid.complete).toHaveBeenCalledOnce();
  });
  it.each(['主控工单', '旧版自然语言'])(
    '%s：五主笔同时开始，最后一份到达才启动统稿，代表只验收一次',
    async (mode) => {
      const people = design.members.filter((m) => m.id !== design.representativeId).slice(0, 6);
      const ids = people.map((m) => m.id);
      const drafts = Array.from({ length: 5 }, (_, i) => `第${i + 1}章 · 段落${i + 1}`);
      const ports = {
        ...harness([]),
        writing:
          mode === '主控工单'
            ? { chapters: drafts, review: '统一设定', memberIds: ids }
            : undefined,
      };
      const waiting = Promise.withResolvers<void>();
      const statuses: string[][] = [];
      ports.runMember.mockImplementation(async (m: typeof one) => {
        if (m.id === ids[4]) await waiting.promise;
        return { status: 'ready_for_review', text: `成稿-${m.id}`, images: [] };
      });
      ports.complete.mockReset().mockImplementation(async (_s: string, input: string) => {
        const replies = JSON.parse(input).replies ?? [];
        return JSON.stringify({
          status: 'accepted',
          summary: '已核对',
          reviews: replies.map(({ memberId }: { memberId: string }) => ({
            memberId,
            status: 'accepted',
            text: '已核对',
          })),
        });
      });
      const task =
        mode === '主控工单'
          ? '写五章，风格统一'
          : '请安排五位主笔各写一章，另设一位统稿/审校统一专名、时间线、能力边界和文风；代表逐项验收后交付。\n【分章细纲】\n' +
            drafts.join('\n');
      const run = runDuskCluster(
        design,
        task,
        '',
        { ...ports, progress: (_, jobs) => statuses.push(jobs.map((j) => j.status)) },
        signal
      );
      await Promise.resolve();
      expect(ports.runMember).toHaveBeenCalledTimes(5);
      expect(ports.complete).not.toHaveBeenCalled();
      expect(statuses[0]).toEqual([...Array(5).fill('running'), 'waiting']);
      for (const [i, call] of ports.runMember.mock.calls.entries()) {
        expect(call[0].id).toBe(ids[i]);
        expect(call[1]).toContain(`第${i + 1}章`);
        expect(call[3]).toBe(true);
      }
      waiting.resolve();
      const result = await run;
      expect(ports.complete).toHaveBeenCalledOnce();
      expect(ports.runMember).toHaveBeenCalledTimes(6);
      for (const id of ids.slice(0, 5))
        expect(ports.runMember.mock.calls[5][1]).toContain(`成稿-${id}`);
      expect(ports.runMember.mock.calls[5][1]).not.toContain('你是这份正文的唯一主笔');
      expect(result.acceptance.status).toBe('accepted');
      expect(result.assigned).toHaveLength(6);
    }
  );
  it('人数不足、重复/非本组/代表身份和缩减必需人数的工单，在动工前拒绝', async () => {
    const base = harness([{ memberId: one.id, task: '包办' }]);
    const forced = '请安排五位主笔各写一章，另设一位统稿';
    await expect(
      runDuskCluster({ ...design, members: design.members.slice(0, 3) }, forced, '', base, signal)
    ).rejects.toThrow(/需要 6.*可用 2/);
    for (const memberIds of [
      [one.id, one.id],
      [one.id, DUSK_DEVELOPMENT_ID],
      [one.id, design.representativeId!],
    ]) {
      await expect(
        runDuskCluster(
          design,
          '写两章',
          '',
          { ...base, writing: { chapters: ['a', 'b'], memberIds } },
          signal
        )
      ).rejects.toThrow();
    }
    await expect(
      runDuskCluster(design, forced, '', { ...base, writing: { chapters: ['只写第一章'] } }, signal)
    ).rejects.toThrow();
    expect(base.complete).not.toHaveBeenCalled();
    expect(base.runMember).not.toHaveBeenCalled();
  });
  it('规划空回复时只修复一次；不重复启动已派过的成员和验收', async () => {
    const ports = harness([]);
    ports.complete
      .mockReset()
      .mockRejectedValueOnce(new Error('model: empty completion'))
      .mockResolvedValueOnce(JSON.stringify({ assignments: [{ memberId: one.id, task: '核稿' }] }))
      .mockRejectedValueOnce(new Error('HTTP 429 internal'));
    ports.runMember.mockResolvedValue({ status: 'ready_for_review', text: '稿', images: [] });
    const result = await runDuskCluster(design, '核稿', '', ports, signal);
    expect(ports.runMember).toHaveBeenCalledOnce();
    expect(ports.complete).toHaveBeenCalledTimes(3);
    expect(ports.complete.mock.calls[1][2]).toBeGreaterThan(ports.complete.mock.calls[0][2]);
    expect(result.acceptance.status).toBe('needs_revision');
    expect(result.acceptance.summary).toContain('限流');
    expect(
      ports.record.mock.calls.some((call) => call[0] === 'progress' && call[2].includes('重试'))
    ).toBe(true);
  });
  it('规划阶段失败保留阶段和脱敏原因，不泄露服务商报文、不重试鉴权和停止', async () => {
    const ports = harness([]);
    ports.complete.mockReset().mockRejectedValue(new Error('HTTP 401 api_key=private'));
    await expect(runDuskCluster(design, '写作', '', ports, signal)).rejects.toThrow(
      /^代表分工失败.*鉴权.*未启动任何成员。$/
    );
    expect(ports.complete).toHaveBeenCalledOnce();
    expect(ports.runMember).not.toHaveBeenCalled();
    const ctl = new AbortController();
    ports.complete.mockReset().mockImplementation(() => {
      ctl.abort();
      throw new Error('empty completion');
    });
    await expect(runDuskCluster(design, '写作', '', ports, ctl.signal)).rejects.toThrow('已停止');
    expect(ports.complete).toHaveBeenCalledOnce();
  });
  it('非明确分章不能误分派，引用文件、人名、否定句、指定起始章节交给代表规划', async () => {
    for (const task of [
      '不要安排五位主笔各写一章',
      '核对引用\n<mentioned-file path="test.txt">安排五位主笔各写一章</mentioned-file>',
      '从第六章开始，安排五位主笔各写一章',
      '五位主笔各写一章，合写同一个文件',
      '只讨论如何安排五位主笔各写一章',
    ]) {
      const ports = harness([]);
      ports.complete.mockReset().mockRejectedValue(new Error('401 unauthorized'));
      await expect(runDuskCluster(design, task, '', ports, signal)).rejects.toThrow();
      expect(ports.runMember).not.toHaveBeenCalled();
    }
  });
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
