import type { PhrasingContent, Root } from 'mdast';
import { SKIP, visit } from 'unist-util-visit';

const development = /^(?:localhost|127(?:\.\d{1,3}){3}|0\.0\.0\.0|\[::1\]):\d{1,5}(?:[/?#]\S*)?$/i;
const domain =
  /^(?:[a-z\d-]+\.)+(?:com|org|net|dev|io|cn|app|ai|co|edu|gov|xyz|test)(?::\d+)?(?:[/?#]\S*)?$/i;
const file =
  /^(?:[a-z]:|~)?[\p{L}\p{N}\p{M}_.@% ()（）+，,#/\\-]+\.\w{1,16}(?::\d+(?:[-:]\d+)?)?(?:[?#]\S*)?$/iu;
const dir = /^(?:[a-z]:|~)?[\p{L}\p{N}\p{M}_.@% ()（）+，,#/\\-]*[\\/]$/iu;
const known =
  /^(?:LICENSE|Makefile|Dockerfile|README|\.env|\.gitignore|\.editorconfig|out|build|dist|docs|src|assets)$/;

/** 只为明确的开发地址和常见域名补协议，不能把任意 scheme 送进地址栏。 */
export function replyUrl(raw: string, literal = false) {
  if (development.test(raw)) return `http://${raw}`;
  if (domain.test(raw) && !/^.+\.app\/?$/i.test(raw)) return `https://${raw}`;
  if (/^\/\/[a-z0-9.-]+(?::\d+)?(?:[/?#]|$)/i.test(raw)) return `https:${raw}`;
  if (/^(?:https?|file):\/\//i.test(raw)) return raw;
  let path = raw.replaceAll('\\', '/');
  if (literal && path.includes('#') && !/\.\w+(?:\?[^#]*)?#/.test(path))
    path = path.replaceAll('#', '%23');
  return path;
}

function trimProse(value: string) {
  let end = value.search(/[。；！？、，】]/u);
  if (end < 0) end = value.length;
  let url = value.slice(0, end).replace(/[.,;!\]]+$/, '');
  for (const [left, right] of [
    ['(', ')'],
    ['（', '）'],
  ]) {
    let extra = url.split(right).length - url.split(left).length;
    while (extra-- > 0 && url.endsWith(right)) url = url.slice(0, -1);
  }
  return url;
}

// 不处理代码块、已有链接的标签或命令参数；保留未匹配文本与标点。
const rawToken =
  /\[([^\]\n]{1,160})\]\(([^()\n]{1,1024})\)|(?<![\p{L}\p{N}_@./\\:-])(?:https?:\/\/|file:\/\/\/|(?:[a-z]:[\\/]|~[\\/]|\.{0,2}\/)|[\p{L}\p{N}_@.-]+(?:[.\\/]|:\d))[^\s<>"'`，。；！？、】]*/giu;

export function remarkReplyLinks() {
  return (tree: Root) => {
    visit(tree, (node, index, parent) => {
      if (!parent || index === undefined) return;
      if (node.type === 'linkReference' || node.type === 'imageReference') return SKIP;
      if (node.type === 'link') {
        const label = node.children[0];
        if (
          label?.type === 'text' &&
          label.value === node.url &&
          node.position?.start.offset === label.position?.start.offset &&
          /^https?:\/\//i.test(node.url)
        ) {
          const clean = trimProse(node.url);
          if (clean !== node.url) {
            parent.children.splice(index + 1, 0, {
              type: 'text',
              value: node.url.slice(clean.length),
            });
            label.value = clean;
            node.url = clean;
          }
        }
        node.url = replyUrl(node.url);
        return SKIP;
      }
      if (node.type === 'inlineCode') {
        const value = node.value;
        if (
          value.length > 1024 ||
          !value.trim() ||
          !(
            file.test(value) ||
            dir.test(value) ||
            known.test(value) ||
            development.test(value) ||
            domain.test(value) ||
            /^(?:(?:https?|file):\/\/|sandbox:\/mnt\/data\/)/i.test(value)
          )
        )
          return;
        parent.children[index] = { type: 'link', url: replyUrl(value, true), children: [node] };
        return SKIP;
      }
      if (node.type !== 'text' || !/[.:/\\]/.test(node.value)) return;
      const parts: PhrasingContent[] = [];
      let start = 0;
      for (const match of node.value.matchAll(rawToken)) {
        if (match.index < start) continue;
        let value = match[2] ?? trimProse(match[0]);
        if (
          !match[2] &&
          /^(?:file:\/\/\/|[a-z]:[\\/]|\/)/i.test(value) &&
          !/\.\w{1,16}$/.test(value)
        ) {
          const rest = node.value
            .slice(match.index + value.length)
            .match(/^(?: [\p{L}\p{M}\p{N}_()（）+.-]+){1,8}\.\w{1,12}(?=$|[\s。；，、！])/u);
          if (rest) value += rest[0];
        }
        if (!value || value.length > 1024) continue;
        if (
          !match[2] &&
          !development.test(value) &&
          !domain.test(value) &&
          !/^https?:\/\//i.test(value) &&
          !/^file:\/\/\//i.test(value) &&
          !((file.test(value) || dir.test(value)) && /[\\/]/.test(value) && value !== '/')
        )
          continue;
        if (match.index > start)
          parts.push({ type: 'text', value: node.value.slice(start, match.index) });
        parts.push({
          type: 'link',
          url: replyUrl(value, !match[2]),
          children: [{ type: 'text', value: match[1] ?? value }],
        });
        start = match.index + (match[2] ? match[0].length : value.length);
      }
      if (!parts.length) return;
      if (start < node.value.length) parts.push({ type: 'text', value: node.value.slice(start) });
      parent.children.splice(index, 1, ...parts);
      return index + parts.length;
    });
  };
}
