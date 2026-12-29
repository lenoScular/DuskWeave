import { BookOpen, ChevronLeft, ChevronRight, FileText } from 'lucide-react';
import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogTitle,
} from '@/components/ui/dialog';
import { type Chapter, markedPassage, type TaskPosition } from './manuscript';

export interface ReadingActions {
  read: (position: TaskPosition) => void;
  file: (rel: string, position: TaskPosition) => void;
  task: (run: string, member: string) => void;
}
export function ReadingLinks({ chapter, actions }: { chapter: Chapter; actions: ReadingActions }) {
  const position = { run: chapter.run, member: chapter.member };
  return (
    <div className="dm-row mt-3 flex-wrap">
      <button type="button" className="dm-main" onClick={() => actions.read(position)}>
        <BookOpen />
        {chapter.isChapter ? '沉浸阅读' : '查看回执'}
      </button>
      {chapter.files.map((file) => (
        <button
          className="dm-btn max-w-full"
          key={file}
          title={file}
          type="button"
          onClick={() => actions.file(file, position)}
        >
          <FileText />
          <span className="truncate">{file}</span>
        </button>
      ))}
    </div>
  );
}

export function ManuscriptReader({
  chapters,
  member,
  actions,
  close,
}: {
  chapters: Chapter[];
  member: string;
  actions: ReadingActions;
  close: () => void;
}) {
  const [version, setVersion] = useState<'original' | 'latest'>('latest');
  const [size, resize] = useState(18);
  const chapter = chapters.find((c) => c.member === member);
  if (!chapter) return null;
  const list = chapters.filter((item) => item.isChapter === chapter.isChapter);
  const index = list.indexOf(chapter);
  const edited = !!chapter.revision && version === 'latest';
  const text = edited ? chapter.revision : chapter.draft;
  const mark = markedPassage(chapter.draft, chapter.revision, chapter.issue, edited);
  const task = () => actions.task(chapter.run, member);
  function switchTo(next: Chapter) {
    setVersion('latest');
    actions.read({ run: next.run, member: next.member });
  }
  return (
    <Dialog
      open
      onOpenChange={(value) => {
        if (!value) close();
      }}
    >
      <DialogContent
        className="dm flex h-[88dvh] w-[94vw] max-w-4xl flex-col"
        aria-label="稿件阅读器"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <BookOpen /> {chapter.isChapter ? '沉浸阅读' : '交付回执'}{' '}
            <span className="dm-pill">{chapter.status}</span>
          </DialogTitle>
          <DialogDescription>
            {chapter.job.name} · {chapter.job.task.slice(0, 90)}{' '}
          </DialogDescription>
          <div className="dm-row flex-wrap">
            <select
              aria-label="切换章节"
              value={member}
              className="dm-field min-w-0 flex-1"
              onChange={(event) => {
                const next = list.find((c) => c.member === event.target.value);
                if (next) switchTo(next);
              }}
            >
              {list.map((c, i) => (
                <option value={c.member} key={c.member}>
                  {i + 1} · {c.job.name} · {c.job.task.slice(0, 34)}
                </option>
              ))}
            </select>
            <div className="dm-tabs">
              <button type="button" aria-pressed={!edited} onClick={() => setVersion('original')}>
                v1 {chapter.isChapter ? '初稿' : '原件'}
              </button>
              {chapter.revision && (
                <button type="button" aria-pressed={edited} onClick={() => setVersion('latest')}>
                  v2 修订稿
                </button>
              )}
            </div>
            <button
              type="button"
              aria-label="缩小稿件"
              disabled={size <= 14}
              onClick={() => resize(size - 2)}
            >
              A−
            </button>
            <button
              type="button"
              aria-label="放大稿件"
              disabled={size >= 28}
              onClick={() => resize(size + 2)}
            >
              A+
            </button>
          </div>
        </DialogHeader>
        <DialogPanel className="min-h-0 flex-1 overflow-auto" key={`${member}/${version}`}>
          <article
            className="mx-auto max-w-[36em] py-5 font-serif leading-[2] whitespace-pre-wrap wrap-anywhere select-text"
            style={{ fontSize: size }}
          >
            {mark ? (
              <>
                {mark[0]}
                <button
                  className="rounded bg-accent px-1 text-left font-inherit underline decoration-dashed underline-offset-4"
                  type="button"
                  title="回到冲突对应的分工与复验记录"
                  onClick={task}
                >
                  <mark className="bg-transparent text-primary">{mark[1] || '〔变更位置〕'}</mark>
                </button>
                {mark[2]}
              </>
            ) : (
              text
            )}
          </article>
        </DialogPanel>
        <DialogFooter className="flex-col sm:flex-col">
          <details className="max-h-32 w-full overflow-auto text-xs">
            <summary className="cursor-pointer">
              {chapter.issue ? '冲突依据与验收' : '验收记录'} · {chapter.decision.slice(0, 70)}
            </summary>
            <p className="whitespace-pre-wrap">
              {[chapter.issue, chapter.decision, chapter.lead].filter(Boolean).join('\n')}
            </p>
          </details>
          <div className="dm-row w-full flex-wrap">
            <button type="button" onClick={() => switchTo(list[index - 1])} disabled={!index}>
              <ChevronLeft />
              上一篇
            </button>
            <small>
              {index + 1} / {list.length}
            </small>
            <button
              type="button"
              onClick={() => switchTo(list[index + 1])}
              disabled={index === list.length - 1}
            >
              下一篇
              <ChevronRight />
            </button>
            {chapter.files.map((f) => (
              <button
                key={f}
                className="max-w-36 truncate"
                title={f}
                type="button"
                onClick={() => actions.file(f, { run: chapter.run, member })}
              >
                {f}
              </button>
            ))}
            <button type="button" className="dm-btn ml-auto" onClick={task}>
              回到分工
            </button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
