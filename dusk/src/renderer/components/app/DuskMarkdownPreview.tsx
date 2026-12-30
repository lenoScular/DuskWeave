import { ChevronDown, ChevronUp, Search, X } from 'lucide-react';
import {
  memo,
  startTransition,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import ReactMarkdown, { type Components, defaultUrlTransform } from 'react-markdown';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize';
import remarkGfm from 'remark-gfm';
import { markdownComponents } from '@/components/chat/Markdown';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { classifyMarkdownLink } from '../chat/markdownLinks';
import { remarkReplyLinks } from '../chat/replyLinks';
import type { PanelMemory } from './duskRecent';
import { markdownPages } from './markdownPages';
import { findMarkdownMatches } from './markdownPreview';

const REMARK_PLUGINS = [remarkGfm, remarkReplyLinks];
// 只允许锚点由 MarkdownAnchor 接管本地地址，图片、脚本和其他属性仍走默认清洗。
const linkSchema = {
  ...defaultSchema,
  protocols: {
    ...defaultSchema.protocols,
    href: [...(defaultSchema.protocols?.href ?? []), 'file'],
  },
};
const REHYPE_PLUGINS: NonNullable<Parameters<typeof ReactMarkdown>[0]['rehypePlugins']> = [
  rehypeRaw,
  [rehypeSanitize, linkSchema],
];
const Table = markdownComponents.table;
const previewComponents: Components = {
  ...markdownComponents,
  table: ({ node, ...props }) => {
    // 估算离屏表格的自然高度，避免缩放时重新排版全部单元格；移入视口后用实测值。
    const rows =
      node?.children.reduce(
        (count, group) =>
          group.type === 'element'
            ? count +
              group.children.filter((row) => row.type === 'element' && row.tagName === 'tr').length
            : count,
        0
      ) ?? 0;
    return (
      <div
        style={{
          contentVisibility: 'auto',
          containIntrinsicBlockSize: `auto calc(${Math.max(1, rows)} * (1.35em + 8px) + 16px)`,
        }}
      >
        {typeof Table === 'function' ? <Table node={node} {...props} /> : <table {...props} />}
      </div>
    );
  },
};

// ReactMarkdown 在 render 中同步解析。文件内容没变时，搜索、缩放、面板变化均复用正文。
const MarkdownPage = memo(function MarkdownPage({ text, paged }: { text: string; paged: boolean }) {
  return (
    <ReactMarkdown
      remarkPlugins={REMARK_PLUGINS}
      rehypePlugins={REHYPE_PLUGINS}
      urlTransform={(url, key, node) =>
        key === 'href' && node.tagName === 'a' && classifyMarkdownLink(url).kind === 'local'
          ? url
          : defaultUrlTransform(url)
      }
      components={paged ? previewComponents : markdownComponents}
    >
      {text}
    </ReactMarkdown>
  );
});

function usePreviewPages(text: string, markdown: boolean) {
  const pages = useMemo(() => (markdown ? markdownPages(text) : [text]), [text, markdown]);
  const [progress, advance] = useState({ pages, count: 1 });
  const count = progress.pages === pages ? progress.count : 1;
  useEffect(() => {
    if (count >= pages.length) return;
    const frame = requestAnimationFrame(() =>
      startTransition(() => advance({ pages, count: count + 1 }))
    );
    return () => cancelAnimationFrame(frame);
  }, [pages, count]);
  return { pages, count };
}

/** 使用浏览器绘制命中，不切断 React 管理的文本节点，连续输入也能匹配完整单词。 */
function textHits(root: HTMLElement, needle: string) {
  const hits: Range[] = [];
  const doc = root.ownerDocument;
  const walker = doc.createTreeWalker(root, 4);
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    const text = node.data.toLocaleLowerCase();
    for (let i = text.indexOf(needle); i >= 0; i = text.indexOf(needle, i + needle.length)) {
      if (i + needle.length > node.length) break;
      const range = doc.createRange();
      range.setStart(node, i);
      range.setEnd(node, i + needle.length);
      hits.push(range);
    }
  }
  return hits;
}

/**
 * 文件面板里的 Markdown 阅读区：与聊天共用渲染样式，按行标注命中段落，
 * 不把文件内容交给任何脚本或 HTML 属性（sanitize 在前）。
 */
