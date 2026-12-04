import type { DuskCard, DuskParty } from '@shared/duskRoster';
import {
  DUSK_DESIGN_ID,
  duskOriginalArt,
  isDuskDevelopmentCluster,
} from '@shared/duskRosterCatalog';
import { CodeXml, PenTool, UsersRound } from 'lucide-react';
import { useEffect, useState } from 'react';
import buzhi from '@/assets/dusk/buzhi-avatar.jpg';
import buzhiPortrait from '@/assets/dusk/buzhi-portrait.jpg';
import yunshen from '@/assets/dusk/yunshen-avatar.jpg';
import yunshenPortrait from '@/assets/dusk/yunshen-portrait.jpg';

interface Artwork {
  avatar: string;
  portrait: string;
}
type ArtLibrary = Readonly<Record<string, Artwork>>;
const legends: ArtLibrary = {
  yunshen: { avatar: yunshen, portrait: yunshenPortrait },
  buzhi: { avatar: buzhi, portrait: buzhiPortrait },
};
let loaded: ArtLibrary | undefined;
let loading: Promise<ArtLibrary> | undefined;

export function useDuskArtLibrary(): ArtLibrary {
  const [art, setArt] = useState(() => loaded ?? legends);
  useEffect(() => {
    if (loaded) return;
    let current = true;
    loading ??= import('@/assets/dusk/cluster-portraits.json').then((value) => {
      loaded = { ...legends, ...value.default };
      return loaded;
    });
    void loading
      .then((value) => {
        if (current) setArt(value);
      })
      .catch(() => {
        loading = undefined;
      });
    return () => {
      current = false;
    };
  }, []);
  return art;
}

export function duskArtwork(card: Pick<DuskCard, 'id'>, library?: ArtLibrary): Artwork | undefined {
  const key = duskOriginalArt(card.id);
  return key ? (library ?? loaded ?? legends)[key] : undefined;
}

export function DuskStamp({
  card,
  large = false,
  library,
}: {
  card: Pick<DuskCard, 'id' | 'name'> | DuskParty;
  large?: boolean;
  library?: ArtLibrary;
}) {
  const art = duskArtwork(card, library);
  const clustered = 'kind' in card && card.kind === 'cluster';
  const StampIcon = isDuskDevelopmentCluster(card.id)
    ? CodeXml
    : card.id === DUSK_DESIGN_ID
      ? PenTool
      : UsersRound;
  const tone = card.id === DUSK_DESIGN_ID ? 'design' : card.name === '不知' ? 'legend' : 'forest';
  return (
    <span
      className="dusk-roster-stamp"
      data-tone={tone}
      data-large={large || undefined}
      data-cluster={clustered || undefined}
      aria-hidden="true"
    >
      {art ? (
        <img src={art.avatar} alt="" loading="lazy" />
      ) : clustered ? (
        <StampIcon size={large ? 22 : 18} />
      ) : (
        [...card.name][0]
      )}
    </span>
  );
}
