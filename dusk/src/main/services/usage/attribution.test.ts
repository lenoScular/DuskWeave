import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { providerKeyFor } from '@shared/providers/providerKey';
import { aggregateUsage } from '@shared/usage/aggregate';
import { mergeUsageSources } from '@shared/usage/ledger';
import { expect, it } from 'vitest';
import { usageProviders } from './attribution';
import { loadLedger, recordMindUsage } from './ledgerStore';
import { parseSessionJsonl } from './parseSession';

it('同一服务商按设置 ID 归一，不显示凭据指纹；重复注册身份不乱归属', () => {
  const p = {
    name: '本地',
    id: 'p',
    api: 'openai-completions',
    apiKey: 'stub',
    baseUrl: 'http://localhost',
  };
  const k = providerKeyFor(p);
  const aliases = usageProviders([null, {}, p]);
  expect(aliases('p')).toEqual({ key: 'p', name: '本地' });
  expect(aliases(k)).toEqual(aliases('p'));
  expect(usageProviders([p, { ...p, id: 'q' }])(k).key).not.toBe('p');
  expect(JSON.stringify(usageProviders([])(k))).not.toContain(k.slice(-8));
});
it('多次压缩不增加会话数、不改写 JSONL，不写入正文，和原会话累计一次', async () => {
  const tmp = mkdtempSync(path.join(tmpdir(), 'usage-'));
  try {
    const dir = path.join(tmp, 'sessions');
    mkdirSync(dir);
    const file = path.join(dir, 'x.jsonl');
    const now = Date.now();
    const src = [
      { type: 'session', id: 'session-a', cwd: '/sample' },
      {
        type: 'message',
        id: '1',
        message: {
          role: 'assistant',
          timestamp: now,
          model: 'demo',
          content: '不应复制正文',
          usage: { input: 10, output: 2 },
        },
      },
    ]
      .map((e) => JSON.stringify(e))
      .join('\n');
    writeFileSync(file, src);
    const usage = {
      model: 'demo',
      provider: 'p',
      input: 30,
      output: 4,
      cacheWrite: 0,
      cacheRead: 0,
    };
    await Promise.all([recordMindUsage(dir, file, usage), recordMindUsage(dir, file, usage)]);
    const archived = await loadLedger(dir);
    expect(JSON.stringify(archived)).not.toContain('不应复制正文');
    const all = mergeUsageSources([parseSessionJsonl(src)!], archived);
    const data = aggregateUsage(all.records, [], {}, { now: Date.now(), days: 7 });
    expect(data.totals).toMatchObject({ sessions: 1, tokens: 80, messages: 3 });
    expect(data.byAgent[0].name).toBe('上下文与记忆');
    expect(readFileSync(file, 'utf8')).toEqual(src);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
