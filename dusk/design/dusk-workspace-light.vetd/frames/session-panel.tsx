export const frame = { width: 1440, height: 900, title: '会话 · 右侧选项卡面板' };

import { Conversation } from '../components/Conversation';

export default function SessionPanelFrame() {
  return <Conversation initialActivity="partners" />;
}
