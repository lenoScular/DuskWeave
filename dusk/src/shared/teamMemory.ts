import { type Static, Type as T } from 'typebox';
import { Value } from 'typebox/value';

const strict = { additionalProperties: false };
const id = T.String({ minLength: 1, maxLength: 256, pattern: '^[^\\s/\\\\\\x00-\\x1F]+$' });
const text = T.String({ minLength: 1, maxLength: 400 });
const kind = T.Union([
  T.Literal('rule'),
  T.Literal('lesson'),
  T.Literal('delivery'),
  T.Literal('todo'),
]);
export const teamKinds = { rule: '约定与纠正', lesson: '经验', delivery: '交付', todo: '待办' };
const note = { cluster: id, member: T.Optional(id), text, kind };
const mutation = { id, scope: id };
const request = T.Union([
  T.Object({ id, op: T.Literal('read') }, strict),
  T.Object({ ...mutation, op: T.Literal('save'), ...note, key: T.Optional(id) }, strict),
  T.Object({ ...mutation, op: T.Literal('forget'), key: id }, strict),
  T.Object(
    {
      ...mutation,
      op: T.Literal('dream'),
      keys: T.Array(id, { minItems: 1, maxItems: 12, uniqueItems: true }),
    },
    strict
  ),
]);
export type TeamRequest = Static<typeof request>;
export function parseTeamRequest(input: unknown): TeamRequest | null {
  return Value.Check(request, input) ? input : null;
}

const item = T.Object(
  {
    ...note,
    id,
    source: id,
    run: T.Optional(id),
    draft: T.Boolean(),
    at: T.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER }),
    suggestion: T.Optional(text),
  },
  strict
);
export type TeamNote = Static<typeof item>;
export interface TeamSnapshot {
  scope: string;
  project: string;
  provider: string;
  model: string;
  clusters: { id: string; name: string; members: { id: string; name: string }[] }[];
  items: TeamNote[];
}
export type TeamResult = { ok: true; value: TeamSnapshot } | { ok: false; error: string };
export const teamBook = T.Object(
  {
    project: id,
    items: T.Array(T.Object({ ...item.properties, provider: id }, strict), { maxItems: 600 }),
  },
  strict
);
export type TeamBook = Static<typeof teamBook>;
