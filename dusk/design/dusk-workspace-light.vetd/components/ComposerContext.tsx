import { useId, useRef, useState } from 'react';

const LIMIT = 128_000;
const number = new Intl.NumberFormat('zh-CN');
const parts = [
  { label: '对话消息', icon: 'icon-[lucide--messages-square]', tone: 'text-primary bg-primary', before: 32_000, after: 10_000, items: ['用户消息', '助手回复'] },
  { label: '工具结果', icon: 'icon-[lucide--terminal]', tone: 'text-cool bg-cool', before: 18_400, after: 4_800, items: ['项目目录检查', '构建与测试回执'] },
  { label: '读入文件', icon: 'icon-[lucide--file-text]', tone: 'text-iris bg-iris', before: 11_600, after: 8_200, items: ['工程约定', '会话界面文件'] },
  { label: '工具定义', icon: 'icon-[lucide--wrench]', tone: 'text-pollen bg-pollen', before: 8_400, after: 8_400, items: ['读取文件', '编辑文件', '运行命令'] },
  { label: '系统提示', icon: 'icon-[lucide--shield]', tone: 'text-rose bg-rose', before: 5_200, after: 5_200, items: ['会话规则', '主控角色说明'] },
  { label: '启用指令', icon: 'icon-[lucide--list-checks]', tone: 'text-quiet bg-quiet', before: 4_400, after: 4_400, items: ['工作区指令'] },
  { label: '启用技能', icon: 'icon-[lucide--sparkles]', tone: 'text-muted bg-muted', before: 2_400, after: 2_400, items: ['项目知识', '桌面验证'] },
] as const;

const usage = [
  { label: '累计输入', value: '287,400', unit: 'Token', icon: 'icon-[lucide--arrow-down-to-line]' },
  { label: '累计输出', value: '23,560', unit: 'Token', icon: 'icon-[lucide--arrow-up-from-line]' },
  { label: '缓存命中', value: '46%', unit: '', icon: 'icon-[lucide--database]' },
] as const;

const initial = parts.reduce((sum, item) => sum + item.before, 0);

