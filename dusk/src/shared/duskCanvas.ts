import type { DefaultModelRef } from './defaultModel';

export type DuskCanvasTarget = 'board' | 'title' | `section:${number}` | `action:${number}`;

export interface DuskBoard {
  title: string;
  description: string;
  layout: 'stack' | 'split';
  sections: readonly {
    heading: string;
    body: string;
    action?: { label: string; result: string };
  }[];
}

export interface DuskCanvasVersion {
  number: number;
  createdAt: number;
  brief: string;
  board: DuskBoard;
}

export interface DuskCanvasNote {
  id: string;
  version: number;
  target: DuskCanvasTarget;
  text: string;
}

export interface DuskCanvasDocument {
  versions: DuskCanvasVersion[];
  notes: DuskCanvasNote[];
}

export type DuskCanvasRequest =
  | { action: 'read'; sessionId: string }
  | { action: 'generate'; sessionId: string; base: number; brief: string; model: DefaultModelRef }
  | {
      action: 'annotate';
      sessionId: string;
      version: number;
      target: DuskCanvasTarget;
      text: string;
    }
  | { action: 'restore'; sessionId: string; base: number; version: number };

export type DuskCanvasResponse =
  | { ok: true; document: DuskCanvasDocument }
  | { ok: false; error: string };

export function canvasId(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value))
    : null;
}

function keys(row: Record<string, unknown>, allowed: string[]) {
  return Object.keys(row).every((key) => allowed.includes(key));
}

export function canvasText(value: unknown, limit: number): string | null {
  return typeof value === 'string' && value.length <= limit && value.trim() ? value.trim() : null;
}

function integer(value: unknown, min: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min;
}

function targetOf(value: unknown): DuskCanvasTarget | null {
  if (value === 'board' || value === 'title') return value;
  if (typeof value !== 'string') return null;
  const match = /^(section|action):([0-5])$/.exec(value);
  if (!match) return null;
  const index = Number(match[2]);
  return match[1] === 'section' ? `section:${index}` : `action:${index}`;
}

export function canvasTargets(board: DuskBoard): DuskCanvasTarget[] {
  const targets: DuskCanvasTarget[] = ['board', 'title'];
  board.sections.forEach((section, index) => {
    targets.push(`section:${index}`);
    if (section.action) targets.push(`action:${index}`);
  });
  return targets;
}

export function parseDuskCanvasRequest(input: unknown): DuskCanvasRequest | null {
  const row = record(input);
  if (!row || !canvasId(row.sessionId)) return null;
  const sessionId = row.sessionId;
  switch (row.action) {
    case 'read':
      return keys(row, ['action', 'sessionId']) ? { action: 'read', sessionId } : null;
    case 'generate': {
      const model = record(row.model);
      const providerId = canvasText(model?.providerId, 320);
      const modelId = canvasText(model?.modelId, 320);
      const brief = canvasText(row.brief, 2400);
      return keys(row, ['action', 'sessionId', 'base', 'brief', 'model']) &&
        integer(row.base, 0) &&
        brief &&
        providerId &&
        modelId &&
        model &&
        keys(model, ['providerId', 'modelId'])
        ? { action: 'generate', sessionId, base: row.base, brief, model: { providerId, modelId } }
        : null;
    }
    case 'annotate': {
      const target = targetOf(row.target);
      const text = canvasText(row.text, 600);
      return keys(row, ['action', 'sessionId', 'version', 'target', 'text']) &&
        integer(row.version, 1) &&
        target &&
        text
        ? { action: 'annotate', sessionId, version: row.version, target, text }
        : null;
    }
    case 'restore':
      return keys(row, ['action', 'sessionId', 'base', 'version']) &&
        integer(row.base, 1) &&
        integer(row.version, 1)
        ? { action: 'restore', sessionId, base: row.base, version: row.version }
        : null;
    default:
      return null;
  }
}

function boardOf(value: unknown): DuskBoard | null {
  const row = record(value);
  if (
    !row ||
    !keys(row, ['title', 'description', 'layout', 'sections']) ||
    (row.layout !== 'stack' && row.layout !== 'split')
  )
    return null;
  const title = canvasText(row.title, 72);
  const description = canvasText(row.description, 300);
  if (
    !title ||
    !description ||
    !Array.isArray(row.sections) ||
    !row.sections.length ||
    row.sections.length > 6
  )
    return null;
  const sections: DuskBoard['sections'][number][] = [];
  for (const input of row.sections as unknown[]) {
    const section = record(input);
    if (!section || !keys(section, ['heading', 'body', 'action'])) return null;
    const heading = canvasText(section.heading, 64);
    const body = canvasText(section.body, 480);
    if (!heading || !body) return null;
    if (section.action === undefined) {
      sections.push({ heading, body });
      continue;
    }
    const action = record(section.action);
    const label = canvasText(action?.label, 30);
    const result = canvasText(action?.result, 240);
    if (!action || !keys(action, ['label', 'result']) || !label || !result) return null;
    sections.push({ heading, body, action: { label, result } });
  }
  return { title, description, layout: row.layout, sections };
}

export function parseDuskBoard(text: string): DuskBoard | null {
  if (text.length > 24_000) return null;
  try {
    return boardOf(JSON.parse(text.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1')));
  } catch {
    return null;
  }
}

export const DUSK_CANVAS_VERSION_LIMIT = 32;
export const DUSK_CANVAS_NOTE_LIMIT = 120;

export function parseDuskCanvasDocument(value: unknown): DuskCanvasDocument | null {
  const row = record(value);
  if (
    !row ||
    !keys(row, ['versions', 'notes']) ||
    !Array.isArray(row.versions) ||
    !Array.isArray(row.notes) ||
    row.versions.length > DUSK_CANVAS_VERSION_LIMIT ||
    row.notes.length > DUSK_CANVAS_NOTE_LIMIT
  )
    return null;
  const versions: DuskCanvasVersion[] = [];
  const notes: DuskCanvasNote[] = [];
  for (const [index, value] of (row.versions as unknown[]).entries()) {
    const item = record(value);
    const board = boardOf(item?.board);
    const brief = canvasText(item?.brief, 2400);
    if (
      !item ||
      !keys(item, ['number', 'createdAt', 'brief', 'board']) ||
      item.number !== index + 1 ||
      !integer(item.createdAt, 0) ||
      !board ||
      !brief
    )
      return null;
    versions.push({ number: item.number, createdAt: item.createdAt, brief, board });
  }
  for (const value of row.notes as unknown[]) {
    const item = record(value);
    const text = canvasText(item?.text, 600);
    const target = targetOf(item?.target);
    if (
      !item ||
      !keys(item, ['id', 'version', 'target', 'text']) ||
      !canvasId(item.id) ||
      !integer(item.version, 1) ||
      !text ||
      !target
    )
      return null;
    const board = versions[item.version - 1]?.board;
    if (!board || !canvasTargets(board).includes(target) || notes.some(({ id }) => id === item.id))
      return null;
    notes.push({ id: item.id, version: item.version, target, text });
  }
  return { versions, notes };
}
