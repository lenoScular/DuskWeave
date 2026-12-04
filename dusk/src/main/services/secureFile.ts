import { chmod, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { safeStorage } from '@platform';

/** safeStorage 的异步接口（同步版 Electron 45 弃用、46 移除） */
export interface SecureCodec {
  available(): Promise<boolean>;
  encrypt(text: string): Promise<Buffer>;
  decrypt(data: Buffer): Promise<{ text: string; reEncrypt: boolean }>;
}

export const platformCodec: SecureCodec = {
  available: async () => {
    try {
      return await safeStorage.isAsyncEncryptionAvailable();
    } catch {
      return false;
    }
  },
  encrypt: (text) => safeStorage.encryptStringAsync(text),
  decrypt: async (data) => {
    const { result, shouldReEncrypt } = await safeStorage.decryptStringAsync(data);
    return { text: result, reEncrypt: shouldReEncrypt };
  },
};

/**
 * 加密 JSON 文件：ready() 异步解密进内存，之后读写都走内存；落盘串行、原子写。
 * macOS 授权失败不会降级写明文；其它平台保留原来的无钥匙串兼容。ready 之前 get() 只有空值。
 */
export class SecureJsonFile<T> {
  private value: T;
  private secure = false;
  private dirty = false;
  /** 旧文件无法读取或解密时，保留原文件，不按空库覆盖。 */
  private locked = false;
  private hydrating: Promise<void> | null = null;
  private writing: Promise<void> = Promise.resolve();

  constructor(
    private readonly file: () => string,
    empty: () => T,
    private readonly parse: (raw: unknown) => T,
    private readonly codec: SecureCodec = platformCodec
  ) {
    this.value = empty();
  }

  ready(): Promise<void> {
    this.hydrating ??= this.hydrate();
    return this.hydrating;
  }

  get(): T {
    return this.value;
  }

  isSecure(): boolean {
    return this.secure && !this.locked;
  }

  /** 内存立即生效；返回的 Promise 在本次落盘结束后 resolve，失败只记日志 */
  set(value: T): Promise<void> {
    this.value = value;
    this.dirty = true;
    const run = Promise.all([this.ready(), this.writing])
      .then(() => {
        if (
          this.locked ||
          (process.platform === 'darwin' && this.codec === platformCodec && !this.secure)
        ) {
          throw new Error('keychain unavailable, keeping credential file unchanged');
        }
        return this.write(value);
      })
      .catch((error) => console.warn(`[secure-file] save ${this.file()} failed`, error));
    this.writing = run;
    return run;
  }

  flush(): Promise<void> {
    return this.writing;
  }

  private async hydrate(): Promise<void> {
    try {
      this.secure = await this.codec.available();
    } catch {
      this.secure = false;
    }
    let raw: Buffer;
    try {
      raw = await readFile(this.file());
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') this.locked = true;
      return;
    }
    try {
      const { text, reEncrypt } = this.secure
        ? await this.codec.decrypt(raw)
        : { text: raw.toString('utf-8'), reEncrypt: false };
      const parsed = this.parse(JSON.parse(text));
      if (this.dirty) return;
      this.value = parsed;
      if (reEncrypt) void this.set(parsed);
    } catch {
      // 探测成功不等于本次解密获准。拒绝访问或损坏的密文都必须保留。
      this.locked = true;
    }
  }

  private async write(value: T): Promise<void> {
    const json = JSON.stringify(value);
    const data = this.secure ? await this.codec.encrypt(json) : Buffer.from(json, 'utf-8');
    const file = this.file();
    await mkdir(path.dirname(file), { recursive: true });
    const tmp = `${file}.tmp`;
    // 无钥匙串平台的兼容格式与密文使用相同的文件权限。
    await writeFile(tmp, data, { mode: 0o600 });
    await rename(tmp, file);
    if (process.platform !== 'win32') {
      try {
        await chmod(file, 0o600);
      } catch {
        // 残留 0644 临时文件 rename 后收紧失败，不让这次落盘失败
      }
    }
  }
}
