import { describe, expect, it } from 'vitest';
import { parseDuskClusterReview, readDuskMemberReport } from './duskClusterReview';

describe('集群验收协议', () => {
  it('把不懂的事项作为具体问题，而不是一个成功的回复', () => {
    expect(
      readDuskMemberReport('{"status":"needs_clarification","text":"镜头需要正视还是俯视？"}')
    ).toEqual({ status: 'needs_clarification', text: '镜头需要正视还是俯视？', images: [] });
    expect(readDuskMemberReport('已经完成。').status).toBe('unverified');
  });

  it('保留真实产物，模型正文不能替换图片回执', () => {
    const image = '/example/imagegen-test.png';
    expect(
      readDuskMemberReport('{"status":"ready_for_review","text":"构图完成"}', [image])
    ).toMatchObject({ status: 'ready_for_review', images: [image] });
    expect(
      readDuskMemberReport('{"status":"ready_for_review","text":"好了","images":["fake"]}').status
    ).toBe('unverified');
  });

  it('代表不得通过待澄清事项，须对每位实际成员给验收结论', () => {
    const reports = [
      { memberId: 'a', ...readDuskMemberReport('{"status":"ready_for_review","text":"已完成"}') },
      {
        memberId: 'b',
        ...readDuskMemberReport('{"status":"needs_clarification","text":"选择正视吗？"}'),
      },
    ];
    const checked = { memberId: 'a', status: 'accepted', text: '通过' };
    const question = { memberId: 'b', status: 'needs_clarification', text: '需传奇确认角度' };
    const candidate = (reviews: unknown) =>
      JSON.stringify({ status: 'needs_clarification', summary: '分项验收', reviews });
    expect(parseDuskClusterReview(candidate([checked]), reports)).toBeNull();
    expect(parseDuskClusterReview(candidate([checked, checked]), reports)).toBeNull();
    expect(
      parseDuskClusterReview(candidate([checked, { ...question, status: 'accepted' }]), reports)
    ).toBeNull();
    expect(parseDuskClusterReview(candidate([checked, question]), reports)?.status).toBe(
      'needs_clarification'
    );
  });
});
