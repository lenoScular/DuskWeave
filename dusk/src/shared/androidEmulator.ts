export interface AndroidEmulatorInfo {
  id: string;
  name: string;
  state: 'stopped' | 'running' | 'unauthorized' | 'offline';
  avd?: string;
  serial?: string;
}

export const ANDROID_BUTTONS = [
  'back',
  'home',
  'recents',
  'lock',
  'rotate',
  'volumeUp',
  'volumeDown',
] as const;
export type AndroidInput =
  | { type: 'touch'; phase: 'begin' | 'move' | 'end'; x: number; y: number }
  | { type: 'scroll'; x: number; y: number; dx: number; dy: number }
  | { type: 'key'; phase: 'down' | 'up'; code: string }
  | { type: 'text'; text: string }
  | { type: 'button'; button: (typeof ANDROID_BUTTONS)[number] };

export interface AndroidScreen {
  width: number;
  height: number;
  codec: string;
  orientation: 'portrait' | 'landscape_left';
}
export type AndroidFrameKind = 'description' | 'key' | 'delta';
export interface AndroidEmulatorRequestBase {
  sessionId: string;
  lease: string;
}
export type AndroidEmulatorRequest = AndroidEmulatorRequestBase &
  (
    | { op: 'list' | 'prepare' | 'open' | 'install' | 'close' | 'stop' | 'screenshot' | 'keyframe' }
    | { op: 'input'; input: AndroidInput }
    | { op: 'ack'; seq: number }
  );
export type AndroidEmulatorEvent = AndroidEmulatorRequestBase &
  (
    | { type: 'screen'; screen: AndroidScreen }
    | { type: 'frame'; kind: AndroidFrameKind; bytes: Uint8Array; seq: number }
    | { type: 'ended'; error: string }
    | { type: 'preparing'; phase: 'download' | 'install'; downloaded: number; total: number }
  );
export type AndroidEmulatorResult =
  | {
      ok: true;
      kind: 'environment';
      exists: boolean;
      running: boolean;
      runtime: 'missing' | 'preparing' | 'ready' | 'unsupported';
      downloadBytes: number;
    }
  | { ok: true; kind: 'installed'; fileName: string }
  | { ok: true; kind: 'cancelled' }
  | { ok: true; kind: 'open'; canStop: boolean; name: string }
  | { ok: true; kind: 'image'; dataUrl: string }
  | { ok: true; kind: 'done' }
  | { ok: false; error: string };
