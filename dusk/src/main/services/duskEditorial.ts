import type { DuskProof } from '@shared/duskFlow';
import type { DuskMemberReport } from './duskClusterReview';
import { redactSecrets } from './memory/distill';

export type Editorial = (
  memberId: string,
  input: string,
  stage: 'screen' | 'revise' | 'verify' | 'reconcile'
) => Promise<string>;
export type Proof = (proof: DuskProof) => void;

function canLocate(body: string, quote: string) {
  return (
    !!quote.trim() &&
    quote.length <= 1200 &&
    quote.trim() !== body.trim() &&
    body.includes(quote) &&
    body.indexOf(quote) === body.lastIndexOf(quote)
  );
}
export function patchQuote(body: string, quote: string, replacement: string) {
  const at = body.indexOf(quote);
  if (
    !canLocate(body, quote) ||
    !replacement.trim() ||
    replacement.trim() === quote.trim() ||
    replacement.length > Math.min(2000, quote.length * 3 + 120) ||
    redactSecrets(replacement) !== replacement
  )
    return;
  const next = body.slice(0, at) + replacement + body.slice(at + quote.length);
  return next.length <= 32000 ? next : undefined;
}

function fields(raw: string) {
  try {
    const obj: unknown = JSON.parse(raw.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1'));
    if (obj && typeof obj === 'object' && !Array.isArray(obj))
      return Object.fromEntries(Object.entries(obj)) as Record<string, unknown>;
  } catch {
    /* 不以自由文本推测通过 */
  }
  return {} as Record<string, unknown>;
}

export async function leadCheck(run: (s: string) => Promise<string>, input: string) {
  const row = fields(await run(input).catch(() => ''));
  const valid =
    (row.status === 'accepted' || row.status === 'needs_revision') &&
    Object.keys(row).length === 2 &&
    typeof row.summary === 'string' &&
    row.summary.trim() &&
    row.summary.length <= 2000;
  return {
    pass: !!valid && row.status === 'accepted',
    body:
      valid && typeof row.summary === 'string'
        ? row.summary
        : '未取得完整主控复核结果，不能视为已交付。',
  };
}

export function isProofreader(task: string) {
  return /统稿|审校|校对|审稿/.test(task);
}

/** 最终验收时发生返修，原统稿结论失效。只把该工单原本有权读取的前置稿送回复核。 */
export async function reconcileDrafts(
  member: string,
  task: string,
  inputs: { member: string; body: string }[],
  edit: Editorial
) {
  const text = JSON.stringify({ task, inputs });
  if (text.length > 64000) return;
  const response = fields(await edit(member, text, 'reconcile').catch(() => ''));
  if (
    Object.keys(response).length === 2 &&
    response.pass === true &&
    typeof response.reason === 'string' &&
    response.reason.trim() &&
    response.reason.length <= 1500
  )
    return response.reason.trim();
}

/** 只补派无工具的局部改句。只要存在未解决冲突就阻止下游沿用旧稿。 */
export async function screenDraft(
  report: DuskMemberReport,
  memberId: string,
  reviewer: string,
  task: string,
  edit: Editorial,
  proof: Proof,
  issue?: { quote: string; reason: string }
) {
  const file = report.written?.[0];
  const body = file?.content ?? report.text;
  const blocked = { ...report, status: 'unverified' as const };
  if (
    report.status !== 'ready_for_review' ||
    report.images.length ||
    (report.files?.length && !file) ||
    !body.trim() ||
    body.length > 32000 ||
    redactSecrets(body) !== body ||
    (report.written?.length ?? 0) > 1
  )
    return issue ? blocked : report;
  const log = (kind: DuskProof['kind'], body: string) => proof({ kind, memberId, body });
  const ask = async (id: string, stage: Parameters<Editorial>[2], data: object) =>
    fields(await edit(id, JSON.stringify({ task, ...data }), stage).catch(() => ''));
  const row = issue ?? (await ask(reviewer, 'screen', { body }));
  const reason =
    typeof row.reason === 'string' && row.reason.trim() && row.reason.length <= 1500
      ? row.reason
      : undefined;
  if (!issue && 'pass' in row && row.pass === true && reason && Object.keys(row).length === 2) {
    log('screening', reason);
    return report;
  }
  if (
    !reason ||
    typeof row.quote !== 'string' ||
    Object.keys(row).length !== 2 ||
    !canLocate(body, row.quote)
  ) {
    log('issue', '未收到有效的逐稿结论或原句不能唯一定位，保留原稿，待核实。');
    return blocked;
  }
  const quote = row.quote;
  log('issue', `${reason}\n原句：${quote}\n仅补派原主笔处理这处。`);
  const at = body.indexOf(quote);
  const patch = await ask(memberId, 'revise', {
    reason,
    quote,
    before: body.slice(Math.max(0, at - 480), at),
    after: body.slice(at + quote.length, at + quote.length + 480),
  });
  const revised =
    Object.keys(patch).length === 1 && typeof patch.replacement === 'string'
      ? patchQuote(body, quote, patch.replacement)
      : undefined;
  if (!revised) {
    log('recheck', '未得到有效的局部修订，未替换原稿。');
    return blocked;
  }
  if (file) {
    log('proposal', `${file.rel}\n${quote}\n→ ${patch.replacement}`);
    return blocked;
  }
  log('revision', revised);
  const result = await ask(reviewer, 'verify', { reason, quote, body: revised });
  const ok =
    Object.keys(result).length === 2 &&
    result.pass === true &&
    typeof result.reason === 'string' &&
    result.reason.trim() &&
    result.reason.length <= 1500;
  log('recheck', ok ? `通过：${result.reason}` : '复验未通过或结果无效，修订稿不是定稿。');
  return ok ? { ...report, text: revised } : blocked;
}
