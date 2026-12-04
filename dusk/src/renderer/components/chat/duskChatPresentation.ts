import type { DuskCard, DuskParty } from '@shared/duskRoster';
import { isDuskDevelopmentCluster, LEGACY_DEVELOPMENT_NAME } from '@shared/duskRosterCatalog';
import type { DuskSpeaker } from '@shared/types/agent';

export function showDuskConversationCover(row?: {
  sessionFile?: string;
  messages: readonly { role: string }[];
}): boolean {
  return (
    !row?.sessionFile && !row?.messages.some(({ role }) => role === 'user' || role === 'assistant')
  );
}

export function duskProfileForAuthor(
  parties: readonly DuskParty[],
  id?: string
): { card: DuskCard; cluster?: DuskParty } | undefined {
  if (!id) return;
  for (const party of parties) {
    if (party.kind === 'legend' && party.id === id) return { card: party };
    if (party.kind !== 'cluster') continue;
    const member = party.members.find((card) => card.id === id);
    if (member) return { card: member, cluster: party };
  }
}

export function duskReplyAuthorAt(
  history: readonly { at: number; speaker: DuskSpeaker }[],
  at: number | undefined
): DuskSpeaker | undefined {
  if (at === undefined) return;
  return history.findLast((entry) => entry.at <= at)?.speaker;
}

/** 无 ID 的旧协作记录按所属集群找人；有 ID 时必须以发言当时的身份和姓名为准。 */
export function duskRosterAuthor(
  parties: readonly DuskParty[],
  speaker: { id?: string; name: string; cluster?: string }
): { id?: string; name: string } {
  const { id, name, cluster } = speaker;
  if (id) return { id, name };
  const candidates = cluster
    ? parties
        .filter(
          (party) =>
            party.kind === 'cluster' &&
            (party.name === cluster ||
              (cluster === LEGACY_DEVELOPMENT_NAME && isDuskDevelopmentCluster(party.id)))
        )
        .flatMap((party) => party.members)
    : parties.filter((party) => party.kind === 'legend');
  const matches = candidates.filter((entry) => entry.name === name);
  return matches.length === 1 ? { id: matches[0].id, name } : { name };
}
