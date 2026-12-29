import { type DesignRecord, type ReviewInstruction, reviewSchema } from '@shared/designReview';
import { latestFlows } from '@shared/duskFlow';
import type { AgentSessionCustomEntry } from '@shared/types/agent';
import { isVettaDesignId } from '@shared/vettaDesign';
import { type ComponentProps, useEffect, useState } from 'react';
import { Value } from 'typebox/value';
import type { DuskVettaHost } from '../../../../vendor/open-vetta-design/DuskVettaHost.jsx';

type Props = Parameters<NonNullable<ComponentProps<typeof DuskVettaHost>['renderReview']>>[0] & {
  entries: readonly AgentSessionCustomEntry[];
  onTask: (run: string, member: string) => void;
  working: boolean;
};
const steps = { submit: '已提交 · 等待验收', return: '已发起返修', accept: '用户已验收' };

export function DesignReview({ lease, notes, entries, onTask, working }: Props) {
  const [bound, bind] = useState('');
  const [pin, choose] = useState('');
  const [snapshot, save] = useState<{ version: string; records: DesignRecord[] }>();
  const [items, update] = useState(notes.notes);
  const [busy, setBusy] = useState(false);
  const [notice, notify] = useState('');
  const [confirm, ask] = useState('');
  useEffect(() => {
    const sub = notes.on(() => {
      update(notes.notes);
      ask('');
    });
    return () => sub.dispose();
  }, [notes]);
  const choices = latestFlows(entries).flatMap((e) =>
    e.flow.jobs
      .filter((j) => !j.optional && j.status === 'ready_for_review')
      .map((j) => ({
        run: e.flow.runId,
        member: j.memberId,
        key: `${e.flow.runId}/${j.memberId}`,
        title: `${e.cluster} · ${j.name} · ${j.task.slice(0, 65)}`,
      }))
  );
  const target = choices.find((c) => c.key === bound);
  const history =
    snapshot?.records.filter((r) => r.run === target?.run && r.member === target?.member) ?? [];
  const current = history[0];
  const version = snapshot?.version;
  const submitted = current && current.version === version && current.step === 'submit';
  const notesHere = items.flatMap((n) => {
    const a = n.anchor;
    const text = n.messages.at(-1);
    if (a.kind === 'free' || text?.author !== 'user' || !text.text.trim()) return [];
    const position = `${a.frameId} (${Math.round(a.fx)},${Math.round(a.fy)}) · ${a.kind === 'element' ? a.element.domPath.slice(0, 280) : '画板'}`;
    return [{ id: n.id, position, text: text.text, comment: `${position}\n${text.text}` }];
  });
  const selected = notesHere.find((n) => n.id === pin);
  async function request(step?: ReviewInstruction['step']) {
    if (busy) return;
    let instruction: ReviewInstruction | undefined;
    if (step) {
      if (!target || !version) return;
      const key = { member: target.member, run: target.run, version };
      if (step === 'return') {
        if (!selected) return;
        if (confirm !== selected.comment) {
          ask(selected.comment);
          return;
        }
        instruction = {
          ...key,
          step,
          note: selected.id,
          comment: selected.comment,
          confirmed: true,
        };
      } else instruction = { ...key, step };
    }
    setBusy(true);
    notify('');
    ask('');
    try {
      if (step === 'return') await notes.flush();
      const result = await window.electronAPI.vettaDesign({
        action: 'review',
        lease,
        request: instruction,
      });
      if (!result.ok) {
        notify(result.error);
        return;
      }
      const state = result.value;
      if (
        !state ||
        typeof state !== 'object' ||
        !('version' in state) ||
        !isVettaDesignId(state.version) ||
        !('records' in state) ||
        !Array.isArray(state.records) ||
        !state.records.every((r) => Value.Check(reviewSchema, r))
      )
        throw Error();
      save({ version: state.version, records: state.records });
      if (step)
        notify(
          step === 'return'
            ? '已发起原负责人返修，请查看分工回执。修订后重新载入再提交。'
            : step === 'accept'
              ? '已验收，主控下轮可见。'
              : '已提交当前版本，核对画面后可验收。'
        );
    } catch {
      notify('无法核对版本与会话，请重新载入。');
    } finally {
      setBusy(false);
    }
  }
  const disabled = working || busy || !target || !version;
  return (
    <details
      className="dm max-h-[45%] shrink-0 overflow-y-auto border-b px-3 py-2 text-xs"
      onToggle={(e) => {
        if (e.currentTarget.open) void request();
      }}
    >
      <summary className="cursor-pointer font-medium">
        设计验收 · {notesHere.length} 条定点批注 {version && ` · ${version.slice(0, 8)}`}
      </summary>
      <p className="dm-note mt-2">
        先用画布的备注工具点选元素或画板。选择已提交的工单，验收仅绑定当前稿件版本。
      </p>
      <select
        className="dm-field w-full"
        aria-label="关联原任务"
        value={bound}
        disabled={busy}
        onChange={(e) => {
          bind(e.target.value);
          ask('');
          notify('');
        }}
      >
        <option value="">
          {choices.length ? '选择原任务和负责人' : '本会话暂无已交稿的集群任务'}
        </option>
        {choices.map((c) => (
          <option key={c.key} value={c.key}>
            {c.title} · {c.run.slice(0, 6)}
          </option>
        ))}
      </select>
      {target && (
        <div className="dm-row my-2 flex-wrap">
          <button type="button" onClick={() => onTask(target.run, target.member)}>
            查看原任务 ↗
          </button>
          <button
            type="button"
            className="dm-btn"
            disabled={disabled || current?.version === version}
            onClick={() => void request('submit')}
          >
            {current ? '提交修订版' : '提交 v1'}
          </button>
          <button
            type="button"
            className="dm-main"
            disabled={disabled || !submitted}
            onClick={() => void request('accept')}
          >
            验收并通知主控
          </button>
        </div>
      )}
      {!!notesHere.length && (
        <>
          <select
            className="dm-field w-full"
            aria-label="待回传的批注"
            value={pin}
            onChange={(e) => {
              choose(e.target.value);
              ask('');
            }}
          >
            <option value="">选择要回传的定点批注</option>
            {notesHere.map((n) => (
              <option key={n.id} value={n.id}>
                {n.position} · {n.text.slice(0, 60)}
              </option>
            ))}
          </select>
          {selected && (
            <>
              <p className="dm-content">{selected.comment}</p>
              <p className="dm-note">
                仅将这条意见及定位信息交给原工单负责人，发起一次新任务，会使用模型额度。
              </p>
              <button
                type="button"
                className="dm-btn"
                disabled={disabled || !submitted}
                onClick={() => void request('return')}
              >
                {confirm ? '确认派发给原负责人' : '退回修改'}
              </button>
              {confirm && (
                <button type="button" onClick={() => ask('')}>
                  取消
                </button>
              )}
            </>
          )}
        </>
      )}
      {notice && (
        <p role="status" className="dm-note mt-2">
          {notice}
        </p>
      )}
      {history.map((r) => (
        <div key={`${r.number}-${r.step}`} className="dm-rule">
          v{r.number} · {steps[r.step]} · {r.version.slice(0, 8)} ·{' '}
          {new Date(r.at).toLocaleString()}
          {r.annotation && <p className="dm-content">{r.annotation}</p>}
        </div>
      ))}
    </details>
  );
}
