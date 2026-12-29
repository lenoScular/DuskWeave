import { type Static, Type as T } from 'typebox';
import { Value } from 'typebox/value';
import { reviewSchema } from './designReview';

const strict = { additionalProperties: false };
const id = T.String({ minLength: 1, maxLength: 256, pattern: '^[^\\s/\\\\\\x00-\\x1F]+$' });
const text = T.String({ maxLength: 2400 });
const ref = T.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER });
const refs = T.Array(ref, { maxItems: 50 });
const policy = T.Union([
  T.Literal('review'),
  T.Literal('auto'),
  T.Literal('adaptive'),
  T.Literal('manual'),
]);
const work = T.Object(
  {
    goal: T.String({ maxLength: 400 }),
    locked: T.Boolean(),
    note: text,
    todos: T.Array(
      T.Object({ text: T.String({ minLength: 1, maxLength: 300 }), done: T.Boolean() }, strict),
      { maxItems: 30 }
    ),
  },
  strict
);
const rule = T.Object({ id, source: id, title: text, text, refs, prior: T.Optional(id) }, strict);
const version = T.Object(
  {
    version: ref,
    rules: T.Array(rule, { maxItems: 80 }),
    at: T.Optional(ref),
    restored: T.Optional(ref),
  },
  strict
);
const sentence = T.Object({ text, refs }, strict);
const fold = T.Object(
  {
    key: id,
    state: T.Union([T.Literal('draft'), T.Literal('applied')]),
    summary: text,
    refs,
    sentences: T.Optional(T.Array(sentence, { maxItems: 50 })),
  },
  strict
);
const plan = {
  enabled: T.Boolean(),
  time: T.String({ pattern: '^(?:[01][0-9]|2[0-3]):[0-5][0-9]$' }),
  idle: T.Integer({ minimum: 15, maximum: 720 }),
};
export const mindSchema = T.Object(
  {
    project: id,
    reviews: T.Optional(T.Array(reviewSchema, { maxItems: 120 })),
    policy,
    work,
    changes: T.Optional(
      T.Array(
        T.Object(
          {
            at: ref,
            from: T.Union([T.Literal('manual'), T.Literal('assistant')]),
            before: text,
            after: text,
            model: T.Optional(text),
          },
          strict
        ),
        { maxItems: 40 }
      )
    ),
    folds: T.Array(fold),
    pinned: T.Array(id),
    deferred: T.Optional(T.Array(id)),
    bundles: T.Optional(T.Array(T.Array(id, { minItems: 2, maxItems: 50 }))),
    queued: T.Optional(id),
    knowledge: T.Optional(version),
    newVersion: T.Optional(ref),
    suggestion: T.Optional(text),
    error: T.Optional(text),
  },
  strict
);
export const librarySchema = T.Object(
  {
    inbox: T.Array(rule, { maxItems: 80 }),
    drafts: T.Array(
      T.Object(
        {
          ...rule.properties,
          replaces: T.Optional(id),
          reason: text,
          kind: T.Optional(
            T.Union([
              T.Literal('new'),
              T.Literal('revision'),
              T.Literal('duplicate'),
              T.Literal('conflict'),
            ])
          ),
        },
        strict
      )
    ),
    versions: T.Array(version),
    schedule: T.Optional(
      T.Object(
        {
          ...plan,
          owner: id,
          providerId: T.String(),
          modelId: T.String(),
          last: T.Optional(T.String()),
        },
        strict
      )
    ),
    error: T.Optional(text),
  },
  strict
);
const key = { id, key: id };
const request = T.Union([
  T.Object({ id, op: T.Literal('read') }, strict),
  T.Object({ id, op: T.Literal('history'), source: id }, strict),
  T.Object({ id, op: T.Literal('work'), work }, strict),
  T.Object({ id, op: T.Literal('policy'), policy }, strict),
  T.Object(
    { id, op: T.Literal('bundle'), keys: T.Array(id, { minItems: 2, maxItems: 50 }) },
    strict
  ),
  T.Object(
    {
      ...key,
      op: T.Union([
        T.Literal('preview'),
        T.Literal('discardDraft'),
        T.Literal('apply'),
        T.Literal('pin'),
        T.Literal('unpin'),
        T.Literal('expand'),
        T.Literal('queue'),
        T.Literal('split'),
      ]),
    },
    strict
  ),
  T.Object(
    {
      id,
      op: T.Union([
        T.Literal('cancel'),
        T.Literal('suggest'),
        T.Literal('dismiss'),
        T.Literal('adopt'),
        T.Literal('sync'),
      ]),
    },
    strict
  ),
  T.Object({ id, op: T.Literal('collect'), refs }, strict),
  T.Object({ id, op: T.Literal('forget'), key: id }, strict),
  T.Object(
    { id, op: T.Literal('dream'), keys: T.Array(id, { minItems: 1, maxItems: 20 }) },
    strict
  ),
  T.Object({ id, op: T.Literal('schedule'), ...plan }, strict),
  T.Object(
    {
      id,
      op: T.Literal('review'),
      base: T.Integer({ minimum: 0 }),
      accept: T.Array(id),
      skip: T.Array(id),
      resolve: T.Optional(T.Array(id, { maxItems: 80 })),
    },
    strict
  ),
  T.Object({ id, op: T.Literal('restore'), version: ref }, strict),
]);

