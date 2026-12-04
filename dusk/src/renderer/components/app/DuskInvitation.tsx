import { type DuskParty, duskActor } from '@shared/duskRoster';
import { Check, Search } from 'lucide-react';
import { useRef, useState } from 'react';
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from '@/components/ui/dialog';
import { DuskStamp } from './DuskRosterArt';

const tabs = [
  ['all', '全部'],
  ['legend', '传奇'],
  ['cluster', '集群'],
] as const;
const groups = [
  ['legend', '传奇', '独立参与、独立发言'],
  ['cluster', '集群', '由会话代表回应'],
] as const;

export function DuskInvitation({
  title,
  parties,
  joined,
  onCancel,
  onInvite,
}: {
  title: string;
  parties: readonly DuskParty[];
  joined: readonly string[];
  onCancel: () => void;
  onInvite: (ids: string[]) => Promise<string | null>;
}) {
  const search = useRef<HTMLInputElement>(null);
  const inFlight = useRef(false);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<(typeof tabs)[number][0]>('all');
  const [selected, setSelected] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const term = query.trim().toLocaleLowerCase();
  const matches = parties.filter(
    (party) =>
      duskActor(party) &&
      (filter === 'all' || filter === party.kind) &&
      `${party.name} ${party.role} ${party.note}`.toLocaleLowerCase().includes(term)
  );
  const eligible = selected.filter(
    (id) => !joined.includes(id) && parties.some((party) => party.id === id && duskActor(party))
  );

  async function confirm() {
    if (inFlight.current || !eligible.length) return;
    inFlight.current = true;
    setPending(true);
    setError('');
    try {
      const problem = await onInvite(eligible);
      if (problem) setError(problem);
      else onCancel();
    } catch {
      setError('没有保存邀请，请重试。');
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !inFlight.current) onCancel();
      }}
    >
      <DialogPopup
        className="dusk-roster-popup sm:max-w-[620px]"
        initialFocus={search}
        showCloseButton={!pending}
      >
        <DialogHeader>
          <DialogTitle className="dusk-roster-heading">邀请参与者</DialogTitle>
          <DialogDescription>把传奇或集群请到「{title}」。二者可以同时加入。</DialogDescription>
        </DialogHeader>
        <DialogPanel bare>
          <label className="dusk-roster-search">
            <Search size={16} aria-hidden="true" />
            <input
              ref={search}
              aria-label="搜索传奇和集群"
              placeholder="搜索名称或职责"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <nav className="dusk-roster-tabs" aria-label="邀请筛选">
            {tabs.map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={filter === id}
                onClick={() => setFilter(id)}
              >
                {label}
              </button>
            ))}
          </nav>
          <div className="dusk-invite-list">
            {groups.map(([kind, label, note]) => {
              const options = matches.filter((party) => party.kind === kind);
              if (!options.length) return null;
              return (
                <section key={kind} aria-label={label}>
                  <h3>
                    {label} <small>{note}</small>
                  </h3>
                  {options.map((party) => {
                    const inside = joined.includes(party.id);
                    const checked = eligible.includes(party.id);
                    return (
                      <button
                        key={party.id}
                        type="button"
                        data-dusk-party={party.id}
                        className="dusk-roster-choice"
                        disabled={inside || pending}
                        aria-pressed={checked}
                        onClick={() =>
                          setSelected((ids) =>
                            checked ? ids.filter((id) => id !== party.id) : [...ids, party.id]
                          )
                        }
                      >
                        <DuskStamp card={party} />
                        <span>
                          <strong>{party.name}</strong>
                          <small>
                            {party.role}
                            {party.kind === 'cluster'
                              ? ` · ${party.members.length} 个普通角色`
                              : ''}
                          </small>
                        </span>
                        {inside ? (
                          <small>已在会话</small>
                        ) : (
                          <span className="dusk-invite-check" aria-hidden="true">
                            {checked && <Check size={14} />}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </section>
              );
            })}
            {!matches.length && <p className="dusk-roster-empty">没找到匹配的参与者。</p>}
          </div>
          {error && (
            <p role="alert" className="dusk-start-error">
              {error}
            </p>
          )}
        </DialogPanel>
        <DialogFooter variant="bare" className="dusk-invite-footer">
          <span aria-live="polite">
            {eligible.length ? `已选 ${eligible.length} 位 / 组` : '可同时选择多位伙伴'}
          </span>
          <button
            type="button"
            className="dusk-roster-secondary"
            disabled={pending}
            onClick={onCancel}
          >
            取消
          </button>
          <button
            type="button"
            className="dusk-roster-primary"
            disabled={pending || !eligible.length}
            onClick={() => void confirm()}
          >
            {pending ? '正在加入…' : '加入会话'}
          </button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
