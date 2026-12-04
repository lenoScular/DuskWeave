import { useShallow } from 'zustand/react/shallow';
import { DuskStamp, useDuskArtLibrary } from '@/components/app/DuskRosterArt';
import { type Conversation, useSessionsStore } from '@/stores/sessions';

function activeMember(child: Conversation | undefined, parentId: string): child is Conversation {
  return Boolean(
    child?.parentId === parentId &&
      child.child?.agentTypeKey?.startsWith('dusk:') &&
      (child.started || child.spawning) &&
      !child.ended &&
      child.status !== 'failed'
  );
}

function Member({ id, parentId }: { id: string; parentId: string }) {
  const child = useSessionsStore((state) => state.conversations[id]);
  const library = useDuskArtLibrary();
  if (!activeMember(child, parentId)) return null;
  const name = (child.coworkerName ?? child.title)
    .replace(/-[0-9a-f]{8}$/u, '')
    .replace(/（[^）]+）$/u, '');
  const tool = child.duskMemberActivity?.text;
  const text = child.pendingApprovals?.length
    ? '等待操作确认'
    : child.pendingAsks?.some((ask) => !ask.answered)
      ? '等待答复'
      : child.retry
        ? '正在重试模型请求'
        : child.compaction === 'running'
          ? '正在整理上下文'
          : child.status !== 'running' &&
              child.backgroundTasks?.some((task) => task.status === 'running')
            ? '等待后台任务完成'
            : (tool ?? (child.status === 'running' ? '正在处理分工' : '准备开始'));
  return (
    <li>
      <button
        type="button"
        className="dusk-member-live"
        title={`${name}：${text}，打开任务会话`}
        onClick={() => useSessionsStore.getState().selectTab(parentId, id)}
      >
        <DuskStamp
          card={{ id: child.child?.agentTypeKey?.slice(5) ?? '', name }}
          library={library}
        />
        <span className="dusk-member-live-copy">
          <strong>{name}</strong>
          <span>{text}</span>
        </span>
      </button>
    </li>
  );
}

export function DuskMemberActivity({ parentId }: { parentId: string }) {
  const active = useSessionsStore(
    useShallow((state) =>
      (state.conversations[parentId]?.coworkerIds ?? []).filter((id) =>
        activeMember(state.conversations[id], parentId)
      )
    )
  );
  if (!active.length) return null;
  return (
    <section className="dusk-member-live-panel" aria-label="成员工作动态">
      <h2>
        成员工作动态 <span>{active.length} 位协作中</span>
      </h2>
      <ul>
        {active.map((id) => (
          <Member key={id} id={id} parentId={parentId} />
        ))}
      </ul>
    </section>
  );
}
