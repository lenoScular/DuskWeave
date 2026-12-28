import { ChevronDown, ChevronUp, Search, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize from 'rehype-sanitize';
import remarkGfm from 'remark-gfm';
import { markdownComponents } from '@/components/chat/Markdown';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { PanelMemory } from './duskRecent';
import { findMarkdownMatches } from './markdownPreview';

const REMARK_PLUGINS = [remarkGfm];
const REHYPE_PLUGINS = [rehypeRaw, rehypeSanitize];

/**
 * 文件面板里的 Markdown 阅读区：与聊天共用渲染样式，按行标注命中段落，
 * 不把文件内容交给任何脚本或 HTML 属性（sanitize 在前）。
 */
export function DuskMarkdownPreview({
  name,
  path,
  mode = 'markdown',
  source,
  readError,
  onClose,
  memory,
}: {
  name: string;
  path?: string;
  mode?: 'markdown' | 'text';
  source?: string;
  readError?: string;
  onClose?: () => void;
  memory?: PanelMemory;
}) {
  const [reader] = useState(() => {
    const rel = path ?? name;
    return memory?.reader?.rel === rel
      ? memory.reader
      : { rel, top: 0, size: mode === 'text' ? 12 : 14 };
  });
  const [size, resize] = useState(reader.size);
  const [query, setQuery] = useState('');
  const [current, setCurrent] = useState(0);
  const text = source ?? '';
  const matches = useMemo(() => findMarkdownMatches(text, query), [text, query]);
  const body = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (memory) memory.reader = reader;
    if (body.current && source !== undefined) body.current.scrollTop = reader.top;
  }, [source, reader, memory]);
  function adjust(delta: number) {
    reader.size = size + delta;
    resize(reader.size);
  }
  useEffect(() => {
    const root = body.current;
    if (!root) return;
    // 每次渲染后重建命中标记：React 会覆盖旧的 mark 节点，先清理避免嵌套。
    const doc = root.ownerDocument;
    for (const old of [...root.querySelectorAll('mark[data-dusk-hit]')])
      old.replaceWith(doc.createTextNode(old.textContent ?? ''));
    const needle = query.trim().toLocaleLowerCase();
    if (!needle) return;
    const walker = doc.createTreeWalker(root, 4);
    const nodes: Text[] = [];
    while (walker.nextNode()) nodes.push(walker.currentNode as Text);
    for (const node of nodes) {
      const hay = node.data.toLocaleLowerCase();
      if (!hay.includes(needle)) continue;
      const fragment = doc.createDocumentFragment();
      let from = 0;
      for (let at = hay.indexOf(needle); at >= 0; at = hay.indexOf(needle, from)) {
        fragment.append(node.data.slice(from, at));
        const mark = doc.createElement('mark');
        mark.dataset.duskHit = '';
        mark.textContent = node.data.slice(at, at + needle.length);
        fragment.append(mark);
        from = at + needle.length;
      }
      fragment.append(node.data.slice(from));
      node.replaceWith(fragment);
    }
  }, [query]);
  useEffect(() => {
    // 查询变化后标记是新建的，需要重新定位当前命中。
    if (!query.trim()) return;
    const hits = body.current?.querySelectorAll('mark[data-dusk-hit]');
    if (!hits?.length) return;
    const active = Math.min(current, hits.length - 1);
    hits.forEach((hit, index) => {
      hit.toggleAttribute('data-current', index === active);
    });
    hits[active]?.scrollIntoView({ block: 'center' });
  }, [current, query]);
  const step = (delta: number) => {
    if (!matches.length) return;
    setCurrent((index) => (index + delta + matches.length) % matches.length);
  };

  if (readError)
    return (
      <div className="flex h-full flex-col">
        <div className="flex items-center gap-2 border-b border-border/60 px-3 py-2">
          <p className="mr-auto min-w-0 truncate text-[13px] font-semibold">{name}</p>
          {onClose && (
            <Button variant="ghost" size="icon-sm" aria-label="关闭预览" onClick={onClose}>
              <X aria-hidden="true" />
            </Button>
          )}
        </div>
        <p role="alert" className="px-4 py-6 text-sm text-muted-foreground">
          {readError}
        </p>
      </div>
    );
  if (source === undefined)
    return (
      <p role="status" className="px-4 py-6 text-sm text-muted-foreground">
        正在读取文件…
      </p>
    );
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-border/60 px-3 py-2">
        <div className="mr-auto min-w-0">
          <p className="truncate text-[13px] font-semibold" title={path ?? name}>
            {name}
          </p>
          {path && path !== name && (
            <p className="truncate text-[10px] text-muted-foreground">{path}</p>
          )}
        </div>
        <div className="flex text-xs">
          <Button
            aria-label="缩小正文"
            variant="ghost"
            size="icon-sm"
            disabled={size <= 10}
            onClick={() => adjust(-2)}
          >
            A−
          </Button>
          <Button
            aria-label="放大正文"
            variant="ghost"
            size="icon-sm"
            disabled={size >= 24}
            onClick={() => adjust(2)}
          >
            A+
          </Button>
        </div>
        <div className="flex items-center gap-1 rounded-md border border-border/70 bg-background/70 pr-1 pl-2">
          <Search className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              event.preventDefault();
              step(event.shiftKey ? -1 : 1);
            }}
            aria-label="在文件中搜索"
            placeholder="搜索"
            className="h-6 w-28 min-w-0 bg-transparent text-xs outline-none"
          />
          {matches.length > 0 && (
            <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">
              {current + 1}/{matches.length}
            </span>
          )}
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="上一个匹配"
            disabled={!matches.length}
            onClick={() => step(-1)}
          >
            <ChevronUp aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="下一个匹配"
            disabled={!matches.length}
            onClick={() => step(1)}
          >
            <ChevronDown aria-hidden="true" />
          </Button>
          {query && (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="清除搜索"
              onClick={() => setQuery('')}
            >
              <X aria-hidden="true" />
            </Button>
          )}
        </div>
        {onClose && (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="关闭预览"
            title="关闭预览"
            onClick={onClose}
          >
            <X aria-hidden="true" />
          </Button>
        )}
      </div>
      {query && (
        <p
          role="status"
          data-dusk="markdown-search-status"
          className="px-3 pt-1.5 text-[11px] text-muted-foreground"
        >
          {matches.length
            ? `在第 ${matches[0].line} 行起共 ${matches.length} 处`
            : '没有找到匹配内容'}
        </p>
      )}
      <div
        ref={body}
        style={{ fontSize: `${size}px` }}
        onScroll={(event) => {
          reader.top = event.currentTarget.scrollTop;
        }}
        className={cn('dusk-markdown-preview min-h-0 flex-1 overflow-auto px-4 pt-3 pb-8')}
      >
        {mode === 'markdown' ? (
          <ReactMarkdown
            remarkPlugins={REMARK_PLUGINS}
            rehypePlugins={REHYPE_PLUGINS}
            components={markdownComponents}
          >
            {text}
          </ReactMarkdown>
        ) : (
          <pre className="overflow-x-auto whitespace-pre-wrap break-words font-mono leading-relaxed">
            {text}
          </pre>
        )}
      </div>
    </div>
  );
}
