import type { VettaDesignEntry } from '../../src/shared/vettaDesign';
export function DuskVettaHost(props: {
  memory?: import('../../src/renderer/components/app/duskRecent').PanelMemory;
  sessionId: string;
  designs: readonly VettaDesignEntry[];
  current: string;
  onSelect: (id: string) => void;
  onReturn: () => void;
}): import('react').ReactElement;
