import { toLocalImageUrl } from '@shared/localImage';
import { previewImageMime } from '@shared/markdownPreviewImage';
import { useEffect, useState } from 'react';
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from '@/components/ui/dialog';

export type DuskFileTarget =
  | { kind: 'workspace'; conversationId: string; projectId: string; rel: string }
  | { kind: 'generated'; path: string }
  | { kind: 'session-image'; conversationId: string; projectId: string; id: string; name: string };

type Preview =
  | { kind: 'image'; src: string }
  | { kind: 'text'; content: string }
  | { kind: 'error'; text: string };
const failures: Record<string, string> = {
  'too-large': '文件太大，无法在这里预览。',
  binary: '此文件格式暂不支持预览。',
  unsupported: '此图片格式暂不支持预览。',
  'invalid-path': '文件已不在当前工作区。',
};

export function duskFileName(file: string): string {
  return file.split(/[/\\]/u).at(-1) || file;
}

export function DuskFilePreview({
  target,
  onClose,
}: {
  target: DuskFileTarget;
  onClose: () => void;
}) {
  const file =
    target.kind === 'workspace'
      ? target.rel
      : target.kind === 'generated'
        ? target.path
        : target.name;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogPopup className="sm:max-w-[min(960px,92vw)]">
        <DialogHeader>
          <DialogTitle className="break-all">{duskFileName(file)}</DialogTitle>
          <DialogDescription>
            {target.kind === 'workspace'
              ? target.rel
              : target.kind === 'session-image'
                ? '会话产物 · 保存在会话目录外'
                : '成员生成的原图'}
          </DialogDescription>
        </DialogHeader>
        <DialogPanel className="min-h-24 max-h-[72vh]">
          <PreviewBody target={target} />
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}

function PreviewBody({ target }: { target: DuskFileTarget }) {
  const [preview, setPreview] = useState<Preview | null>(null);
  useEffect(() => {
    if (target.kind === 'generated') return;
    setPreview(null);
    let current = true;
    const { conversationId, projectId } = target;
    const fail = (error: string): Preview => ({
      kind: 'error',
      text: failures[error] ?? '文件不可读，可能已移动或删除。',
    });
    void (async () => {
      try {
        const api = window.electronAPI.workspaceFiles;
        if (target.kind === 'session-image') {
          const result = await api.duskSessionArtifacts({
            conversationId,
            projectId,
            operation: 'read-image',
            id: target.id,
          });
          if (current)
            setPreview(
              result.ok && result.kind === 'image'
                ? { kind: 'image', src: result.dataUrl }
                : fail(result.ok ? 'unavailable' : result.error)
            );
          return;
        }
        const { rel } = target;
        const request = { conversationId, projectId, rel };
        const result = previewImageMime(rel)
          ? await api.readImage(request)
          : await api.read(request);
        if (!current) return;
        setPreview(
          !result.ok
            ? fail(result.error)
            : 'dataUrl' in result
              ? { kind: 'image', src: result.dataUrl }
              : { kind: 'text', content: result.content }
        );
      } catch {
        if (current) setPreview(fail('unavailable'));
      }
    })();
    return () => {
      current = false;
    };
  }, [target]);
  const result: Preview | null =
    preview ??
    (target.kind === 'generated' ? { kind: 'image', src: toLocalImageUrl(target.path) } : null);
  if (!result)
    return (
      <p role="status" className="py-6 text-sm text-muted-foreground">
        正在读取文件…
      </p>
    );
  if (result.kind === 'error')
    return (
      <p role="alert" className="py-6 text-sm text-muted-foreground">
        {result.text}
      </p>
    );
  if (result.kind === 'image')
    return (
      <img
        src={result.src}
        alt="图片预览"
        className="mx-auto max-h-[62vh] max-w-full object-contain"
        onError={() => setPreview({ kind: 'error', text: '图片不可读，可能已移动或删除。' })}
      />
    );
  return result.content ? (
    <pre className="whitespace-pre-wrap break-words pb-4 font-mono text-xs leading-relaxed">
      {result.content}
    </pre>
  ) : (
    <p className="py-6 text-sm text-muted-foreground">这是一个空文件。</p>
  );
}
