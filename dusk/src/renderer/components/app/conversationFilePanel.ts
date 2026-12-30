import { createContext, useContext } from 'react';

export interface MarkdownLinkContextValue {
  conversationId: string;
  projectId: string;
  cwd?: string;
  /** 阅读区链接相对于文档目录，而不是会话根。 */
  document?: string;
}
export const MarkdownLinkContext = createContext<MarkdownLinkContextValue | null>(null);
export const DuskDesignLinkContext = createContext<((rel: string) => void) | null>(null);

/** 会话里的文件链接：把工作区相对路径交给右侧面板打开。 */
export type OpenConversationFile = (rel: string) => void;

export const ConversationFilePanelContext = createContext<OpenConversationFile | null>(null);
/** 暮色右栏不挂载旧 Dock，浏览器视图和导航必须使用同一标签、同一会话。 */
export type DuskNavigate = (
  conversationId: string,
  url: string
) => Promise<{ ok: boolean; error?: string }>;
export const DuskBrowserContext = createContext<DuskNavigate | null>(null);

/** 已在文件树列出或点击时重新核实的工作区条目。HTML 仍需 Main 返回受限的本机 URL。 */
export async function openDuskTarget(
  scope: MarkdownLinkContextValue,
  rel: string,
  kind: 'dir' | 'file',
  browser: DuskNavigate | null,
  design: ((rel: string) => void) | null,
  suffix = ''
) {
  const { conversationId, projectId } = scope;
  const request = { conversationId, projectId, rel };
  if (kind === 'dir' && design && /\.vetd$/i.test(rel)) return design(rel);
  const files = window.electronAPI.workspaceFiles;
  if (browser && kind === 'file' && /\.html?$/i.test(rel)) {
    const resolved = await files.absPath(request);
    if (!resolved.ok) throw Error(resolved.error);
    if (!resolved.local || !resolved.fileUrl.startsWith('file:///')) throw Error('unsupported');
    const result = await browser(conversationId, resolved.fileUrl + suffix);
    if (!result.ok) throw Error(result.error || '无法载入本地页面');
    return;
  }
  const result = await files.reveal(request);
  if (!result.ok) throw Error(result.error);
}
export const DuskProgressContext = createContext<((run: string) => void) | null>(null);
export function useDuskProgress() {
  return useContext(DuskProgressContext);
}

export function useConversationFilePanel(): OpenConversationFile | null {
  return useContext(ConversationFilePanelContext);
}
