import type { AttachedImage } from '@shared/types/agent';
import { createContext, type RefObject, useContext, useState } from 'react';
import { useChatHost } from './chatHost';
import { type ImageScope, readReferenceImage } from './referenceImage';

export interface ReferenceTarget {
  conversationId: string;
  append: (image: AttachedImage) => void;
}

// 只在同一个 ChatView 内传递；不走会把异步结果交给「最近注册的输入框」的全局桥。
export const GeneratedImageContext = createContext<
  (ImageScope & { target: RefObject<ReferenceTarget | null>; locked: boolean }) | null
>(null);

export function GeneratedImageReference({
  path,
  batch,
}: {
  path: string;
  batch: readonly string[];
}) {
  const scope = useContext(GeneratedImageContext);
  const host = useChatHost();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!scope || host) return null;

  const attach = async () => {
    const target = scope.target.current;
    if (!target || target.conversationId !== scope.conversationId || pending) return;
    const current = () => target === scope.target.current;
    setPending(true);
    setFailed(false);
    try {
      const image = await readReferenceImage(scope, batch, path, current);
      if (!current()) return;
      if (image) target.append(image);
      else setFailed(true);
    } catch {
      if (current()) setFailed(true);
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center justify-end gap-2 px-3 text-xs">
      {failed && (
        <span role="alert" className="text-muted-foreground">
          原图不可用或无权读取，请重试。
        </span>
      )}
      <button
        type="button"
        className="text-primary hover:underline disabled:opacity-60"
        onClick={attach}
        aria-busy={pending}
        disabled={pending || scope.locked}
      >
        {pending ? '正在读取原图…' : '引用此图'}
      </button>
    </div>
  );
}
