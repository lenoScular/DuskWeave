import type { DuskMemberReceiptStatus } from '@shared/types/agent';

export type DuskMemberReportStatus = DuskMemberReceiptStatus | 'failed';

export interface DuskMemberReport {
  status: DuskMemberReportStatus;
  text: string;
  images: readonly string[];
}

export type DuskReviewStatus = 'accepted' | 'needs_clarification' | 'needs_revision';

interface DuskReviewRow {
  memberId: string;
  status: DuskReviewStatus;
  text: string;
}

function jsonObject(text: string): Record<string, unknown> | null {
  if (text.length > 24_000) return null;
  try {
    const value: unknown = JSON.parse(
      text.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1')
    );
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    return Object.fromEntries(Object.entries(value));
  } catch {
    return null;
  }
}

/** 产物来自真实工具回执，不接受模型在正文里填写的图片路径。 */
export function readDuskMemberReport(
  text: string,
  images: readonly string[] = []
): DuskMemberReport & { status: DuskMemberReceiptStatus } {
  const row = jsonObject(text);
  const status = row?.status;
  if (
    row &&
    Object.keys(row).length === 2 &&
    typeof row.text === 'string' &&
    row.text.trim() &&
    (status === 'ready_for_review' || status === 'needs_clarification' || status === 'blocked')
  )
    return { status, text: row.text.trim().slice(0, 8_000), images };
  return { status: 'unverified', text: text.trim().slice(0, 8_000) || '未提交验收说明。', images };
}

export function parseDuskClusterReview(
  text: string,
  reports: readonly (DuskMemberReport & { memberId: string })[]
): { status: DuskReviewStatus; summary: string; reviews: DuskReviewRow[] } | null {
  const row = jsonObject(text);
  if (
    !row ||
    Object.keys(row).length !== 3 ||
    typeof row.summary !== 'string' ||
    !row.summary.trim() ||
    (row.status !== 'accepted' &&
      row.status !== 'needs_clarification' &&
      row.status !== 'needs_revision') ||
    row.summary.length > 8_000 ||
    !Array.isArray(row.reviews) ||
    row.reviews.length !== reports.length
  )
    return null;
  const remaining = new Map(reports.map((report) => [report.memberId, report]));
  const reviews: DuskReviewRow[] = [];
  for (const item of row.reviews as unknown[]) {
    if (
      !item ||
      typeof item !== 'object' ||
      Object.keys(item).length !== 3 ||
      !('memberId' in item) ||
      typeof item.memberId !== 'string' ||
      !('text' in item) ||
      typeof item.text !== 'string' ||
      !item.text.trim() ||
      item.text.length > 1_500 ||
      !('status' in item) ||
      (item.status !== 'accepted' &&
        item.status !== 'needs_clarification' &&
        item.status !== 'needs_revision')
    )
      return null;
    const report = remaining.get(item.memberId);
    if (
      !report ||
      (item.status === 'accepted' && report.status !== 'ready_for_review') ||
      (report.status === 'needs_clarification' && item.status !== 'needs_clarification')
    )
      return null;
    remaining.delete(item.memberId);
    reviews.push({ memberId: item.memberId, status: item.status, text: item.text.trim() });
  }
  if (
    reviews.some((review) => review.status === 'needs_clarification') &&
    row.status !== 'needs_clarification'
  )
    return null;
  if (reviews.some((review) => review.status === 'needs_revision') && row.status === 'accepted')
    return null;
  return { status: row.status, summary: row.summary.trim(), reviews };
}
