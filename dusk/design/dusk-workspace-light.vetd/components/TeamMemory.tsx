import { createContext, useContext, useState, type ReactNode } from 'react';
import { Check, ChevronLeft, MoonStar, Plus, UserRound, UsersRound } from 'lucide-react';
import { cardsFor, initialCards, revise, type Card, type Scope } from './collaboration';
import './teamMemory.css';

const useShelf = () => useState(initialCards);
const Shelf = createContext<ReturnType<typeof useShelf> | null>(null);

// 一次预览内共享。关闭页签不删记录，重载画板还原样本。没有 IPC、模型请求或浏览器持久化。
export function MemoryPreview({ children }: { children: ReactNode }) {
  return <Shelf.Provider value={useShelf()}>{children}</Shelf.Provider>;
}
export function useCards() {
  const shelf = useContext(Shelf);
  if (!shelf) throw new Error('记忆示例未加载');
  return shelf;
}

type Choice = { id: string; name: string };
type Props = {
  project: string | null;
  provider?: string;
  model?: string;
  groups: (Choice & { members: Choice[] })[];
  source: string;
  sessions: Choice[];
};

export function TeamMemory(props: Props) {
  const { project, provider, groups } = props;
  const issue = !project ? '临时会话不使用协作记忆。' : !groups.length ? '先在「在场伙伴」邀请一个集群。' : !provider ? '请先选择对话模型。' : '';
  if (issue) return <p className="tm-empty">{issue}</p>;
  return <Notebook key={JSON.stringify([project, provider, props.model, props.source])} {...props} />;
}

type Action =
  | { type: 'edit'; id?: string; text: string; kind: string }
  | { type: 'forget'; id: string }
  | { type: 'organize'; ids: string[] };
