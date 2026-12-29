import { Lexer } from 'marked';

const PAGE_SIZE = 2600;
const WHOLE_FILE = 16000;

/**
 * 仅借用 GFM 分词器定位完整的顶层块。渲染仍走 ReactMarkdown 和原来的清洗链，
 * 不拆开表格、列表、围栏。脚注、跨块 HTML 等需要整篇上下文的文档不分页。
 */
export function markdownPages(source: string): string[] {
  if (source.length < WHOLE_FILE || source.includes('[^')) return [source];
  const text = source.replace(/\r\n?/g, '\n');
  try {
    const tokens = Lexer.lex(text, { gfm: true });
    if (tokens.some((t) => t.type === 'html') || tokens.map((t) => t.raw).join('') !== text) {
      return [source];
    }
    // 定义前置以支持跨页引用（放到结尾会落入未闭合的代码围栏）。
    const definitions = tokens.filter((t) => t.type === 'def');
    const refs = definitions.map((t) => t.raw).join('\n\n');
    if (refs.length > 8192 || Object.keys(tokens.links).length !== definitions.length)
      return [source];
    const pages: string[] = [];
    let part = '';
    function flush() {
      if (part.trim()) pages.push(refs && part.includes('[') ? `${refs}\n\n${part}` : part);
      part = '';
    }
    for (const token of tokens) {
      if (token.type === 'def') {
        part += '\n\n';
        continue;
      }
      if (part.length + token.raw.length > PAGE_SIZE) flush();
      part += token.raw;
    }
    flush();
    return pages.length > 1 ? pages : [source];
  } catch {
    return [source];
  }
}
