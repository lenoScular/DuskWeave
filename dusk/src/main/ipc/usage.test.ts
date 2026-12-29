import { IPC_CHANNELS } from '@shared/types';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  handlers: new Map<string, (...args: unknown[]) => unknown>(),
  getUsageSummary: vi.fn(async () => ({ ok: true, summary: {} })),
}));

vi.mock('electron', () => ({
  ipcMain: {
    handle: vi.fn((channel: string, handler: (...args: unknown[]) => unknown) => {
      mocks.handlers.set(channel, handler);
    }),
  },
}));

vi.mock('../services/usage/usageService', () => ({ getUsageSummary: mocks.getUsageSummary }));

import { registerUsageHandlers } from './usage';

function summaryHandler(): (...args: unknown[]) => unknown {
  const handler = mocks.handlers.get(IPC_CHANNELS.USAGE_SUMMARY);
  if (!handler) throw new Error('usage summary handler not registered');
  return handler;
}

beforeAll(() => {
  registerUsageHandlers();
});

beforeEach(() => {
  mocks.getUsageSummary.mockClear();
});

describe('usage:summary 参数校验', () => {
  it.each([['7'], [365], [null], [{}], [undefined], [7.5]])(
    '非法 days=%j 时直接拒绝，不调用 service',
    async (days) => {
      expect(await summaryHandler()({}, days)).toEqual({ ok: false, error: 'Invalid range' });
      expect(mocks.getUsageSummary).not.toHaveBeenCalled();
    }
  );

  it('合法 days 透传给 service 并原样返回结果', async () => {
    const result = await summaryHandler()({}, 7);
    expect(mocks.getUsageSummary).toHaveBeenCalledWith(7);
    expect(result).toEqual({ ok: true, summary: {} });
  });

  it('专用通道可带 Main 下发的项目标识；省略仍按旧签名查询全部', async () => {
    const key = 'abc123ef'.repeat(4);
    await summaryHandler()({}, 1, key);
    await summaryHandler()({}, 1, undefined);
    expect(mocks.getUsageSummary.mock.calls).toEqual([[1, key], [1]]);
  });

  it.each([[null], [1], [{}], [[]], [''], ['/private/path'], ['a'.repeat(33)], ['g'.repeat(32)]])(
    '项目标识非法时拒绝查询，不能降级为全部项目：%j',
    async (input) => {
      expect(await summaryHandler()({}, 7, input)).toMatchObject({ ok: false });
      expect(mocks.getUsageSummary).not.toHaveBeenCalled();
    }
  );
});
