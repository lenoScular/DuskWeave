import { DUSK_PROFILE_FIELDS, type DuskCard } from '@shared/duskRoster';
import { duskOriginalInstruction } from '@shared/duskRosterCatalog';
import { useEffect, useState } from 'react';
import { duskArtwork, type useDuskArtLibrary } from './DuskRosterArt';

export const duskProfileFields = Object.entries(DUSK_PROFILE_FIELDS) as [
  keyof typeof DUSK_PROFILE_FIELDS,
  string,
][];

export function useRoleNotes(card: DuskCard) {
  const [entry, setEntry] = useState<{ id: string; text: string; error?: boolean }>();
  useEffect(() => {
    const id = card.promptId;
    if (!id) return;
    let active = true;
    void window.electronAPI.presets
      .readSystemPrompt(id)
      .then((result) => {
        if (active) setEntry({ id, text: result.content, error: !result.ok });
      })
      .catch(() => {
        if (active) setEntry({ id, text: '', error: true });
      });
    return () => {
      active = false;
    };
  }, [card.promptId]);
  return {
    text: card.promptId
      ? entry?.id === card.promptId
        ? entry.text
        : ''
      : duskOriginalInstruction(card.id),
    loading: Boolean(card.promptId && entry?.id !== card.promptId),
    error: Boolean(card.promptId && entry?.id === card.promptId && entry.error),
  };
}

export function RoleDetails({
  card,
  library,
  cluster = false,
}: {
  card: DuskCard;
  library: ReturnType<typeof useDuskArtLibrary>;
  cluster?: boolean;
}) {
  const notes = useRoleNotes(card);
  const art = duskArtwork(card, library);
  const entries = duskProfileFields.filter(([id]) => card.profile?.[id]);
  return (
    <div className="dusk-roster-role-details" data-has-portrait={Boolean(art)}>
      <div>
        <h3>{cluster ? '集群工作说明' : '角色设定'}</h3>
        {notes.loading ? (
          <p>正在读取行为说明…</p>
        ) : notes.error ? (
          <p role="alert">行为说明无法读取。</p>
        ) : (
          notes.text && <p className="dusk-roster-notes">{notes.text}</p>
        )}
        <p className="dusk-roster-muted">
          {cluster ? '集群用模' : '角色用模'}：{card.model?.modelId ?? '跟随会话或工作区默认'}
        </p>
        {entries.length > 0 && (
          <dl className="dusk-roster-fields">
            {entries.map(([id, label]) => (
              <div key={id}>
                <dt>{label}</dt>
                <dd>{card.profile?.[id]}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
      {art && (
        <figure>
          <img alt={`${card.name}的肖像`} src={art.portrait} loading="lazy" />
          <figcaption>{card.name}的暮色森林档案照</figcaption>
        </figure>
      )}
    </div>
  );
}
