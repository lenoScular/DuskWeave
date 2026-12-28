import { createContext, useContext } from 'react';

/** 会话里的文件链接：把工作区相对路径交给右侧面板打开。 */
export type OpenConversationFile = (rel: string) => void;

export const ConversationFilePanelContext = createContext<OpenConversationFile | null>(null);
export const DuskProgressContext = createContext<((run: string) => void) | null>(null);
export function useDuskProgress() {
  return useContext(DuskProgressContext);
}

export function useConversationFilePanel(): OpenConversationFile | null {
  return useContext(ConversationFilePanelContext);
}
