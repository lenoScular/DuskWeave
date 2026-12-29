import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { isVettaEntryKey } from '@shared/vettaDesign';
import { afterEach, expect, it } from 'vitest';

const runtime = realpathSync('vendor/open-vetta-design/engine');
const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

it('不接受能够映射到 Windows 设备、流或折叠为上级的设计条目', () => {
  for (const key of ['assets/aux.png', 'frames/COM2.tsx', 'foo/.. /secret', 'a./b', 'con', 'x:y'])
    expect(isVettaEntryKey(key)).toBe(false);
  expect(isVettaEntryKey('components/阅读 稿件.tsx')).toBe(true);
});

it.skipIf(!existsSync(path.join(runtime, 'node_modules/esbuild-wasm/esbuild.wasm')))(
  'Windows 可移植构建在只读授权中编译 TSX、Tailwind、资源和路由，禁止越界导入及执行项目脚本',
  () => {
    const work = realpathSync(mkdtempSync(path.join(tmpdir(), '暮色 预览-')));
    dirs.push(work);
    const src = path.join(work, 'source');
    const site = path.join(work, 'site');
    mkdirSync(path.join(src, 'frames'), { recursive: true });
    mkdirSync(site);
    const run = () =>
      execFileSync(
        process.execPath,
        [
          '--permission',
          `--allow-fs-read=${runtime}`,
          `--allow-fs-read=${src}`,
          `--allow-fs-write=${site}`,
          path.join(runtime, 'portable.mjs'),
          work,
        ],
        { cwd: work, env: { ELECTRON_RUN_AS_NODE: '1' }, timeout: 50000, stdio: 'pipe' }
      );
    const frame = path.join(src, 'frames/index.tsx');
    writeFileSync(path.join(src, 'vite.config.js'), 'throw Error("cannot execute")');
    writeFileSync(
      path.join(src, 'theme.css'),
      '@theme { --color-ink: #223344; --color-sea: #123456; } .hero{background:var(--color-sea)}'
    );
    writeFileSync(path.join(src, 'ship.svg'), '<svg xmlns="http://www.w3.org/2000/svg"></svg>');
    // 画板的分段色带在独立样式表中引用调色板，没有对应的 Tailwind 工具类。
    writeFileSync(
      path.join(src, 'bands.css'),
      '.bands { --chat: var(--color-indigo-600); color: var(--color-slate-500); background: var(--chat); }'
    );
    writeFileSync(
      frame,
      'import "../bands.css";import ship from "../ship.svg"; const title:string="harbor";export default function Frame(){return <div className="bands text-ink flex"><img alt={title} src={ship}/></div>}'
    );
    run();
    expect(readFileSync(path.join(site, 'assets/preview.js'), 'utf8')).toContain('harbor');
    const styles = readFileSync(path.join(site, 'assets/preview.css'), 'utf8');
    expect(styles).toContain('text-ink');
    expect(styles).toMatch(/:root[^{}]*\{[^}]*--color-sea:\s*#123456/);
    expect(styles).toMatch(/:root[^{}]*\{[^}]*--color-indigo-600:/);
    expect(styles).toMatch(/:root[^{}]*\{[^}]*--color-slate-500:/);
    writeFileSync(path.join(work, 'secret.txt'), 'not a design resource');
    rmSync(site, { recursive: true });
    mkdirSync(site);
    writeFileSync(
      frame,
      'import leak from "../../secret.txt";export default ()=> <div>{leak}</div>'
    );
    expect(run).toThrow(/Unsupported import/);
  },
  65000
);
