import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type {
  AndroidEmulatorEvent,
  AndroidEmulatorRequest,
  AndroidEmulatorResult,
} from '@shared/androidEmulator';
import { sniffImageMime } from '@shared/imageSniff';
import { AndroidDriver } from './android';
import type { AndroidSessions, RunningAndroid } from './sessions';

const SHA256 = '764eb6f79811d5211fe9df341120882ba9994c7a61b897d7bf3fb662e53bc536';
const MAX_PENDING_FRAMES = 24;
const DONE = { ok: true, kind: 'done' } as const;
const fail = (error: string): AndroidEmulatorResult => ({ ok: false, error });
type SessionBackend = Pick<
  AndroidSessions,
  'active' | 'status' | 'prepare' | 'start' | 'stop' | 'installApk' | 'remove' | 'shutdown'
>;
type Owner = { senderId: number; sessionId: string; lease: string };
type Channel = Owner & {
  cancelled: AbortController;
  publish: (event: AndroidEmulatorEvent) => void;
  alive: () => boolean;
  driver?: AndroidDriver;
  device?: RunningAndroid;
  installing?: boolean;
  started?: boolean;
  sent: number;
  ack: number;
  dropped: boolean;
  description?: Uint8Array;
};

export class AndroidEmulatorHost {
  private channel?: Channel;
  private closing?: Promise<void>;
  private opening?: { sessionId: string; work: Promise<AndroidEmulatorResult> };
  constructor(
    private readonly jar: () => string,
    private readonly sessions: SessionBackend
  ) {}

  active(): boolean {
    return Boolean(this.channel || this.opening || this.closing || this.sessions.active());
  }

  async shutdown(): Promise<void> {
    if (this.channel) await this.close(this.channel);
    await this.opening?.work;
    await this.closing;
    await this.sessions.shutdown();
  }

  async removeSession(sessionId: string): Promise<void> {
    if (this.channel?.sessionId === sessionId) await this.close(this.channel);
    if (this.opening?.sessionId === sessionId) await this.opening.work;
    await this.sessions.remove(sessionId);
  }

  closeSender(senderId: number) {
    if (this.channel?.senderId === senderId) void this.close(this.channel);
  }

  private matches(owner: Owner) {
    const slot = this.channel;
    return slot &&
      slot.senderId === owner.senderId &&
      slot.lease === owner.lease &&
      slot.sessionId === owner.sessionId
      ? slot
      : undefined;
  }

  private close(slot: Channel) {
    slot.cancelled.abort();
    if (this.channel === slot) this.channel = undefined;
    const closing = slot.driver?.stop().catch(() => {}) ?? Promise.resolve();
    this.closing = closing;
    void closing.then(() => {
      if (this.closing === closing) this.closing = undefined;
    });
    return closing;
  }

  private event(
    slot: Channel,
    payload:
      | Omit<Extract<AndroidEmulatorEvent, { type: 'screen' }>, 'sessionId' | 'lease'>
      | Omit<Extract<AndroidEmulatorEvent, { type: 'frame' }>, 'sessionId' | 'lease'>
      | { type: 'ended'; error: string }
  ) {
    if (this.channel !== slot) return;
    if (!slot.alive()) {
      void this.close(slot);
      return;
    }
    try {
      slot.publish({ sessionId: slot.sessionId, lease: slot.lease, ...payload });
    } catch {
      void this.close(slot);
    }
  }

