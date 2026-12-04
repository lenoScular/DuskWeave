import type { UpdateStatus } from '@shared/types/updater';
import { describe, expect, it } from 'vitest';
import { updateButtonView } from './updateButtonState';

describe('左下角更新按钮的状态映射', () => {
  it.each([
    ['还没检查过', null],
    ['检查中', { status: 'checking' } as UpdateStatus],
    ['已是最新', { status: 'not-available', info: { version: '0.3.38' } } as UpdateStatus],
    ['检查出错', { status: 'error', error: 'network' } as UpdateStatus],
  ])('%s：点击重新检查，不高亮', (_label, status) => {
    const view = updateButtonView(status);
    expect(view.action).toBe('check');
    expect(view.highlighted).toBe(false);
  });

  it('发现新版：点击下载，带版本号并高亮', () => {
    const view = updateButtonView({
      status: 'available',
      info: { version: '0.3.38' },
    });
    expect(view).toMatchObject({ action: 'download', highlighted: true, version: '0.3.38' });
  });

  it('本地构建装不上新版：改为打开下载页', () => {
    const view = updateButtonView({
      status: 'available',
      info: { version: '0.3.38' },
      manualInstall: { releaseUrl: 'https://github.com/x/y/releases', downloadUrl: 'https://dmg' },
    });
    expect(view).toMatchObject({
      action: 'open-manual',
      highlighted: true,
      manualUrl: 'https://dmg',
    });
  });

  it('下载中：显示进度，点击不重复触发', () => {
    const view = updateButtonView({
      status: 'downloading',
      progress: { percent: 42.6, bytesPerSecond: 1, total: 100, transferred: 42 },
    });
    expect(view).toMatchObject({ action: 'wait', highlighted: true, percent: 43 });
  });

  it('下载完成：点击重启安装', () => {
    const view = updateButtonView({
      status: 'downloaded',
      info: { version: '0.3.38' },
    });
    expect(view).toMatchObject({ action: 'restart', highlighted: true, version: '0.3.38' });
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
