import { useMemo, useState } from 'react';

const files = [
  { path: 'README.md', depth: 0, kind: 'md' },
  { path: 'docs', depth: 0, kind: 'dir' },
  { path: 'docs/交付说明.md', depth: 1, kind: 'md' },
  { path: 'docs/验收清单.md', depth: 1, kind: 'md' },
  { path: 'src', depth: 0, kind: 'dir' },
  { path: 'src/chat.ts', depth: 1, kind: 'code' },
  { path: 'notes.txt', depth: 0, kind: 'text' },
] as const;

const source = `# 交付说明

先跑 \`pnpm test\`，再看结果。

## 验收清单

- 收起右侧面板后，画布与预览不重新加载
- Markdown 在右侧预览，不再弹窗
- 分界线可以拖到会话区的 80%

pnpm test 通过后提交。`;

export function ConversationFilesTab() {
  const [expanded, setExpanded] = useState({ docs: true, src: true } as Record<string, boolean>);
  const [opened, setOpened] = useState('docs/交付说明.md');
  const [query, setQuery] = useState('');
  const [current, setCurrent] = useState(0);
  const matches = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    if (!needle) return [];
    return source.split('\n').flatMap((text, index) => {
      const hits: number[] = [];
      const hay = text.toLocaleLowerCase();
      for (let at = hay.indexOf(needle); at >= 0; at = hay.indexOf(needle, at + needle.length)) hits.push(at);
      return hits.map(() => index + 1);
    });
  }, [query]);
  const name = opened.split('/').at(-1)!;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-line/60 px-4 py-2.5">
        <div className="mr-auto min-w-0">
          <p className="truncate text-[13px] font-semibold">{name}</p>
          <p className="truncate text-[10px] text-quiet">{opened}</p>
        </div>
        <div className="flex items-center gap-1 rounded-control border border-line/70 bg-panel/80 pr-1 pl-2">
          <span className="icon-[lucide--search] size-3.5 text-quiet" aria-hidden="true" />
          <input
            aria-label="在文件中搜索"
            placeholder="搜索"
            value={query}
            onChange={(event) => { setQuery(event.target.value); setCurrent(0); }}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || !matches.length) return;
              event.preventDefault();
              setCurrent((index) => (index + (event.shiftKey ? -1 : 1) + matches.length) % matches.length);
            }}
            className="h-6 w-24 min-w-0 bg-transparent text-xs outline-none"
          />
          {matches.length > 0 && <span className="shrink-0 text-[10px] tabular-nums text-quiet">{current + 1}/{matches.length}</span>}
          <button type="button" aria-label="上一个匹配" disabled={!matches.length} onClick={() => setCurrent((index) => (index - 1 + matches.length) % matches.length)} className="grid size-6 place-items-center rounded text-quiet hover:bg-raised disabled:opacity-40">
            <span className="icon-[lucide--chevron-up] size-3.5" aria-hidden="true" />
          </button>
          <button type="button" aria-label="下一个匹配" disabled={!matches.length} onClick={() => setCurrent((index) => (index + 1) % matches.length)} className="grid size-6 place-items-center rounded text-quiet hover:bg-raised disabled:opacity-40">
            <span className="icon-[lucide--chevron-down] size-3.5" aria-hidden="true" />
          </button>
        </div>
        <button type="button" aria-label="关闭预览" onClick={() => setOpened('')} className="grid size-7 place-items-center rounded text-quiet hover:bg-raised">
          <span className="icon-[lucide--x] size-4" aria-hidden="true" />
        </button>
      </div>
      {query && (
        <p role="status" className="px-4 pt-1.5 text-[11px] text-muted">
          {matches.length ? `在第 ${matches[0]} 行起共 ${matches.length} 处` : '没有找到匹配内容'}
        </p>
      )}
      <div className="grid min-h-0 flex-1 grid-cols-[150px_minmax(0,1fr)]">
        <ul aria-label="会话文件" className="min-h-0 overflow-y-auto border-r border-line/55 px-2 py-2 text-xs">
          {files.map((file) => {
            if (file.kind === 'dir') {
              const open = expanded[file.path];
              return (
                <li key={file.path}>
                  <button type="button" onClick={() => setExpanded((value) => ({ ...value, [file.path]: !open }))} className="flex w-full items-center gap-1.5 rounded px-1.5 py-1 text-left text-muted hover:bg-raised">
                    <span className={`${open ? 'icon-[lucide--chevron-down]' : 'icon-[lucide--chevron-right]'} size-3.5`} aria-hidden="true" />
                    <span className="icon-[lucide--folder] size-3.5" aria-hidden="true" />
                    {file.path}
                  </button>
                </li>
              );
            }
            if (file.depth && !expanded[file.path.split('/')[0]]) return null;
            const active = opened === file.path;
            return (
              <li key={file.path}>
                <button type="button" onClick={() => setOpened(file.path)} aria-current={active ? 'true' : undefined} className={`flex w-full items-center gap-1.5 rounded px-1.5 py-1 text-left hover:bg-raised ${active ? 'bg-stamp/60 font-medium text-primary' : 'text-muted'} ${file.depth ? 'pl-6' : ''}`}>
                  <span className={`${file.kind === 'md' ? 'icon-[lucide--file-text]' : 'icon-[lucide--file]'} size-3.5`} aria-hidden="true" />
                  <span className="truncate">{file.path.split('/').at(-1)}</span>
                </button>
              </li>
            );
          })}
        </ul>
        <div className="min-h-0 overflow-y-auto px-4 py-3">
          {opened ? (
            <Markdown source={source} query={query} activeLine={matches[current]} />
          ) : (
            <p className="pt-6 text-xs text-muted">选择左侧文件查看内容。</p>
          )}
        </div>
      </div>
    </div>
  );
}

function Markdown({ source, query, activeLine }: { source: string; query: string; activeLine?: number }) {
  const needle = query.trim().toLocaleLowerCase();
  return (
    <article className="space-y-2 text-sm leading-relaxed">
      {source.split('\n').map((line, index) => {
        if (!line.trim()) return <div key={index} className="h-1" />;
        const heading = /^(#{1,3})\s+(.*)$/.exec(line);
        const mark = (text: string) => {
          if (!needle) return text;
          const parts = text.split(new RegExp(`(${needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'ig'));
          return parts.map((part, at) =>
            part.toLocaleLowerCase() === needle
              ? <mark key={at} className={`rounded px-0.5 ${index + 1 === activeLine ? 'bg-primary/25 text-primary' : 'bg-stamp text-surface-foreground'}`}>{part}</mark>
              : part
          );
        };
        if (heading) return <h3 key={index} className={heading[1].length === 1 ? 'font-display text-xl font-semibold' : 'pt-1 text-sm font-semibold'}>{mark(heading[2])}</h3>;
        if (line.startsWith('- ')) return <p key={index} className="flex gap-2 text-muted"><span aria-hidden="true">•</span><span>{mark(line.slice(2))}</span></p>;
        return <p key={index} className="text-muted">{mark(line)}</p>;
      })}
    </article>
  );
}
