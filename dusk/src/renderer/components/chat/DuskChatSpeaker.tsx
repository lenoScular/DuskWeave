import type { DuskParty } from '@shared/duskRoster';
import type { DuskSpeaker } from '@shared/types/agent';
import { createContext, type ReactNode, useContext, useRef, useState } from 'react';
import { DuskProfileDialog } from '@/components/app/DuskProfileDialog';
import { DuskStamp, useDuskArtLibrary } from '@/components/app/DuskRosterArt';
import { duskProfileForAuthor, duskRosterAuthor } from './duskChatPresentation';

export const DuskChatSpeakers = createContext<{
  parties: readonly DuskParty[];
  history: readonly { at: number; speaker: DuskSpeaker }[];
  fallback?: DuskSpeaker;
  legacy?: DuskSpeaker;
} | null>(null);

const clock = new Intl.DateTimeFormat('zh-CN', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

export function DuskChatLine({
  speaker,
  detail,
  at,
  children,
}: {
  speaker: { id?: string; name: string; cluster?: string };
  detail?: string;
  at?: number;
  children: ReactNode;
}) {
  const roster = useContext(DuskChatSpeakers);
  const library = useDuskArtLibrary();
  const parties = roster?.parties ?? [];
  const author = duskRosterAuthor(parties, speaker);
  const profile = duskProfileForAuthor(parties, author.id);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const stamp = <DuskStamp card={{ id: author.id ?? '', name: author.name }} library={library} />;
  return (
    <article
      className="flex min-w-0 items-start gap-3.5"
      data-message-side="incoming"
      data-dusk-speaker={author.name}
      data-dusk-speaker-id={author.id}
    >
      {profile ? (
        <button
          ref={trigger}
          type="button"
          className="dusk-chat-avatar"
          aria-label={`查看${author.name}的角色档案`}
          title={`查看${author.name}的角色档案`}
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
        >
          {stamp}
        </button>
      ) : (
        stamp
      )}
      {open && profile && (
        <DuskProfileDialog
          card={profile.card}
          memberOf={profile.cluster}
          library={library}
          onClose={() => setOpen(false)}
          finalFocus={trigger}
        />
      )}
      <div className="min-w-0 flex-1 pt-0.5">
        <header className="mb-1.5 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
          <h2 className="text-sm font-semibold text-foreground">{author.name}</h2>
          {detail && <span className="text-xs text-muted-foreground">{detail}</span>}
          {at !== undefined && Number.isFinite(at) && (
            <time className="text-xs tabular-nums text-muted-foreground">{clock.format(at)}</time>
          )}
        </header>
        {children}
      </div>
    </article>
  );
}
