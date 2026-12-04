import { DUSK_CLUSTER_MEMBER_LIMIT } from './maxActiveCoworkers';
import type { AttachedImage } from './types/agent';

export const DUSK_REVIEW_IMAGE_LIMIT = DUSK_CLUSTER_MEMBER_LIMIT;
// 十位成员可各附一张样图，总 Base64 预算保持原来的 2,880,000 字符。
export const DUSK_REVIEW_IMAGE_MAX_CHARS = 2_880_000 / DUSK_REVIEW_IMAGE_LIMIT;

export function parseDuskReviewImages(value: unknown): AttachedImage[] | null {
  if (!Array.isArray(value) || value.length > DUSK_REVIEW_IMAGE_LIMIT) return null;
  const result: AttachedImage[] = [];
  for (const row of value as unknown[]) {
    if (
      !row ||
      typeof row !== 'object' ||
      Object.keys(row).length !== 2 ||
      !('mimeType' in row) ||
      (row.mimeType !== 'image/png' &&
        row.mimeType !== 'image/jpeg' &&
        row.mimeType !== 'image/webp') ||
      !('data' in row) ||
      typeof row.data !== 'string' ||
      !row.data ||
      row.data.length > DUSK_REVIEW_IMAGE_MAX_CHARS ||
      row.data.length % 4 !== 0 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(row.data)
    )
      return null;
    result.push({ mimeType: row.mimeType, data: row.data });
  }
  return result;
}
