import type { FetchedModel, ModelEntry } from '@shared/types';

export interface ModelPartition {
  optional: ModelEntry[];
  selected: ModelEntry[];
  optionalTotal: number;
  selectedTotal: number;
}

function matches(model: ModelEntry, query: string): boolean {
  const term = query.trim().toLocaleLowerCase();
  if (!term) return true;
  return `${model.label ?? ''} ${model.id}`.toLocaleLowerCase().includes(term);
}

/** enabled !== false 为已选，其余为可选。两组互斥，搜索词互不影响。 */
export function partitionModels(
  models: readonly ModelEntry[],
  optionalQuery = '',
  selectedQuery = ''
): ModelPartition {
  const selectedAll = models.filter((model) => model.enabled !== false);
  const optionalAll = models.filter((model) => model.enabled === false);
  return {
    optional: optionalAll.filter((model) => matches(model, optionalQuery)),
    selected: selectedAll.filter((model) => matches(model, selectedQuery)),
    optionalTotal: optionalAll.length,
    selectedTotal: selectedAll.length,
  };
}

export function setModelsEnabled(
  models: readonly ModelEntry[],
  ids: readonly string[],
  enabled: boolean
): ModelEntry[] {
  const targets = new Set(ids);
  return models.map((model) => (targets.has(model.id) ? { ...model, enabled } : model));
}

export function mergeDiscoveredModels(
  current: readonly ModelEntry[],
  upstream: readonly FetchedModel[]
): { models: ModelEntry[]; addedCount: number; upstreamCount: number } {
  const seen = new Set(current.map((model) => model.id));
  const upstreamIds = new Set<string>();
  const added: ModelEntry[] = [];
  for (const entry of upstream) {
    if (!entry || typeof entry.id !== 'string') continue;
    const id = entry.id.trim();
    if (!id || upstreamIds.has(id)) continue;
    upstreamIds.add(id);
    if (seen.has(id)) continue;
    seen.add(id);
    added.push({
      id,
      enabled: false,
      contextWindow: entry.contextWindow,
      maxTokens: entry.maxTokens,
    });
  }
  return {
    models: added.length ? [...current, ...added] : [...current],
    addedCount: added.length,
    upstreamCount: upstreamIds.size,
  };
}

export function addManualModel(
  models: readonly ModelEntry[],
  rawId: string
): ModelEntry[] | undefined {
  const id = rawId.trim();
  if (!id || id.length > 100 || models.some((model) => model.id === id)) return undefined;
  return [...models, { id, enabled: true }];
}

/** 只取 host，不把 userinfo 里的凭据带到界面。 */
export function modelEndpointLabel(baseUrl: string): string {
  try {
    const url = new URL(baseUrl);
    return url.host || baseUrl;
  } catch {
    return baseUrl;
  }
}

export function formatModelContext(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value) || value <= 0) return '';
  if (value >= 1_000_000) return `${Number((value / 1_000_000).toFixed(1))}M`;
  if (value >= 1_000) return `${Number((value / 1_000).toFixed(value < 10_000 ? 1 : 0))}K`;
  return String(Math.round(value));
}
