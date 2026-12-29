import type { DuskCard, DuskParty } from '@shared/duskRoster';
import {
  DUSK_DESIGN_ID,
  duskOriginalArt,
  isDuskDevelopmentCluster,
} from '@shared/duskRosterCatalog';
import { CodeXml, PenTool, UsersRound } from 'lucide-react';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import buzhi from '@/assets/dusk/buzhi-avatar.jpg';
import buzhiPortrait from '@/assets/dusk/buzhi-portrait.jpg';
import yunshen from '@/assets/dusk/yunshen-avatar.jpg';
import yunshenPortrait from '@/assets/dusk/yunshen-portrait.jpg';
import { type RosterArt, readRosterArt, subscribeRosterArt } from './duskRosterStorage';

type ArtLibrary = Readonly<Record<string, RosterArt>>;
const legends: ArtLibrary = {
  yunshen: { avatar: yunshen, portrait: yunshenPortrait },
  buzhi: { avatar: buzhi, portrait: buzhiPortrait },
};
let loaded: ArtLibrary | undefined;
let loading: Promise<ArtLibrary> | undefined;
let custom: ArtLibrary = {};
let refreshing: Promise<ArtLibrary> | undefined;
const listeners = new Set<() => void>();

function refresh() {
  const current = readRosterArt();
  refreshing = current;
  void current
    .then((value) => {
      if (refreshing !== current) return;
      custom = value;
      for (const listener of listeners) listener();
    })
    .catch(() => {
      if (refreshing === current) refreshing = undefined;
    });
}
subscribeRosterArt(refresh);
function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!refreshing) refresh();
  return () => {
    listeners.delete(listener);
  };
}
const snapshot = () => custom;

export function useDuskArtLibrary(): ArtLibrary {
  const [art, setArt] = useState(() => loaded ?? legends);
  const overrides = useSyncExternalStore(subscribe, snapshot, snapshot);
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
  return useMemo(() => ({ ...art, ...overrides }), [art, overrides]);
}

export function duskArtwork(
  card: Pick<DuskCard, 'id'>,
  library?: ArtLibrary
): RosterArt | undefined {
  const key = duskOriginalArt(card.id);
  const original = key ? (library ?? loaded ?? legends)[key] : undefined;
  const art = library?.[card.id];
  // 档案页按返回值决定是否显示简介照，只有头像不能渲染空 figure。
  return art && (art.portrait || original) ? { ...original, ...art } : original;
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
  const overrides = useSyncExternalStore(subscribe, snapshot, snapshot);
  const avatar = (library ?? overrides)[card.id]?.avatar ?? duskArtwork(card, library)?.avatar;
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
      {avatar ? (
        <img src={avatar} alt="" loading="lazy" />
      ) : clustered ? (
        <StampIcon size={large ? 22 : 18} />
      ) : (
        [...card.name][0]
      )}
    </span>
  );
}
