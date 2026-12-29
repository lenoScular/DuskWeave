import type { DefaultModelRef } from '@shared/defaultModel';
import { Loader2, Sparkles } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  type DraftMode,
  type RoleText,
  requestRoleDraft,
  sensitiveRoleText,
} from './duskRosterText';

export function DuskRosterDraft({
  cardId,
  model,
  fallback,
  value,
  brief,
  onBrief,
  onApply,
  onLock,
}: {
  cardId: string;
  model?: DefaultModelRef & { label: string };
  fallback?: string;
  value: RoleText;
  brief: string;
  onBrief: (text: string) => void;
  onApply: (next: RoleText) => void;
  onLock: (locked: boolean) => void;
}) {
  const [draft, setDraft] = useState<RoleText>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const active = useRef('');
  const available = Boolean(model && window.electronAPI?.btw?.prompt);
  const current = Object.values(value).map((text) => text.trim());
  const hasEmpty = current.some((text) => !text);

  const abort = useCallback(() => {
    const requestId = active.current;
    active.current = '';
    if (requestId) void window.electronAPI?.btw?.abort?.({ requestId }).catch(() => {});
  }, []);
  useEffect(() => abort, [abort]);

  function reset() {
    abort();
    setBusy(false);
    setDraft(undefined);
    onLock(false);
  }

  async function propose(mode: DraftMode) {
    if (active.current || !available || !model || draft) return;
    if (current.some(sensitiveRoleText) || (mode === 'generate' && sensitiveRoleText(brief))) {
      setError('设定中可能含有密钥或图片数据，请移除后重试。未发送给模型。');
      return;
    }
    const id = crypto.randomUUID();
    active.current = id;
    setBusy(true);
    setError('');
    onLock(true);
    try {
      const next = await requestRoleDraft(id, cardId, model, mode, brief, value);
      if (active.current !== id) return;
      if (!next) throw new Error('Invalid draft');
      setDraft(next);
    } catch {
      if (active.current === id) {
        setError('未取得有效的配置草稿。原有内容已保留，请检查对话模型后重试。');
        onLock(false);
      }
    } finally {
      if (active.current === id) {
        active.current = '';
        setBusy(false);
      }
    }
  }

  return (
    <section aria-label="从一句话开始" className="dusk-editor-fields dusk-roster-assist">
      <label className="dusk-editor-wide">
        从一句话开始
        <textarea
          aria-label="一句话设定"
          rows={2}
          maxLength={300}
          disabled={busy || Boolean(draft)}
          placeholder="例如：拾叶，负责整理资料与核对出处，遇到不确定的地方要标出来。"
          value={brief}
          onChange={(event) => {
            onBrief(event.target.value);
            setError('');
          }}
        />
      </label>
      <p className="dusk-editor-wide dusk-roster-muted">
        {available
          ? `对话模型：${model?.label}${fallback ? `（失败时回退至工作区默认：${fallback}）` : ''}。生成只补空白，润色会改写职责、简介和行为说明。`
          : '暂无可用的对话模型，请配置工作区默认或选择角色用模。'}
      </p>
      {busy ? (
        <div className="dusk-editor-wide flex items-center gap-3" role="status">
          <Loader2 className="size-4 animate-spin" aria-hidden="true" /> 正在生成草稿…
          <button type="button" className="dusk-roster-text" onClick={reset}>
            停止生成
          </button>
        </div>
      ) : draft ? (
        <section aria-label="配置草稿" className="dusk-editor-wide space-y-2 wrap-anywhere">
          <strong>配置草稿 · 尚未保存</strong>
          <p>
            {draft.name} · {draft.role}
          </p>
          <p>{draft.note}</p>
          <p className="max-h-44 overflow-auto whitespace-pre-wrap">{draft.instruction}</p>
          <div className="flex gap-3">
            <button
              type="button"
              className="dusk-roster-primary"
              onClick={() => {
                onApply(draft);
                reset();
              }}
            >
              采用草稿
            </button>
            <button type="button" className="dusk-roster-secondary" onClick={reset}>
              放弃草稿
            </button>
          </div>
        </section>
      ) : (
        <div className="dusk-editor-wide flex flex-wrap gap-3">
          <button
            type="button"
            className="dusk-roster-primary"
            disabled={!available || !brief.trim() || !hasEmpty}
            onClick={() => void propose('generate')}
          >
            <Sparkles size={15} aria-hidden="true" />
            生成角色配置
          </button>
          <button
            type="button"
            className="dusk-roster-secondary"
            disabled={!available || !current.some(Boolean)}
            onClick={() => void propose('polish')}
          >
            AI 润色现有设置
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="dusk-editor-wide dusk-start-error">
          {error}
        </p>
      )}
    </section>
  );
}