  async request(
    senderId: number,
    request: AndroidEmulatorRequest,
    publish: Channel['publish'],
    alive: Channel['alive'],
    pickApk?: () => Promise<string | undefined>
  ): Promise<AndroidEmulatorResult> {
    const { sessionId, lease } = request;
    const owner = { sessionId, lease, senderId };
    if (request.op === 'close') {
      const slot = this.matches(owner);
      if (slot) await this.close(slot);
      return DONE;
    }
    if (!alive()) return fail('请先打开一个本地会话。');
    try {
      if (request.op === 'list') return await this.sessions.status(sessionId);
      if (request.op === 'prepare') {
        await this.sessions.prepare(
          (progress) => {
            if (alive()) publish({ sessionId, lease, type: 'preparing', ...progress });
          },
          AbortSignal.timeout(30 * 60_000)
        );
        return DONE;
      }
      if (request.op === 'open') {
        if (this.channel || this.opening) return fail('上一次安卓连接仍在收尾，请稍后重试。');
        const work = this.open(owner, publish, alive);
        this.opening = { sessionId, work };
        try {
          return await work;
        } finally {
          if (this.opening?.work === work) this.opening = undefined;
        }
      }
      const slot = this.matches(owner);
      if (!slot?.driver) return fail('请先打开该会话中的模拟器画面。');
      if (request.op === 'ack') {
        slot.ack = Math.max(slot.ack, Math.min(slot.sent, request.seq));
        return DONE;
      }
      if (request.op === 'keyframe') {
        slot.driver.requestKeyframe();
        return DONE;
      }
      if (!slot.started) return fail('模拟器画面仍在连接。');
      if (request.op === 'input') {
        slot.driver.send(request.input);
        return DONE;
      }
      if (request.op === 'screenshot') {
        const bytes = await slot.driver.screenshot();
        if (this.matches(owner) !== slot || !alive()) return fail('模拟器已断开。');
        if (bytes.byteLength > 10 * 1024 * 1024 || sniffImageMime(bytes) !== 'image/png')
          return fail('无法读取 PNG 截图，或截图超过 10 MB。');
        return {
          ok: true,
          kind: 'image',
          dataUrl: `data:image/png;base64,${Buffer.from(bytes).toString('base64')}`,
        };
      }
      if (!slot.device) return fail('安卓环境尚未就绪。');
      if (request.op === 'install') {
        if (!pickApk || slot.installing) return fail('已有 APK 安装在进行中。');
        slot.installing = true;
        try {
          const apk = await pickApk();
          if (!apk) return { ok: true, kind: 'cancelled' };
          if (!alive() || this.matches(owner) !== slot) return fail('原会话已离开，没有安装 APK。');
          const fileName = await this.sessions.installApk(
            sessionId,
            slot.device,
            apk,
            slot.cancelled.signal
          );
          return { ok: true, kind: 'installed', fileName };
        } finally {
          slot.installing = false;
        }
      }
      if (request.op !== 'stop') return fail('操作不可用。');
      if (slot.installing) return fail('APK 安装期间不能关机。');
      await this.sessions.stop(sessionId, slot.device);
      if (this.matches(owner) === slot) await this.close(slot);
      return DONE;
    } catch (error) {
      return fail(
        error instanceof Error && !('code' in error) && !('cmd' in error)
          ? error.message
          : '安卓操作失败，请重试。'
      );
    }
  }

  private async open(
    owner: Owner,
    publish: Channel['publish'],
    alive: Channel['alive']
  ): Promise<AndroidEmulatorResult> {
    if (this.channel) return fail('已有会话连接模拟器，请先关闭原画面。');
    const slot: Channel = {
      ...owner,
      cancelled: new AbortController(),
      publish,
      alive,
      sent: 0,
      ack: 0,
      dropped: false,
    };
    this.channel = slot;
    const check = () => {
      slot.cancelled.signal.throwIfAborted();
      if (!alive() || this.channel !== slot) throw new Error('连接已关闭。');
    };
    try {
      await this.closing;
      const jar = this.jar();
      if (
        createHash('sha256')
          .update(await readFile(jar))
          .digest('hex') !== SHA256
      )
        throw new Error('模拟器画面组件校验失败，请重新安装暮色。');
      check();
      const device = await this.sessions.start(owner.sessionId, slot.cancelled.signal);
      check();
      slot.device = device;
      const driver = new AndroidDriver(
        device.serial,
        device.adb,
        path.resolve(jar),
        device.env,
        () => {}
      );
      slot.driver = driver;
      await driver.start({
        screen: (screen) => this.event(slot, { type: 'screen', screen }),
        input: () => {},
        ended: (error) => {
          this.event(slot, { type: 'ended', error: error || '模拟器画面已断开。' });
          void this.close(slot);
        },
        frame: (kind, bytes) => {
          if (this.channel !== slot) return;
          if (kind === 'description') slot.description = bytes;
          if (slot.sent - slot.ack >= MAX_PENDING_FRAMES) {
            slot.dropped = true;
            return;
          }
          if (slot.dropped && kind !== 'key') return;
          if (slot.dropped && slot.description) {
            slot.dropped = false;
            this.event(slot, {
              type: 'frame',
              kind: 'description',
              bytes: slot.description,
              seq: ++slot.sent,
            });
          }
          slot.dropped = false;
          this.event(slot, { type: 'frame', kind, bytes, seq: ++slot.sent });
        },
      });
      check();
      slot.started = true;
      return { ok: true, kind: 'open', name: '会话专属安卓', canStop: true };
    } catch (error) {
      const cancelled = slot.cancelled.signal.aborted;
      await this.close(slot);
      return fail(
        cancelled
          ? '连接已关闭。'
          : error instanceof Error && !('cmd' in error)
            ? error.message
            : '连接失败，请检查模拟器是否已启动。'
      );
    }
  }
}
