import type { ContextPartKind } from '@shared/extensionPlugins/events';
import type { ContextOccupancy, SessionUsageTotals } from '@shared/types/agent';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  ChartPie,
  ChevronRight,
  CircleCheck,
  Database,
  FileText,
  ListChecks,
  MessagesSquare,
  Minimize2,
  Shield,
  Sparkles,
  Terminal,
  Wrench,
  X,
} from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { useI18n } from '@/i18n';
import { type Conversation, useSessionsStore } from '@/stores/sessions';
import { contextBarSegments, contextItemLabel, contextPartItems } from './contextBreakdown';
import './duskContextAnalysis.css';

const number = new Intl.NumberFormat('zh-CN');
const categories = [
  ['chat', '对话消息', MessagesSquare],
  ['results', '工具结果', Terminal],
  ['files', '读入文件', FileText],
  ['tools', '工具定义', Wrench],
  ['system', '系统提示', Shield],
  ['memory', '启用指令', ListChecks],
  ['skills', '启用技能', Sparkles],
] as const satisfies readonly [ContextPartKind, string, typeof ChartPie][];

export function DuskContextAnalysis({ conversationId }: { conversationId: string }) {
  return (
    <Dialog>
      <DialogTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            className="dusk-composer-attach"
            aria-label="上下文分析"
            title="上下文分析"
          />
        }
      >
        <ChartPie aria-hidden="true" />
      </DialogTrigger>
      <DialogPopup
        className="dusk-roster-popup dusk-context-analysis sm:max-w-[704px]"
        showCloseButton={false}
      >
        <SessionContext key={conversationId} conversationId={conversationId} />
      </DialogPopup>
    </Dialog>
  );
}

function SessionContext({ conversationId }: { conversationId: string }) {
  const conversation = useSessionsStore((state) => state.conversations[conversationId]);
  const occupancy = conversation?.occupancy;
  const usage = conversation?.usageTotals;
  return (
    <>
      <DialogHeader className="px-6 pb-2 pt-5 sm:px-8">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <DialogTitle className="dusk-context-title flex items-center gap-2 text-2xl font-semibold">
              <ChartPie className="size-5 shrink-0 text-[var(--dusk-primary)]" aria-hidden="true" />
              上下文分析
            </DialogTitle>
            <DialogDescription className="dusk-context-muted mt-1 truncate text-xs">
              当前会话{conversation?.title ? ` · ${conversation.title}` : ''}
            </DialogDescription>
          </div>
          <ContextClose />
        </div>
      </DialogHeader>
      <DialogPanel className="px-6 pb-5 pt-2 sm:px-8">
        {occupancy ? (
          <ContextMetrics occupancy={occupancy} usage={usage} />
        ) : (
          <>
            <div className="py-8">
              <ChartPie className="dusk-context-muted size-5" aria-hidden="true" />
              <h3 className="mt-2 text-sm font-semibold">暂无上下文统计</h3>
              <p className="dusk-context-muted mt-1 text-sm">
                会话运行并收到统计后，会在这里显示窗口占用和分类明细。
              </p>
            </div>
            {usage && <ModelUsage usage={usage} />}
          </>
        )}
      </DialogPanel>
      <CompactionFooter conversation={conversation} conversationId={conversationId} />
    </>
  );
}

function ContextClose() {
  return (
    <DialogClose
      render={
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="关闭上下文分析"
          className="dusk-context-muted"
        />
      }
    >
      <X className="size-4" aria-hidden="true" />
    </DialogClose>
  );
}