export function ComposerContext({ messageCount, example }: { messageCount: number; example: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [compressed, setCompressed] = useState(false);
  const [selected, setSelected] = useState<string>();
  const summary = `${title}-summary`;
  const rows = parts.map((part) => ({ ...part, tokens: compressed ? part.after : part.before }));
  const used = rows.reduce((sum, part) => sum + part.tokens, 0);
  const percent = Math.round((used / LIMIT) * 100);

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label="上下文分析"
        title="上下文分析"
        onClick={() => dialog.current?.showModal()}
        className="grid size-8 shrink-0 place-items-center rounded-control text-muted hover:bg-raised hover:text-primary"
      >
        <span className="icon-[lucide--chart-pie] size-4" aria-hidden="true" />
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={title}
        aria-describedby={summary}
        className="m-auto max-h-[calc(100%-32px)] w-[calc(100%-32px)] max-w-[704px] overflow-hidden rounded-control border border-line/70 bg-panel p-0 text-surface-foreground shadow-xl open:flex open:flex-col backdrop:bg-scrim/60"
      >
        <div className="flex shrink-0 items-start justify-between gap-4 px-6 pb-2 pt-5 sm:px-8">
          <div className="min-w-0">
            <h2 id={title} className="flex items-center gap-2 font-display text-2xl font-semibold">
              <span className="icon-[lucide--chart-pie] size-5 text-primary" aria-hidden="true" />
              上下文分析
            </h2>
            <p id={summary} className="mt-1 text-xs text-muted">
              {example ? '当前会话 · 示例数据，不计入实际用量' : '当前会话 · 尚无上下文用量'}
            </p>
          </div>
          <button
            type="button"
            aria-label="关闭上下文分析"
            autoFocus
            onClick={() => dialog.current?.close()}
            className="grid size-8 shrink-0 place-items-center rounded-control text-quiet hover:bg-raised hover:text-surface-foreground"
          >
            <span className="icon-[lucide--x] size-4" aria-hidden="true" />
          </button>
        </div>

        <div className="min-h-0 overflow-y-auto px-6 pb-5 pt-2 sm:px-8">
          {example ? (
            <>
              <section aria-label="上下文窗口" className="rounded-control bg-raised/65 px-5 py-4">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold">上下文窗口占用</h3>
                    <p className="mt-1 flex flex-wrap items-baseline gap-x-3" aria-live="polite">
                      <strong className="font-display text-5xl font-semibold leading-none tabular-nums text-primary" data-context-percent>{percent}%</strong>
                      <span className="text-sm tabular-nums text-muted">{number.format(used)} / {number.format(LIMIT)} Token</span>
                    </p>
                  </div>
                  <div className="pb-1 text-right">
                    <div className="text-xs text-muted">剩余空间</div>
                    <div className="mt-1 text-sm font-semibold tabular-nums">{number.format(LIMIT - used)} Token</div>
                  </div>
                </div>
                <div role="meter" aria-label="上下文占用比例" aria-valuenow={used} aria-valuemax={LIMIT} aria-valuemin={0} className="mt-4 flex h-2 w-full overflow-hidden rounded-full bg-line/40">
                  {rows.map((part) => (
                    <span key={part.label} title={`${part.label}：${number.format(part.tokens)} Token`} className={part.tone.split(' ')[1]} style={{ width: `${100 * part.tokens / LIMIT}%` }} />
                  ))}
                </div>
              </section>

              <div className="mt-6 grid gap-6 sm:grid-cols-[minmax(0,1fr)_180px]">
                <section aria-label="上下文组成">
                  <h3 className="text-sm font-semibold">上下文组成</h3>
                  <p className="mt-1 text-xs text-muted">各项 Token 为估算，比例按分类合计计算。</p>
                  <ul className="mt-2 space-y-0.5">
                    {rows.map((part) => {
                      const expanded = selected === part.label;
                      const [ink, fill] = part.tone.split(' ');
                      return (
                        <li key={part.label}>
                          <button type="button" aria-expanded={expanded} onClick={() => setSelected(expanded ? undefined : part.label)} className="grid min-h-8 w-full grid-cols-[16px_72px_minmax(0,1fr)_54px_37px_12px] items-center gap-2 rounded-control px-1 text-left text-xs hover:bg-raised/65">
                            <span className={`${part.icon} ${ink} size-4`} aria-hidden="true" />
                            <span>{part.label}</span>
                            <span className="h-1 overflow-hidden rounded-full bg-line/30" aria-hidden="true">
                              <span className={`${fill} block h-full rounded-full`} style={{ width: `${100 * part.tokens / used}%` }} />
                            </span>
                            <span className="text-right font-semibold tabular-nums">{number.format(part.tokens)}</span>
                            <span className="text-right tabular-nums text-muted">{Math.round(100 * part.tokens / used)}%</span>
                            <span className={`${expanded ? 'icon-[lucide--chevron-down]' : 'icon-[lucide--chevron-right]'} size-3 text-quiet`} aria-hidden="true" />
                          </button>
                          {expanded && (
                            <ul aria-label={`${part.label}明细`} className="mb-1 ml-7 space-y-1 px-1 pb-1 pt-1 text-xs text-muted">
                              {(compressed && part.label === '对话消息' ? ['早期对话摘要', '最近消息'] : part.items).map((item) => (
                                <li key={item}>{item}</li>
                              ))}
                            </ul>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </section>

                <section aria-label="累计模型用量" className="sm:border-l sm:border-line/60 sm:pl-5">
                  <h3 className="text-sm font-semibold">累计模型用量</h3>
                  <p className="mt-1 text-xs text-muted">与窗口占用分开统计。</p>
                  <dl className="mt-3 grid grid-cols-3 gap-3 sm:grid-cols-1 sm:gap-4">
                    {usage.map((item) => (
                      <div key={item.label}>
                        <dt className="flex items-center gap-1.5 text-xs text-muted">
                          <span className={`${item.icon} size-3.5`} aria-hidden="true" />
                          {item.label}
                        </dt>
                        <dd className="mt-1 font-semibold tabular-nums">
                          {item.value}
                          {item.unit && <small className="ml-1 text-xs font-normal text-quiet">{item.unit}</small>}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </section>
              </div>
            </>
          ) : (
            <div className="py-8">
              <span className="icon-[lucide--activity] size-5 text-quiet" aria-hidden="true" />
              <h3 className="mt-2 text-sm font-semibold">暂无模型用量</h3>
              <p className="mt-1 text-sm text-muted">当前记录 {number.format(messageCount)} 条消息。示例用量可在「桥边初会」中查看。</p>
            </div>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-line/65 px-6 py-4 sm:px-8">
          <div role="status" className="max-w-sm text-xs text-muted">
            {example && compressed ? (
              <div className="flex items-start gap-2">
                <span className="icon-[lucide--circle-check] mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                <div>
                  <strong className="font-semibold text-surface-foreground">模拟压缩完成 · 释放 {number.format(initial - used)} Token</strong>
                  <p className="mt-0.5">原聊天记录保留；累计模型用量不变。</p>
                </div>
              </div>
            ) : example ? '压缩将用摘要替代较早的对话上下文，不删除聊天记录。' : '有可压缩的会话上下文后才能使用。'}
          </div>
          <button
            type="button"
            disabled={!example || compressed}
            onClick={() => setCompressed(true)}
            className="inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-control bg-primary px-3.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:bg-raised disabled:text-quiet"
          >
            <span className="icon-[lucide--minimize-2] size-4" aria-hidden="true" />
            {compressed ? '本次已压缩' : '主动压缩'}
          </button>
        </div>
      </dialog>
    </>
  );
}