const kinds = ['约定与纠正', '经验', '交付', '待办'];
function Notebook({ project, provider, groups, model, source, sessions }: Props) {
  const [items, update] = useCards();
  const [groupId, switchGroup] = useState('design');
  const group = groups.find(g => g.id === groupId) ?? groups[0];
  const [memberId, switchMember] = useState('');
  const person = group.members.find(m => m.id === memberId);
  const [action, setAction] = useState<Action>();
  const [notice, notify] = useState('');
  const scope: Scope = { project: project!, provider: provider!, cluster: group.id, member: person?.id ?? '' };
  const scoped = cardsFor(items, scope);
  const drafts = scoped.filter(i => i.draft);
  const ready = scoped.filter(i => !i.draft);
  const candidates = drafts.filter(i => !i.suggestion);
  const current = action && 'id' in action ? scoped.find(i => i.id === action.id) : undefined;
  const count = (member: string) => cardsFor(items, { ...scope, member }).filter(i => i.draft).length;
  const label = (member: string, title: string) => count(member) ? `${title} · ${count(member)} 待审` : title;
  const save = (op: Parameters<typeof revise>[2], message: string) => {
    update(all => revise(all, scope, op));
    notify(message);
    setAction(undefined);
  };
  const edit = (note?: Card) => {
    setAction({ type: 'edit', id: note?.id, text: note?.suggestion ?? note?.text ?? '', kind: note?.kind ?? (person ? '经验' : '约定与纠正') });
    notify('');
  };
  return (
    <section className="tm-notebook" aria-label="协作记忆">
      <header>
        {person ? <UserRound /> : <UsersRound />}
        <strong>{person ? `${person.name} · 个人` : '集群共享'}</strong>
        <span className="tm-tag">演示 · 不计费</span>
      </header>
      <div className="tm-scope">
        <select aria-label="记忆所属集群" disabled={!!action} value={group.id} onChange={e => { switchGroup(e.target.value); switchMember(''); notify(''); }}>
          {groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select>
        <select aria-label="记忆可见范围" disabled={!!action} value={scope.member} onChange={e => { switchMember(e.target.value); notify(''); }}>
          <option value="">{label('', '共享')}</option>
          {group.members.map(m => <option value={m.id} key={m.id}>{label(m.id, m.name)}</option>)}
        </select>
      </div>
      <p className="tm-caption">限本项目、同一服务商。{person ? `发布后仅随${person.name}的工单带入。` : '发布后可用于本集群的工单和验收。'}</p>
      {action ? (
        <div className="tm-editor">
          <button className="tm-cancel" onClick={() => setAction(undefined)}><ChevronLeft />取消</button>
          {action.type === 'organize' ? <>
            <strong>勾选要整理的短记</strong>
            <p>正式版将选中的草稿发送给 {model}，会消耗额度。这里只演示建议，仍需逐条确认。</p>
            {candidates.map(i => <label key={i.id}>
              <input type="checkbox" checked={action.ids.includes(i.id)} onChange={e => setAction({ type: 'organize', ids: e.target.checked ? [...action.ids, i.id] : action.ids.filter(id => id !== i.id) })} />
              {i.text}
            </label>)}
            <button className="tm-main" disabled={!action.ids.length} onClick={() => save({ op: 'organize', ids: action.ids }, '已生成建议，原稿未改动。')}>确认整理 {action.ids.length} 条</button>
          </> : action.type === 'edit' ? <>
            <strong>{current ? (current.draft ? '审阅草稿' : '修改记忆') : '记一条'}</strong>
            {current && <p>原文 · {current.text}</p>}
            {current?.suggestion && <button onClick={() => setAction({ ...action, text: current.text })}>用原稿</button>}
            <select aria-label="记忆类别" value={action.kind} onChange={e => setAction({ ...action, kind: e.target.value })}>
              {kinds.map(k => <option key={k}>{k}</option>)}
            </select>
            <textarea aria-label="协作记忆内容" placeholder="写下下次仍要遵循的约定，不要填写密钥。" value={action.text} maxLength={400} rows={4} onChange={e => setAction({ ...action, text: e.target.value })} />
            <footer><small>{action.text.length}/400</small><button className="tm-main" disabled={!action.text.trim()} onClick={() => save({ op: 'publish', id: action.id ?? crypto.randomUUID(), text: action.text, kind: action.kind, source }, '已发布，下次派单时按需带入。')}><Check />确认发布</button></footer>
          </> : current && <>
            <strong>{current.draft ? '丢弃这条草稿？' : '遗忘这条记忆？'}</strong>
            <p>{current.text}</p>
            <small>不再带入新工单，不修改原稿和已发送的消息。</small>
            <button className="tm-main" onClick={() => save({ op: 'forget', id: current.id }, '已移除。')}>{current.draft ? '确认丢弃' : '确认遗忘'}</button>
          </>}
        </div>
      ) : <>
        <div className="tm-toolbar">
          <button onClick={() => edit()}><Plus />记一条</button>
          {!!candidates.length && <button onClick={() => setAction({ type: 'organize', ids: candidates.map(i => i.id) })}><MoonStar />AI 整理</button>}
        </div>
        {notice && <p className="tm-status" role="status"><Check />{notice}</p>}
        {!scoped.length && <p className="tm-caption">还没有记录。任务通过验收后，可在这里审阅本机生成的短记。</p>}
        {[drafts, ready].map((list, index) => !!list.length && <section key={index ? 'published' : 'drafts'}>
          <h3>{index ? '已发布' : '待审阅'} <span>{list.length}</span></h3>
          {list.map(i => <article key={i.id} data-record={i.id} data-draft={i.draft}>
            <small>{i.kind}　·　{source === i.source ? '本会话' : sessions.find(s => s.id === i.source)?.name ?? '同项目会话'}</small>
            <p>{i.text}</p>
            {i.suggestion && <p className="tm-suggestion">整理建议 · {i.suggestion}</p>}
            <footer>
              <button onClick={() => setAction({ type: 'forget', id: i.id })}>{i.draft ? '丢弃' : '遗忘'}</button>
              <button onClick={() => edit(i)}>{i.draft ? '审阅' : '修改'}</button>
            </footer>
          </article>)}
        </section>)}
      </>}
    </section>
  );
}
