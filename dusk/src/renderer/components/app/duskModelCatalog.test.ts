import type { ModelEntry } from '@shared/types';
import { describe, expect, it } from 'vitest';
import {
  addManualModel,
  formatModelContext,
  mergeDiscoveredModels,
  modelEndpointLabel,
  partitionModels,
  setModelsEnabled,
} from './duskModelCatalog';

const models: ModelEntry[] = [
  { id: 'alpha', label: 'Alpha Pro', enabled: true, contextWindow: 200_000 },
  { id: 'beta', enabled: false },
  { id: 'gamma', label: 'Gamma Coder', enabled: false },
  { id: 'delta', enabled: true, contextWindow: 1_000_000 },
];

describe('模型可选与已选目录', () => {
  it('按 enabled 严格互斥分组，两边独立搜索且保留各自总数', () => {
    const result = partitionModels(models, 'GAMMA', 'delta');
    expect(result.optional.map((m) => m.id)).toEqual(['gamma']);
    expect(result.selected.map((m) => m.id)).toEqual(['delta']);
    expect(result.optionalTotal).toBe(2);
    expect(result.selectedTotal).toBe(2);
    expect(partitionModels(models).optional).toHaveLength(2);
  });

  it('移入已选和移回可选都保留模型条目与元数据，不修改原数组', () => {
    const added = setModelsEnabled(models, ['beta'], true);
    expect(added.map((m) => [m.id, m.enabled !== false])).toEqual([
      ['alpha', true],
      ['beta', true],
      ['gamma', false],
      ['delta', true],
    ]);
    const removed = setModelsEnabled(added, ['alpha', 'missing'], false);
    expect(removed[0]).toEqual({ ...models[0], enabled: false });
    expect(models[0].enabled).toBe(true);
  });

  it('合并上游目录时过滤空值与重复项，保留已有启用状态且不覆盖已有条目', () => {
    const current = [{ id: 'alpha', enabled: true, label: '我的 Alpha' }];
    const result = mergeDiscoveredModels(current, [
      { id: 'alpha', contextWindow: 1 },
      { id: ' beta ', contextWindow: 64_000 },
      { id: 'beta', contextWindow: 999 },
      { id: '' },
      { id: '   ' },
      { id: 'gamma', contextWindow: 128_000, maxTokens: 8192 },
    ]);
    expect(result.addedCount).toBe(2);
    expect(result.upstreamCount).toBe(3);
    expect(result.models).toEqual([
      current[0],
      { id: 'beta', enabled: false, contextWindow: 64_000, maxTokens: undefined },
      { id: 'gamma', enabled: false, contextWindow: 128_000, maxTokens: 8192 },
    ]);
    expect(current).toHaveLength(1);
  });

  it('手工添加清理首尾空格并拒绝空值、超长值和重复项', () => {
    expect(addManualModel(models, '  custom-x  ')?.at(-1)).toEqual({
      id: 'custom-x',
      enabled: true,
    });
    expect(addManualModel(models, '   ')).toBeUndefined();
    expect(addManualModel(models, 'alpha')).toBeUndefined();
    expect(addManualModel(models, 'x'.repeat(101))).toBeUndefined();
  });

  it('服务地址和上下文容量展示容错且不泄露凭据', () => {
    expect(modelEndpointLabel('https://user:secret@api.example.com/v1')).toBe('api.example.com');
    expect(modelEndpointLabel('not a url')).toBe('not a url');
    expect(formatModelContext(200_000)).toBe('200K');
    expect(formatModelContext(1_048_576)).toBe('1M');
    expect(formatModelContext(undefined)).toBe('');
    expect(formatModelContext(-1)).toBe('');
  });
});