export type MindRequest = Static<typeof request>;
export type MindAction = MindRequest extends infer R
  ? R extends { id: string }
    ? Omit<R, 'id'>
    : never
  : never;
export type MindState = Static<typeof mindSchema>;
export type MindWork = MindState['work'];
export type MindLibrary = Static<typeof librarySchema>;
export type MindRule = MindLibrary['inbox'][number];
export function parseMindRequest(input: unknown): MindRequest | null {
  return Value.Check(request, input) ? input : null;
}
export function emptyMind(project: string): MindState {
  return {
    project,
    policy: 'review',
    work: { goal: '', locked: false, note: '', todos: [] },
    folds: [],
    pinned: [],
  };
}
export interface MindRow {
  /** 当前分支上下文编辑的结果；摘要覆盖由所属分段单独表示。 */
  visibility?: 'omitted' | 'edited';
  recalledAt?: number[];
  recalls?: { id: string; request: number; range: string; tokens?: number; purpose?: string }[];
  id: string;
  no: number;
  role: 'user' | 'assistant';
  time: number;
  text: string;
  tokens: number;
  group: string;
}
export interface MindGroup {
  sentences?: Static<typeof sentence>[];
  bundle?: string[];
  key: string;
  kind: 'eligible' | 'recent' | 'native' | 'pinned' | 'summary' | 'excluded';
  title: string;
  first: number;
  last: number;
  tokens: number;
  /** 生效投影与预览分开计量。旧快照未携带此值时由展示层保守推断。 */
  projected?: number;
  toolTokens?: number;
  after: number;
  summary?: string;
  refs: number[];
}
export interface MindSnapshot {
  state: MindState;
  rows: MindRow[];
  groups: MindGroup[];
  library?: MindLibrary;
  sessions: { id: string; title: string }[];
  projectName?: string;
  model?: string;
  busy: boolean;
  pending: boolean;
}
export type MindResult = { ok: true; value: MindSnapshot } | { ok: false; error: string };

export function searchMind(rows: MindRow[], query: string) {
  const term = query.trim().toLowerCase();
  const m = term.match(/^#?(\d+)(?:\s*[-–~至]\s*#?(\d+))?$/);
  if (m) return rows.filter((row) => row.no >= Number(m[1]) && row.no <= Number(m[2] ?? m[1]));
  return term ? rows.filter((row) => row.text.toLowerCase().includes(term)) : rows;
}
export const mindNo = (no: number) => `#${String(no).padStart(4, '0')}`;

/** 摘要注入和界面使用相同的真实编号范围，分支跳号不能补齐。 */
export function segmentRange(rows: readonly MindRow[]) {
  const labels: string[] = [];
  for (let i = 0; i < rows.length; i++) {
    const first = rows[i].no;
    while (rows[i + 1]?.no === rows[i].no + 1) i++;
    labels.push(first === rows[i].no ? mindNo(first) : `${mindNo(first)}–${mindNo(rows[i].no)}`);
  }
  return labels.join('、');
}
