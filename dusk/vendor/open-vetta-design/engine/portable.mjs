// Dusk Windows: compiler-only process. Project modules are data, never Node imports.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile } from 'tailwindcss';
import icons from '@iconify/tailwind4';

const engine = path.dirname(fileURLToPath(import.meta.url));
const src = path.join(process.argv[2], 'source');
const out = path.join(process.argv[2], 'site');
if (!process.permission || process.permission.has('child') || process.permission.has('addons'))
  throw Error('Restricted compiler required');
const file = (root, key) => readFileSync(path.join(root, key), 'utf8');
const input = new Map();
const candidates = new Set();
function stage(folder, prefix = '') {
  for (const f of readdirSync(folder, { withFileTypes: true })) {
    if (f.name.startsWith('.') || /[\\:]/.test(f.name) || /^node_modules$/i.test(f.name)) continue;
    const name = prefix + f.name;
    const absolute = path.join(folder, f.name);
    if (f.isDirectory()) stage(absolute, name + '/');
    else if (f.isFile()) {
      const bytes = readFileSync(absolute);
      input.set(name, bytes);
      // Component CSS is bundled by esbuild, not Tailwind. Mark referenced variables
      // as used without passing project styles, imports or plugins to the compiler.
      if (name.endsWith('.css')) {
        for (const [, variable] of bytes.toString().matchAll(/var\(\s*(--[\w-]{1,128})\s*[,)]/g)) {
          candidates.add(variable);
          if (candidates.size > 100000) throw Error('Too many class names');
        }
      }
      if (/\.[jt]sx?$/.test(name))
        for (const word of bytes.toString().split(/[\s"'`<>={}]+/)) {
          if (word && word.length < 256) candidates.add(word);
          if (candidates.size > 100000) throw Error('Too many class names');
        }
    }
  }
}
stage(src);
const loaders = [...input.keys()]
  .filter((k) => /^frames\/[^/]+\.tsx$/.test(k))
  .sort()
  .map((k) => {
    const name = JSON.stringify('@design/' + k);
    return `${name}:()=>import(${name})`;
  });
if (!loaders.length) throw Error('Empty design');
const theme = input.get('theme.css')?.toString() ?? '';
// Keep font/asset imports in esbuild. No design-controlled import or plugin resolution in Tailwind.
const tokens = theme.match(/@theme\s*\{[^{}@]*\}/g) ?? [];
const base = file(engine, 'src/styles.css')
  .replace('@import "tailwindcss";', file(engine, 'node_modules/tailwindcss/index.css'))
  .replace('@import "@design/theme.css";', () =>
    tokens.map((token) => token.replace('@theme', '@theme static')).join('\n')
  );
const tw = await compile(base, {
  loadModule: async (id) => {
    if (id !== '@iconify/tailwind4') throw Error('Invalid module');
    return { module: icons, base: engine, path: id };
  },
});
const styles = tw.build([...candidates]);
const require = createRequire(import.meta.url);
const deps = new Map(
  [
    'react',
    'react/jsx-runtime',
    'react-dom',
    'react-dom/client',
    'html-to-image',
    'lucide-react',
    'scheduler',
    'cookie',
    'set-cookie-parser',
  ].map((k) => [k, path.relative(engine, require.resolve(k)).split(path.sep).join('/')])
);
deps.set('react-router', 'node_modules/react-router/dist/production/index.mjs');
for (const name of [
  '@fontsource-variable/albert-sans',
  '@fontsource-variable/eb-garamond',
  '@fontsource/eb-garamond',
])
  deps.set(name, `node_modules/${name}/index.css`);

// Browser esbuild runs without Node's FS, native binary, workers or npm's module resolver.
globalThis.self = globalThis;
globalThis.location = new URL('https://compiler.invalid/');
const esbuild = require('./node_modules/esbuild-wasm/lib/browser.js');
await esbuild.initialize({
  worker: false,
  wasmModule: await WebAssembly.compile(
    readFileSync(path.join(engine, 'node_modules/esbuild-wasm/esbuild.wasm'))
  ),
});
function resolve(args) {
  const id = args.path;
  if (id.startsWith('data:') && args.kind === 'url-token') return { path: id, external: true };
  if (/[\\:\0]/.test(id) && id !== 'virtual:vetd-frames') throw Error('Invalid specifier');
  if (args.kind === 'entry-point') return { namespace: 'engine', path: 'src/main.tsx' };
  if (id === 'virtual:vetd-frames' && args.namespace === 'engine')
    return { namespace: 'table', path: 'frames' };
  if (id === '@vetta/ios') return { namespace: 'engine', path: 'src/ios/StatusBar.tsx' };
  // The fixed capture adapter uses only these html-to-image stages, not its fetch-based image loader.
  if (args.namespace === 'engine' && /^html-to-image\/es\/(clone-node|embed-webfonts|util)\.js$/.test(id))
    return { namespace: 'engine', path: `node_modules/${id}` };
  if (deps.has(id)) return { namespace: 'engine', path: deps.get(id) };
  const local = id.startsWith('@design/') || args.namespace === 'design';
  const rel = id.startsWith('@design/')
    ? id.slice(8)
    : id.startsWith('/assets/')
      ? id.slice(1)
      : id.startsWith('.') || args.kind === 'url-token'
        ? path.posix.join(path.posix.dirname(args.importer), id)
        : '';
  if (!rel || rel.split('/').some((p) => !p || p === '.' || p === '..'))
    throw Error('Unsupported import');
  const options = [
    rel,
    ...['.ts', '.tsx', '.js', '.jsx', '.mjs', '.json', '/index.ts', '/index.tsx', '/index.js'].map(
      (ext) => rel + ext
    ),
  ];
  if (local) {
    const source = options.find((k) => input.has(k));
    if (source) return { namespace: 'design', path: source };
  } else if (args.namespace === 'engine') {
    for (const opt of options) {
      if (!/^(src|node_modules)\//.test(opt)) continue;
      try {
        const location = require.resolve('./' + opt);
        const key = path.relative(engine, location).split(path.sep).join('/');
        if (key.startsWith('src/') || key.startsWith('node_modules/'))
          return { namespace: 'engine', path: key };
      } catch {
        /* Try the next known extension. */
      }
    }
  }
  throw Error('Missing virtual resource');
}
try {
  const result = await esbuild.build({
    entryPoints: ['preview'],
    outdir: '/site/assets',
    bundle: true,
    platform: 'browser',
    format: 'esm',
    target: 'es2022',
    jsx: 'automatic',
    write: false,
    publicPath: '/assets',
    assetNames: 'file-[hash]',
    minify: true,
    define: {
      'process.env.NODE_ENV': '"production"',
      'import.meta.env.DEV': 'false',
      'import.meta.hot': 'undefined',
    },
    plugins: [
      {
        name: 'virtual-design',
        setup(build) {
          build.onResolve({ filter: /.*/ }, resolve);
          build.onLoad({ filter: /.*/ }, (args) => {
            if (args.namespace === 'table')
              return { contents: `export const frameLoaders={${loaders.join(',')}}`, loader: 'js' };
            if (args.namespace === 'engine' && args.path === 'src/styles.css')
              return { contents: `@import "@design/theme.css";\n${styles}`, loader: 'css' };
            const contents =
              args.namespace === 'design'
                ? input.get(args.path)
                : readFileSync(path.join(engine, args.path));
            if (!contents) throw Error('Missing source');
            const ext = path.posix.extname(args.path).slice(1).toLowerCase();
            const loader = ['tsx', 'jsx', 'js', 'ts', 'css', 'json'].includes(ext)
              ? ext
              : ['cjs', 'mjs'].includes(ext)
                ? 'js'
                : 'file';
            return { contents, loader };
          });
        },
      },
    ],
  });
  mkdirSync(path.join(out, 'assets'));
  for (const obj of result.outputFiles) {
    const key = path.posix.basename(obj.path);
    if (!/^(?:preview\.(?:js|css|js\.LEGAL\.txt)|file-[A-Z0-9]+\.[a-zA-Z0-9]+)$/.test(key))
      throw Error('Invalid output');
    writeFileSync(path.join(out, 'assets', key), obj.contents, { flag: 'wx' });
  }
  const html = file(engine, 'index.html')
    .replace('/src/main.tsx', '/assets/preview.js')
    .replace('</head>', '<link rel="stylesheet" href="/assets/preview.css"></head>');
  writeFileSync(path.join(out, 'index.html'), html, { flag: 'wx' });
} finally {
  esbuild.stop();
}
