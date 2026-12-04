import type {
  AndroidEmulatorEvent,
  AndroidEmulatorRequest,
  AndroidEmulatorRequestBase,
  AndroidEmulatorResult,
  AndroidInput,
} from '@shared/androidEmulator';
import {
  ArrowLeft,
  Camera,
  ChevronLeft,
  Home,
  Keyboard,
  PackagePlus,
  Power,
  RefreshCw,
  RotateCw,
  Square,
  Volume1,
  Volume2,
} from 'lucide-react';
import { type PointerEvent, useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import './duskAndroidEmulator.css';

type RequestPayload = AndroidEmulatorRequest extends infer Request
  ? Request extends AndroidEmulatorRequestBase
    ? Omit<Request, keyof AndroidEmulatorRequestBase>
    : never
  : never;
const ACTIONS = [
  ['back', '返回', ChevronLeft],
  ['home', '主屏幕', Home],
  ['recents', '最近任务', Square],
  ['rotate', '旋转', RotateCw],
  ['volumeDown', '降低音量', Volume1],
  ['volumeUp', '提高音量', Volume2],
  ['lock', '电源键', Power],
] as const;
type Environment = Extract<AndroidEmulatorResult, { kind: 'environment' }>;
type Progress = Extract<AndroidEmulatorEvent, { type: 'preparing' }>;

export function DuskAndroidEmulator({ sessionId }: { sessionId: string }) {
  const [lease] = useState(() => crypto.randomUUID());
  const [environment, setEnvironment] = useState<Environment>();
  const [loading, setLoading] = useState(true);
  const [agreed, setAgreed] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [progress, setProgress] = useState<Progress>();
  const [installing, setInstalling] = useState(false);
  const [notice, setNotice] = useState('');
  const [opening, setOpening] = useState<string>();
  const [connected, setConnected] = useState<{ name: string; canStop: boolean }>();
  const [error, setError] = useState('');
  const [textOpen, setTextOpen] = useState(false);
  const [text, setText] = useState('');
  const [drawn, setDrawn] = useState(false);
  const [room, setRoom] = useState({ width: 240, height: 450 });
  const [picture, setPicture] = useState({ width: 360, height: 800 });
  const rack = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const finger = useRef<number | undefined>(undefined);
  const epoch = useRef(0);
  const api = window.electronAPI.androidEmulator;
  const request = useCallback(
    (payload: RequestPayload) => {
      return api.request({ sessionId, lease, ...payload });
    },
    [api, lease, sessionId]
  );
  const refresh = useCallback(
    async (announce = true) => {
      if (announce) setError('');
      try {
        const result = await request({ op: 'list' });
        if (result.ok && result.kind === 'environment') setEnvironment(result);
        else if (announce) setError(result.ok ? '无法读取当前环境。' : result.error);
      } catch {
        if (announce) setError('无法读取当前环境。');
      } finally {
        setLoading(false);
      }
    },
    [request]
  );

  useEffect(() => {
    let decoder: VideoDecoder | undefined;
    let config: Uint8Array<ArrayBuffer> | undefined;
    let waiting = true;
    let ackTimer: number | undefined;
    let lastSeq = 0;
    let keyAt = 0;
    let timestamp = 0;
    let valid = true;
    const recover = () => {
      waiting = true;
      if (Date.now() - keyAt < 500) return;
      keyAt = Date.now();
      void request({ op: 'keyframe' }).catch(() => undefined);
    };
    const configure = () => {
      if (!config || config.length < 4 || typeof VideoDecoder === 'undefined') return;
      try {
        if (decoder && decoder.state !== 'closed') decoder.close();
        const codec = `avc1.${[config[1], config[2], config[3]].map((x) => x.toString(16).padStart(2, '0')).join('')}`;
        const next = new VideoDecoder({
          output: (frame) => {
            const c = canvas.current;
            if (valid && drawing.current && c && next === decoder) {
              if (c.width !== frame.displayWidth || c.height !== frame.displayHeight) {
                c.width = frame.displayWidth;
                c.height = frame.displayHeight;
                setPicture({ width: c.width, height: c.height });
              }
              c.getContext('2d')?.drawImage(frame, 0, 0);
              setDrawn(true);
            }
            frame.close();
          },
          error: () => {
            if (valid) recover();
          },
        });
        next.configure({
          codec,
          description: config,
          optimizeForLatency: true,
          hardwareAcceleration: 'prefer-hardware',
        });
        decoder = next;
        waiting = true;
      } catch {
        if (valid) setError('此窗口无法解码模拟器的 H.264 画面。');
      }
    };
    const off = api.onEvent((event: AndroidEmulatorEvent) => {
      if (!valid || event.sessionId !== sessionId || event.lease !== lease) return;
      if (event.type === 'preparing') {
        setProgress(event);
        return;
      }
      if (!drawing.current) return;
      if (event.type === 'ended') {
        drawing.current = false;
        setConnected(undefined);
        setOpening(undefined);
        setError(event.error);
        void refresh(false);
        return;
      }
      if (event.type === 'screen') {
        setPicture(event.screen);
        return;
      }
      lastSeq = event.seq;
      ackTimer ??= window.setTimeout(() => {
        ackTimer = undefined;
        void request({ op: 'ack', seq: lastSeq }).catch(() => undefined);
      }, 24);
      if (event.kind === 'description') {
        config = Uint8Array.from(event.bytes);
        configure();
        return;
      }
      if (decoder?.state !== 'configured') {
        if (event.kind !== 'key') return;
        configure();
      }
      if (decoder?.state !== 'configured' || (waiting && event.kind !== 'key')) return;
      if (decoder.decodeQueueSize > 12) {
        recover();
        return;
      }
      waiting = false;
      timestamp += 16_667;
      try {
        decoder.decode(
          new EncodedVideoChunk({
            type: event.kind,
            timestamp,
            data: Uint8Array.from(event.bytes),
          })
        );
      } catch {
        recover();
      }
    });
    void refresh();
    return () => {
      valid = false;
      drawing.current = false;
      epoch.current++;
      if (ackTimer !== undefined) window.clearTimeout(ackTimer);
      if (decoder && decoder.state !== 'closed') decoder.close();
      off();
      void request({ op: 'close' }).catch(() => undefined);
    };
  }, [api, lease, refresh, request, sessionId]);

  useEffect(() => {
    if (!rack.current || (!opening && !connected)) return;
    const measure = new ResizeObserver(([entry]) => {
      if (entry) setRoom({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    measure.observe(rack.current);
    return () => measure.disconnect();
  }, [opening, connected]);

  useEffect(() => {
    if (preparing || environment?.runtime !== 'preparing') return;
    const timer = window.setInterval(() => void refresh(false), 1500);
    return () => window.clearInterval(timer);
  }, [environment?.runtime, preparing, refresh]);

  async function prepare() {
    if (preparing || !agreed) return;
    setPreparing(true);
    setProgress(undefined);
    setError('');
    try {
      const result = await request({ op: 'prepare' });
      if (!result.ok) setError(result.error);
    } catch {
      setError('准备安卓环境失败，请重试。');
    } finally {
      setPreparing(false);
      void refresh(false);
    }
  }

  async function installApk() {
    if (installing) return;
    setInstalling(true);
    setError('');
    setNotice('');
    try {
      const result = await request({ op: 'install' });
      if (!result.ok) setError(result.error);
      else if (result.kind === 'installed')
        setNotice(`已安装 ${result.fileName}，请在安卓应用列表中打开。`);
    } catch {
      setError('APK 安装失败。');
    } finally {
      setInstalling(false);
    }
  }

  async function open() {
    if (opening || environment?.runtime !== 'ready') return;
    const generation = ++epoch.current;
    setOpening('会话专属安卓');
    setDrawn(false);
    setError('');
    setNotice('');
    drawing.current = true;
    try {
      const result = await request({ op: 'open' });
      if (epoch.current !== generation) return;
      if (result.ok && result.kind === 'open') {
        setConnected({ name: result.name, canStop: result.canStop });
        void request({ op: 'keyframe' }).catch(() => undefined);
      } else {
        drawing.current = false;
        setError(result.ok ? '未能打开画面。' : result.error);
      }
    } catch {
      if (epoch.current === generation) {
        drawing.current = false;
        setError('未能打开画面。');
      }
    } finally {
      if (epoch.current === generation) setOpening(undefined);
    }
  }

  async function leave(stop: boolean) {
    ++epoch.current;
    try {
      const result = await request({ op: stop ? 'stop' : 'close' });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      drawing.current = false;
      finger.current = undefined;
      setConnected(undefined);
      setOpening(undefined);
      setTextOpen(false);
      setNotice('');
      void refresh();
    } catch {
      setError('无法关闭模拟器连接。');
    }
  }

  function send(input: AndroidInput) {
    if (connected && drawn) void request({ op: 'input', input }).catch(() => undefined);
  }
  function position(event: { clientX: number; clientY: number; currentTarget: HTMLCanvasElement }) {
    const rect = event.currentTarget.getBoundingClientRect();
    const unit = (value: number) => Math.max(0, Math.min(1, value));
    return {
      x: unit((event.clientX - rect.left) / Math.max(rect.width, 1)),
      y: unit((event.clientY - rect.top) / Math.max(rect.height, 1)),
    };
  }
  function touch(event: PointerEvent<HTMLCanvasElement>, phase: 'begin' | 'move' | 'end') {
    if (!connected || !drawn) return;
    if (phase === 'begin') {
      if (event.button !== 0 || finger.current !== undefined) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      finger.current = event.pointerId;
    } else if (finger.current !== event.pointerId) return;
    if (phase === 'end') finger.current = undefined;
    send({ type: 'touch', phase, ...position(event) });
  }
  async function capture() {
    try {
      const result = await request({ op: 'screenshot' });
      if (!result.ok || result.kind !== 'image') {
        setError(result.ok ? '截图失败。' : result.error);
        return;
      }
      const link = document.createElement('a');
      link.href = result.dataUrl;
      link.download = `Android-${new Date().toISOString().replaceAll(':', '-')}.png`;
      link.click();
    } catch {
      setError('截图失败。');
    }
  }
  const scale = Math.min(room.width / picture.width, room.height / picture.height);
  const streaming = Boolean(opening || connected);
  return (
    <section className="dusk-android-panel" aria-label="Android 模拟器">
      <header className="dusk-android-header">
        {streaming && (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="退出安卓画面"
            title="退出画面（不关机）"
            onClick={() => void leave(false)}
          >
            <ArrowLeft />
          </Button>
        )}
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-semibold">
            {connected?.name ?? opening ?? 'Android 模拟器'}
          </h2>
          <p className="dusk-android-muted mt-0.5 truncate text-xs">
            {connected
              ? '本会话 · 独立数据盘'
              : opening
                ? '正在启动或连接模拟器…'
                : '每个会话有自己的应用与数据'}
          </p>
        </div>
        {connected && (
          <>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="安装 APK"
              title="安装本地 APK"
              disabled={installing}
              onClick={() => void installApk()}
            >
              <PackagePlus />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="保存截图"
              title="保存截图"
              onClick={() => void capture()}
            >
              <Camera />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="输入文字"
              title="输入文字"
              onClick={() => setTextOpen((value) => !value)}
            >
              <Keyboard />
            </Button>
            {connected.canStop && (
              <Button
                variant="ghost"
                size="icon-sm"
                disabled={installing}
                aria-label="停止此模拟器"
                title="停止此模拟器"
                onClick={() => void leave(true)}
              >
                <Power />
              </Button>
            )}
          </>
        )}
        {!streaming && (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="刷新模拟器"
            title="刷新"
            onClick={() => void refresh()}
          >
            <RefreshCw />
          </Button>
        )}
      </header>
      {error && (
        <p role="alert" className="dusk-android-error">
          {error}
        </p>
      )}
      {installing && (
        <p role="status" className="dusk-android-muted px-3 pb-2 text-xs">
          正在选择或安装 APK…
        </p>
      )}
      {notice && (
        <p role="status" className="dusk-android-muted px-3 pb-2 text-xs break-all">
          {notice}
        </p>
      )}
      {streaming ? (
        <>
          <div ref={rack} className="dusk-android-stage">
            {!drawn && (
              <p role="status" className="dusk-android-muted text-xs">
                等待模拟器画面…
              </p>
            )}
            <canvas
              ref={canvas}
              data-android-screen={drawn ? 'live' : 'waiting'}
              aria-label="模拟器画面"
              className="dusk-android-canvas"
              style={{
                width: Math.max(1, picture.width * scale),
                height: Math.max(1, picture.height * scale),
                visibility: drawn ? 'visible' : 'hidden',
              }}
              onPointerDown={(e) => touch(e, 'begin')}
              onPointerMove={(e) => touch(e, 'move')}
              onPointerUp={(e) => touch(e, 'end')}
              onPointerCancel={(e) => touch(e, 'end')}
              onLostPointerCapture={(e) => touch(e, 'end')}
              onWheel={(e) =>
                send({
                  type: 'scroll',
                  dx: Math.max(-2000, Math.min(2000, e.deltaX)),
                  dy: Math.max(-2000, Math.min(2000, e.deltaY)),
                  ...position(e),
                })
              }
            />
          </div>
          {connected && textOpen && (
            <form
              className="dusk-android-text flex items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (text) send({ type: 'text', text });
                setText('');
              }}
            >
              <input
                aria-label="发送到模拟器的文字"
                value={text}
                maxLength={2000}
                onChange={(e) => setText(e.target.value)}
                placeholder="先在模拟器内点选输入框"
              />
              <Button type="submit" size="sm" disabled={!text || !drawn}>
                输入
              </Button>
            </form>
          )}
          {connected && (
            <nav className="dusk-android-controls" aria-label="模拟器按键">
              {ACTIONS.map(([action, label, Icon]) => (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  disabled={!drawn}
                  key={action}
                  aria-label={label}
                  title={label}
                  onClick={() => send({ type: 'button', button: action })}
                >
                  <Icon />
                </Button>
              ))}
            </nav>
          )}
        </>
      ) : (
        <div className="dusk-android-list">
          {loading ? (
            <p role="status" className="dusk-android-muted py-3 text-xs">
              正在检查安卓环境…
            </p>
          ) : environment?.runtime === 'unsupported' ? (
            <p className="dusk-android-muted py-3 text-xs">
              会话专属安卓目前仅支持 Apple 芯片 Mac。
            </p>
          ) : preparing || environment?.runtime === 'preparing' ? (
            <div className="space-y-2 py-3" role="status">
              <p className="text-sm font-medium">
                {progress?.phase === 'install' ? '正在校验并解包…' : '正在准备安卓运行环境…'}
              </p>
              {progress && (
                <progress
                  aria-label="安卓环境准备进度"
                  className="w-full"
                  value={progress.downloaded}
                  max={progress.total}
                />
              )}
              <p className="dusk-android-muted text-xs">只需准备一次。收起面板不会取消下载。</p>
            </div>
          ) : environment?.runtime === 'ready' ? (
            <div className="space-y-3 py-3">
              <p className="text-sm font-medium">
                {environment.running
                  ? '本会话安卓正在运行'
                  : environment.exists
                    ? '已保留本会话环境'
                    : '这个会话还没有安卓环境'}
              </p>
              <p className="dusk-android-muted text-xs leading-relaxed">
                只属于当前会话。已装 App 和应用数据会保留，登录是否有效由 App 决定。
              </p>
              <Button size="sm" onClick={() => void open()}>
                {environment.exists
                  ? environment.running
                    ? '返回安卓画面'
                    : '启动安卓环境'
                  : '创建并打开'}
              </Button>
            </div>
          ) : environment?.runtime === 'missing' ? (
            <div className="space-y-3 py-3">
              <p className="text-sm font-medium">首次准备安卓环境</p>
              <p className="dusk-android-muted text-xs leading-relaxed">
                暮色会从 Google 下载约 {(environment.downloadBytes / 1_000_000_000).toFixed(2)} GB
                的运行组件和 Android 15 系统镜像。其他会话复用同一镜像，无需 Android
                Studio。请预留至少 7 GB。
              </p>
              <label className="flex items-start gap-2 text-xs leading-relaxed">
                <input
                  type="checkbox"
                  checked={agreed}
                  onChange={(event) => setAgreed(event.target.checked)}
                />
                <span>
                  我已阅读并同意{' '}
                  <a
                    className="underline"
                    href="https://developer.android.com/studio/terms"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Android SDK 许可条款
                  </a>
                  。
                </span>
              </label>
              <Button size="sm" disabled={!agreed} onClick={() => void prepare()}>
                下载并准备
              </Button>
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}
