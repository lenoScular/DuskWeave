/** 文件面板里走右侧 Markdown 预览的扩展名（大小写不敏感）。 */
const MARKDOWN_EXTENSIONS = new Set(['md', 'markdown', 'mdx']);

export function isMarkdownPath(file: string): boolean {
  const name = file.split(/[/\\]/u).at(-1) ?? file;
  const dot = name.lastIndexOf('.');
  return dot > 0 && MARKDOWN_EXTENSIONS.has(name.slice(dot + 1).toLowerCase());
}

export interface MarkdownMatch {
  line: number;
  text: string;
}

/** 逐行查找不重叠的纯文本命中，供预览区跳转和计数使用。 */
export function findMarkdownMatches(source: string, query: string): MarkdownMatch[] {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return [];
  return source.split(/\r?\n/u).flatMap((text, index) => {
    const haystack = text.toLocaleLowerCase();
    const hits: MarkdownMatch[] = [];
    let from = 0;
    for (let at = haystack.indexOf(needle); at >= 0; at = haystack.indexOf(needle, from)) {
      hits.push({ line: index + 1, text });
      from = at + needle.length;
    }
    return hits;
  });
}
