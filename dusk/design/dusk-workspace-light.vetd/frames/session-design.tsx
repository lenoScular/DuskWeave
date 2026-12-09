export const frame = { width: 1440, height: 900, title: '会话 · 设计画布分栏' };

import { Conversation } from '../components/Conversation';

export default function SessionDesignFrame() {
  return <Conversation initialActivity="design" initialDesignOpen />;
}
