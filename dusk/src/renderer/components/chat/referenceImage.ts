import {
  imageGenerationPreviewPaths,
  parseGeneratedImagePaths,
} from '@shared/imageGenerationResults';
import { previewImageMime } from '@shared/markdownPreviewImage';
import type { AttachedImage, ProjectedMessage } from '@shared/types/agent';
import { useSessionsStore } from '@/stores/sessions';
import { displayedConversationId } from '@/stores/sessions/chatChrome';
import { toWorkspaceRelativePath } from './markdownLinks';

export interface ImageScope {
  conversationId: string;
  projectId: string;
  kind?: string;
  cwd?: string;
}

// 时间线直接保留投影中该批产物数组的引用。不凭文件名、缩略图、工具参数或当前可见行号认领。
function imageOwner(scope: ImageScope, batch: readonly string[]) {
  const state = useSessionsStore.getState();
  const chat = state.conversations[scope.conversationId];
  if (
    !chat ||
    chat.id !== displayedConversationId(state) ||
    chat.projectId !== scope.projectId ||
    chat.archived ||
    chat.ended ||
    chat.rewinding ||
    chat.restoringFiles ||
    chat.pendingApprovals?.length
  )
    return null;
  const index = chat.messages.findIndex(
    (message) =>
      message.role === 'toolResult' &&
      !message.isError &&
      (message.toolName === 'ImageGen' || message.toolName === 'codemode') &&
      message.generatedImages === batch
  );
  if (index >= 0)
    return { message: chat.messages[index], before: (chat.historyBaseIndex ?? 0) + index + 1 };
  for (const entry of chat.customEntries ?? []) {
    if (entry.kind !== 'agent-completed' || entry.receiptImages !== batch) continue;
    const child = state.conversations[entry.child.sessionId];
    if (child && (child.parentId !== chat.id || child.generation !== entry.child.generation))
      return null;
    return { childId: entry.child.sessionId };
  }
  return null;
}

// 直接 ImageGen 把成功项的原始字节依次写入同条 JSONL。codemode 会合并、去重并混入
// 其他工具的预览，不能拿它的 image 块下标和产物路径配对。
function originalFromHistory(message: ProjectedMessage, path: string) {
  if (message.role !== 'toolResult' || message.toolName !== 'ImageGen' || message.isError)
    return null;
  const text = message.content
    .flatMap((part) => (part.type === 'text' ? [part.text] : []))
    .join('\n');
  const paths = imageGenerationPreviewPaths(text);
  const images = message.content.filter((part) => part.type === 'image');
  if (
    images.length !== paths.length ||
    paths.length !== message.generatedImages?.length ||
    paths.some((item, i) => item !== message.generatedImages?.[i])
  )
    return null;
  const image = images[paths.indexOf(path)];
  return image ? `data:${image.mimeType};base64,${image.data}` : null;
}

async function readOriginal(
  scope: ImageScope,
  owner: NonNullable<ReturnType<typeof imageOwner>>,
  path: string,
  current: () => boolean
) {
  const { conversationId, projectId, kind, cwd } = scope;
  const { workspaceFiles, agent } = window.electronAPI;
  // SSH 生图也在桌面主机，不能用同名远端文件替代。临时会话的 cwd 不是项目根目录。
  const rel = kind === 'ssh' || kind === 'scratch' ? null : toWorkspaceRelativePath(path, cwd);
  if (rel) {
    const request = { conversationId, projectId, rel };
    const file = await workspaceFiles.absPath(request);
    if (!file.ok || !file.local || file.abs !== path || !current()) return null;
    const result = await workspaceFiles.readImage(request);
    return result.ok ? result.dataUrl : null;
  }
  if (kind === 'scratch' || owner.message?.toolName === 'codemode') {
    // 与 Main 的 duskSessionArtifacts 一致。只传标识，由 Main 重查归属和真实文件，拒绝后不降级。
    const key = new TextEncoder().encode(`${conversationId}\0${path}`);
    const digest = await crypto.subtle.digest('SHA-256', key);
    const id = Array.from(new Uint8Array(digest), (byte) =>
      byte.toString(16).padStart(2, '0')
    ).join('');
    if (!current()) return null;
    const result = await workspaceFiles.duskSessionArtifacts({
      conversationId,
      projectId,
      operation: 'read-image',
      id,
    });
    return result.ok && result.kind === 'image' ? result.dataUrl : null;
  }
  // 非临时项目的目录外原图只取会话权威记录，不读任意路径或 local-image 预览。
  if (owner.message) {
    const page = await agent.readParentHistoryTail(conversationId, owner.before);
    if (!page.ok) return null;
    const message = page.messages[owner.before - page.baseIndex - 1];
    return message && message.toolCallId === owner.message.toolCallId
      ? originalFromHistory(message, path)
      : null;
  }
  // 成员的图片常独占一页。只查本次登记的成员最近一轮，限制大历史的回读次数。
  let before: number | undefined;
  for (let i = 0; i < 12 && current(); i++) {
    const page = await agent.readChildRun(conversationId, owner.childId, before);
    if (!page.ok) break;
    for (let j = page.messages.length - 1; j >= 0; j--) {
      const message = page.messages[j];
      if (message.role === 'user') return null;
      if (message.generatedImages?.includes(path)) return originalFromHistory(message, path);
    }
    if (!page.baseIndex || (before !== undefined && page.baseIndex >= before)) break;
    before = page.baseIndex;
  }
  return null;
}

export async function readReferenceImage(
  scope: ImageScope,
  batch: readonly string[],
  path: string,
  current: () => boolean
): Promise<AttachedImage | null> {
  if (
    !batch.includes(path) ||
    !parseGeneratedImagePaths([path]) ||
    /(?:^|[\\/])\.{1,2}[\\/]/u.test(path)
  )
    return null;
  const mimeType = previewImageMime(path);
  if (!mimeType || !['image/png', 'image/jpeg', 'image/webp'].includes(mimeType)) return null;
  const owner = imageOwner(scope, batch);
  if (!owner) return null;
  const url = await readOriginal(scope, owner, path, current);
  const prefix = `data:${mimeType};base64,`;
  if (!current() || !url?.startsWith(prefix)) return null;
  const data = url.slice(prefix.length);
  if (
    !data ||
    data.length > 4 * Math.ceil((20 * 1024 * 1024) / 3) ||
    data.length % 4 ||
    /[^A-Za-z0-9+/=]/u.test(data)
  )
    return null;
  // 浏览器会自动探测格式；先核对原图文件头，不能让伪装的其他格式进入附件。
  const header = atob(data.slice(0, 16));
  if (
    (mimeType === 'image/png' && !header.startsWith('\x89PNG\r\n\x1a\n')) ||
    (mimeType === 'image/jpeg' && !header.startsWith('\xff\xd8\xff')) ||
    (mimeType === 'image/webp' && !(header.startsWith('RIFF') && header.endsWith('WEBP')))
  )
    return null;
  // 校验实际可解码性；不使用缩略图、画布或重编码，交给输入框的仍是原始字节。
  const image = new Image();
  image.src = url;
  await image.decode();
  return current() && imageOwner(scope, batch) ? { mimeType, data } : null;
}
