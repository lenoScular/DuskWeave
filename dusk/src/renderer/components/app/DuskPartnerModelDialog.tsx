import type { DefaultModelRef } from '@shared/defaultModel';
import {
  type DuskModelPreference,
  type DuskPartnerModel,
  type DuskParty,
  duskActor,
} from '@shared/duskRoster';
import { isModelThinkingLevelOverride } from '@shared/modelCatalog';
import { clampProjectThinkingLevel, visibleThinkingLevels } from '@shared/modelThinking';
import type { ThinkingLevel } from '@shared/types/agent';
import { type Ref, useRef, useState } from 'react';
import { resolvePickerCapabilities } from '@/components/chat/ModelPicker';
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
import { useModelMeta } from '@/stores/modelMeta';

export const DUSK_THINKING_LABELS: Record<ThinkingLevel, string> = {
  minimal: '极低',
  low: '低',
  medium: '中',
  high: '高',
  xhigh: '极高',
  max: '最高',
};

type Providers = ReturnType<typeof useUsableProviders>;

function useModelFields(
  providers: Providers,
  draft: DuskModelPreference,
  inherited?: DefaultModelRef
) {
  const models = providers.flatMap((provider) =>
    provider.models.map((model) => ({ model, provider }))
  );
  const selected = draft.model;
  const index = models.findIndex(
    ({ provider, model }) => provider.id === selected?.providerId && model.id === selected.modelId
  );
  const ref = selected ?? inherited;
  const provider = providers.find((entry) => entry.id === ref?.providerId);
  const row = provider?.models.find((entry) => entry.id === ref?.modelId);
  const meta = useModelMeta(provider);
  const caps = resolvePickerCapabilities(provider, row, row ? meta[row.id] : undefined);
  const levels = caps.reasoning === false ? [] : visibleThinkingLevels(caps.thinkingLevels);
  const thinking =
    draft.thinkingLevel && levels.length
      ? clampProjectThinkingLevel(draft.thinkingLevel, levels)
      : undefined;
  return {
    models,
    index,
    levels,
    unavailable: Boolean(selected && index < 0),
    preference: { model: selected, thinkingLevel: thinking },
  };
}

