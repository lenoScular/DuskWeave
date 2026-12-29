import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { type MindState, mindSchema } from '@shared/mind';
import { Value } from 'typebox/value';

// Main 单写，worker 只读已原子替换的会话文件。外部标识符不作为路径组件。
export function mindFile(root: string, kind: 'project' | 'session' | 'team', id: string) {
  const key = createHash('sha256').update(id).digest('hex');
  return path.join(root, 'mind', `${kind}-${key}.json`);
}
export function loadMind(root: string, id: string): MindState | undefined {
  const file = mindFile(root, 'session', id);
  if (!existsSync(file)) return;
  const data: unknown = JSON.parse(readFileSync(file, 'utf8'));
  if (!Value.Check(mindSchema, data)) throw new Error('会话状态文件无效');
  return data;
}
