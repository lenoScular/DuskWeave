import type { ModelEntry } from '@shared/types';
import { Info, Plus, Search, Sparkles, X } from 'lucide-react';
import type { Ref } from 'react';
import {
  addManualModel,
  formatModelContext,
  partitionModels,
  setModelsEnabled,
} from './duskModelCatalog';

interface CatalogEditorProps {
  image: boolean;
  models: readonly ModelEntry[];
  optionalQuery: string;
  selectedQuery: string;
  manual: string;
  canEdit: boolean;
  pending: boolean;
  optionalListRef?: Ref<HTMLUListElement>;
  isDefault: (model: ModelEntry) => boolean;
  canSetDefault: (model: ModelEntry) => boolean;
  onQueryChange: (
    patch: Partial<{ optionalQuery: string; selectedQuery: string; manual: string }>
  ) => void;
  onModelsChange: (next: ModelEntry[]) => void;
  onSetDefault: (model: ModelEntry) => void;
}

function ModelIdentity({ model }: { model: ModelEntry }) {
  const context = formatModelContext(model.contextWindow);
  return (
    <div
      className="dusk-model-entry-info"
      title={model.label && model.label !== model.id ? `${model.label} · ${model.id}` : model.id}
    >
      <strong>{model.label ?? model.id}</strong>
      {model.label && model.label !== model.id && <code>{model.id}</code>}
      {context && <small>{context} 上下文</small>}
    </div>
  );
}

