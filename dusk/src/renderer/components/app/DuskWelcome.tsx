import { defaultDuskTeam, resolveDuskRoster } from '@shared/duskRoster';
import { projectDisplayName } from '@shared/projectName';
import {
  Archive,
  ChartNoAxesCombined,
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
  FolderPlus,
  LibraryBig,
  Loader2,
  MessageSquare,
  MessageSquareDashed,
  MessagesSquare,
  Moon,
  Plus,
  Search,
  SlidersHorizontal,
  Sun,
  Trees,
} from 'lucide-react';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import forest from '@/assets/dusk/dusk-forest.svg';
import { ChatView } from '@/components/chat/ChatView';
import {
  ContextMenu,
  ContextMenuItem,
  ContextMenuPopup,
  ContextMenuTrigger,
} from '@/components/ui/context-menu';
import { useColorScheme } from '@/hooks/useColorScheme';
import { addLocalProject } from '@/lib/importLocalProject';
import { useSessionsStore } from '@/stores/sessions';
import { archivedConversationIds, projectConversationIds } from '@/stores/sessions/pinned';
import { useSettingsStore } from '@/stores/settings';
import {
  ARCHIVED_PROJECTS_KEY,
  ARCHIVED_SESSION_ORDER_KEY,
  type OrderKey,
  PROJECT_ORDER_KEY,
  readSidebarOrder,
  sessionOrderKey,
  writeSidebarOrder,
} from '@/stores/settings/sidebarOrderStorage';
import owl from '../../../../build/icons/64x64.png';
import { DuskActivityToggle } from './DuskConversationActivity';
import { type DuskConfigTab, DuskModels } from './DuskModels';
import { DuskRecentBar } from './DuskRecentBar';
import { DuskRosterPage } from './DuskRosterPage';
import { DuskSessionActions } from './DuskSessionActions';
import { type CloseKind, closeTabs, type RecentTab, reconcileTabs } from './duskRecent';
import { UpdateButton } from './UpdateButton';
import { useDuskSidebarSort } from './useDuskSidebarSort';
import { type WindowChromeKind, WindowControls } from './WindowChrome';
import './duskWelcome.css';
import './duskLightTheme.css';

export const OPEN_DUSK_NEW_CONVERSATION = 'dusk:new-conversation';
export const OPEN_DUSK_MODELS = 'dusk:open-models';

interface DuskWelcomeProps {
  chromeKind: WindowChromeKind;
  ready?: boolean;
}

