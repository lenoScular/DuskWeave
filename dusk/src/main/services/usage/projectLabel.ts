import { createHash } from 'node:crypto';
import { conversationCwd } from '@shared/conversationCwd';
import { projectDisplayName } from '@shared/projectName';
import type { UsageProject } from '@shared/usage/types';

export interface UsageProjectRef {
  kind?: string;
  id: string;
  name: string;
  path: string;
  alias?: string;
}

export interface UsageWorktreeRef {
  path: string;
  projectId: string;
  repoPath: string;
}

export interface UsageProjectAliases {
  byCwd: Map<string, UsageProject | null>;
  scratchRoots: Set<string>;
  byLeaf: Map<string, UsageProject | null>;
  byProjectId: Map<string, UsageProject>;
}

function norm(value: string): string {
  return value.replace(/\\/g, '/').replace(/\/+$/, '');
}

function leaf(value: string): string {
  const parts = norm(value).split('/').filter(Boolean);
  return parts[parts.length - 1] ?? '';
}

function identity(source: string, name: string): UsageProject {
  return { key: createHash('sha256').update(source).digest('hex').slice(0, 32), name };
}

export function buildUsageProjectAliases(
  input: { projects?: readonly UsageProjectRef[]; worktrees?: readonly UsageWorktreeRef[] } = {}
): UsageProjectAliases {
  const byCwd = new Map<string, UsageProject | null>();
  const scratchRoots = new Set<string>();
  const byLeaf = new Map<string, UsageProject | null>();
  const byProjectId = new Map<string, UsageProject>();
  function register(path: string, project: UsageProject) {
    if (path) {
      const key = norm(path);
      const prev = byCwd.get(key);
      byCwd.set(key, prev === undefined || prev?.key === project.key ? project : null);
    }
    // 无 cwd 的旧账本可能只剩短 id 或冻结的标签；重名时不能猜归属。
    for (const name of [leaf(path), project.name]) {
      if (!name) continue;
      const previous = byLeaf.get(name);
      byLeaf.set(name, previous === undefined || previous?.key === project.key ? project : null);
    }
  }
  for (const project of input.projects ?? []) {
    const ref = identity(`id:${project.id}`, projectDisplayName(project) || leaf(project.path));
    byProjectId.set(project.id, ref);
    if (project.kind === 'scratch') scratchRoots.add(norm(project.path));
    register(project.path, ref);
  }

  for (const worktree of input.worktrees ?? []) {
    const project =
      byProjectId.get(worktree.projectId) ??
      byCwd.get(norm(worktree.repoPath)) ??
      identity(`cwd:${norm(worktree.repoPath)}`, leaf(worktree.repoPath));
    if (worktree.projectId) byProjectId.set(worktree.projectId, project);
    register(worktree.path, project);
  }

  return { byCwd, byLeaf, byProjectId, scratchRoots };
}

function fromWorktreesSegment(cwd: string, aliases: UsageProjectAliases): UsageProject | undefined {
  const parts = norm(cwd).split('/').filter(Boolean);
  const index = parts.lastIndexOf('worktrees');
  if (index < 0) return undefined;
  const projectId = parts[index + 1];
  const shortId = parts[index + 2];
  if (!projectId || !shortId) return undefined;
  return aliases.byProjectId.get(projectId);
}

/** 同名不同目录不合并。只有 Main 看到 cwd，Renderer 只收到摘要键和展示名。 */
export function usageProject(
  basename: string,
  cwd?: string,
  aliases?: UsageProjectAliases
): UsageProject {
  if (!cwd) return aliases?.byLeaf.get(basename) ?? identity(`name:${basename}`, basename);
  const key = norm(cwd);
  const parent = key.slice(0, key.lastIndexOf('/'));
  if (aliases?.byCwd.get(key) === null)
    return identity(`ambiguous:${key}`, '归属不明 · 同路径项目');
  const scratch =
    aliases?.scratchRoots.has(parent) &&
    conversationCwd({ kind: 'scratch', canonicalPath: parent, conversationId: leaf(key) }) === key
      ? aliases.byCwd.get(parent)
      : undefined;
  const registered =
    aliases && (aliases.byCwd.get(key) ?? scratch ?? fromWorktreesSegment(cwd, aliases));
  return registered ?? identity(`cwd:${norm(cwd)}`, basename);
}

export function usageProjectLabel(
  basename: string,
  cwd?: string,
  aliases?: UsageProjectAliases
): string {
  return usageProject(basename, cwd, aliases).name;
}

export function applyUsageProjectAliases<
  T extends { project: string; cwd?: string; records: { project: string }[] },
>(session: T, aliases?: UsageProjectAliases): T {
  if (!aliases) return session;
  const project = usageProjectLabel(session.project, session.cwd, aliases);
  if (
    project === session.project &&
    session.records.every((record) => record.project === project)
  ) {
    return session;
  }
  return {
    ...session,
    project,
    records: session.records.map((record) =>
      record.project === project ? record : { ...record, project }
    ),
  };
}
