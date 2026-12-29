import { describe, expect, it } from 'vitest';
import { findMarkdownMatches, isMarkdownPath } from './markdownPreview';

describe('文件面板的 Markdown 预览', () => {
  it.each([
    ['README.md', true],
    ['docs/notes.MARKDOWN', true],
    ['a/b/page.mdx', true],
    ['src/chat.ts', false],
    ['Makefile', false],
    ['.md', false],
    ['table.md.bak', false],
  ])('%s 是否按 Markdown 打开：%s', (file, expected) => {
    expect(isMarkdownPath(file)).toBe(expected);
  });

  it('搜索不区分大小写，记录行号并保留同一行的多处命中', () => {
    expect(findMarkdownMatches('安装说明\n运行 pnpm test\n重跑 PNPM test', 'pnpm')).toEqual([
      { line: 2, text: '运行 pnpm test' },
      { line: 3, text: '重跑 PNPM test' },
    ]);
    expect(findMarkdownMatches('a a a', 'a')).toHaveLength(3);
  });

  it('空白查询不产生命中，CRLF 行号与 LF 一致', () => {
    expect(findMarkdownMatches('任意文本', '   ')).toEqual([]);
    expect(findMarkdownMatches('第一行\r\n第二行\r\n第三行', '第三')).toEqual([
      { line: 3, text: '第三行' },
    ]);
  });
  it('只需要行号时不为整篇文档创建重复命中', () => {
    expect(findMarkdownMatches('标题\nID-id\nID', 'id', 1)).toEqual([{ line: 2, text: 'ID-id' }]);
  });
});
