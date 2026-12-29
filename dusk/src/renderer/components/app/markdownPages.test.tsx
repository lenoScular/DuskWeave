import { renderToStaticMarkup } from 'react-dom/server';
import ReactMarkdown from 'react-markdown';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize from 'rehype-sanitize';
import remarkGfm from 'remark-gfm';
import { describe, expect, it } from 'vitest';
import { markdownPages } from './markdownPages';

const chapter = (i: number) =>
  `## 接口 ${i}\n\n<a id="a${i}"></a>\n\n[说明][link]\n\n| 字段 | 备注 |\n| --- | --- |\n${Array.from({ length: 12 }, (_, row) => `| \`id_${i}_${row}\` | 说明 \\| **状态** |`).join('\n')}\n\n`;
const doc = Array.from({ length: 72 }, (_, i) => chapter(i)).join('');
const render = (text: string) =>
  renderToStaticMarkup(
    <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeRaw, rehypeSanitize]}>
      {text}
    </ReactMarkdown>
  );

describe('大文档按完整 Markdown 块逐批预览', () => {
  it('首屏只解析一小部分，跨屏引用和表格结果与整篇相同', () => {
    const text = `# 开始\r\n\r\n${doc.replaceAll('\n', '\r\n')}[link]: https://example.org/page\r\n`;
    const pages = markdownPages(text);
    expect(pages.length).toBeGreaterThan(2);
    expect(pages[0].length).toBeLessThan(5000);
    expect(pages[0]).not.toContain('接口 71');
    const html = pages.map(render).join('\n');
    expect(html.match(/<table>/g)).toHaveLength(72);
    expect(html.match(/href="https:\/\/example.org\/page"/g)).toHaveLength(72);
    expect(html.trim()).toEqual(render(text).trim());
  });
  it('不截断代码、嵌套列表和块引用，未闭合围栏不泄露引用定义', () => {
    const text = `${doc}\n> 引用\n>\n> 第二段\n\n- 一\n  - 二\n\n~~~~ts\n${'## 这不是标题\n\n'.repeat(510)}~~~~\n\n[link]: /relative\n\n\`\`\`\n\n最后一行`;
    const pages = markdownPages(text);
    expect(pages.filter((s) => s.includes('这不是标题'))).toHaveLength(1);
    expect(pages.map(render).join('\n').trim()).toEqual(render(text).trim());
  });
  it('保持脚注和跨块 HTML 的整篇作用域，小文件不做分片', () => {
    for (const text of [
      '# 小文档',
      `${doc}[^a]\n\n[^a]: 脚注`,
      `<details>\n\n${doc}</details>`,
      `<div>\n\n${doc}\n\n</div>`,
    ])
      expect(markdownPages(text)).toEqual([text]);
  });
  it('保留既有的 HTML 清洗和危险链接拦截', () => {
    const text = `${doc}[link]: javascript:alert(1)\n\n<a id="bad" onclick="bad()"></a>\n\n<script>alert(2)</script>`;
    const html = markdownPages(text).map(render).join('\n');
    expect(html).not.toMatch(/<script|javascript:|onclick=/i);
  });
});
