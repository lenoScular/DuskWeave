import { linkSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import { permittedDuringJob } from './duskFileBoundary';

it('成员仅能改本人明确列出的文件，主控可改其他文件；不可借重命名、软链或 shell 并发抢写', () => {
  const cwd = mkdtempSync(path.join(os.tmpdir(), 'dusk-scope-'));
  try {
    mkdirSync(path.join(cwd, 'src'));
    writeFileSync(path.join(cwd, 'src/a.ts'), 'x');
    symlinkSync(path.join(cwd, 'src'), path.join(cwd, 'alias'), 'junction');
    const allowed = (file: string, mode: 'member' | 'lead') =>
      permittedDuringJob(mode, cwd, ['src/a.ts'], 'write', { path: file });
    expect(allowed('src/a.ts', 'member')).toBe(true);
    expect(allowed('src/b.ts', 'member')).toBe(false);
    expect(allowed('src/b.ts', 'lead')).toBe(true);
    expect(allowed('SRC/a.ts', 'lead')).toBe(false);
    for (const file of [
      'alias/a.ts',
      'src/a.ts',
      './src/a.ts',
      path.join(cwd, 'src/a.ts'),
      '../outside',
    ])
      expect(allowed(file, 'lead')).toBe(false);
    for (const mode of ['member', 'lead'] as const) {
      for (const tool of [
        'bash',
        'powershell',
        'codemode',
        'mcp-write',
        'write',
        'edit',
        'apply_patch',
      ])
        expect(permittedDuringJob(mode, cwd, [], tool, {})).toBe(false);
      expect(permittedDuringJob(mode, cwd, [], 'read', {})).toBe(true);
      expect(
        permittedDuringJob(mode, cwd, ['src/a.ts'], 'apply_patch', {
          input:
            '*** Begin Patch\n*** Update File: src/a.ts\n*** Move to: src/b.ts\n@@\n-x\n+y\n*** End Patch',
        })
      ).toBe(false);
    }
    linkSync(path.join(cwd, 'src/a.ts'), path.join(cwd, 'hard'));
    expect(allowed('hard', 'lead')).toBe(false);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
