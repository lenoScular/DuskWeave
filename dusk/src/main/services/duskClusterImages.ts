import { constants } from 'node:fs';
import { open, realpath } from 'node:fs/promises';
import path from 'node:path';
import { DUSK_REVIEW_IMAGE_MAX_CHARS, parseDuskReviewImages } from '@shared/duskReviewImages';
import type { AttachedImage } from '@shared/types/agent';
import { fitDataUrl } from './bots/mediaImage';

export function fitDuskClusterInputImage(image: AttachedImage): AttachedImage | null {
  if (parseDuskReviewImages([image])) return image;
  if (image.data.length > 28_000_000) return null;
  return makeReviewPreview(Buffer.from(image.data, 'base64'), image.mimeType);
}

function makeReviewPreview(bytes: Buffer, mime: string): AttachedImage | null {
  const preview = fitDataUrl(bytes, mime, DUSK_REVIEW_IMAGE_MAX_CHARS, 1200);
  const match = preview?.match(/^data:(image\/(?:png|jpeg|webp));base64,(.+)$/);
  return match ? { mimeType: match[1], data: match[2] } : null;
}

/** filename 来自该成员当轮的 ImageGen 投影，不接收模型自己填写的路径。 */
export async function loadDuskClusterReviewImage(filename: string): Promise<AttachedImage | null> {
  try {
    if ((await realpath(filename)) !== filename) return null;
    const file = await open(
      filename,
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
    );
    try {
      const stat = await file.stat();
      if (!stat.isFile() || stat.size < 8 || stat.size > 20 * 1024 * 1024) return null;
      const bytes = Buffer.alloc(stat.size);
      let offset = 0;
      while (offset < bytes.length) {
        const { bytesRead } = await file.read(bytes, offset, bytes.length - offset, offset);
        if (!bytesRead) return null;
        offset += bytesRead;
      }
      if ((await file.stat()).size !== stat.size || (await realpath(filename)) !== filename)
        return null;
      const ext = path.extname(filename).toLowerCase();
      const mime = ext === '.png' ? 'image/png' : ext === '.jpg' ? 'image/jpeg' : 'image/webp';
      return makeReviewPreview(bytes, mime);
    } finally {
      await file.close();
    }
  } catch {
    return null;
  }
}