export function DuskWelcome({ chromeKind, ready = true }: DuskWelcomeProps) {
  const projects = useSettingsStore((s) => s.projects);
  const theme = useColorScheme();
  const setTheme = useSettingsStore((s) => s.setTheme);
  const scratchEnabled = useSettingsStore((s) => s.scratchSessionsEnabled);
  const defaultModel = useSettingsStore((s) => s.defaultModel);
  const order = useSessionsStore((s) => s.order);
  const activeId = useSessionsStore((s) => s.activeId);
  const conversations = useSessionsStore((s) => s.conversations);
  const [folderId, setFolderId] = useState<string>();
  const [showHome, setShowHome] = useState(false);
  const [showModels, setShowModels] = useState(false);
  const [showRoster, setShowRoster] = useState(false);

  useEffect(() => {
    const open = () => {
      setShowRoster(false);
      setShowModels(true);
    };
    window.addEventListener(OPEN_DUSK_MODELS, open);
    return () => window.removeEventListener(OPEN_DUSK_MODELS, open);
  }, []);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [query, setQuery] = useState('');
  const term = query.trim().toLocaleLowerCase();
  const [modelTab, setModelTab] = useState<DuskConfigTab | 'usage'>('chat');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  const scratch = projects.find((p) => p.kind === 'scratch');
  const { archived, orderedProjects, orderedSessions, group } = useDuskSidebarSort(
    projects,
    ready,
    setError
  );
  const selected = activeId ? conversations[activeId] : undefined;
  const active =
    !showHome && !folderId && selected && !archived.has(selected.projectId) ? selected : undefined;
  const folders = orderedProjects.filter(
    (p) => p.kind !== 'scratch' && p.kind !== 'secretary' && !archived.has(p.id)
  );
  const folder = folders.find((p) => p.id === folderId);
  const scope = folder ? projectDisplayName(folder) : '暮色工作台';
  const [recent, setRecent] = useState<RecentTab[]>([]);
  const currentId = active?.parentId ?? active?.id;
  const tabs = reconcileTabs(recent, ready ? currentId : undefined, (id) => {
    const row = conversations[id];
    if (!row || row.parentId || row.btwParentId || row.archived || archived.has(row.projectId))
      return;
    const project = projects.find((p) => p.id === row.projectId);
    if (!project || project.kind === 'secretary' || (project.kind === 'scratch' && !scratchEnabled))
      return;
    return project.id;
  });
  if (tabs !== recent) setRecent(tabs);
  const currentTab = tabs.find((t) => t.id === currentId);

  function openSession(id: string) {
    void perform(async () => {
      await useSessionsStore.getState().selectConversation(id);
      setFolderId(undefined);
      setShowHome(false);
      setShowModels(false);
      setShowRoster(false);
    }, '打开会话失败');
  }

  function closeRecent(id: string, kind: CloseKind) {
    void perform(async () => {
      const next = closeTabs(tabs, id, kind);
      if (!next.tabs.some((t) => t.id === currentId)) {
        if (next.fallback) await useSessionsStore.getState().selectConversation(next.fallback);
        else setShowHome(true);
      }
      setRecent(next.tabs);
    }, '切换会话失败');
  }

  function describe(id: string) {
    const row = conversations[id];
    const project = projects.find((p) => p.id === row?.projectId);
    const working =
      row?.spawning ||
      row?.status === 'running' ||
      row?.coworkerIds?.some((childId) => {
        const child = conversations[childId];
        return (
          child &&
          !child.ended &&
          (child.spawning ||
            child.status === 'running' ||
            child.backgroundTasks?.some((task) => task.status === 'running'))
        );
      });
    return {
      title: row?.title || '新会话',
      scope: project && project.kind !== 'scratch' ? projectDisplayName(project) : '临时会话',
      working,
    };
  }
  const icons = { size: 16, 'aria-hidden': true } as const;

  async function perform(action: () => Promise<void>, failure: string) {
    if (lock.current) return;
    lock.current = true;
    setPending(true);
    setError('');
    try {
      await action();
    } catch (cause) {
      setError(cause instanceof Error && cause.message ? `${failure}：${cause.message}` : failure);
    } finally {
      lock.current = false;
      setPending(false);
    }
  }

  function removeProjectFromList(id: string) {
    setError('');
    try {
      const ids = new Set(readSidebarOrder(ARCHIVED_PROJECTS_KEY));
      ids.add(id);
      writeSidebarOrder(ARCHIVED_PROJECTS_KEY, [...ids]);
      if (id === folderId || id === active?.projectId) {
        setFolderId(undefined);
        setShowHome(true);
      }
    } catch {
      setError('无法保存项目列表，请重试。');
    }
  }

  function openDirectory() {
    void perform(async () => {
      const path = await window.electronAPI.dialog.selectDirectory();
      if (!path) return;
      const imported = await addLocalProject(path);
      if (!imported) throw new Error('项目目录不可用');
      const { project, focus } = imported;
      setShowRoster(false);
      if (focus.kind === 'select') {
        await useSessionsStore.getState().selectConversation(focus.conversationId);
        setFolderId(undefined);
        setShowHome(false);
        setShowModels(false);
        return;
      }
      setExpanded((ids) => ({ ...ids, [project.id]: true }));
      setFolderId(project.id);
      setShowModels(false);
    }, '打开项目失败');
  }

  function start(projectId?: string) {
    if (!projectId) return;
    void perform(async () => {
      const settings = useSettingsStore.getState();
      const duskTeam = defaultDuskTeam(resolveDuskRoster(settings.duskRoster));
      if (!(await useSessionsStore.getState().newConversation(projectId, { duskTeam }))) {
        throw new Error('暂时无法创建会话，请重试');
      }
      setFolderId(undefined);
      setShowHome(false);
      setShowModels(false);
      setShowRoster(false);
    }, '新建会话失败');
  }

  const startFromKeyboard = useEffectEvent(() => {
    if (ready)
      start(
        folder?.id ??
          active?.projectId ??
          (scratchEnabled ? scratch?.id : undefined) ??
          folders[0]?.id
      );
  });
  useEffect(() => {
    const create = () => startFromKeyboard();
    window.addEventListener(OPEN_DUSK_NEW_CONVERSATION, create);
    return () => window.removeEventListener(OPEN_DUSK_NEW_CONVERSATION, create);
  }, []);

  function openModelSettings() {
    setShowRoster(false);
    setModelTab('chat');
    setShowModels(true);
  }

  function matchingSessions(projectId: string, projectMatches = false) {
    const key = sessionOrderKey(projectId);
    const all = orderedSessions(key, projectConversationIds(order, conversations, projectId));
    const ids = all.filter(
      (id) =>
        !term ||
        projectMatches ||
        (conversations[id]?.title ?? '新会话').toLocaleLowerCase().includes(term)
    );
    return { key, all, ids };
  }

  function sessionRows({ key, all, ids }: { key: OrderKey; all: string[]; ids: string[] }) {
    const sortable = group(key, all, ids);
    return ids.map((id) => {
      const drag = sortable(id);
      const conversation = conversations[id];
      const project = projects.find((entry) => entry.id === conversation?.projectId);
      const temporary = project?.kind === 'scratch';
      const label = temporary
        ? '临时会话 · 不绑定项目'
        : project
          ? projectDisplayName(project)
          : '会话历史';
      const { title, working } = describe(id);
      return (
        <li key={id} className="dusk-session-entry" {...drag.target}>
          <button
            {...drag.handle}
            type="button"
            className="dusk-session-row"
            title={title}
            aria-current={active?.id === id ? 'true' : undefined}
            onClick={() => openSession(id)}
          >
            {working ? (
              <Loader2
                size={14}
                aria-hidden="false"
                role="img"
                aria-label="工作中"
                className="shrink-0 text-primary motion-safe:animate-spin"
              />
            ) : (
              <MessageSquare size={14} aria-hidden="true" />
            )}
            <span>{title}</span>
          </button>
          <DuskSessionActions
            id={id}
            title={title}
            scope={label}
            scratch={temporary}
            worktree={Boolean(conversation?.worktree)}
            archived={conversation?.archived === true}
            onDeleted={() => {
              if (
                !project ||
                temporary ||
                archived.has(project.id) ||
                useSessionsStore.getState().activeId
              )
                return;
              setExpanded((ids) => ({ ...ids, [project.id]: true }));
              setFolderId(project.id);
            }}
          />
        </li>
      );
    });
  }

  const temporary = scratch && scratchEnabled ? sessionRows(matchingSessions(scratch.id)) : [];
  const archivedIds = orderedSessions(
    ARCHIVED_SESSION_ORDER_KEY,
    archivedConversationIds(order, conversations)
  );
  const archivedRows = sessionRows({
    key: ARCHIVED_SESSION_ORDER_KEY,
    all: archivedIds,
    ids: archivedIds.filter((id) => {
      const row = conversations[id];
      return (
        row &&
        !archived.has(row.projectId) &&
        (!term || (row.title || '新会话').toLocaleLowerCase().includes(term))
      );
    }),
  });
  const projectRows = folders
    .map((project) => {
      const name = projectDisplayName(project);
      const projectMatches = `${name} ${project.path}`.toLocaleLowerCase().includes(term);
      return {
        project,
        name,
        projectMatches,
        sessions: matchingSessions(project.id, projectMatches),
      };
    })
    .filter(({ projectMatches, sessions }) => !term || projectMatches || sessions.ids.length > 0);
  const sortableProject = group(
    PROJECT_ORDER_KEY,
    orderedProjects.map((p) => p.id),
    projectRows.map(({ project }) => project.id)
  );

  return (
    <div className="dusk-start" data-theme={theme}>
      <aside className="dusk-start-sidebar">
        <div className="dusk-window-clearance drag-region" aria-hidden="true" />
        <nav className="dusk-start-nav" aria-label="工作台导航">
          <button
            type="button"
            aria-current={showModels || showRoster ? undefined : 'page'}
            onClick={() => {
              if (!showModels && !showRoster) {
                setFolderId(undefined);
                setShowHome(true);
              }
              setShowModels(false);
              setShowRoster(false);
            }}
          >
            <MessagesSquare {...icons} /> 会话
          </button>
          <button
            type="button"
            aria-current={showRoster ? 'page' : undefined}
            onClick={() => {
              setShowModels(false);
              setShowRoster(true);
            }}
          >
            <LibraryBig {...icons} /> 智能体名册
          </button>
          <button
            type="button"
            aria-current={showModels && modelTab !== 'usage' ? 'page' : undefined}
            onClick={openModelSettings}
          >
            <SlidersHorizontal {...icons} /> 基础配置
          </button>
          <button
            type="button"
            aria-current={showModels && modelTab === 'usage' ? 'page' : undefined}
            onClick={() => {
              setShowRoster(false);
              setModelTab('usage');
              setShowModels(true);
            }}
          >
            <ChartNoAxesCombined {...icons} /> 用量统计
          </button>
        </nav>
        <nav className="dusk-start-history" aria-label="项目与会话">
          <label className="dusk-start-search">
            <Search size={14} aria-hidden="true" />
            <input
              aria-label="搜索项目与会话"
              placeholder="搜索项目与会话"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          {term &&
            temporary.length === 0 &&
            projectRows.length === 0 &&
            archivedRows.length === 0 && (
              <p className="dusk-history-empty" role="status">
                没有找到匹配的项目或会话
              </p>
            )}
          <section aria-label="临时会话">
            <div className="dusk-history-heading">
              <h2>
                对话 <span>不绑定项目</span>
              </h2>
              <button
                type="button"
                className="dusk-history-tool"
                aria-label="新建临时会话"
                title="新建临时会话"
                disabled={!scratch || !scratchEnabled || pending}
                onClick={() => start(scratch?.id)}
              >
                <Plus {...icons} />
              </button>
            </div>
            {temporary.length ? (
              <ul>{temporary}</ul>
            ) : !term ? (
              <p className="dusk-history-empty">还没有临时会话</p>
            ) : null}
          </section>
          <section className="dusk-start-projects" aria-label="项目列表">
            <div className="dusk-history-heading">
              <h2>项目</h2>
              <button
                type="button"
                className="dusk-history-tool"
                aria-label="打开项目目录"
                title="打开项目目录"
                disabled={pending}
                onClick={openDirectory}
              >
                <FolderPlus {...icons} />
              </button>
            </div>
            {!folders.length && <p className="dusk-history-empty">还没有打开项目</p>}
            <ul>
              {projectRows.map(({ project, name, sessions }) => {
                const drag = sortableProject(project.id);
                const open =
                  Boolean(term) || (expanded[project.id] ?? project.id === active?.projectId);
                const rows = open ? sessionRows(sessions) : [];
                const Chevron = open ? ChevronDown : ChevronRight;
                const FolderIcon = open ? FolderOpen : Folder;
                return (
                  <li key={project.id} {...drag.target}>
                    <ContextMenu>
                      <ContextMenuTrigger
                        render={
                          <div className="dusk-project-item">
                            <button
                              {...drag.handle}
                              type="button"
                              className="dusk-session-row"
                              aria-expanded={open}
                              title={project.path}
                              onClick={() =>
                                setExpanded((ids) => ({ ...ids, [project.id]: !open }))
                              }
                            >
                              <Chevron size={14} aria-hidden="true" />
                              <FolderIcon {...icons} /> <span>{name}</span>
                            </button>
                            <button
                              type="button"
                              className="dusk-history-tool"
                              aria-label={`在${name}新建会话`}
                              title={`在${name}新建会话`}
                              disabled={pending}
                              onClick={() => start(project.id)}
                            >
                              <Plus {...icons} />
                            </button>
                          </div>
                        }
                      />
                      <ContextMenuPopup className="min-w-36">
                        <ContextMenuItem
                          disabled={pending}
                          onClick={() => removeProjectFromList(project.id)}
                        >
                          <Archive {...icons} /> 移除项目
                        </ContextMenuItem>
                      </ContextMenuPopup>
                    </ContextMenu>
                    {open && (
                      <ul className="dusk-project-sessions">
                        {rows.length ? rows : <li className="dusk-history-empty">还没有会话</li>}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
          {archivedRows.length > 0 && (
            <section aria-label="已归档" className="dusk-start-projects">
              <div className="dusk-history-heading">
                <h2>已归档</h2>
              </div>
              <ul>{archivedRows}</ul>
            </section>
          )}
        </nav>
        <div className="dusk-theme-picker" role="group" aria-label="界面主题">
          <button type="button" aria-pressed={theme === 'light'} onClick={() => setTheme('light')}>
            <Sun {...icons} />
            浅色
          </button>
          <button type="button" aria-pressed={theme === 'dark'} onClick={() => setTheme('dark')}>
            <Moon {...icons} />
            深色
          </button>
        </div>
        <div className="dusk-start-footer">
          <img src={owl} width={32} height={32} alt="暮色夜枭" draggable={false} />
          <div className="min-w-0 truncate">本地工作区</div>
          <div className="dusk-footer-update">
            <UpdateButton className="dusk-history-tool" />
          </div>
        </div>
      </aside>
      <main className="dusk-start-main">
        {error && (
          <p role="alert" className="dusk-start-error px-8">
            {error}
          </p>
        )}
        {ready && showRoster ? (
          <DuskRosterPage chromeKind={chromeKind} onBack={() => setShowRoster(false)} />
        ) : showModels ? (
          <DuskModels
            conversationId={active?.id}
            chromeKind={chromeKind}
            onBack={() => setShowModels(false)}
            key={modelTab}
            mode={modelTab}
            onTabChange={setModelTab}
          />
        ) : ready && active ? (
          <ChatView
            dusk={{
              chromeKind,
              panelMemory: currentTab?.panel,
              recent: currentTab
                ? (rename, view) => (
                    <DuskRecentBar
                      tabs={tabs}
                      active={currentTab.id}
                      view={view}
                      describe={describe}
                      select={openSession}
                      close={closeRecent}
                      pin={(id) =>
                        setRecent(tabs.map((t) => (t.id === id ? { ...t, pinned: !t.pinned } : t)))
                      }
                      rename={(id) =>
                        rename(describe(id).title, (name) =>
                          useSessionsStore.getState().renameConversation(id, name)
                        )
                      }
                    />
                  )
                : undefined,
              onModels: openModelSettings,
              onMemory: () => {
                setModelTab('memory');
                setShowModels(true);
              },
              onRoster: () => setShowRoster(true),
            }}
          />
        ) : ready ? (
          <>
            <header className="dusk-start-header drag-region" data-enso="title-bar">
              {folder ? <FolderOpen {...icons} /> : <Trees {...icons} />}
              <span>{scope}</span>
              <DuskActivityToggle />
              <WindowControls kind={chromeKind} />
            </header>
            {folder ? (
              <div className="dusk-folder-content">
                <section className="dusk-folder-hero">
                  <img src={forest} alt="" />
                  <h1>{scope}</h1>
                </section>
                <section className="dusk-folder-empty" aria-label="尚未创建会话">
                  <h2>这里还没有会话</h2>
                  <p>可以围绕同一个目录开多个会话，并分别设置会话主控。</p>
                  <button
                    type="button"
                    className="dusk-welcome-primary"
                    disabled={pending}
                    onClick={() => start(folder.id)}
                  >
                    <Plus {...icons} /> 在本目录新建会话
                  </button>
                </section>
              </div>
            ) : theme === 'light' ? (
              <div className="dusk-light-welcome">
                <div className="dusk-light-home-grid">
                  <section aria-labelledby="dusk-welcome-title">
                    <h1 id="dusk-welcome-title">欢迎来到暮色</h1>
                    <p>
                      打开一个项目，或者先聊一件事。
                      <br />
                      需要时，再邀请传奇和集群一起参与。
                    </p>
                    <div className="dusk-welcome-actions">
                      {scratchEnabled && (
                        <button
                          type="button"
                          className="dusk-welcome-primary"
                          disabled={!scratch || pending}
                          onClick={() => start(scratch?.id)}
                        >
                          <MessageSquareDashed {...icons} />
                          新建临时会话
                        </button>
                      )}
                      <button
                        type="button"
                        className={scratchEnabled ? 'dusk-welcome-quiet' : 'dusk-welcome-primary'}
                        disabled={pending}
                        onClick={openDirectory}
                      >
                        <FolderOpen {...icons} />
                        打开项目目录
                      </button>
                    </div>
                    <p className="dusk-light-home-hint">临时会话不使用项目文件。</p>
                  </section>
                  <figure className="dusk-mist-window">
                    <div>
                      <img src={forest} alt="暮色森林里横跨水面的桥" />
                    </div>
                    <figcaption>暮色森林 · 桥边</figcaption>
                  </figure>
                </div>
                <footer>
                  <p>项目会话和历史按目录归在一起。</p>
                  <p>
                    {defaultModel ? '可在设置中调整默认模型。' : '还没配置对话模型，可以稍后设置。'}{' '}
                    <button type="button" onClick={openModelSettings}>
                      基础配置
                    </button>
                  </p>
                </footer>
              </div>
            ) : (
              <div className="dusk-start-content">
                <div className="dusk-start-inner">
                  <section className="dusk-welcome" aria-labelledby="dusk-welcome-title">
                    <img src={forest} alt="" />
                    <h1 id="dusk-welcome-title">欢迎来到暮色</h1>
                    <p>
                      打开一个项目，或者先聊一件事。
                      <br />
                      传奇与集群可以在你需要时加入。
                    </p>
                    <div className="dusk-welcome-actions">
                      <button
                        type="button"
                        className="dusk-welcome-primary"
                        disabled={pending}
                        onClick={openDirectory}
                      >
                        <FolderOpen {...icons} /> 打开项目目录
                      </button>
                      {scratchEnabled && (
                        <button
                          type="button"
                          className="dusk-welcome-quiet"
                          disabled={!scratch || pending}
                          onClick={() => start(scratch?.id)}
                        >
                          <MessageSquareDashed {...icons} /> 新建临时会话
                        </button>
                      )}
                    </div>
                  </section>
                  <dl className="dusk-welcome-details">
                    <div>
                      <dt>在目录里做事</dt>
                      <dd>一个项目能开多场会话，历史按目录归在一起。</dd>
                    </div>
                    <div>
                      <dt>不打开目录也能开始</dt>
                      <dd>临时会话不关联项目，不使用项目里的文件。</dd>
                    </div>
                  </dl>
                  <div className="dusk-welcome-links">
                    <p>
                      <SlidersHorizontal {...icons} />
                      {defaultModel
                        ? '可在设置中调整默认模型。'
                        : '还没配置对话模型。先建项目或会话，之后再配置也可以。'}
                      <button type="button" onClick={openModelSettings}>
                        基础配置
                      </button>
                    </p>
                  </div>
                </div>
              </div>
            )}
          </>
        ) : null}
      </main>
    </div>
  );
}
