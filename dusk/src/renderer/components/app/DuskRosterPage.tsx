import {
  builtinDuskParty,
  type DuskCard,
  type DuskParty,
  duskActor,
  resolveDuskRoster,
  validDuskName,
} from '@shared/duskRoster';
import { ChevronRight, LockKeyhole, Plus, Search, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertDialog,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from '@/components/ui/dialog';
import { useUsableProviders } from '@/stores/modelDirectory/useProviders';
import { useSettingsStore } from '@/stores/settings';
import { flushElectronPersist } from '@/stores/settings/storage';
import { DuskMemberProfile } from './DuskMemberProfile';
import { duskProfileFields as fields, useRoleNotes } from './DuskProfileDetails';
import { DuskProfileDialog } from './DuskProfileDialog';
import { DuskStamp, duskArtwork, useDuskArtLibrary } from './DuskRosterArt';
import { DuskRosterDraft } from './DuskRosterDraft';
import { DuskRosterImages } from './DuskRosterImages';
import { type ArtPatch, deleteRosterArt, saveRosterArt } from './duskRosterStorage';
import { sensitiveRoleText } from './duskRosterText';
import { type WindowChromeKind, WindowControls } from './WindowChrome';
import './duskRoster.css';

type PartyKind = DuskParty['kind'];
type Edit = { card: DuskCard; kind: PartyKind | 'member'; parentId?: string; fresh?: boolean };
class RosterError extends Error {}
const newCard = (): DuskCard => ({ id: crypto.randomUUID(), name: '', role: '', note: '' });
const match = (text: string, query: string) =>
  text.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());

