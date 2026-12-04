import type { AndroidFrameKind, AndroidScreen } from '@shared/androidEmulator';

export interface DriverEvents {
  frame(kind: AndroidFrameKind, data: Uint8Array): void;
  screen(screen: AndroidScreen): void;
  ended(error: string | null): void;
  input(available: boolean): void;
}

export class DriverError extends Error {
  constructor(
    readonly code: string,
    message: string
  ) {
    super(message);
  }
}
