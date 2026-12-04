export const frame = { width: 1440, height: 900, title: '基础配置 · 电脑操控' };

import { useState } from 'react';
import { ModelTabs } from '../components/ImageModels';
import { SettingsPage } from '../components/SettingsParts';

export default function ComputerSettingsFrame() {
  const [enabled, setEnabled] = useState(false);
  const [preview, setPreview] = useState(true);
  return (
    <SettingsPage breadcrumb="基础配置 / 电脑操控" title="电脑操控" summary="管理智能体操作本机应用的权限。此设置不影响内置浏览器。">
      <ModelTabs active="computer" />
      <section aria-label="电脑操控设置" className="max-w-2xl rounded-control bg-panel p-5">
        <label className="flex items-center justify-between gap-4">
          <span><strong className="block">启用电脑操控</strong><small className="mt-1 block text-muted">默认关闭。开启后仍须按系统和应用要求授权。</small></span>
          <input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} className="size-4 shrink-0 accent-primary" />
        </label>
        {enabled && (
          <div className="mt-5 space-y-4 border-t border-line pt-4">
            <div><h2 className="font-semibold">系统权限</h2><p className="mt-1 text-muted">屏幕录制用于截图，辅助功能用于读取控件与点击。正式应用中在系统设置授权。</p></div>
            <label className="flex items-center justify-between gap-4">显示正在操作的应用<input type="checkbox" checked={preview} onChange={(event) => setPreview(event.target.checked)} className="size-4 accent-primary" /></label>
            <div><h2 className="font-semibold">已授权应用</h2><p className="mt-1 text-muted">原型不读取或更改本机权限。</p></div>
          </div>
        )}
      </section>
    </SettingsPage>
  );
}
