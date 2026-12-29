import { createHash } from 'node:crypto';
import { providerKeyFor } from '@shared/providers/providerKey';

/** Pi 日志使用运行时身份，辅助调用使用设置 ID。在 Main 合并，禁止传出凭据指纹。 */
export function usageProviders(raw: unknown) {
  const labels = new Map<string, string>();
  const runtime = new Map<string, string | null>();
  for (const p of Array.isArray(raw) ? raw : []) {
    if (!p || typeof p.id !== 'string' || !p.id) continue;
    labels.set(p.id, typeof p.name === 'string' && p.name.trim() ? p.name : p.id);
    const key =
      typeof p.oauthAccountKey === 'string'
        ? p.oauthAccountKey
        : typeof p.api === 'string' && typeof p.baseUrl === 'string' && typeof p.apiKey === 'string'
          ? providerKeyFor(p)
          : null;
    if (key) runtime.set(key, runtime.has(key) && runtime.get(key) !== p.id ? null : p.id);
  }
  const cache = new Map<string, { name: string; key: string }>();
  return (provider: string) => {
    const cached = cache.get(provider);
    if (cached) return cached;
    const id = labels.has(provider) ? provider : runtime.get(provider);
    const hash = createHash('sha256').update(provider).digest('hex').slice(0, 10);
    const row = id
      ? { key: id, name: labels.get(id)! }
      : {
          key: `history:${hash}`,
          name: !provider
            ? '未知服务商'
            : `${id === null ? '多配置共用服务' : '历史服务商'} · ${hash.slice(-6)}`,
        };
    cache.set(provider, row);
    return row;
  };
}
