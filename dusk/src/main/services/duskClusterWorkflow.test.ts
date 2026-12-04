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
