import { toLocalImageUrl } from '@shared/localImage';
import { FileText, Image as ImageIcon } from 'lucide-react';
import { useContext, useState } from 'react';
import {
  DuskFilePreview,
  type DuskFileTarget,
  duskFileName,
} from '@/components/app/DuskFilePreview';
import { DuskBrowserContext, useConversationFilePanel } from '../app/conversationFilePanel';
import { GeneratedImageReference } from './GeneratedImageReference';
import { DuskPathLink, MarkdownLinkContext } from './Markdown';

export function DuskMemberArtifacts({
  images = [],
  files = [],
}: {
  images?: readonly string[];
  files?: readonly string[];
}) {
  const scope = useContext(MarkdownLinkContext);
  const browser = useContext(DuskBrowserContext);
  const openFile = useConversationFilePanel();
  const [preview, setPreview] = useState<DuskFileTarget>();
  if (!images.length && !files.length) return null;
  return (
    <section className="mt-2 flex flex-wrap gap-2" aria-label="成员交付物">
      {images.map((path) => (
        <div key={path} className="min-w-0 max-w-full space-y-1">
          <GeneratedImage path={path} onOpen={() => setPreview({ kind: 'generated', path })} />
          <GeneratedImageReference path={path} batch={images} />
        </div>
      ))}
      {scope &&
        files.map((rel) =>
          browser ? (
            <span
              key={rel}
              className="inline-flex max-w-full items-center gap-1 rounded-md bg-muted/60 px-2 py-1.5 text-xs"
              title={rel}
            >
              <FileText className="size-3.5 shrink-0" aria-hidden="true" />
              <DuskPathLink path={rel}>{duskFileName(rel)}</DuskPathLink>
              {openFile && /\.(?:txt|md|markdown)$/i.test(rel) && (
                <button
                  type="button"
                  className="shrink-0 text-muted-foreground hover:text-foreground"
                  onClick={() => openFile(rel)}
                >
                  阅读
                </button>
              )}
            </span>
          ) : (
            <button
              type="button"
              key={rel}
              title={rel}
              className="inline-flex max-w-full items-center gap-1.5 self-start rounded-md bg-muted/60 px-2.5 py-1.5 text-xs text-foreground hover:bg-accent"
              aria-label={`预览文件：${rel}`}
              onClick={() =>
                openFile && /\.(?:txt|md|markdown)$/iu.test(rel)
                  ? openFile(rel)
                  : setPreview({
                      kind: 'workspace',
                      conversationId: scope.conversationId,
                      projectId: scope.projectId,
                      rel,
                    })
              }
            >
              <FileText className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{duskFileName(rel)}</span>
            </button>
          )
        )}
      {preview && <DuskFilePreview target={preview} onClose={() => setPreview(undefined)} />}
    </section>
  );
}

function GeneratedImage({ path, onOpen }: { path: string; onOpen: () => void }) {
  const [broken, setBroken] = useState(false);
  return (
    <button
      type="button"
      className="max-w-full cursor-zoom-in overflow-hidden rounded-md bg-muted/60 text-xs hover:bg-accent"
      aria-label={`预览图片：${duskFileName(path)}`}
      onClick={onOpen}
    >
      {broken ? (
        <span className="flex items-center gap-1.5 px-2.5 py-1.5">
          <ImageIcon className="size-3.5" aria-hidden="true" /> 查看图片
        </span>
      ) : (
        <img
          alt="成员生成的图片"
          src={toLocalImageUrl(path)}
          loading="lazy"
          className="block max-h-44 max-w-full object-contain"
          onError={() => setBroken(true)}
        />
      )}
    </button>
  );
}
