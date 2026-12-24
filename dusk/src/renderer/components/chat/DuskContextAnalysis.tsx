import type { MindRow } from '@shared/mind';
import type { ContextOccupancy, SessionUsageTotals } from '@shared/types/agent';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  ChartPie,
  CircleCheck,
  Database,
  Hash,
  Layers3,
  Minimize2,
  Route,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { RecallPanel, SegmentPanel } from '../mind/MindContext';
import { MindTrace } from '../mind/MindTrace';
import { useMind } from '../mind/useMind';
import '../mind/mind.css';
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
import { ContextMap } from './DuskContextMap';
import './duskContextAnalysis.css';

const number = new Intl.NumberFormat('zh-CN');

const pages = [
  ['window', '窗口占用', ChartPie],
  ['trace', '来源图', Route],
  ['segments', '分段压缩', Layers3],
  ['recall', '原文召回', Hash],
] as const;
type Page = (typeof pages)[number][0];
export function DuskContextAnalysis({
  conversationId,
  onQuote,
}: {
  conversationId: string;
  onQuote?: (rows: MindRow[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState<Page>('window');
  return (
    <Dialog open={open} onOpenChange={setOpen}>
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
        className={`dusk-roster-popup dusk-context-analysis ${page === 'trace' ? 'sm:max-w-[1190px]' : 'sm:max-w-[946px]'}`}
        showCloseButton={false}
      >
        {open && (
          <SessionContext
            key={conversationId}
            conversationId={conversationId}
            page={page}
            setPage={setPage}
            quote={(rows) => {
              onQuote?.(rows);
              setOpen(false);
            }}
          />
        )}
      </DialogPopup>
    </Dialog>
  );
}

function SessionContext({
  conversationId,
  page,
  setPage,
  quote,
}: {
  conversationId: string;
  page: Page;
  setPage: (p: Page) => void;
  quote: (rows: MindRow[]) => void;
}) {
  const conversation = useSessionsStore((state) => state.conversations[conversationId]);
  const occupancy = conversation?.occupancy;
  const usage = conversation?.usageTotals;
  const { data, run, error, waiting } = useMind(conversationId, page !== 'window');
  const [target, focus] = useState<MindRow>();
  const running = conversation?.status === 'running';
  const wasRunning = useRef(running);
  useEffect(() => {
    if (wasRunning.current && !running && page !== 'window') void run({ op: 'read' });
    wasRunning.current = running;
  }, [running, page, run]);
  const locate = (r: MindRow) => {
    focus(r);
    setPage('trace');
  };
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
          <div className="dm dm-tabs ml-auto" role="group" aria-label="上下文视图">
            {pages.map(([key, name, Icon]) => (
              <button
                type="button"
                aria-pressed={page === key}
                key={key}
                onClick={() => setPage(key)}
              >
                <Icon />
                {name}
              </button>
            ))}
          </div>
          <ContextClose />
        </div>
      </DialogHeader>
      <DialogPanel className="px-6 pb-5 pt-2 sm:px-8">
        {page !== 'window' ? (
          <>
            {error && (
              <p role="alert" className="my-2 text-sm text-destructive">
                {error}{' '}
                <button type="button" onClick={() => void run({ op: 'read' })}>
                  刷新
                </button>
              </p>
            )}
            {data ? (
              page === 'trace' ? (
                <MindTrace
                  id={conversationId}
                  data={data}
                  initial={target?.no}
                  onQuote={quote}
                  onSegment={(key) => {
                    focus(data.rows.find((r) => r.group === key));
                    setPage('segments');
                  }}
                  onRead={(row) => {
                    focus(row);
                    setPage('recall');
                  }}
                  onWindow={() => setPage('window')}
                />
              ) : page === 'recall' ? (
                <RecallPanel data={data} initial={target?.no} locate={locate} onQuote={quote} />
              ) : (
                <SegmentPanel
                  data={data}
                  initial={target?.group}
                  run={run}
                  waiting={waiting}
                  locate={locate}
                />
              )
            ) : (
              !error && <p role="status">正在读取当前分支…</p>
            )}
          </>
        ) : occupancy ? (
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
      {page === 'window' && (
        <CompactionFooter conversation={conversation} conversationId={conversationId} />
      )}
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
  return (
    <>
      <ContextMap occupancy={occupancy} />
      {occupancy.compactedMessageCount > 0 && (
        <p className="dusk-context-muted mt-3 text-xs">
          {number.format(occupancy.compactedMessageCount)} 条较早消息已纳入摘要。
          {occupancy.compactionModelMismatch ? '当前摘要由其他模型生成。' : ''}
        </p>
      )}
      {occupancy.compactedMessageCount === 0 && occupancy.compactionModelMismatch && (
        <p className="dusk-context-muted mt-3 text-xs">当前摘要由其他模型生成。</p>
      )}
      <ModelUsage usage={usage} />
    </>
  );
}

function ModelUsage({ usage }: { usage?: SessionUsageTotals }) {
  const entries = [
    ['累计输入', usage?.inputTokens, 'Token', ArrowDownToLine],
    ['累计输出', usage?.outputTokens, 'Token', ArrowUpFromLine],
    ['缓存命中', usage?.cacheHitPercent, '%', Database],
  ] as const;
  return (
    <section
      aria-label="累计模型用量"
      className="dusk-context-usage mt-4 flex flex-wrap items-center gap-3 pt-3"
    >
      <h3 className="text-xs font-semibold">累计模型用量</h3>
      <dl className="flex flex-1 flex-wrap justify-between gap-2 sm:ml-6">
        {entries.map(([label, value, unit, Icon]) => (
          <div key={label} className="flex items-center gap-2 whitespace-nowrap">
            <dt className="dusk-context-muted flex items-center gap-1.5 text-xs">
              <Icon className="size-3.5" aria-hidden="true" />
              {label}
            </dt>
            <dd className="text-xs font-semibold tabular-nums">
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
    !conversation ||
    (!conversation.started && !conversation.sessionFile) ||
    conversation.spawning ||
    conversation.worktreeMissing ||
    conversation.workspaceMigrating ||
    conversation.rewinding ||
    conversation.restoringFiles ||
    conversation.archived ||
    conversation.historyOnly ||
    (!occupancy?.used && !conversation.sessionFile);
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
                    : !conversation?.started
                      ? '唤醒会话后执行整窗压缩，不发送新消息。'
                      : '整窗压缩会覆盖早期片段。只压缩指定内容请使用「分段压缩」。';
  const label =
    phase === 'queued'
      ? '压缩已排队'
      : phase === 'running'
        ? '压缩中…'
        : waiting
          ? '提交中…'
          : conversation?.sessionFile && !conversation.started
            ? '唤醒并压缩'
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
        .compact(conversationId, undefined, { quiet: true, wake: true });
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
