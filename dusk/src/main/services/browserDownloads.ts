interface DownloadSource {
  on?(
    event: 'will-download',
    handler: (
      e: { preventDefault(): void },
      item: {
        getSavePath(): string;
        getURLChain?(): string[];
        once(event: 'done', handler: (event: unknown, status: string) => void): void;
      },
      contents: { id: number }
    ) => void
  ): void;
}

/** DownloadItem owns the save destination. Never derive a local file name from a link. */
export function registerBrowserDownloads(
  session: DownloadSource,
  allowed: (id: number) => boolean,
  complete: (file: string) => void
) {
  // Chromium 可以先结束导航再通知下载。仅在短窗口内按发起页和完整 URL 配对一次。
  const arrivals = new Map<string, () => void>();
  const waiting = new Map<string, (matched: boolean) => void>();
  session.on?.('will-download', (event, item, contents) => {
    if (!contents || !allowed(contents.id)) {
      event.preventDefault();
      return;
    }
    const id = contents.id;
    const url = item.getURLChain?.()[0];
    if (url) {
      const key = `${id}:${url}`;
      const resolve = waiting.get(key);
      if (resolve) resolve(true);
      else {
        arrivals.get(key)?.();
        const expire = setTimeout(() => arrivals.delete(key), 500);
        arrivals.set(key, () => {
          clearTimeout(expire);
          arrivals.delete(key);
        });
      }
    }
    item.once('done', (_e, status) => {
      if (status !== 'completed') return;
      const file = item.getSavePath();
      if (file) complete(file);
    });
  });
  return async (id: number, url: string) => {
    const key = `${id}:${url}`;
    const consume = arrivals.get(key);
    if (consume) {
      consume();
      return true;
    }
    waiting.get(key)?.(false);
    return new Promise<boolean>((resolve) => {
      const finish = (matched: boolean) => {
        clearTimeout(expire);
        waiting.delete(key);
        resolve(matched);
      };
      const expire = setTimeout(() => finish(false), 500);
      waiting.set(key, finish);
    });
  };
}