export function DuskModelCatalogEditor({
  image,
  models,
  optionalQuery,
  selectedQuery,
  manual,
  canEdit,
  pending,
  optionalListRef,
  isDefault,
  canSetDefault,
  onQueryChange,
  onModelsChange,
  onSetDefault,
}: CatalogEditorProps) {
  const { optional, selected, optionalTotal, selectedTotal } = partitionModels(
    models,
    optionalQuery,
    selectedQuery
  );
  const manualReady = addManualModel(models, manual) !== undefined;
  const disabled = !canEdit || pending;

  function submitManual() {
    const next = addManualModel(models, manual);
    if (!next || disabled) return;
    onModelsChange(next);
    onQueryChange({ manual: '' });
  }

  return (
    <div className="dusk-model-panes">
      <section className="dusk-model-pane" aria-label="可选模型">
        <header className="dusk-model-pane-head">
          <div>
            <h3>可选模型</h3>
            <p>候选目录，保存后也不会进入会话</p>
          </div>
          <span className="dusk-model-count">{optionalTotal}</span>
        </header>
        <div className="dusk-model-pane-tools">
          <label className="dusk-model-search">
            <Search size={14} aria-hidden="true" />
            <input
              type="search"
              aria-label="搜索可选模型"
              placeholder="搜索名称或标识"
              value={optionalQuery}
              onChange={(event) => onQueryChange({ optionalQuery: event.target.value })}
            />
            {optionalQuery && (
              <button
                type="button"
                aria-label="清除可选模型搜索"
                onClick={() => onQueryChange({ optionalQuery: '' })}
              >
                <X size={12} aria-hidden="true" />
              </button>
            )}
          </label>
          <button
            type="button"
            className="dusk-model-bulk"
            aria-label="添加当前筛选的可选模型"
            title={`添加当前显示的 ${optional.length} 个模型到已选`}
            disabled={disabled || optional.length === 0}
            onClick={() => {
              onModelsChange(
                setModelsEnabled(
                  models,
                  optional.map((m) => m.id),
                  true
                )
              );
              if (optionalQuery.trim()) onQueryChange({ optionalQuery: '' });
            }}
          >
            {optionalQuery.trim() ? '添加筛选结果' : '添加全部'}
          </button>
        </div>
        <ul ref={optionalListRef} className="dusk-model-list">
          {optional.map((model) => (
            <li className="dusk-model-entry" key={model.id} data-model-id={model.id}>
              <ModelIdentity model={model} />
              <button
                type="button"
                className="dusk-model-add"
                aria-label={`添加模型 ${model.label ?? model.id}`}
                disabled={disabled}
                onClick={() => onModelsChange(setModelsEnabled(models, [model.id], true))}
              >
                <Plus size={13} aria-hidden="true" />
                添加
              </button>
            </li>
          ))}
          {optional.length === 0 && (
            <li className="dusk-model-empty">
              <strong>
                {optionalQuery.trim()
                  ? '没有匹配的可选模型'
                  : optionalTotal
                    ? '可选模型已全部加入'
                    : '还没有可选模型'}
              </strong>
              {optionalQuery.trim() ? (
                <button
                  type="button"
                  className="dusk-model-link"
                  onClick={() => onQueryChange({ optionalQuery: '' })}
                >
                  清除搜索
                </button>
              ) : (
                <span>
                  {optionalTotal
                    ? '所有候选模型都在右侧已选中。'
                    : '从上游获取模型目录，或在下方手动添加。'}
                </span>
              )}
            </li>
          )}
        </ul>
        <div className="dusk-model-manual">
          <input
            aria-label="手动模型标识"
            placeholder="手动输入模型标识"
            maxLength={100}
            value={manual}
            disabled={disabled}
            onChange={(event) => onQueryChange({ manual: event.target.value })}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                submitManual();
              }
            }}
          />
          <button
            type="button"
            aria-label="手动添加模型"
            disabled={disabled || !manualReady}
            onClick={submitManual}
          >
            添加
          </button>
        </div>
      </section>

      <section className="dusk-model-pane" aria-label="已选模型">
        <header className="dusk-model-pane-head">
          <div>
            <h3>已选模型</h3>
            <p>{image ? '保存后可用于生图' : '保存后出现在会话模型选择器'}</p>
          </div>
          <span className="dusk-model-count is-active">{selectedTotal}</span>
        </header>
        <div className="dusk-model-pane-tools">
          <label className="dusk-model-search">
            <Search size={14} aria-hidden="true" />
            <input
              type="search"
              aria-label="搜索已选模型"
              placeholder="筛选已选模型"
              value={selectedQuery}
              onChange={(event) => onQueryChange({ selectedQuery: event.target.value })}
            />
            {selectedQuery && (
              <button
                type="button"
                aria-label="清除已选模型搜索"
                onClick={() => onQueryChange({ selectedQuery: '' })}
              >
                <X size={12} aria-hidden="true" />
              </button>
            )}
          </label>
          <span className="dusk-model-showing">
            {selectedQuery.trim() ? `匹配 ${selected.length} 项` : `${selectedTotal} 项`}
          </span>
        </div>
        <ul className="dusk-model-list">
          {selected.map((model) => {
            const name = model.label ?? model.id;
            return (
              <li className="dusk-model-entry" key={model.id} data-model-id={model.id}>
                <ModelIdentity model={model} />
                <div className="dusk-model-entry-actions">
                  {isDefault(model) ? (
                    <span className="dusk-model-default-tag">
                      <Sparkles size={11} aria-hidden="true" />
                      默认模型
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="dusk-model-default-action"
                      disabled={pending || !canSetDefault(model)}
                      title={
                        canSetDefault(model)
                          ? image
                            ? '设为工作区默认生图模型'
                            : '新会话立即使用'
                          : '保存并启用服务后可设为默认'
                      }
                      aria-label={`将${name}设为默认模型`}
                      onClick={() => onSetDefault(model)}
                    >
                      设为默认
                    </button>
                  )}
                  <button
                    type="button"
                    className="dusk-model-remove"
                    title="移回可选模型"
                    aria-label={`将${name}移出已选`}
                    disabled={disabled}
                    onClick={() => onModelsChange(setModelsEnabled(models, [model.id], false))}
                  >
                    移出
                  </button>
                </div>
              </li>
            );
          })}
          {selected.length === 0 && (
            <li className="dusk-model-empty">
              <strong>
                {selectedQuery.trim()
                  ? '没有匹配的已选模型'
                  : selectedTotal
                    ? '当前筛选无结果'
                    : '还没有已选模型'}
              </strong>
              {selectedQuery.trim() ? (
                <button
                  type="button"
                  className="dusk-model-link"
                  onClick={() => onQueryChange({ selectedQuery: '' })}
                >
                  清除搜索
                </button>
              ) : (
                <span>从左侧「可选模型」添加，或在左下角手动输入。</span>
              )}
            </li>
          )}
        </ul>
        <p className="dusk-model-pane-tip">
          <Info size={13} aria-hidden="true" />
          <span>
            {image
              ? '点「设为默认」立即用于生图；增删模型需保存。'
              : '点「设为默认」立即作用于新会话；增删模型需保存。'}
          </span>
        </p>
      </section>
    </div>
  );
}
