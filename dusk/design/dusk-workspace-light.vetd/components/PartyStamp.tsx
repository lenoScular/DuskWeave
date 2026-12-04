import { stampTones } from './demo';
import type { Party } from './demo';

const marks: Record<string, string> = {
  'code-xml': 'icon-[lucide--code-xml]',
  network: 'icon-[lucide--network]',
  'pen-tool': 'icon-[lucide--pen-tool]',
};

export function PartyStamp({ party, large = false }: { party: Party; large?: boolean }) {
  const size = large ? 'size-12 text-lg' : 'size-9 text-sm';
  if (party.kind === 'cluster') {
    return (
      <span aria-hidden="true" className={`cluster-stamp grid shrink-0 place-items-center overflow-hidden rounded-control ${size} ${stampTones[party.tone]}`}>
        <span className={`${marks[party.mark]} ${large ? 'size-6' : 'size-4'}`} />
      </span>
    );
  }
  return (
    <span aria-hidden="true" className={`grid shrink-0 place-items-center overflow-hidden rounded-full border border-current/10 font-display ${size} ${stampTones[party.tone]}`}>
      {party.avatar ? <img src={party.avatar.src} alt="" className="size-full object-cover" /> : party.mark}
    </span>
  );
}
