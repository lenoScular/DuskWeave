export const frame = { width: 1440, height: 900, title: '会话 · 文件与 Markdown 预览' };

import { Conversation } from '../components/Conversation';

export default function SessionFilesFrame() {
  return <Conversation initialActivity="files" />;
}
