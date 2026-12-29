import type { VettaDesignEntry } from '../../src/shared/vettaDesign';
export function DuskVettaHost(props: {
  renderReview?:(scope:{lease:string;notes:{notes:readonly import('./src/notes/types').DesignNote[];on:(listener:()=>void)=>{dispose:()=>void};flush:()=>Promise<void>}})=>import('react').ReactNode;
  memory?: import('../../src/renderer/components/app/duskRecent').PanelMemory;
  sessionId: string;
  designs: readonly VettaDesignEntry[];
  current: string;
  onSelect: (id: string) => void;
  onReturn: () => void;
}): import('react').ReactElement;
