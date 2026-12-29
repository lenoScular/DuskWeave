import { type TeamNote, type TeamRequest, type TeamSnapshot, teamKinds } from '@shared/teamMemory';
import {
  Check,
  MoonStar,
  Plus,
  RefreshCw,
  Square,
  SquareCheck,
  UserRound,
  UsersRound,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

type Edit = Pick<TeamNote, 'kind' | 'text'> & { key?: string };

/** 只在用户进入此页时读取；不放进会话 store，也不缓存到最近标签。 */
export function TeamMemoryPanel({ id, run }: { id: string; run?: string }) {
  const [data, setData] = useState<TeamSnapshot>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [openingRun] = useState(run);
  const [party, setParty] = useState('');
  const [member, setMember] = useState('');
  const [edit, setEdit] = useState<Edit>();
  const [forget, setForget] = useState('');
  const [keys, setKeys] = useState<string[]>();
  const editor = useRef<HTMLDivElement>(null);
  const serial = useRef(0);
  useEffect(() => {
    if (edit?.key) editor.current?.scrollIntoView?.({ block: 'nearest' });
  }, [edit?.key]);
  const send = useCallback(async (req: TeamRequest) => {
    const ticket = ++serial.current;
    setBusy(true);
    setMessage('');
    try {
      const result = await window.electronAPI.agent.teamMemory(req);
      if (ticket !== serial.current) return;
      if (!result.ok) {
        if (req.op === 'read') setData(undefined);
        setMessage(result.error);
        return;
      }
      setData(result.value);
      setEdit(undefined);
      setKeys(undefined);
      setForget('');
      if (req.op === 'save') setMessage('已发布，下次派单时按需带入。');
      if (req.op === 'dream') setMessage('已生成建议，请逐条审阅。');
      if (req.op === 'forget') setMessage('已移除，不再带入新工单。');
    } catch {
      if (ticket !== serial.current) return;
      if (req.op === 'read') setData(undefined);
      setMessage('无法访问协作记忆，请在本机桌面端打开。');
    } finally {
      if (ticket === serial.current) setBusy(false);
    }
  }, []);
  const refresh = useCallback(() => void send({ op: 'read', id }), [send, id]);
  useEffect(refresh, [refresh]);
  // 来源删除、移出本项目或同名模型换服务商时，不等用户手动刷新才撤下旧资料。
  useEffect(
    () =>
      window.electronAPI.sourceAuthority.onChanged(({ conversations }) => {
        const here = conversations.find((c) => c.conversationId === id && c.lifecycle !== 'ended');
        if (
          data &&
          here?.projectId === data.project &&
          here.selection?.providerId === data.provider &&
          here.selection.modelId === data.model
        ) {
          const live = new Set(
            conversations
              .filter((c) => c.projectId === data.project && c.lifecycle !== 'ended')
              .map((c) => c.conversationId)
          );
          const lost = data.items.filter((i) => !live.has(i.source));
          if (!lost.length) return;
          if (!busy) {
            setData({ ...data, items: data.items.filter((i) => live.has(i.source)) });
            if (lost.some((i) => i.id === edit?.key)) setEdit(undefined);
            if (lost.some((i) => i.id === forget)) setForget('');
            if (lost.some((i) => keys?.includes(i.id))) setKeys(undefined);
            return;
          }
        }
        setData(undefined);
        setEdit(undefined);
        setForget('');
        setKeys(undefined);
        refresh();
      }),
    [busy, data, edit?.key, forget, id, keys, refresh]
  );
  const selected = party || (openingRun && data?.items.find((i) => i.run === openingRun)?.cluster);
  const cluster = data?.clusters.find((c) => c.id === selected) ?? data?.clusters[0];
  const person = cluster?.members.find((m) => m.id === member);
  const entries = data?.items.filter((i) => i.cluster === cluster?.id) ?? [];
  const notes = entries.filter((i) => i.member === person?.id);
  const drafts = notes.filter((i) => i.draft);
  const published = notes.filter((i) => !i.draft);
  const candidates = drafts.filter((i) => !i.suggestion);
  const owner = person ? `${person.name} · 个人` : '集群共享';
  const active = busy || !!edit || !!keys || !!forget;
  const editing = notes.find((i) => i.id === edit?.key);
  const count = (who?: string) => entries.filter((i) => i.member === who && i.draft).length;
  return (
    <section className="dm dm-work p-4" aria-label="协作记忆">
      <div className="dm-row">
        <h3>
          {person ? <UserRound /> : <UsersRound />}
          {owner}
        </h3>
        <button
          type="button"
          className="ml-auto"
          aria-label="刷新协作记忆"
          disabled={active}
          onClick={refresh}
        >
          <RefreshCw />
          刷新
        </button>
      </div>
      <p role="status" className="dm-note">
        {busy
          ? '正在处理…'
          : message ||
            (data?.clusters.length === 0
              ? '先在「在场伙伴」邀请一个集群。'
              : '限本项目、同一服务商。只有发布的内容才会带入新工单。')}
      </p>
      {data && cluster && (
        <>
          <div className="dm-row">
            <select
              className="dm-field flex-1"
              aria-label="记忆所属集群"
              disabled={active}
              value={cluster.id}
              onChange={(e) => {
                setParty(e.target.value);
                setMember('');
                setMessage('');
              }}
            >
              {data.clusters.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <select
              className="dm-field flex-1"
              aria-label="记忆可见范围"
              disabled={active}
              value={person?.id ?? ''}
              onChange={(e) => {
                setParty(cluster.id);
                setMember(e.target.value);
                setMessage('');
              }}
            >
              <option value="">共享{count() ? ` · ${count()} 待审` : ''}</option>
              {cluster.members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                  {count(m.id) ? ` · ${count(m.id)} 待审` : ''}
                </option>
              ))}
            </select>
          </div>
          <p className="dm-note">
            {person
              ? `只给${person.name}派单时使用，不随分工发给其他成员。`
              : '同一集群的工单和验收共用。个人经验请先选择成员。'}
          </p>
          <div className="dm-row">
            <button
              type="button"
              className="dm-btn"
              disabled={active}
              onClick={() => setEdit({ kind: person ? 'lesson' : 'rule', text: '' })}
            >
              <Plus />
              记一条
            </button>
            {!!candidates.length && (
              <button
                type="button"
                className="ml-auto"
                disabled={active}
                onClick={() => setKeys(candidates.map((i) => i.id))}
              >
                <MoonStar />
                AI 整理
              </button>
            )}
          </div>
          {keys && (
            <div className="dm-box mt-3">
              仅将「{owner}」勾选的草稿发送给当前会话模型 {data.model}
              ，会消耗额度。结果仍需审阅。
              <div className="dm-scroll mt-2">
                {candidates.map((note) => {
                  const selected = keys.includes(note.id);
                  return (
                    <button
                      type="button"
                      key={note.id}
                      role="checkbox"
                      aria-checked={selected}
                      className="mb-2 text-left"
                      disabled={busy}
                      onClick={() =>
                        setKeys(
                          selected ? keys.filter((key) => key !== note.id) : [...keys, note.id]
                        )
                      }
                    >
                      {selected ? <SquareCheck /> : <Square />}
                      {note.text}
                    </button>
                  );
                })}
              </div>
              <div className="dm-row mt-2">
                <button type="button" disabled={busy} onClick={() => setKeys(undefined)}>
                  取消
                </button>
                <button
                  className="dm-main ml-auto"
                  type="button"
                  disabled={busy || !keys.length}
                  onClick={() => void send({ id, op: 'dream', scope: data.scope, keys })}
                >
                  确认整理 {keys.length} 条
                </button>
              </div>
            </div>
          )}
          {edit && (
            <div className="dm-box mt-3" ref={editor}>
              <div className="dm-row">
                <select
                  className="dm-field"
                  disabled={busy}
                  aria-label="记忆类别"
                  value={edit.kind}
                  onChange={(e) => {
                    const kind = Object.keys(teamKinds).find(
                      (k): k is TeamNote['kind'] => k === e.target.value
                    );
                    if (kind) setEdit({ ...edit, kind });
                  }}
                >
                  {Object.entries(teamKinds).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
                <small>{edit.text.length}/400</small>
              </div>
              {editing?.suggestion && (
                <p className="dm-content">
                  <small>原稿 · </small>
                  {editing.text}
                </p>
              )}
              <textarea
                className="dm-field mt-2"
                rows={4}
                aria-label="协作记忆内容"
                placeholder="记录更正、经验或待办，不要填写密钥。"
                maxLength={400}
                disabled={busy}
                value={edit.text}
                onChange={(e) => setEdit({ ...edit, text: e.target.value })}
              />
              <div className="dm-row mt-2">
                <button type="button" disabled={busy} onClick={() => setEdit(undefined)}>
                  取消
                </button>
                {editing?.suggestion && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setEdit({ ...edit, text: editing.text })}
                  >
                    用原稿
                  </button>
                )}
                <button
                  type="button"
                  className="dm-main ml-auto"
                  disabled={busy || !edit.text.trim()}
                  onClick={() =>
                    void send({
                      op: 'save',
                      id,
                      scope: data.scope,
                      cluster: cluster.id,
                      ...(person ? { member: person.id } : {}),
                      ...edit,
                    })
                  }
                >
                  <Check />
                  确认发布
                </button>
              </div>
            </div>
          )}
          {!notes.length && (
            <p className="dm-note">
              还没有记录。任务通过验收后会在本机生成短记草稿，也可以手动添加。
            </p>
          )}
          {[drafts, published].map(
            (list, index) =>
              !!list.length && (
                <div className="dm-rule" key={index === 0 ? 'draft' : 'active'}>
                  <h3>
                    {index === 0 ? '待审阅' : '已发布'}
                    <span className="dm-pill">{list.length}</span>
                  </h3>
                  {list.map((note) => (
                    <article className="dm-box mt-2" key={note.id}>
                      <small>
                        {teamKinds[note.kind]} ·{' '}
                        {note.source === id ? '本会话' : `会话 ${note.source.slice(0, 8)}`} ·{' '}
                        {new Date(note.at).toLocaleDateString()}
                      </small>
                      {note.run && <small className="block">工单 {note.run.slice(0, 8)}</small>}
                      <p className="dm-content">{note.text}</p>
                      {note.suggestion && (
                        <p className="dm-content">
                          <small>整理建议 · </small>
                          {note.suggestion}
                        </p>
                      )}
                      <div className="dm-row">
                        {forget === note.id ? (
                          <>
                            <button type="button" disabled={busy} onClick={() => setForget('')}>
                              取消
                            </button>
                            <button
                              type="button"
                              className="ml-auto"
                              disabled={busy}
                              onClick={() =>
                                void send({ id, op: 'forget', scope: data.scope, key: note.id })
                              }
                            >
                              确认遗忘
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={active}
                              onClick={() => setForget(note.id)}
                            >
                              {note.draft ? '丢弃' : '遗忘'}
                            </button>
                            <button
                              type="button"
                              className="dm-btn ml-auto"
                              disabled={active}
                              onClick={() =>
                                setEdit({
                                  key: note.id,
                                  kind: note.kind,
                                  text: note.suggestion ?? note.text,
                                })
                              }
                            >
                              {note.draft ? '审阅' : '修改'}
                            </button>
                          </>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )
          )}
        </>
      )}
    </section>
  );
}
