export const VETTA_DESIGN_CHANNEL = 'vetta-design:request';
export const VETTA_DESIGN_SCHEME = 'dusk-vetd';

export interface VettaDesignEntry {
  id: string;
  name: string;
  relativePath: string;
  source: 'project' | 'external';
  sourceId?: string;
  sourceName?: string;
}

export type VettaDesignCommand =
  | { action: 'review'; lease: string; request?: import('./designReview').ReviewInstruction }
  | { action: 'list'; sessionId: string }
  | { action: 'pick'; sessionId: string }
  | { action: 'forget'; sessionId: string; sourceId: string }
  | { action: 'open'; sessionId: string; designId: string }
  | { action: 'close' | 'build'; lease: string }
  | {
      action: 'read' | 'binary' | 'stat' | 'directory' | 'scan' | 'mkdir' | 'remove';
      lease: string;
      key: string;
    }
  | { action: 'write'; lease: string; key: string; content: string; encoding?: 'base64' }
  | { action: 'history'; lease: string; request: unknown }
  | { action: 'save'; lease: string; name: string; content: string };

export type VettaDesignResult = { ok: true; value?: unknown } | { ok: false; error: string };

export function isVettaLease(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{32}$/.test(value);
}

export function isVettaDesignId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
}

/** A lease-relative design entry identifier, never a caller-supplied absolute filename. */
export function isVettaEntryKey(value: unknown): value is string {
  if (value === '') return true;
  return (
    typeof value === 'string' &&
    value.length <= 1024 &&
    !/[\\:]/.test(value) &&
    ![...value].some((character) => character.charCodeAt(0) < 32) &&
    value
      .split('/')
      .every(
        (part) =>
          part &&
          !/[. ]$/.test(part) &&
          !/^(?:con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³]|conin\$|conout\$)(?: *\.|$)/i.test(part)
      )
  );
}
