import type { DefaultModelRef } from '@shared/defaultModel';
import type { DuskPartnerModel, DuskParty } from '@shared/duskRoster';
import { isModelThinkingLevelOverride } from '@shared/modelCatalog';
import { clampProjectThinkingLevel, visibleThinkingLevels } from '@shared/modelThinking';
import type { ThinkingLevel } from '@shared/types/agent';
import { useRef, useState } from 'react';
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

export function DuskPartnerModelDialog({
  party,
  value,
  inheritedModel,
  onClose,
  onSave,
}: {
  party: DuskParty;
  value?: DuskPartnerModel;
  inheritedModel?: DefaultModelRef;
  onClose: () => void;
  onSave: (value: DuskPartnerModel) => Promise<string | null>;
}) {
  const providers = useUsableProviders();
  const [draft, setDraft] = useState(value ?? {});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const first = useRef<HTMLSelectElement>(null);
  const models = providers.flatMap((provider) =>
    provider.models.map((model) => ({ model, provider }))
  );
  const selected = draft.model;
  const index = models.findIndex(
    ({ provider, model }) => provider.id === selected?.providerId && model.id === selected.modelId
  );
  const ref = selected ?? inheritedModel;
  const provider = providers.find((entry) => entry.id === ref?.providerId);
  const row = provider?.models.find((entry) => entry.id === ref?.modelId);
  const meta = useModelMeta(provider);
  const caps = resolvePickerCapabilities(provider, row, row ? meta[row.id] : undefined);
  const levels = caps.reasoning === false ? [] : visibleThinkingLevels(caps.thinkingLevels);
  const thinking =
    draft.thinkingLevel && levels.length
      ? clampProjectThinkingLevel(draft.thinkingLevel, levels)
      : undefined;

  async function save() {
    if (busy.current || (selected && index < 0)) return;
    busy.current = true;
    setSaving(true);
    setError('');
    try {
      const issue = await onSave({ model: selected, thinkingLevel: thinking });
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
            仅在当前会话生效。
            {party.kind === 'cluster'
              ? '选定档位将用于代表分工、验收与成员任务。'
              : '修改后用于该传奇接手的新消息。'}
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
            <fieldset disabled={saving} className="dusk-editor-fields">
              <label className="dusk-editor-wide">
                模型
                <select
                  ref={first}
                  value={index >= 0 ? String(index) : selected ? 'unavailable' : ''}
                  onChange={(event) => {
                    const next = event.target.value
                      ? models[Number(event.target.value)]
                      : undefined;
                    setDraft({
                      ...draft,
                      model: next && { providerId: next.provider.id, modelId: next.model.id },
                    });
                  }}
                >
                  <option value="">沿用原有用模规则</option>
                  {selected && index < 0 && (
                    <option disabled value="unavailable">
                      {selected.modelId}（不可用）
                    </option>
                  )}
                  {models.map(({ provider, model }, idx) => (
                    <option key={`${provider.id}/${model.id}`} value={idx}>
                      {model.label || model.id} · {provider.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="dusk-editor-wide">
                思考程度
                <select
                  value={thinking ?? ''}
                  disabled={!levels.length}
                  onChange={(event) => {
                    const level = event.target.value;
                    setDraft({
                      ...draft,
                      thinkingLevel: isModelThinkingLevelOverride(level) ? level : undefined,
                    });
                  }}
                >
                  <option value="">
                    {levels.length ? '沿用原有设置' : '所选模型不支持思考档'}
                  </option>
                  {levels.map((level) => (
                    <option key={level} value={level}>
                      {DUSK_THINKING_LABELS[level]}
                    </option>
                  ))}
                </select>
              </label>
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
            disabled={saving || Boolean(selected && index < 0)}
          >
            {saving ? '正在保存…' : '保存配置'}
          </button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
