import { createHash } from 'node:crypto';
import { lstat, readdir, readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import type { DesignRecord } from '@shared/designReview';
import { isVettaEntryKey } from '@shared/vettaDesign';
import { redactSecrets } from './memory/distill';
import { scanMemoryInjection } from './memory/injectionScan';

export async function designRevision(dir: string) {
  const hash = createHash('sha256');
  let size = 0,
    seen = 0;
  const ignore = new Set([
    'node_modules',
    'dist',
    'out',
    'build',
    'package.json',
    'package-lock.json',
    'tsconfig.json',
    'jsconfig.json',
  ]);
  async function walk(folder: string, prefix: string) {
    if ((await realpath(folder)) !== folder) throw Error('unsafe folder');
    for (const name of (await readdir(folder)).sort()) {
      if (name.startsWith('.') || ignore.has(name.toLowerCase())) continue;
      const rel = prefix + name;
      if (++seen > 5000 || !isVettaEntryKey(rel)) throw Error('invalid file');
      const file = path.join(folder, name);
      const info = await lstat(file);
      if (info.isSymbolicLink() || (await realpath(file)) !== file) throw Error('link');
      if (info.isDirectory()) {
        await walk(file, `${rel}/`);
        continue;
      }
      if (
        !info.isFile() ||
        !/\.(?:tsx?|jsx?|css|json|woff2?|ttf|otf|png|avif|gif|webp|jpe?g|svg|ico|mp4|webm|mp3|wav)$/i.test(
          rel
        )
      )
        continue;
      size += info.size;
      if (size > 100 * 1024 * 1024) throw Error('too large');
      let bytes = await readFile(file);
      if (rel === 'design.json') {
        const state = JSON.parse(bytes.toString());
        delete state.canvas;
        delete state.updatedAt;
        bytes = Buffer.from(JSON.stringify(state));
      }
      hash.update(JSON.stringify([rel, bytes.length])).update(bytes);
    }
  }
  await walk(await realpath(dir), '');
  return hash.digest('hex');
}
function row(input: unknown): Record<string, unknown> {
  return input && typeof input === 'object' && !Array.isArray(input)
    ? Object.fromEntries(Object.entries(input))
    : {};
}
export function reviewNote(raw: unknown, frames: string[]) {
  const n = row(raw);
  const anchor = row(n.anchor),
    el = row(anchor.element);
  const last = row(Array.isArray(n.messages) ? n.messages.at(-1) : null);
  if (
    last.author !== 'user' ||
    typeof last.text !== 'string' ||
    !last.text.trim() ||
    last.text.length > 1200 ||
    !['frame', 'element'].includes(String(anchor.kind)) ||
    typeof anchor.frameId !== 'string' ||
    !frames.includes(anchor.frameId) ||
    !Number.isFinite(anchor.fx) ||
    Number(anchor.fx) < 0 ||
    !Number.isFinite(anchor.fy) ||
    Number(anchor.fy) < 0
  )
    return;
  const target =
    anchor.kind === 'element' && typeof el.domPath === 'string' ? el.domPath.slice(0, 280) : '画板';
  const label = `${anchor.frameId} (${Math.round(Number(anchor.fx))},${Math.round(Number(anchor.fy))}) · ${target}\n${last.text}`;
  if (label.length > 1800 || scanMemoryInjection(label).length || redactSecrets(label) !== label)
    return;
  return label;
}
export function reviewTransition(
  history: DesignRecord[],
  request: Pick<DesignRecord, 'design' | 'run' | 'member' | 'version' | 'step'>,
  live: string,
  annotation?: string
): DesignRecord {
  const { design, run, member, version, step } = request;
  if (live !== version) throw Error('stale version');
  const latest = history.find((r) => r.design === design && r.run === run && r.member === member);
  if (step === 'submit') {
    if (latest?.version === version) throw Error('same version');
  } else if (
    latest?.step !== 'submit' ||
    latest.version !== version ||
    (step === 'return' && !annotation)
  )
    throw Error('not submitted');
  return {
    design,
    member,
    run,
    version,
    step,
    number: (latest?.number ?? 0) + (step === 'submit' ? 1 : 0),
    at: Date.now(),
    ...(annotation ? { annotation } : {}),
  };
}
