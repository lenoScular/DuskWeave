import { useEffect, useRef, useState } from 'react';
import { Link,useLocation } from 'react-router';
import { useWorkspace } from '../frames/_layout';
import { primary } from './SettingsParts';

const number = (n: number) => n.toLocaleString('zh-CN');
const limit = 128000;
const groups = [
  ['系统提示', '#26b6ca', 2700, 2700, ['基础身份与环境', '会话主控', '工具使用约定', '交付与验收']],
  ['工具定义', '#ae87fc', 3900, 3900, ['桌面操控', '浏览器', '文件读写', '其他工具']],
  ['项目指令', '#dd75a9', 1480, 1480, ['AGENTS.md', '项目约定']],
  ['技能目录', '#cb9d38', 704, 704, ['项目知识', '界面验证']],
  ['对话消息', '#6094fa', 38216, 12816, ['第 38 轮', '第 37 轮', '第 36 轮', '更早 35 轮']],
  ['工具结果', '#ff884a', 21400, 5400, ['bash', 'grep', '其他调用']],
  ['读入文件', '#27ba90', 14000, 8000, ['模型目录', '配置页', '其他文件']],
] as const;

/** 设计样例：按分类总量切块。切换固定视图时，展开分类内的系统段落。 */
export function WindowMap({
  fixed = false,
  withMemory = false,
  compacted = false,
  saved = compacted ? 47400 : 0,
}: {
  fixed?: boolean;
  withMemory?: boolean;
  compacted?: boolean;
  saved?: number;
}) {
  const [view, setView] = useState(fixed ? 2 : 0);
  const [choice, setChoice] = useState(fixed ? 0 : 4);
  const [highlight, setHighlight] = useState('');
  const rows = groups.map(([name, color, before, after, parts], index) => {
    const count =
      saved === 47400
        ? after
        : before -
          (saved === 30400
            ? [0, 0, 0, 0, 16400, 10000, 4000][index]
            : saved === 17000
              ? [0, 0, 0, 0, 9000, 6000, 2000][index]
              : 0);
    if (withMemory && index === 2) {
      return {
        index,
        name: '项目记忆',
        color,
        count,
        details: [
          { part: '集群发言规则', count: 840 },
          { part: '文件打开方式', count: 640 },
        ],
      };
    }
    const portions = parts.length === 4 ? [0.42, 0.26, 0.19] : parts.length === 3 ? [0.55, 0.29] : [0.6];
    const weights = portions.map((ratio) => Math.round(count * ratio));
    weights.push(count - weights.reduce((a, b) => a + b, 0));
    return {
      index,
      name,
      color,
      count,
      details: parts.map((part, i) => ({ part: index === 4 && saved > 0 && i === 3 ? '压缩摘要' : part, count: weights[i] })),
    };
  });
  const base = rows.slice(0, 4);
  const chat = rows.slice(4);
  const sum = (list: typeof rows) => list.reduce((total, row) => total + row.count, 0);
  const total = sum(rows);
  const chosen = rows[choice];
  const pct = (n: number, of: number) => `${((n * 100) / of).toFixed(1)}%`;
  function tile(row: typeof chosen, label = row.name as string, count = row.count, small = false) {
    const title = `${row.name} · ${label === row.name ? '' : label + ' · '}${number(count)} Token`;
    return (
      <button
        type="button"
        key={label}
        aria-label={title}
        title={title}
        className="sample-tile"
        style={{ flex: count, '--tile': row.color } as React.CSSProperties}
        onClick={() => {
          setChoice(row.index);
          setHighlight(label);
        }}
      >
        {!small && (
          <>
            <strong className="truncate">{label}</strong>
            <span>{number(count)}</span>
          </>
        )}
      </button>
    );
  }
  function list(title: string, items: typeof rows) {
    return (
      <div>
        <h3 className="mb-1 font-semibold">{title}</h3>
        {items.map((row) => (
          <button
            type="button"
            key={row.name}
            onClick={() => {
              setChoice(row.index);
              setHighlight('');
            }}
            aria-pressed={choice === row.index}
            className="grid h-7 w-full grid-cols-[10px_58px_1fr_48px_44px_12px] items-center gap-2 rounded-md px-2 text-right hover:bg-raised/60 aria-pressed:bg-raised"
          >
            <span className="size-2.5 rounded-[3px]" style={{ background: row.color }} />
            <span className="text-left">{row.name}</span>
            <span className="h-1 overflow-hidden rounded bg-line/40">
              <span className="block h-full" style={{ background: row.color, width: pct(row.count, sum(items)) }} />
            </span>
            <strong>{number(row.count)}</strong>
            <span className="text-muted">{pct(row.count, view === 2 ? sum(base) : total)}</span>
            <span className="icon-[lucide--chevron-right] size-3" />
          </button>
        ))}
      </div>
    );
  }
  return (
    <div className="text-xs tabular-nums">
      <div className="grid grid-cols-[1.55fr_1fr_1fr] items-center divide-x divide-line/70 py-3 text-muted">
        <div>
          上下文窗口 · 估算
          <p className="mt-1">
            <strong className="mr-2 text-[30px] leading-8 text-primary">{Math.round((total * 100) / limit)}%</strong>
            {number(total)} / {number(limit)} Token
          </p>
        </div>
        <div className="pl-5">
          固定提示词 · 约占窗口 {pct(sum(base), limit)}
          <p className="mt-1 text-[22px] leading-8 font-semibold text-surface-foreground">{number(sum(base))}</p>
        </div>
        <div className="pl-5">
          剩余空间<p className="mt-1 text-[22px] leading-8 font-semibold text-surface-foreground">{number(limit - total)}</p>
        </div>
      </div>
      <div className="flex h-1.5 overflow-hidden rounded-full bg-line/35">
        {rows.map((row) => (
          <span key={row.name} style={{ width: pct(row.count, limit), background: row.color }} />
        ))}
      </div>
      <div className="my-3 flex items-center justify-between text-muted">
        <p>{view === 2 ? '仅展示固定提示词' : '分类占比按估算合计计算'} · 悬停查看，点击定位明细</p>
        <div className="flex rounded-lg bg-raised p-0.5">
          {['整个窗口', '仅看已用', '固定提示词'].map((label, i) => (
            <button
              key={label}
              type="button"
              className="rounded-md px-2.5 py-1 aria-pressed:bg-panel aria-pressed:font-semibold aria-pressed:text-surface-foreground aria-pressed:shadow-sm"
              aria-pressed={view === i}
              onClick={() => {
                setView(i);
                setChoice(i === 2 ? 0 : 4);
                setHighlight('');
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <section className="flex h-[clamp(152px,23vh,207px)] gap-1" aria-label="上下文占用矩形图">
        {view === 2 ? (
          base.map((row) => (
            <div className="flex min-w-0 flex-col gap-1" key={row.name} style={{ flex: row.count }}>
              {row.details.map(({ part, count }) => tile(row, part, count))}
            </div>
          ))
        ) : (
          <>
            <div className="flex min-w-0 flex-col gap-1" style={{ flex: chat[0].count }}>
              {chat[0].details.map(({ part, count }) => tile(chat[0], part, count))}
            </div>
            <div className="flex min-w-0 flex-col gap-1" style={{ flex: chat[1].count + chat[2].count }}>
              {tile(chat[1])}
              {tile(chat[2])}
            </div>
            <div className="flex min-w-0 flex-col gap-1" style={{ flex: sum(base) }}>
              {base.map((row) => tile(row, row.name, row.count, row.count < 1600))}
            </div>
            {view === 0 && (
              <div
                style={{
                  flex: limit - total,
                  background:
                    'repeating-linear-gradient(-45deg, transparent 0 6px, color-mix(in srgb, var(--color-line) 34%, transparent) 6px 7px)',
                }}
                className="rounded-lg border border-line/70 p-3 text-muted"
              >
                剩余空间
                <br />
                {number(limit - total)}
              </div>
            )}
          </>
        )}
      </section>
      <div className="mt-4 grid grid-cols-[.88fr_1.12fr] items-start gap-6">
        <div className="space-y-3">
          {list('固定提示词', base)}
          {view !== 2 && list('会话内容', chat)}
        </div>
        <section className="rounded-control bg-raised/55 p-3.5">
          <h3 className="flex justify-between font-semibold">
            {chosen.name}明细<span>{number(chosen.count)} Token</span>
          </h3>
          <p className="mt-1 mb-3 text-muted">
            {choice === 0 ? '按模型收到的系统段落拆分，不含项目指令和技能目录。' : '仅计算当前送入模型的内容。'}
          </p>
          {chosen.details.map((item) => (
            <div
              key={item.part}
              className={`grid grid-cols-[1fr_auto_56px] gap-3 rounded-md px-2 py-1.5 ${highlight === item.part ? 'bg-panel text-primary' : ''}`}
            >
              <span>{item.part}</span>
              <strong>{number(item.count)}</strong>
              <span className="text-right text-muted">{pct(item.count, chosen.count)}</span>
            </div>
          ))}
        </section>
      </div>
      <div className="mt-4 flex items-center justify-between border-t border-line/65 pt-4 text-muted">
        <strong className="text-surface-foreground">累计模型用量</strong>
        <span>累计输入　287,400 Token</span>
        <span>累计输出　23,560 Token</span>
        <span>缓存命中　46%</span>
      </div>
    </div>
  );
}

export function ComposerContext({ example }: { messageCount: number; example: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { pathname } = useLocation();
  const { session } = useWorkspace();
  const [compacted, setCompacted] = useState(false);
  useEffect(() => {
    if (pathname === '/context-map' || pathname === '/context-fixed') dialog.current?.showModal();
  }, [pathname]);
  return (
    <>
      <button
        type="button"
        aria-label="上下文分析"
        title="上下文分析"
        onClick={() => dialog.current?.showModal()}
        className="grid size-8 place-items-center rounded-control text-muted hover:bg-raised"
      >
        <span className="icon-[lucide--chart-pie] size-4" />
      </button>
      <dialog
        ref={dialog}
        aria-label="上下文分析"
        className="m-auto max-h-[calc(100%-32px)] w-[896px] overflow-hidden rounded-control border border-line/70 bg-panel text-surface-foreground shadow-xl open:flex open:flex-col backdrop:bg-scrim/55"
      >
        <div className="flex items-center justify-between px-8 pt-5 pb-2">
          <div>
            <h2 className="flex items-center gap-2 font-display text-2xl font-semibold">
              <span className="icon-[lucide--chart-pie] size-5 text-primary" />
              上下文分析
            </h2>
            <p className="mt-1 text-xs text-muted">当前会话 · {session.name}</p>
          </div>
          <button
            type="button"
            aria-label="关闭上下文分析"
            onClick={() => dialog.current?.close()}
            className="grid size-8 place-items-center rounded-control hover:bg-raised"
          >
            <span className="icon-[lucide--x] size-4" />
          </button>
        </div>
        <nav className="flex gap-5 border-b border-line/70 px-8 py-2 text-xs"><b className="text-primary">窗口占用</b><Link to="/mind-segments">分段压缩</Link><Link to="/mind-recall">原文召回</Link><Link className="ml-auto text-muted" to="/mind-error">查看失败与重试</Link></nav>
        <div className="min-h-0 overflow-y-auto px-8 pt-2 pb-5">
          {example ? (
            <WindowMap fixed={pathname === '/context-fixed'} compacted={compacted} />
          ) : (
            <p className="py-8">暂无上下文统计</p>
          )}
        </div>
        <div className="flex items-center justify-between border-t border-line/65 px-8 py-4 text-xs text-muted">
          <p role="status">
            {!example
              ? '尚无可压缩的历史。休眠会话可唤醒后压缩，不发送新消息。'
              : compacted
                ? '压缩完成 · 估算减少 47,400 Token'
                : '用摘要替代较早的对话上下文，不删除聊天记录。'}
          </p>
          <button type="button" disabled={!example || compacted} className={primary} onClick={() => setCompacted(true)}>
            <span className="icon-[lucide--minimize-2] size-4" />
            主动压缩
          </button>
        </div>
      </dialog>
    </>
  );
}
