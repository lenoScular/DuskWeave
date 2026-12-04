import { useMemo } from 'react';
import { type BrowserSurface, BrowserView } from '@/components/sidepanel/BrowserView';

export function DuskBrowserPanel({
  conversationId,
  tabId,
}: {
  conversationId: string;
  tabId: string;
}) {
  const surface = useMemo<BrowserSurface>(
    () => ({
      id: tabId,
      isActive: true,
      isVisible: true,
      setTitle() {},
      getParameters: () => undefined,
      updateParameters() {},
    }),
    [tabId]
  );
  return (
    <BrowserView
      key={tabId}
      conversationId={conversationId}
      panelApi={surface}
      active
      variant="dusk"
    />
  );
}
