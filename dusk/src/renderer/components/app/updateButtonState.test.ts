import { describe, expect, it } from 'vitest';
import { updateButtonView } from './updateButtonState';

describe('左下角更新按钮的状态映射', () => {
  it('发现新版时高亮入口', () => {
    const view = updateButtonView({
      status: 'available',
      info: { version: '0.3.38' },
    });
    expect(view).toMatchObject({ stage: 'available', highlighted: true });
  });

  it('百分比夹在 0–100，避免进度越界', () => {
    expect(
      updateButtonView({
        status: 'downloading',
        progress: { percent: 130, bytesPerSecond: 1, total: 100, transferred: 130 },
      }).percent
    ).toBe(100);
  });
});

describe('软件更新弹窗', () => {
  it('签名回退优先于普通错误', () => {
    const manualInstall = { version: '0.3.42', releaseUrl: 'https://github.com/x/y/releases' };
    expect(updateButtonView({ status: 'error', manualInstall })).toMatchObject({
      stage: 'manual',
      highlighted: true,
    });
  });

  it('用实际字节计算预估时间，未下完不显示 100%', () => {
    expect(
      updateButtonView({
        status: 'downloading',
        progress: {
          percent: 99.9,
          bytesPerSecond: 1_500,
          transferred: 9_000,
          total: 10_000,
        },
      })
    ).toMatchObject({
      stage: 'downloading',
      percent: 99,
      bytesPerSecond: 1_500,
      transferred: 9_000,
      total: 10_000,
      remainingSeconds: 1,
    });
  });

  it('没收到进度或者速度无效时，不编造进度和预计时间', () => {
    expect(updateButtonView({ status: 'downloading' }).percent).toBeUndefined();
    expect(
      updateButtonView({
        status: 'downloading',
        progress: {
          percent: Number.NaN,
          bytesPerSecond: 0,
          transferred: 0,
          total: 0,
        },
      })
    ).toMatchObject({ stage: 'downloading', percent: undefined, remainingSeconds: undefined });
  });

  it('100% 后仍等安装包准备好，不能提前重启', () => {
    expect(
      updateButtonView({
        status: 'downloading',
        progress: {
          percent: 100,
          bytesPerSecond: 10,
          transferred: 10,
          total: 10,
        },
      })
    ).toMatchObject({ stage: 'verifying' });
    expect(updateButtonView({ status: 'downloaded' })).toMatchObject({ stage: 'ready' });
  });

  it('检查失败和下载失败可从正确的步骤重试', () => {
    expect(updateButtonView({ status: 'error', operation: 'download' })).toMatchObject({
      stage: 'error',
      retry: 'download',
    });
    expect(updateButtonView({ status: 'error' })).toMatchObject({ stage: 'error', retry: 'check' });
  });
});