function ContextMetrics({
  occupancy,
  usage,
}: {
  occupancy: ContextOccupancy;
  usage?: SessionUsageTotals;
}) {
  const { t } = useI18n();
  const detailsId = useId();
  const [selected, setSelected] = useState<ContextPartKind>();
  const windowSize =
    occupancy.contextWindow && occupancy.contextWindow > 0 ? occupancy.contextWindow : undefined;
  const segments = contextBarSegments(occupancy);
  const sum = segments.reduce((total, segment) => total + segment.tokens, 0);
  const occupied = windowSize === undefined ? undefined : Math.min(1, occupancy.used / windowSize);
  const percentage = occupied === undefined ? undefined : Math.round(occupied * 100);
  const used = number.format(occupancy.used);
  const summary = `${used}${windowSize ? ` / ${number.format(windowSize)}` : ''} Token`;
  return (
    <>
      <section aria-label="上下文窗口" className="dusk-context-meter px-5 py-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold">上下文窗口占用</h3>
            <p className="mt-1 flex flex-wrap items-baseline gap-x-3">
              <strong
                className="dusk-context-title text-5xl font-semibold leading-none text-[var(--dusk-primary)] tabular-nums"
                data-context-percent
              >
                {percentage === undefined ? used : `${percentage}%`}
              </strong>
              <span className="dusk-context-muted text-sm tabular-nums">
                {percentage === undefined ? 'Token · 容量未知' : summary}
                {occupancy.estimated ? ' · 估算' : ''}
              </span>
            </p>
          </div>
          {windowSize !== undefined && (
            <div className="pb-1 text-right">
              <p className="dusk-context-muted text-xs">剩余空间</p>
              <p className="mt-1 text-sm font-semibold tabular-nums">
                {number.format(Math.max(0, windowSize - occupancy.used))} Token
              </p>
            </div>
          )}
        </div>
        {occupied !== undefined && (
          <div
            role="meter"
            aria-label="上下文占用比例"
            aria-valuenow={Math.min(occupancy.used, windowSize!)}
            aria-valuemax={windowSize}
            aria-valuemin={0}
            aria-valuetext={summary}
            className="dusk-context-track mt-4 flex h-2 overflow-hidden rounded-full"
          >
            {sum > 0 ? (
              categories.map(([kind, label]) => {
                const tokens = segments.find((segment) => segment.kind === kind)?.tokens ?? 0;
                return (
                  tokens > 0 && (
                    <span
                      key={kind}
                      data-context-kind={kind}
                      title={`${label}：${number.format(tokens)} Token（估算）`}
                      className="dusk-context-fill"
                      style={{ width: `${(100 * occupied * tokens) / sum}%` }}
                    />
                  )
                );
              })
            ) : (
              <span
                className="dusk-context-fill"
                data-context-kind="chat"
                style={{ width: `${occupied * 100}%` }}
              />
            )}
          </div>
        )}
        {occupancy.compactedMessageCount > 0 && (
          <p className="dusk-context-muted mt-3 text-xs">
            {number.format(occupancy.compactedMessageCount)} 条较早消息已纳入摘要。
            {occupancy.compactionModelMismatch ? '当前摘要由其他模型生成。' : ''}
          </p>
        )}
        {occupancy.compactedMessageCount === 0 && occupancy.compactionModelMismatch && (
          <p className="dusk-context-muted mt-3 text-xs">当前摘要由其他模型生成。</p>
        )}
      </section>
      <div className="mt-6 grid gap-6 sm:grid-cols-[minmax(0,1fr)_180px]">
        <section aria-label="上下文组成">
          <h3 className="text-sm font-semibold">上下文组成</h3>
          <p className="dusk-context-muted mt-1 text-xs">Token 为估算；占比按分类合计计算。</p>
          <ul className="mt-2 space-y-0.5">
            {categories.map(([kind, label, Icon]) => {
              const tokens = segments.find((segment) => segment.kind === kind)?.tokens;
              const share = tokens !== undefined && sum > 0 ? (100 * tokens) / sum : undefined;
              const items = contextPartItems(occupancy.parts, kind);
              const expanded = items.length > 0 && selected === kind;
              const children = (
                <>
                  <Icon className="dusk-context-category-icon size-4" aria-hidden="true" />
                  <span>{label}</span>
                  <span
                    className="dusk-context-track h-1 overflow-hidden rounded-full"
                    aria-hidden="true"
                  >
                    <span
                      className="dusk-context-fill block h-full rounded-full"
                      style={{ width: `${share ?? 0}%` }}
                    />
                  </span>
                  <span className="text-right font-semibold tabular-nums">
                    {tokens === undefined ? '—' : number.format(tokens)}
                  </span>
                  <span className="dusk-context-muted text-right tabular-nums">
                    {share === undefined ? '—' : `${Math.round(share)}%`}
                  </span>
                  <ChevronRight
                    className={`dusk-context-muted size-3 ${items.length === 0 ? 'invisible' : expanded ? 'rotate-90' : ''}`}
                    aria-hidden="true"
                  />
                </>
              );
              const rowClass =
                'grid min-h-8 w-full grid-cols-[16px_64px_minmax(0,1fr)_max-content_32px_12px] items-center gap-2 px-1 text-left text-xs';
              return (
                <li key={kind} data-context-kind={kind}>
                  {items.length ? (
                    <button
                      type="button"
                      className={`${rowClass} dusk-context-row`}
                      aria-expanded={expanded}
                      aria-controls={expanded ? `${detailsId}-${kind}` : undefined}
                      onClick={() => setSelected(expanded ? undefined : kind)}
                    >
                      {children}
                    </button>
                  ) : (
                    <div className={rowClass}>{children}</div>
                  )}
                  {expanded && (
                    <ul
                      id={`${detailsId}-${kind}`}
                      aria-label={`${label}明细`}
                      className="dusk-context-muted mb-1 ml-7 space-y-1 px-1 py-1 text-xs"
                    >
                      {items.map((item) => {
                        const value = contextItemLabel(item);
                        const name = 'raw' in value ? value.raw : t(value.key, value.vars);
                        return (
                          <li
                            key={`${item.tag}-${item.name}`}
                            className="flex items-center justify-between gap-3"
                          >
                            <span className="min-w-0 break-all">{name}</span>
                            <span className="shrink-0 tabular-nums">
                              {number.format(item.tokens)}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
        <ModelUsage usage={usage} bordered />
      </div>
    </>
  );
}

function ModelUsage({ usage, bordered }: { usage?: SessionUsageTotals; bordered?: boolean }) {
  const entries = [
    ['累计输入', usage?.inputTokens, 'Token', ArrowDownToLine],
    ['累计输出', usage?.outputTokens, 'Token', ArrowUpFromLine],
    ['缓存命中', usage?.cacheHitPercent, '%', Database],
  ] as const;
  return (
    <section aria-label="累计模型用量" className={bordered ? 'dusk-context-usage sm:pl-5' : ''}>
      <h3 className="text-sm font-semibold">累计模型用量</h3>
      <p className="dusk-context-muted mt-1 text-xs">与窗口占用分开统计。</p>
      <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-1 sm:gap-4">
        {entries.map(([label, value, unit, Icon]) => (
          <div key={label}>
            <dt className="dusk-context-muted flex items-center gap-1.5 text-xs">
              <Icon className="size-3.5" aria-hidden="true" />
              {label}
            </dt>
            <dd className="mt-1 text-sm font-semibold tabular-nums">
              {value === undefined ? '暂无数据' : number.format(value)}
              {value !== undefined &&
                (unit === '%' ? (
                  '%'
                ) : (
                  <small className="dusk-context-muted ml-1 text-xs font-normal">{unit}</small>
                ))}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

type Attempt = {
  previous: Conversation['compactionResult'];
  before?: number;
  previousEntry?: string;
};

function CompactionFooter({
  conversation,
  conversationId,
}: {
  conversation?: Conversation;
  conversationId: string;
}) {
  const { t } = useI18n();
  const [attempt, setAttempt] = useState<Attempt>();
  const [rejected, setRejected] = useState<string>();
  const requesting = useRef(false);
  const occupancy = conversation?.occupancy;
  const result = conversation?.compactionResult;
  const phase = conversation?.compaction;
  const waiting = Boolean(
    conversation?.started && attempt && result === attempt.previous && !rejected
  );
  const blocked =
    !conversation?.started ||
    conversation.workspaceMigrating ||
    conversation.rewinding ||
    conversation.restoringFiles ||
    conversation.archived ||
    conversation.historyOnly ||
    !occupancy?.used;
  const completed = !waiting && !phase && !rejected && result?.status === 'success';
  const after = occupancy?.compactionTokensAfter ?? occupancy?.used;
  const freed =
    completed &&
    attempt &&
    attempt.previousEntry !== occupancy?.compactionEntryId &&
    attempt.before !== undefined &&
    after !== undefined &&
    attempt.before > after
      ? attempt.before - after
      : undefined;
  const reason =
    phase === 'queued'
      ? '当前这一轮结束后自动压缩，不会打断回复。'
      : phase === 'running'
        ? '正在生成较早对话的摘要，聊天记录会保留。'
        : waiting
          ? '正在等待会话确认压缩请求。'
          : rejected
            ? rejected
            : result?.status === 'failed'
              ? t(result.error)
              : result?.status === 'abandoned'
                ? '压缩已取消，可以重新发起。'
                : completed
                  ? freed
                    ? `压缩完成 · 估算减少 ${number.format(freed)} Token`
                    : '压缩完成 · 聊天记录已保留。'
                  : blocked
                    ? '会话运行且有可用上下文后才能压缩。'
                    : '用摘要替代较早的对话上下文，不删除聊天记录。';
  const label =
    phase === 'queued'
      ? '压缩已排队'
      : phase === 'running'
        ? '压缩中…'
        : waiting
          ? '提交中…'
          : '主动压缩';

  async function submit() {
    if (blocked || phase || waiting || requesting.current) return;
    requesting.current = true;
    setRejected(undefined);
    setAttempt({
      previous: result,
      before: conversation?.status === 'running' ? undefined : occupancy?.used,
      previousEntry: occupancy?.compactionEntryId,
    });
    try {
      const response = await useSessionsStore
        .getState()
        .compact(conversationId, undefined, { quiet: true });
      if (!response.ok)
        setRejected(response.error ? t(response.error) : '压缩请求未受理，请重试。');
    } catch {
      setRejected('压缩请求未受理，请重试。');
    } finally {
      requesting.current = false;
    }
  }

  return (
    <div className="dusk-context-footer flex shrink-0 flex-wrap items-center justify-between gap-3 px-6 py-4 sm:px-8">
      <p
        role="status"
        className="dusk-context-muted flex max-w-sm items-center gap-2 text-xs"
        data-context-compaction
      >
        {completed && (
          <CircleCheck className="size-4 shrink-0 text-[var(--dusk-primary)]" aria-hidden="true" />
        )}
        {reason}
      </p>
      <button
        type="button"
        disabled={Boolean(blocked || phase || waiting)}
        onClick={() => void submit()}
        className="dusk-context-compress inline-flex h-9 items-center gap-2 whitespace-nowrap px-3.5 text-sm font-semibold"
      >
        <Minimize2 className="size-4" aria-hidden="true" />
        {label}
      </button>
    </div>
  );
}