function DuskCardEditor({
  edit,
  parent,
  library,
  onClose,
  onSave,
}: {
  edit: Edit;
  parent?: DuskParty;
  library: ReturnType<typeof useDuskArtLibrary>;
  onClose: () => void;
  onSave: (card: DuskCard, instruction: string, initial: string, art: ArtPatch) => Promise<void>;
}) {
  const { card, kind, fresh } = edit;
  const notes = useRoleNotes(card);
  const providers = useUsableProviders();
  const workspace = useSettingsStore((state) => state.defaultModel);
  const [draft, setDraft] = useState(card);
  const [brief, setBrief] = useState('');
  const [art, setArt] = useState<ArtPatch>({});
  const [reviewing, setReviewing] = useState(false);
  const [choosingImage, setChoosingImage] = useState(false);
  const [instruction, setInstruction] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const running = useRef(false);
  const first = useRef<HTMLInputElement>(null);
  const label = kind === 'legend' ? '传奇' : kind === 'member' ? '普通角色' : '集群';
  const models = providers.flatMap((provider) =>
    provider.models.map((model) => ({
      providerId: provider.id,
      modelId: model.id,
      label: `${model.label || model.id} · ${provider.name}`,
    }))
  );
  const slot = models.findIndex(
    (entry) =>
      entry.providerId === draft.model?.providerId && entry.modelId === draft.model?.modelId
  );
  const required = kind !== 'cluster';
  const selected = draft.model ?? parent?.model ?? workspace;
  const model = models.find(
    (entry) => entry.providerId === selected?.providerId && entry.modelId === selected?.modelId
  );
  const fallback =
    workspace &&
    (workspace.providerId !== selected?.providerId || workspace.modelId !== selected?.modelId)
      ? workspace.modelId
      : undefined;
  const blocked = saving || notes.loading || reviewing || choosingImage;

  async function save() {
    if (running.current || blocked) return;
    const value = {
      ...draft,
      name: draft.name.trim(),
      role: draft.role.trim(),
      note: draft.note.trim(),
    };
    const body = (instruction ?? notes.text).trim();
    if (
      [value.name, value.role, value.note, body, ...Object.values(value.profile ?? {})].some(
        sensitiveRoleText
      )
    ) {
      setError('档案中可能含有密钥或图片数据，请移除后保存。');
      return;
    }
    if (!validDuskName(value.name) || !value.role || (required && !body)) {
      setError('请填写有效的名称和职责，以及角色行为说明。名称不能包含 @、冒号或逗号。');
      return;
    }
    running.current = true;
    setSaving(true);
    setError('');
    try {
      await onSave(value, body, notes.text.trim(), art);
    } catch (cause) {
      setError(
        cause instanceof RosterError ? cause.message : '无法保存角色档案，请检查本机存储后重试。'
      );
    } finally {
      running.current = false;
      setSaving(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !running.current) onClose();
      }}
    >
      <DialogPopup
        className="dusk-roster-popup sm:max-w-[650px]"
        showCloseButton={!saving}
        initialFocus={first}
      >
        <DialogHeader>
          <DialogTitle className="dusk-roster-heading">
            {fresh ? '新建' : '编辑'}
            {label}
          </DialogTitle>
          <DialogDescription>保存档案不会自动加入任何会话。</DialogDescription>
        </DialogHeader>
        <DialogPanel bare className="dusk-editor-panel">
          <form
            id="dusk-card-form"
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            {required && (
              <fieldset
                disabled={
                  saving || choosingImage || notes.loading || (notes.error && !instruction?.trim())
                }
              >
                <DuskRosterDraft
                  cardId={card.id}
                  model={model}
                  fallback={fallback}
                  value={{
                    name: draft.name,
                    role: draft.role,
                    note: draft.note,
                    instruction: instruction ?? notes.text,
                  }}
                  brief={brief}
                  onBrief={setBrief}
                  onLock={setReviewing}
                  onApply={({ name, role, note, instruction }) => {
                    setDraft({ ...draft, name, role, note });
                    setInstruction(instruction);
                    setError('');
                  }}
                />
              </fieldset>
            )}
            <fieldset disabled={saving || reviewing} className="dusk-editor-fields">
              <label>
                名称
                <input
                  ref={first}
                  required
                  maxLength={36}
                  value={draft.name}
                  onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                />
              </label>
              <label>
                职责
                <input
                  required
                  maxLength={80}
                  value={draft.role}
                  onChange={(event) => setDraft({ ...draft, role: event.target.value })}
                />
              </label>
              <label className="dusk-editor-wide">
                名册简介
                <textarea
                  rows={2}
                  maxLength={240}
                  value={draft.note}
                  onChange={(event) => setDraft({ ...draft, note: event.target.value })}
                />
              </label>
              <label className="dusk-editor-wide">
                行为说明
                <textarea
                  required={required}
                  rows={4}
                  maxLength={12000}
                  disabled={notes.loading}
                  value={instruction ?? notes.text}
                  onChange={(event) => setInstruction(event.target.value)}
                />
              </label>
              <label className="dusk-editor-wide">
                角色用模
                <select
                  value={slot >= 0 ? String(slot) : draft.model ? 'unavailable' : ''}
                  onChange={(event) => {
                    const selected = event.target.value
                      ? models[Number(event.target.value)]
                      : undefined;
                    setDraft({
                      ...draft,
                      model: selected
                        ? { providerId: selected.providerId, modelId: selected.modelId }
                        : undefined,
                    });
                  }}
                >
                  <option value="">跟随会话或工作区默认</option>
                  {draft.model && slot < 0 && (
                    <option value="unavailable" disabled>
                      {draft.model.modelId}（不可用）
                    </option>
                  )}
                  {models.map((model, idx) => (
                    <option key={`${model.providerId}/${model.modelId}`} value={idx}>
                      {model.label}
                    </option>
                  ))}
                </select>
              </label>
              {kind !== 'cluster' && (
                <details className="dusk-editor-wide">
                  <summary>人物档案与工作卡</summary>
                  <div className="dusk-editor-fields">
                    {fields.map(([id, name]) => (
                      <label key={id}>
                        {name}
                        <input
                          maxLength={240}
                          value={draft.profile?.[id] ?? ''}
                          onChange={(event) =>
                            setDraft({
                              ...draft,
                              profile: { ...draft.profile, [id]: event.target.value },
                            })
                          }
                        />
                      </label>
                    ))}
                  </div>
                </details>
              )}
            </fieldset>
            {required && (
              <fieldset disabled={saving || reviewing}>
                <DuskRosterImages
                  saved={library[card.id]}
                  original={duskArtwork(card)}
                  patch={art}
                  description={
                    brief.trim() ||
                    draft.profile?.description ||
                    draft.note.trim() ||
                    draft.name.trim()
                  }
                  onChange={setArt}
                  onLock={setChoosingImage}
                />
              </fieldset>
            )}
            {(error || notes.error) && (
              <p role="alert" className="dusk-start-error">
                {error || '原有行为说明无法读取，请填写后重新保存。'}
              </p>
            )}
          </form>
        </DialogPanel>
        <DialogFooter variant="bare">
          <button
            type="button"
            className="dusk-roster-secondary"
            disabled={saving}
            onClick={onClose}
          >
            取消
          </button>
          <button
            className="dusk-roster-primary"
            type="submit"
            form="dusk-card-form"
            disabled={blocked}
          >
            {saving ? '正在保存…' : '保存档案'}
          </button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

function DuskLegendDetails({
  party,
  library,
  isDefault,
  onToggleDefault,
}: {
  party: DuskParty;
  library: ReturnType<typeof useDuskArtLibrary>;
  isDefault: boolean;
  onToggleDefault: () => void;
}) {
  const notes = useRoleNotes(party);
  const portrait = duskArtwork(party, library)?.portrait;
  const workspaceModel = useSettingsStore((state) => state.defaultModel);
  const model = party.model ?? workspaceModel;
  const entry = useUsableProviders()
    .find((provider) => provider.id === model?.providerId)
    ?.models.find((row) => row.id === model?.modelId);
  const modelName = entry?.label || model?.modelId;
  const modelLabel = modelName
    ? party.model
      ? modelName
      : `工作区默认 · ${modelName}`
    : '工作区默认（待配置）';
  const extraFields = fields.filter(([id]) => id !== 'description' && party.profile?.[id]);

  return (
    <section
      className="dusk-roster-role-details dusk-roster-legend-settings"
      data-portrait={Boolean(portrait) || undefined}
      aria-label="角色设定"
    >
      <div>
        <h3>角色设定</h3>
        <p>{party.profile?.description || '以自己的身份参与会话。'}</p>
        {notes.loading ? (
          <p>正在读取行为说明…</p>
        ) : notes.error ? (
          <p role="alert">行为说明无法读取。</p>
        ) : (
          notes.text && <p className="dusk-roster-notes">{notes.text}</p>
        )}
        <p className="dusk-roster-muted">角色用模：{modelLabel}</p>
        {extraFields.length > 0 && (
          <dl className="dusk-roster-fields">
            {extraFields.map(([id, label]) => (
              <div key={id}>
                <dt>{label}</dt>
                <dd>{party.profile?.[id]}</dd>
              </div>
            ))}
          </dl>
        )}
        <div className="dusk-roster-default">
          <div>
            <strong>{isDefault ? '已设为新会话默认主控' : '新会话默认主控'}</strong>
            <p>新会话会自动邀请默认传奇。已有会话不变。</p>
          </div>
          <button type="button" className="dusk-roster-secondary" onClick={onToggleDefault}>
            {isDefault ? '取消默认' : '设为默认主控'}
          </button>
        </div>
      </div>
      {portrait && (
        <figure>
          <img alt={`${party.name}的简介照`} src={portrait} loading="lazy" />
          <figcaption>{party.name}的暮色森林档案照</figcaption>
        </figure>
      )}
    </section>
  );
}

export function DuskRosterPage({
  chromeKind,
  onBack,
}: {
  chromeKind: WindowChromeKind;
  onBack: () => void;
}) {
  const config = useSettingsStore((state) => state.duskRoster);
  const { parties, config: roster } = useMemo(() => resolveDuskRoster(config), [config]);
  const library = useDuskArtLibrary();
  const [kind, setKind] = useState<PartyKind>('cluster');
  const [selected, setSelected] = useState('');
  const [query, setQuery] = useState('');
  const [memberQuery, setMemberQuery] = useState('');
  const [track, setTrack] = useState('');
  const [memberId, setMemberId] = useState('');
  const memberTrigger = useRef<HTMLButtonElement | null>(null);
  const returnFocus = useRef(false);
  const [gallery, setGallery] = useState(false);
  const [edit, setEdit] = useState<Edit>();
  const [deleting, setDeleting] = useState<DuskParty>();
  const [introId, setIntroId] = useState<string>();
  const [notice, setNotice] = useState('');
  const matches = parties.filter(
    (party) => party.kind === kind && match(`${party.name} ${party.role} ${party.note}`, query)
  );
  const party = matches.find((item) => item.id === selected) ?? matches[0];
  const intro = parties.find((entry) => entry.id === introId && entry.kind === 'cluster');
  const member = party?.members.find((item) => item.id === memberId);
  useEffect(() => {
    if (member || !returnFocus.current) return;
    returnFocus.current = false;
    memberTrigger.current?.focus({ preventScroll: true });
  }, [member]);
  const representative = party?.kind === 'cluster' ? duskActor(party) : undefined;
  const tracks = new Map<string, number>();
  for (const item of party?.members ?? []) {
    const name = item.profile?.track || '未分组';
    tracks.set(name, (tracks.get(name) ?? 0) + 1);
  }
  const members =
    party?.members.filter(
      (item) =>
        (!track || (item.profile?.track || '未分组') === track) &&
        match(
          `${item.name} ${item.role} ${item.profile?.specialty ?? ''} ${item.note}`,
          memberQuery
        )
    ) ?? [];

  function openMember(id: string, trigger: HTMLButtonElement) {
    memberTrigger.current = trigger;
    returnFocus.current = true;
    setMemberId(id);
  }

  function focus(id: string) {
    setSelected(id);
    setTrack('');
    setMemberQuery('');
    setMemberId('');
    setGallery(false);
    setNotice('');
  }

  async function persist(next: typeof roster) {
    const { duskRoster: before, setDuskRoster } = useSettingsStore.getState();
    setDuskRoster(next);
    const pending = useSettingsStore.getState().duskRoster;
    try {
      await flushElectronPersist('enso-settings');
    } catch (error) {
      if (useSettingsStore.getState().duskRoster === pending) setDuskRoster(before);
      throw error;
    }
  }

  async function saveCard(
    currentEdit: Edit,
    card: DuskCard,
    instruction: string,
    initial: string,
    art: ArtPatch
  ) {
    const current = resolveDuskRoster(useSettingsStore.getState().duskRoster);
    const original = current.parties.find((item) => item.id === (currentEdit.parentId ?? card.id));
    const assemble = (next: DuskCard): DuskParty => {
      if (currentEdit.kind === 'member') {
        if (original?.kind !== 'cluster') throw new RosterError('这个集群已不存在。');
        return {
          ...original,
          representativeId: original.representativeId ?? next.id,
          members: original.members.some((item) => item.id === next.id)
            ? original.members.map((item) => (item.id === next.id ? next : item))
            : [...original.members, next],
        };
      }
      return {
        ...next,
        kind: currentEdit.kind,
        members: original?.members ?? [],
        representativeId: original?.representativeId,
      };
    };
    const patch = (value: DuskParty) => ({
      ...current.config,
      entries: [...current.config.entries.filter((entry) => entry.id !== value.id), value],
    });
    const candidate = assemble(card);
    const checked = resolveDuskRoster(patch(candidate)).config.entries.find(
      (entry) => entry.id === candidate.id
    );
    if (
      !checked ||
      (currentEdit.kind === 'member' &&
        (checked.members.length !== candidate.members.length ||
          !checked.members.some((item) => item.id === card.id)))
    )
      throw new RosterError('名称已存在，或已达到名册容量。');
    let saved = card;
    await saveRosterArt(card.id, art, async () => {
      if (instruction !== initial) {
        const promptId = instruction ? crypto.randomUUID() : undefined;
        if (promptId) {
          const result = await window.electronAPI.presets.writeSystemPrompt(promptId, instruction);
          if (!result.ok) throw new RosterError('无法保存行为说明。');
        }
        saved = { ...saved, promptId };
      }
      await persist(patch(assemble(saved)));
    });
    if (currentEdit.fresh && currentEdit.kind === 'cluster') {
      setKind('cluster');
      setQuery('');
      focus(saved.id);
      setEdit({ card: newCard(), kind: 'member', parentId: saved.id, fresh: true });
    } else {
      if (!currentEdit.parentId) {
        setQuery('');
        focus(saved.id);
      }
      setEdit(undefined);
      setNotice(`已保存「${saved.name}」。`);
    }
  }

  return (
    <section className="dusk-roster" data-dusk="roster" aria-label="智能体名册">
      {party && member && (
        <DuskMemberProfile
          key={`member-profile:${member.id}`}
          member={member}
          party={party}
          library={library}
          chromeKind={chromeKind}
          onBack={() => setMemberId('')}
          onEdit={() => setEdit({ card: member, kind: 'member', parentId: party.id })}
        />
      )}
      <header
        className="dusk-start-header drag-region"
        data-enso="title-bar"
        hidden={Boolean(member)}
      >
        <span>智能体名册</span>
        <WindowControls kind={chromeKind} />
      </header>
      <div className="dusk-roster-content" hidden={Boolean(member)}>
        <div className="dusk-roster-top">
          <div>
            <h1>智能体名册</h1>
            <p>传奇独立加入会话；集群由拥有各自角色卡的普通角色组成。</p>
          </div>
          <div>
            <label className="dusk-roster-search">
              <Search size={16} aria-hidden="true" />
              <input
                aria-label="搜索名册"
                placeholder={kind === 'cluster' ? '搜索集群名称或职责' : '搜索传奇名称或职责'}
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setMemberId('');
                  setTrack('');
                }}
              />
            </label>
            <button
              type="button"
              className="dusk-roster-primary"
              onClick={() => setEdit({ card: newCard(), kind, fresh: true })}
            >
              <Plus size={16} aria-hidden="true" />
              {kind === 'cluster' ? '新建集群' : '新建传奇'}
            </button>
          </div>
        </div>
        <nav className="dusk-roster-tabs" aria-label="名册类型">
          {(
            [
              ['cluster', '集群'],
              ['legend', '传奇'],
            ] as const
          ).map(([id, label]) => (
            <button
              type="button"
              key={id}
              aria-pressed={kind === id}
              onClick={() => {
                setKind(id);
                setQuery('');
                focus('');
              }}
            >
              {label} <small>{parties.filter((entry) => entry.kind === id).length}</small>
            </button>
          ))}
        </nav>
        <div className="dusk-roster-grid">
          <section aria-label={kind === 'cluster' ? '集群列表' : '传奇列表'}>
            <p className="dusk-roster-count">{matches.length} 项结果</p>
            {matches.map((entry) => (
              <button
                type="button"
                className="dusk-roster-choice"
                key={entry.id}
                aria-pressed={entry.id === party?.id}
                onClick={() => focus(entry.id)}
              >
                <DuskStamp card={entry} library={library} />
                <span>
                  <strong>
                    {entry.name}
                    {entry.kind === 'cluster' && builtinDuskParty(entry.id) && <em>内置</em>}
                    {entry.id === roster.defaultLegendId && <em>默认主控</em>}
                  </strong>
                  <small>
                    {entry.role}
                    {entry.kind === 'cluster' ? ` · ${entry.members.length} 位成员` : ' · 独立发言'}
                  </small>
                </span>
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            ))}
            {!matches.length && <p className="dusk-roster-empty">没有找到匹配结果。</p>}
            <button type="button" className="dusk-roster-text" onClick={onBack}>
              返回会话
            </button>
          </section>
          {party && (
            <section className="dusk-roster-detail" aria-label="智能体详情">
              <div className="dusk-roster-detail-head">
                <div className="dusk-roster-title">
                  <DuskStamp card={party} large library={library} />
                  <div>
                    <h2>{party.name}</h2>
                    <small>
                      {party.kind === 'cluster'
                        ? '集群'
                        : builtinDuskParty(party.id)
                          ? '内置传奇'
                          : '自建传奇'}{' '}
                      · {party.role}
                    </small>
                    <div className="dusk-roster-inline">
                      <button
                        type="button"
                        className="dusk-roster-text"
                        onClick={() => setEdit({ card: party, kind: party.kind })}
                      >
                        编辑档案
                      </button>
                      {party.kind === 'cluster' && !party.note && (
                        <button
                          type="button"
                          className="dusk-roster-text"
                          onClick={() => setIntroId(party.id)}
                        >
                          查看集群简介
                        </button>
                      )}
                      {party.kind === 'legend' && builtinDuskParty(party.id) && (
                        <small>
                          <LockKeyhole size={12} aria-hidden="true" />
                          内置传奇不可从名册删除
                        </small>
                      )}
                    </div>
                  </div>
                </div>
                {party.note && (
                  <p>
                    {party.kind === 'cluster' ? (
                      <button
                        type="button"
                        className="dusk-roster-intro"
                        aria-label={`查看${party.name}简介`}
                        onClick={() => setIntroId(party.id)}
                      >
                        {party.note}
                      </button>
                    ) : (
                      party.note
                    )}
                  </p>
                )}
                {representative && (
                  <p className="dusk-roster-muted">
                    会话代表：
                    <button
                      type="button"
                      className="dusk-roster-text"
                      onClick={(event) => openMember(representative.id, event.currentTarget)}
                    >
                      {representative.name}
                    </button>{' '}
                    · 代表对外回应，成员按任务分工。
                  </p>
                )}
              </div>
              {party.kind === 'legend' ? (
                <DuskLegendDetails
                  key={party.id}
                  party={party}
                  library={library}
                  isDefault={party.id === roster.defaultLegendId}
                  onToggleDefault={() =>
                    void persist({
                      ...roster,
                      defaultLegendId: party.id === roster.defaultLegendId ? null : party.id,
                    }).catch(() => setNotice('无法保存默认主控，请重试。'))
                  }
                />
              ) : (
                <section className="dusk-roster-crew" aria-label="普通角色编制">
                  <div className="dusk-roster-crew-top">
                    <div className="dusk-roster-crew-caption">
                      <h3>
                        普通角色编制 <small>{party.members.length} 人</small>
                      </h3>
                      <p>同岗成员可分头接单。点开查看工作卡和人物档案。</p>
                    </div>
                    <div>
                      {party.members.some((item) => duskArtwork(item, library)?.portrait) && (
                        <button
                          type="button"
                          className="dusk-roster-text"
                          aria-pressed={gallery}
                          onClick={() => {
                            setGallery(!gallery);
                            setMemberId('');
                          }}
                        >
                          {gallery ? '返回成员列表' : '查看肖像册'}
                        </button>
                      )}
                      <button
                        type="button"
                        className="dusk-roster-secondary"
                        onClick={() =>
                          setEdit({
                            card: newCard(),
                            kind: 'member',
                            parentId: party.id,
                            fresh: true,
                          })
                        }
                      >
                        <Plus size={15} aria-hidden="true" />
                        新增普通角色
                      </button>
                    </div>
                  </div>
                  <div className="dusk-roster-filters">
                    {tracks.size > 1 && (
                      <nav className="dusk-roster-tracks" aria-label="工作分组">
                        {[['', party.members.length] as const, ...tracks].map(([label, count]) => (
                          <button
                            type="button"
                            key={label}
                            aria-pressed={track === label}
                            onClick={() => setTrack(label)}
                          >
                            {label || '全部'} <small>{count}</small>
                          </button>
                        ))}
                      </nav>
                    )}
                    <label className="dusk-roster-search">
                      <Search size={16} aria-hidden="true" />
                      <input
                        aria-label="搜索集群成员"
                        placeholder="搜索名字、岗位或擅长"
                        value={memberQuery}
                        onChange={(event) => setMemberQuery(event.target.value)}
                      />
                    </label>
                  </div>
                  {members.length === 0 && (
                    <p className="dusk-roster-empty">
                      {party.members.length
                        ? '没有匹配的角色。'
                        : '添加首个普通角色后即可邀请集群。'}
                    </p>
                  )}
                  {gallery ? (
                    <div className="dusk-roster-gallery">
                      {members.map((item) => (
                        <button
                          type="button"
                          key={item.id}
                          onClick={(event) => openMember(item.id, event.currentTarget)}
                        >
                          {duskArtwork(item, library)?.portrait && (
                            <img src={duskArtwork(item, library)?.portrait} alt="" loading="lazy" />
                          )}
                          <span>{item.name}</span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="dusk-roster-table-scroll">
                      <table className="dusk-roster-members" aria-label="成员编制表">
                        <colgroup>
                          <col />
                          <col />
                          <col />
                          <col />
                        </colgroup>
                        <thead>
                          <tr>
                            <th scope="col">角色档案</th>
                            <th scope="col">岗位与专长</th>
                            <th scope="col">职责</th>
                            <th scope="col">操作</th>
                          </tr>
                        </thead>
                        <tbody>
                          {members.map((item) => {
                            const isRepresentative = item.id === party.representativeId;
                            const identity = [
                              item.profile?.gender,
                              isRepresentative ? '会话代表' : item.profile?.track || '未分组',
                            ]
                              .filter(Boolean)
                              .join(' · ');
                            return (
                              <tr key={item.id}>
                                <th scope="row">
                                  <button
                                    type="button"
                                    className="dusk-roster-member-name"
                                    onClick={(event) => openMember(item.id, event.currentTarget)}
                                  >
                                    <DuskStamp card={item} library={library} />
                                    <span>
                                      <strong>{item.name}</strong>
                                      <small data-representative={isRepresentative || undefined}>
                                        {identity}
                                      </small>
                                    </span>
                                  </button>
                                </th>
                                <td>
                                  {item.role}
                                  {item.profile?.specialty && (
                                    <small>{item.profile.specialty}</small>
                                  )}
                                </td>
                                <td>{item.note || '—'}</td>
                                <td>
                                  <div className="dusk-roster-member-actions">
                                    <button
                                      type="button"
                                      className="dusk-roster-text"
                                      aria-label={`查看${item.name}角色卡`}
                                      onClick={(event) => openMember(item.id, event.currentTarget)}
                                    >
                                      角色卡
                                    </button>
                                    {!isRepresentative && (
                                      <button
                                        type="button"
                                        className="dusk-roster-text"
                                        aria-label={`将${item.name}设为代表`}
                                        onClick={() =>
                                          void persist({
                                            ...roster,
                                            entries: [
                                              ...roster.entries.filter(
                                                (entry) => entry.id !== party.id
                                              ),
                                              { ...party, representativeId: item.id },
                                            ],
                                          })
                                            .then(() =>
                                              setNotice(`已将「${item.name}」设为会话代表。`)
                                            )
                                            .catch(() => setNotice('无法保存代表，请重试。'))
                                        }
                                      >
                                        设为代表
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              )}
              {!builtinDuskParty(party.id) && (
                <button
                  type="button"
                  className="dusk-roster-remove"
                  onClick={() => setDeleting(party)}
                >
                  <Trash2 size={15} aria-hidden="true" />
                  删除{party.kind === 'legend' ? '传奇' : '集群'}
                </button>
              )}
              {notice && (
                <p role="status" className="dusk-roster-notice">
                  {notice}
                </p>
              )}
            </section>
          )}
        </div>
      </div>
      {edit && (
        <DuskCardEditor
          key={edit.card.id}
          edit={edit}
          parent={parties.find((entry) => entry.id === edit.parentId)}
          library={library}
          onClose={() => setEdit(undefined)}
          onSave={(card, instruction, initial, art) =>
            saveCard(edit, card, instruction, initial, art)
          }
        />
      )}
      {intro && (
        <DuskProfileDialog
          card={intro}
          clusterOverview={intro}
          library={library}
          onClose={() => setIntroId(undefined)}
        />
      )}
      {deleting && (
        <AlertDialog
          open
          onOpenChange={(open) => {
            if (!open) setDeleting(undefined);
          }}
        >
          <AlertDialogPopup className="dusk-roster-popup sm:max-w-[440px]">
            <AlertDialogHeader>
              <AlertDialogTitle className="dusk-roster-heading">
                删除「{deleting.name}」？
              </AlertDialogTitle>
              <AlertDialogDescription>
                该对象将从名册和已有会话的参与者中移除，不会再接收新任务。历史消息和任务记录会保留。
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter variant="bare">
              <button
                type="button"
                className="dusk-roster-secondary"
                onClick={() => setDeleting(undefined)}
              >
                取消
              </button>
              <button
                type="button"
                className="dusk-roster-danger"
                onClick={() => {
                  void persist({
                    ...roster,
                    entries: roster.entries.filter((entry) => entry.id !== deleting.id),
                    defaultLegendId:
                      roster.defaultLegendId === deleting.id ? null : roster.defaultLegendId,
                  })
                    .then(async () => {
                      focus('');
                      setDeleting(undefined);
                      try {
                        await deleteRosterArt([
                          deleting.id,
                          ...deleting.members.map((member) => member.id),
                        ]);
                        setNotice('已从名册删除。');
                      } catch {
                        setNotice('已从名册删除，但本机身份图片清理失败。');
                      }
                    })
                    .catch(() => {
                      setDeleting(undefined);
                      setNotice('无法删除档案，请重试。');
                    });
                }}
              >
                确认删除
              </button>
            </AlertDialogFooter>
          </AlertDialogPopup>
        </AlertDialog>
      )}
    </section>
  );
}
