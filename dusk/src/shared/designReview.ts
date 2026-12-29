import { type Static, Type as T } from 'typebox';
import { Value } from 'typebox/value';

const token = T.String({ pattern: '^[0-9a-f]{64}$' });
const uuid = T.String({ pattern: '^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$' });
const target = { run: uuid, member: uuid, version: token };
const plain = { additionalProperties: false };
const step = T.Union([T.Literal('submit'), T.Literal('accept')]);
const note = T.String({ pattern: '^note-[a-z0-9-]{1,72}$' });
const instruction = T.Union([
  T.Object({ ...target, step }, plain),
  T.Object(
    {
      ...target,
      step: T.Literal('return'),
      note,
      confirmed: T.Literal(true),
      comment: T.String({ minLength: 1, maxLength: 1800 }),
    },
    plain
  ),
]);
export const reviewSchema = T.Object(
  {
    ...target,
    step: T.Union([step, T.Literal('return')]),
    number: T.Integer({ minimum: 1 }),
    at: T.Integer({ minimum: 1 }),
    design: token,
    annotation: T.Optional(T.String({ maxLength: 1800 })),
    note: T.Optional(note),
  },
  plain
);
export type DesignRecord = Static<typeof reviewSchema>;
export type ReviewInstruction = Static<typeof instruction>;
export function parseReview(input: unknown): ReviewInstruction | null {
  return Value.Check(instruction, input) ? input : null;
}