export function DuskMarkdownPreview({
  review,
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
  review?: React.ReactNode;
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
  const needle = query.trim().toLocaleLowerCase();
  const { pages, count } = usePreviewPages(text, mode === 'markdown');
  const complete = count === pages.length;
  const [search, setSearch] = useState<{ needle: string; pages: string[]; ranges: Range[] }>();
  const hits = search?.needle === needle && search.pages === pages ? search.ranges : [];
  const firstLine = useMemo(() => findMarkdownMatches(text, query, 1)[0]?.line, [text, query]);
  const body = useRef<HTMLDivElement>(null);
  const restoring = useRef(reader.top > 0);
  useLayoutEffect(() => {
    if (memory) memory.reader = reader;
    if (body.current && source !== undefined && restoring.current && complete) {
      body.current.scrollTop = reader.top;
      restoring.current = false;
    }
  }, [source, reader, memory, complete]);
  function adjust(delta: number) {
    reader.size = size + delta;
    resize(reader.size);
  }
  useEffect(() => {
    const root = body.current;
    if (!root || !needle || !complete) {
      setSearch(undefined);
      return;
    }
    function index(node: HTMLElement) {
      const ranges = textHits(node, needle);
      setSearch({ needle, pages, ranges });
      setCurrent(0);
      const matches = new Highlight();
      for (const range of ranges) matches.add(range);
      CSS.highlights.set('dusk-file-hit', matches);
    }
    index(root);
    // 排序、表内筛选或代码高亮可能替换一部分文本。
    const observer = new MutationObserver(() => index(root));
    observer.observe(root, { childList: true, subtree: true, characterData: true });
    return () => {
      observer.disconnect();
      CSS.highlights.delete('dusk-file-hit');
    };
  }, [needle, complete, pages]);
  useEffect(() => {
    const hit = hits[current],
      root = body.current;
    if (!hit || !root || !needle || !complete || !root.contains(hit.startContainer)) return;
    const active = new Highlight(hit);
    active.priority = 1;
    CSS.highlights.set('dusk-file-current', active);
    const bounds = hit.getBoundingClientRect(),
      area = root.getBoundingClientRect();
    root.scrollTop += bounds.y - area.y + (bounds.height - area.height) / 2;
    if (bounds.left < area.left || bounds.right > area.right)
      hit.startContainer.parentElement?.scrollIntoView({ block: 'nearest', inline: 'center' });
    return () => {
      CSS.highlights.delete('dusk-file-current');
    };
  }, [current, hits, needle, complete]);
  const step = (delta: number) => {
    if (!hits.length) return;
    setCurrent((index) => (index + delta + hits.length) % hits.length);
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
        {review}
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
      {review}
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
            onChange={(event) => {
              setQuery(event.target.value);
              setCurrent(0);
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              event.preventDefault();
              step(event.shiftKey ? -1 : 1);
            }}
            aria-label="在文件中搜索"
            placeholder="搜索"
            className="h-6 w-28 min-w-0 bg-transparent text-xs outline-none"
          />
          {hits.length > 0 && (
            <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">
              {current + 1}/{hits.length}
            </span>
          )}
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="上一个匹配"
            disabled={!hits.length}
            onClick={() => step(-1)}
          >
            <ChevronUp aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="下一个匹配"
            disabled={!hits.length}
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
          {!complete
            ? '正在载入全文…'
            : hits.length
              ? `${firstLine ? `在第 ${firstLine} 行起` : ''}共 ${hits.length} 处`
              : '没有找到匹配内容'}
        </p>
      )}
      <div
        ref={body}
        data-markdown-document=""
        aria-busy={!complete}
        style={{ fontSize: `${size}px` }}
        onScroll={(event) => {
          if (!restoring.current) reader.top = event.currentTarget.scrollTop;
        }}
        className={cn('dusk-markdown-preview min-h-0 flex-1 overflow-auto px-4 pt-3 pb-8')}
      >
        {mode === 'markdown' ? (
          pages.slice(0, count).map((page, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: 只在不可变文档末尾追加完整块。
            <MarkdownPage key={index} text={page} paged={pages.length > 1} />
          ))
        ) : (
          <pre className="overflow-x-auto whitespace-pre-wrap break-words font-mono leading-relaxed">
            {text}
          </pre>
        )}
      </div>
    </div>
  );
}