function ModelFields({
  fields,
  draft,
  onChange,
  label,
  first,
  defaultLabel,
  levelLabel = '沿用原有设置',
}: {
  fields: ReturnType<typeof useModelFields>;
  draft: DuskModelPreference;
  onChange: (next: DuskModelPreference) => void;
  label?: string;
  first?: Ref<HTMLSelectElement>;
  defaultLabel: string;
  levelLabel?: string;
}) {
  return (
    <>
      <label className="dusk-editor-wide">
        模型
        <select
          ref={first}
          aria-label={label ? `${label}模型` : undefined}
          value={fields.index >= 0 ? String(fields.index) : fields.unavailable ? 'unavailable' : ''}
          onChange={(event) => {
            const next = event.target.value ? fields.models[Number(event.target.value)] : undefined;
            onChange({
              ...draft,
              model: next && { providerId: next.provider.id, modelId: next.model.id },
            });
          }}
        >
          <option value="">{defaultLabel}</option>
          {fields.unavailable && (
            <option disabled value="unavailable">
              {draft.model?.modelId}（不可用）
            </option>
          )}
          {fields.models.map(({ provider, model }, idx) => (
            <option key={`${provider.id}/${model.id}`} value={idx}>
              {model.label || model.id} · {provider.name}
            </option>
          ))}
        </select>
      </label>
      <label className="dusk-editor-wide">
        思考程度
        <select
          aria-label={label ? `${label}思考程度` : undefined}
          value={fields.preference.thinkingLevel ?? ''}
          disabled={!fields.levels.length}
          onChange={(event) => {
            const level = event.target.value;
            onChange({
              ...draft,
              thinkingLevel: isModelThinkingLevelOverride(level) ? level : undefined,
            });
          }}
        >
          <option value="">{fields.levels.length ? levelLabel : '所选模型不支持思考档'}</option>
          {fields.levels.map((level) => (
            <option key={level} value={level}>
              {DUSK_THINKING_LABELS[level]}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}

export function DuskPartnerModelDialog({
  party,
  value,
  inheritedModel,
  inheritedMemberModel,
  onClose,
  onSave,
}: {
  party: DuskParty;
  value?: DuskPartnerModel;
  inheritedModel?: DefaultModelRef;
  inheritedMemberModel?: DefaultModelRef;
  onClose: () => void;
  onSave: (value: DuskPartnerModel) => Promise<string | null>;
}) {
  const providers = useUsableProviders();
  const cluster = party.kind === 'cluster';
  const [draft, setDraft] = useState<DuskModelPreference>(() => ({
    model: value?.model,
    thinkingLevel: value?.thinkingLevel,
  }));
  const [members, setMembers] = useState<DuskModelPreference>(() => value?.members ?? draft);
  const actors = party.members.filter((m) => m.id !== party.representativeId);
  const [byMember, setByMember] = useState<Record<string, DuskModelPreference>>(
    () => value?.byMember ?? {}
  );
  const [selected, select] = useState(
    () => actors.find((m) => byMember[m.id])?.id ?? actors[0]?.id
  );
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const first = useRef<HTMLSelectElement>(null);
  const representativeFields = useModelFields(providers, draft, inheritedModel);
  const memberFields = useModelFields(providers, members, inheritedMemberModel);
  const person = byMember[selected] ?? {};
  const individual = useModelFields(
    providers,
    person,
    memberFields.preference.model ?? inheritedMemberModel
  );
  const unavailableMember = actors.find(({ id }) => {
    const ref = byMember[id]?.model;
    return (
      ref &&
      !memberFields.models.some(
        ({ model, provider }) => model.id === ref.modelId && provider.id === ref.providerId
      )
    );
  });
  const unavailable =
    representativeFields.unavailable ||
    (cluster && (memberFields.unavailable || Boolean(unavailableMember)));
  function updateIndividual(next: DuskModelPreference) {
    setByMember((previous) => {
      const overrides = { ...previous };
      if (next.model || next.thinkingLevel) overrides[selected] = next;
      else delete overrides[selected];
      return overrides;
    });
  }

  async function save() {
    if (busy.current || unavailable) return;
    busy.current = true;
    setSaving(true);
    setError('');
    try {
      const issue = await onSave({
        ...representativeFields.preference,
        ...(cluster ? { members: memberFields.preference, byMember } : {}),
      });
      if (issue) setError(issue);
      else onClose();
    } catch {
      setError('无法保存伙伴配置，请重试。');
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy.current) onClose();
      }}
    >
      <DialogPopup className="dusk-roster-popup" initialFocus={first} showCloseButton={!saving}>
        <DialogHeader>
          <DialogTitle>配置「{party.name}」</DialogTitle>
          <DialogDescription>
            仅在当前会话生效，修改后用于{cluster ? '新的集群任务。' : '该传奇接手的新消息。'}
          </DialogDescription>
        </DialogHeader>
        <DialogPanel bare>
          <form
            id="dusk-partner-model"
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <fieldset
              disabled={saving}
              className={cluster ? 'dusk-model-groups space-y-4' : 'dusk-editor-fields'}
            >
              {cluster ? (
                <>
                  <fieldset className="dusk-editor-fields">
                    <legend className="mb-2 text-sm font-semibold">
                      集群代表{duskActor(party) && ` · ${duskActor(party)?.name}`}
                    </legend>
                    <p className="dusk-editor-wide text-xs text-muted-foreground">
                      负责分工、汇总和验收。
                    </p>
                    <ModelFields
                      fields={representativeFields}
                      draft={draft}
                      onChange={setDraft}
                      first={first}
                      label="集群代表"
                      defaultLabel="沿用代表默认用模"
                    />
                  </fieldset>
                  <fieldset className="dusk-editor-fields border-t border-border pt-2">
                    <legend className="pr-2 text-sm font-semibold">其余成员 · 默认</legend>
                    <p className="dusk-editor-wide text-xs text-muted-foreground">
                      未单独配置的成员使用这一组，与代表互不影响。
                    </p>
                    <ModelFields
                      fields={memberFields}
                      draft={members}
                      onChange={setMembers}
                      label="其余成员"
                      defaultLabel="沿用集群或会话默认用模"
                    />
                  </fieldset>
                  {!!actors.length && (
                    <fieldset className="dusk-editor-fields border-t border-border pt-2">
                      <legend className="pr-2 text-sm font-semibold">
                        指定成员 · 已单独设置 {Object.keys(byMember).length} 人
                      </legend>
                      <div className="dusk-editor-wide flex items-center gap-3">
                        <select
                          className="min-w-0 flex-1"
                          aria-label="选择成员"
                          value={selected}
                          onChange={(e) => select(e.target.value)}
                        >
                          {actors.map((actor) => (
                            <option key={actor.id} value={actor.id}>
                              {actor.name} · {actor.role}
                              {byMember[actor.id] ? '（已单独设置）' : ''}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          className="dusk-roster-secondary"
                          disabled={!byMember[selected]}
                          onClick={() => updateIndividual({})}
                        >
                          恢复默认
                        </button>
                      </div>
                      <ModelFields
                        fields={individual}
                        draft={person}
                        onChange={updateIndividual}
                        label="指定成员"
                        defaultLabel="沿用成员默认用模"
                        levelLabel="沿用成员默认思考"
                      />
                      {unavailableMember && (
                        <p className="dusk-editor-wide text-destructive text-xs" role="alert">
                          {unavailableMember.name} 的模型不可用，请重新选择或恢复默认。
                        </p>
                      )}
                    </fieldset>
                  )}
                </>
              ) : (
                <ModelFields
                  fields={representativeFields}
                  draft={draft}
                  onChange={setDraft}
                  first={first}
                  defaultLabel="沿用原有用模规则"
                />
              )}
            </fieldset>
            {error && (
              <p role="alert" className="dusk-start-error">
                {error}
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
            type="submit"
            form="dusk-partner-model"
            className="dusk-roster-primary"
            disabled={saving || unavailable}
          >
            {saving ? '正在保存…' : '保存配置'}
          </button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
