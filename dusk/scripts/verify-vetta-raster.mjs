// 在 dusk/ 运行 node scripts/verify-vetta-raster.mjs。真实 Chromium、原有预览协议与 CSP；不读写用户稿件。
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const engine = path.resolve(import.meta.dirname, '../vendor/open-vetta-design/engine');

if (!process.versions.electron) {
  const dir = realpathSync(mkdtempSync(path.join(tmpdir(), 'vetta-raster-')));
  try {
    const { buildSync } = createRequire(require.resolve('vite'))('esbuild');
    mkdirSync(path.join(dir, 'assets'));
    buildSync({
      entryPoints: [path.resolve(import.meta.dirname, '../src/main/desktop/vettaPreview.ts')],
      alias: { '@shared': path.resolve(import.meta.dirname, '../src/shared') },
      external: ['electron'],
      platform: 'node',
      bundle: true,
      outfile: path.join(dir, 'preview.cjs'),
    });
    buildSync({
      stdin: {
        contents: `import { installBridge } from './src/bridge'; installBridge({getFrameId: () => 'index'});`,
        resolveDir: engine,
      },
      format: 'esm',
      bundle: true,
      outfile: path.join(dir, 'assets/bridge.js'),
    });
    buildSync({
      stdin: {
        contents: `import {createElement} from 'react'; import {createRoot} from 'react-dom/client';
          import {useFrameRasters} from './src/canvas/frame-raster';
          window.verifyQueue = () => (${verifyQueue.toString()})(createElement, createRoot, useFrameRasters);`,
        resolveDir: path.dirname(engine),
      },
      define: { 'process.env.NODE_ENV': '"production"' },
      format: 'esm',
      bundle: true,
      outfile: path.join(dir, 'assets/queue.js'),
    });
    writeFileSync(
      path.join(dir, 'index.html'),
      '<body style="margin:0"><script type="module" src="/assets/bridge.js"></script>'
    );
    execFileSync(
      require('electron'),
      [`--user-data-dir=${dir}/profile`, fileURLToPath(import.meta.url), dir],
      {
        env: { ...process.env, ELECTRON_RUN_AS_NODE: '' },
        stdio: 'inherit',
        timeout: 30000,
      }
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
} else {
  const { app, BrowserWindow, nativeImage, protocol } = require('electron');
  const dir = process.argv.at(-1);
  const { previewSites, serveVettaPreview } = require(path.join(dir, 'preview.cjs'));
  protocol.registerSchemesAsPrivileged([
    {
      scheme: 'dusk-vetd',
      privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true },
    },
  ]);
  app
    .whenReady()
    .then(async () => {
      const image = nativeImage.createFromBitmap(Buffer.from([10, 48, 220, 255]), {
        width: 1,
        height: 1,
      });
      writeFileSync(path.join(dir, 'assets/test.png'), image.toPNG());
      previewSites.set('test', dir);
      let requests = 0;
      protocol.handle('dusk-vetd', async (request) => {
        if (request.url.includes('test.png')) requests++;
        if (request.url.endsWith('slow.png'))
          await new Promise((resolve) => setTimeout(resolve, 160));
        return serveVettaPreview(request);
      });
      writeFileSync(path.join(dir, 'assets/slow.png'), image.toPNG());
      const win = new BrowserWindow({
        show: false,
        webPreferences: { backgroundThrottling: false },
      });
      await win.loadURL('dusk-vetd://test/');
      const result = await win.webContents.executeJavaScript(
        `(${verify.toString()})(${JSON.stringify(image.toDataURL())})`
      );
      const queue = await win.webContents.executeJavaScript(
        `import('/assets/queue.js').then(() => window.verifyQueue())`
      );
      console.log({ ...result, requests, ...queue });
      app.exit(
        result.jpeg === 12 &&
          result.png === 12 &&
          requests === 8 &&
          result.blocked === 0 &&
          result.unchanged &&
          result.rejected &&
          result.extra &&
          result.slow &&
          Object.values(queue).every(Boolean)
          ? 0
          : 1
      );
    })
    .catch((error) => {
      console.error(error);
      app.exit(1);
    });
}

// 让两张可见画板同时截图失败，验证旧图不会盖回去、下一张仍能获得挂载名额。
async function verifyQueue(createElement, createRoot, useFrameRasters) {
  const root = createRoot(document.createElement('div'));
  const frameIds = ['a', 'b', 'c'];
  const valid = document.createElement('canvas').toDataURL('image/jpeg');
  const bridge = { capture: async () => valid };
  let state;
  function Probe({ interacting }) {
    state = useFrameRasters({
      bridge,
      frameIds,
      cacheKey: 'fixture',
      activeFrameId: null,
      interacting,
      offscreen: null,
    });
    return null;
  }
  const until = async (ready) => {
    const start = performance.now();
    while (!ready()) {
      if (performance.now() - start > 4000) throw Error('画板队列没有推进');
      await new Promise(requestAnimationFrame);
    }
  };
  root.render(createElement(Probe, { interacting: false }));
  await until(() => state?.isMounted('a'));
  state.notifyRendered('a');
  await until(() => state.rasterOf('a') === valid && !state.isMounted('a'));
  let captures = 0;
  bridge.capture = async (id) => {
    captures++;
    if (id === 'b') return 'data:image/jpeg;base64,YmFk';
    throw Error('素材缺失');
  };
  state.invalidate('a');
  await until(() => state.isMounted('a'));
  state.notifyRendered('a');
  state.notifyRendered('b');
  await until(() => captures === 2);
  root.render(createElement(Probe, { interacting: true }));
  await new Promise(requestAnimationFrame);
  await new Promise(requestAnimationFrame);
  const result = {
    fallback: state.isLive('a') && !state.isParked('a'),
    invalid: state.isLive('b') && !state.rasterOf('b'),
    advanced: state.isMounted('c'),
  };
  // 异步解码之前已经收到新内容，过期图不能先顶上再补截。
  let attempts = 0;
  bridge.capture = async () => {
    if (++attempts === 1) state.invalidate('c');
    if (attempts === 2) result.staleIgnored = !state.rasterOf('c');
    return valid;
  };
  state.notifyRendered('c');
  await until(() => attempts === 2);
  state.refreshAll();
  await until(() => state.rasterOf('a') === valid && !state.isMounted('a'));
  result.recovered = !state.isLive('a');
  root.unmount();
  return result;
}

async function verify(inline) {
  const images = Array.from({ length: 12 }, (_, i) => {
    const img = new Image(24, 24);
    img.style.position = 'absolute';
    img.style.left = `${i * 24}px`;
    img.src = i < 8 ? `/assets/test.png?i=${i}` : inline;
    document.body.append(img);
    return img;
  });
  await Promise.all(images.map((img) => img.decode()));
  const before = images.map((img) => img.outerHTML);
  // 与首张图共用同一个资源。picture 的回退图是透明图，不是浏览器实际选中的图片。
  const src = images[0].src;
  document.body.insertAdjacentHTML(
    'beforeend',
    `<div style="position:absolute;top:24px;display:flex">
    <div style="width:24px;height:24px;background-image:url('${src}')"></div>
    <svg width="24" height="24"><image width="24" height="24" href="${src}" /></svg>
    <picture><source srcset="${src}"><img width="24" height="24" src="${document.createElement('canvas').toDataURL()}"></picture>
    <div class="badge"></div><style>.badge::before{content:'';display:block;width:24px;height:24px;background-image:url('${src}')}</style>
  </div>`
  );
  await document.querySelector('picture img').decode();
  let blocked = 0;
  document.addEventListener('securitypolicyviolation', () => blocked++);
  const capture = (format) =>
    new Promise((resolve) => {
      const requestId = crypto.randomUUID();
      const receive = ({ data }) => {
        if (data?.type !== 'captured' || data.requestId !== requestId) return;
        window.removeEventListener('message', receive);
        resolve(data);
      };
      window.addEventListener('message', receive);
      window.postMessage({ vetd: true, type: 'capture', requestId, format, pixelRatio: 1 }, '*');
    });
  let extra = true;
  const sample = async (format) => {
    const shot = await capture(format);
    if (!shot.dataUrl?.startsWith(`data:image/${format};`)) throw new Error(shot.error || format);
    const bitmap = new Image();
    bitmap.src = shot.dataUrl;
    await bitmap.decode();
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, 0, 0);
    return (x, y) => {
      const [r, g, b] = ctx.getImageData(x, y, 1, 1).data;
      return r > 200 && g < 70 && b < 30;
    };
  };
  const count = async (format) => {
    const visible = await sample(format);
    extra &&= [12, 36, 60, 84].every((x) => visible(x, 36));
    return images.filter((_, i) => visible(i * 24 + 12, 12)).length;
  };
  const jpeg = await count('jpeg');
  const png = await count('png');
  const unchanged = images.every((img, i) => img.outerHTML === before[i]);
  // 图片比 rendered 信号晚，解码发生在克隆之后会把加载时的零宽布局截下来。
  const late = new Image(0, 24);
  late.style.cssText = 'position:absolute;left:0;top:60px';
  late.onload = () => {
    late.width = 24;
  };
  late.src = '/assets/slow.png';
  document.body.append(late);
  const slow = (await sample('jpeg'))(12, 72);
  images[0].src = '/assets/missing.png';
  await images[0].decode().catch(() => {});
  const failure = await capture('jpeg');
  return {
    jpeg,
    png,
    unchanged,
    blocked,
    extra,
    slow,
    rejected: !!failure.error && !failure.dataUrl,
  };
}
