/** 自动更新状态(main → 全部窗口广播,渲染层订阅) */
export interface UpdateStatus {
  status: 'checking' | 'available' | 'not-available' | 'downloading' | 'downloaded' | 'error';
  /** 当前版本候选的展示信息；下载和失败状态也可携带。 */
  info?: {
    version: string;
    releaseNotes?: string;
    releaseName?: string;
    /** 完整安装包的字节数（实际差分传输可能更小）。 */
    downloadSize?: number;
  };
  /** downloading 时的进度 */
  progress?: {
    percent: number;
    bytesPerSecond: number;
    total: number;
    transferred: number;
  };
  error?: string;
  /** 失败发生在哪一步，界面据此重试。 */
  operation?: 'check' | 'download' | 'install';
  /** 本地构建签名与正式包不一致、无法自动安装时，改给手动下载入口 */
  manualInstall?: ManualInstall;
}

export interface ManualInstall {
  version?: string;
  releaseUrl: string;
  downloadUrl?: string;
}

/** 重启更新的受理结果：没装成时渲染层据此提示 */
export type RestartToUpdateResult =
  | { ok: true }
  | { ok: false; reason: 'not-downloaded' | 'busy' }
  | { ok: false; reason: 'error'; error: string };

/** 无界面服务端的更新途径：npm 为全局安装可自更新；manual（npx、不可写前缀）只报告新版本 */
export type ServerUpdateMode = 'npm' | 'manual';

/** 设置页打开时拉取一次（状态只靠推送的话，后连上的远端看不到已下载等状态） */
export interface UpdaterState {
  host: 'desktop' | 'server';
  status: UpdateStatus | null;
  mode?: ServerUpdateMode;
  /** 有进程守护（systemd）时才允许远程重启 */
  canRestart?: boolean;
}
