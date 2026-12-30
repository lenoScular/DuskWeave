import type { DefaultModelRef } from '@shared/defaultModel';
import {
  addDuskInvites,
  type DuskParty,
  type DuskTeam,
  duskActor,
  resolveDuskTeam,
} from '@shared/duskRoster';
import { fileOpenViewer } from '@shared/fileOpening';
import {
  ArrowUpRight,
  ChevronRight,
  Ellipsis,
  Flag,
  FolderOpen,
  Folders,
  Globe,
  ListChecks,
  Loader2,
  MessageSquareDashed,
  MonitorSmartphone,
  PanelsTopLeft,
  Pencil,
  SlidersHorizontal,
  UserPlus,
  UsersRound,
  X,
} from 'lucide-react';
import {
  type CSSProperties,
  type ReactNode,
  Suspense,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import forest from '@/assets/dusk/dusk-forest.svg';
import { ResizeHandle } from '@/components/chat/ResizeHandle';
import { Menu, MenuItem, MenuPopup, MenuTrigger } from '@/components/ui/menu';
import { Tabs, TabsList, TabsPanel, TabsTab } from '@/components/ui/tabs';
import { addToast } from '@/components/ui/toast';
import { refreshMissingFileLinks } from '../chat/fileLinkResolver';
import { DuskWorkPanel } from '../mind/DuskWorkPanel';
import { ManuscriptReader, type ReadingActions } from '../mind/ManuscriptReader';
import { fileChapter, readingList, type TaskPosition } from '../mind/manuscript';
import {
  ConversationFilePanelContext,
  DuskBrowserContext,
  DuskDesignLinkContext,
  DuskProgressContext,
  MarkdownLinkContext,
  openDuskTarget,
} from './conversationFilePanel';
import { DesignReview } from './DesignReview';
import { DuskAndroidEmulator } from './DuskAndroidEmulator';
import { DuskBrowserPanel } from './DuskBrowserPanel';
import { DuskCanvas } from './DuskCanvas';
import { DuskActivityToggle, useDuskCanvasDocument } from './DuskConversationActivity';
import { DuskFilesPanel } from './DuskFilesPanel';
import { DuskInvitation } from './DuskInvitation';
import { DuskMarkdownPreview } from './DuskMarkdownPreview';
import { DUSK_THINKING_LABELS, DuskPartnerModelDialog } from './DuskPartnerModelDialog';
import { DuskStamp } from './DuskRosterArt';
import { DuskVettaDesignTab, useVettaDesignCatalog, VettaCanvas } from './DuskVettaDesign';
import type { ActivityTab, DesignView, FilePanelPreview, PanelMemory } from './duskRecent';
import { isMarkdownPath } from './markdownPreview';
import { type WindowChromeKind, WindowControls } from './WindowChrome';
import './duskConversation.css';

const ACTIVITY_MAX_WIDTH_PERCENT = 80;

export interface DuskConversationActions {
  entries?: readonly import('@shared/types/agent').AgentSessionCustomEntry[];
  panelMemory?: PanelMemory;
  tasks?: (memory: PanelMemory, open: (run: string, member?: string) => void) => ReactNode;
  recent?: (
    rename: (name: string, save: (next: string) => void) => void,
    view: ActivityTab | null
  ) => ReactNode;
  chromeKind: WindowChromeKind;
  onModels: () => void;
  onMemory?: () => void;
  onRoster: () => void;
}

export function DuskConversation({
  sessionId,
  cwd,
  linkBrowser = true,
  projectId,
  scratch = false,
  scope,
  working = false,
  title,
  showCover = true,
  parties,
  team,
  locked,
  children,
  inviting,
  onInviteOpen,
  actions,
  onRename,
  onTeam,
  canvasModel,
  conversationModel,
  openDesignRequest,
}: {
  sessionId: string;
  cwd?: string;
  linkBrowser?: boolean;
  projectId?: string;
  scratch?: boolean;
  scope?: string;
  working?: boolean;
  title: string;
  showCover?: boolean;
  parties: readonly DuskParty[];
  team: DuskTeam;
  locked: boolean;
  children: ReactNode;
  inviting: boolean;
  onInviteOpen: (open: boolean) => void;
  actions: DuskConversationActions;
  onRename: (name: string) => void;
  onTeam: (next: DuskTeam) => Promise<string | null>;
  canvasModel?: DefaultModelRef;
  conversationModel?: DefaultModelRef;
  openDesignRequest?: { target: string; sequence: number };
}) {
  const rename = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!working) refreshMissingFileLinks(sessionId);
  }, [working, sessionId]);
  const conversation = useRef<HTMLDivElement>(null);
  const activity = useRef<HTMLElement>(null);
  const dragWidth = useRef(0);
  const [memory] = useState<PanelMemory>(() => actions.panelMemory ?? {});
  const [activityWidth, setActivityWidth] = useState(memory.width);
  const saveName = useRef(onRename);
  function startRename(value: string, save: (name: string) => void) {
    saveName.current = save;
    setName(value);
    rename.current?.showModal();
  }
  const [name, setName] = useState(title);
  const [changing, setChanging] = useState(false);
  const [error, setError] = useState('');
  const [configuring, setConfiguring] = useState<string>();
  const [browserTab, setBrowserTab] = useState<{ conversationId: string; tabId: string }>();
  const emptyBrowserTab = `dusk-browser:${sessionId}`;
  const [view, setView] = useState<ActivityTab | null>(memory.view ?? null);
  const [progressRequest, showProgress] = useState(0);
  const [reading, read] = useState<TaskPosition>();
  function openProgress(run: string, member?: string) {
    read(undefined);
    memory.work = { run, member, notes: false };
    showProgress((n) => n + 1);
    setView('work');
  }
  const lastActivityView = useRef<ActivityTab>(memory.last ?? 'partners');
  const [designView, setDesignView] = useState<DesignView>(memory.designView ?? 'list');
  const [preview, setPreview] = useState<FilePanelPreview | undefined>(memory.preview);
  const restoring = useRef(memory.preview);
  const [markdownBody, setMarkdownBody] = useState<{
    target: FilePanelPreview;
    content?: string;
    error?: string;
  }>();
  const [selectedDesign, setSelectedDesign] = useState(memory.design);
  const [requestError, setRequestError] = useState('');
  const [canvasMounted, setCanvasMounted] = useState(false);
  const [designVisited, setDesignVisited] = useState(false);
  const [vettaMounted, setVettaMounted] = useState(false);
  const activeTab = inviting ? 'partners' : view;
  const legacyOpen = activeTab === 'design' && designView === 'canvas';
  useEffect(() => {
    if (activeTab === 'design') setDesignVisited(true);
    if (legacyOpen) setCanvasMounted(true);
  }, [legacyOpen, activeTab]);
  const vettaOpen =
    activeTab === 'design' && designView === 'vetta' && selectedDesign !== undefined;
  useEffect(() => {
    if (vettaOpen) setVettaMounted(true);
  }, [vettaOpen]);
  const canvasOpen = legacyOpen || vettaOpen;
  const filePreviewOpen = activeTab === 'files' && preview !== undefined;
  const activityId = useId();
  const toggle = useRef<HTMLButtonElement>(null);
  const canvas = useDuskCanvasDocument(sessionId, activeTab === 'design' || canvasMounted);
  // 恢复收起的标签时不扫描目录、不新建隐藏的预览租约。已打开过的本次挂载由 keepMounted 保留。
  const catalog = useVettaDesignCatalog(
    sessionId,
    designVisited || activeTab === 'design' || openDesignRequest !== undefined
  );
  const handledOpen = useRef<number>(undefined);
  const [linkedDesign, requestLinkedDesign] = useState<string>();
  const showDesign = useCallback((rel: string) => {
    read(undefined);
    setDesignView('list');
    setView('design');
    setRequestError('');
    requestLinkedDesign(rel);
  }, []);
  useEffect(() => {
    if (!linkedDesign || (!catalog.designs && !catalog.error)) return;
    const item = catalog.designs?.find(
      (row) => row.source === 'project' && row.relativePath === linkedDesign
    );
    if (item && !catalog.error) {
      setSelectedDesign(item.id);
      setDesignView('vetta');
    } else setRequestError('没有在当前项目找到这份 .vetd，请刷新设计列表或添加外部目录。');
    requestLinkedDesign(undefined);
  }, [linkedDesign, catalog.designs, catalog.error]);
  useLayoutEffect(() => {
    Object.assign(memory, {
      view,
      last: view ?? lastActivityView.current,
      width: activityWidth,
      preview,
      designView,
      design: selectedDesign,
    });
    if (browserTab?.conversationId === sessionId) memory.browserTab = browserTab.tabId;
  }, [memory, view, activityWidth, preview, designView, selectedDesign, browserTab, sessionId]);
  const validDesign = selectedDesign && catalog.designs?.some((item) => item.id === selectedDesign);
  useEffect(() => {
    if (selectedDesign && (catalog.error || (catalog.designs && !validDesign))) {
      setSelectedDesign(undefined);
      setDesignView('list');
    }
  }, [selectedDesign, validDesign, catalog.designs, catalog.error]);
  useEffect(() => {
    if (!openDesignRequest || handledOpen.current === openDesignRequest.sequence) return;
    setView('design');
    if (!catalog.designs && !catalog.error) {
      setDesignView('list');
      return;
    }
    handledOpen.current = openDesignRequest.sequence;
    const target = openDesignRequest.target;
    const matches =
      catalog.designs?.filter(
        (design) => !target || design.relativePath === target || `${design.name}.vetd` === target
      ) ?? [];
    if (matches.length === 1 && !catalog.error) {
      setRequestError('');
      setSelectedDesign(matches[0].id);
      setDesignView('vetta');
    } else {
      setRequestError(target && !matches.length ? '没有在当前项目找到这份 .vetd。' : '');
      setDesignView('list');
    }
  }, [openDesignRequest, catalog.designs, catalog.error]);

  useEffect(() => {
    setMarkdownBody(undefined);
    if (!preview || !projectId || activeTab !== 'files') return;
    let current = true;
    const unreadable = () => {
      if (!current) return;
      if (restoring.current === preview) setPreview(undefined);
      else setMarkdownBody({ target: preview, error: '文件不可读，可能已移动或删除。' });
    };
    window.electronAPI.workspaceFiles
      .read({ conversationId: sessionId, projectId, rel: preview.rel })
      .then((result) => {
        if (!current) return;
        if (!result.ok) return unreadable();
        restoring.current = undefined;
        setMarkdownBody({ target: preview, content: result.content });
      })
      .catch(unreadable);
    return () => {
      current = false;
    };
  }, [preview, projectId, sessionId, activeTab]);

  // 用户点击的链接复用本会话自己的标签，不覆盖工具正在操作的页面。
  const openBrowserLink = useCallback((conversationId: string, url: string) => {
    read(undefined);
    const tabId = `dusk-links:${conversationId}`;
    setBrowserTab({ conversationId, tabId });
    setView('browser');
    return window.electronAPI.browser.navigate(tabId, conversationId, url);
  }, []);

  const linkScope = useMemo(
    () => (projectId ? { conversationId: sessionId, projectId, cwd } : null),
    [projectId, sessionId, cwd]
  );
  const documentScope = useMemo(
    () => (linkScope ? { ...linkScope, document: preview?.rel } : null),
    [linkScope, preview?.rel]
  );

  useEffect(() => {
    const api = window.electronAPI.browser;
    if (!api) return;
    const stopReveal = api.onReveal(({ conversationId, tabId }) => {
      if (conversationId !== sessionId) return;
      setBrowserTab({ conversationId, tabId });
      setView('browser');
    });
    const stopClosed = api.onTabClosed(({ conversationId, tabId }) => {
      setBrowserTab((prior) =>
        prior?.conversationId === conversationId && prior.tabId === tabId
          ? { conversationId: sessionId, tabId: emptyBrowserTab }
          : prior
      );
    });
    return () => {
      stopReveal();
      stopClosed();
    };
  }, [sessionId, emptyBrowserTab]);

  useEffect(() => {
    if (activeTab !== 'browser' || browserTab) return;
    let active = true;
    const setInitial = (initial: string) => {
      if (active)
        setBrowserTab((current) => current ?? { conversationId: sessionId, tabId: initial });
    };
    void window.electronAPI.browser.listSearchableTabs().then(
      (tabs) => {
        const owned = tabs.filter((tab) => tab.conversationId === sessionId);
        setInitial(
          (memory.browserTab ? owned.find((tab) => tab.tabId === memory.browserTab) : owned[0])
            ?.tabId ?? emptyBrowserTab
        );
      },
      () => setInitial(emptyBrowserTab)
    );
    return () => {
      active = false;
    };
  }, [activeTab, browserTab, emptyBrowserTab, sessionId, memory]);

  function closeActivity() {
    if (activeTab) lastActivityView.current = activeTab;
    setView(null);
    toggle.current?.focus();
  }

  function resizeActivity(deltaX: number) {
    if (!conversation.current || deltaX === 0) return;
    const max = (conversation.current.clientWidth * ACTIVITY_MAX_WIDTH_PERCENT) / 100;
    const min = Math.min(260, max);
    dragWidth.current = Math.max(min, Math.min(max, dragWidth.current - deltaX));
    setActivityWidth(dragWidth.current);
  }

  function openCanvas() {
    setCanvasMounted(true);
    setDesignView('canvas');
  }

  /** 会话里的文件链接：切到文件标签并在右侧预览，不跳外部应用。 */
  function openFileInPanel(rel: string, owner?: TaskPosition) {
    read(undefined);
    setView('files');
    lastActivityView.current = 'files';
    setPreview({
      rel,
      owner,
      name: rel.split(/[/\\]/u).at(-1) || rel,
      mode: isMarkdownPath(rel) ? 'markdown' : 'text',
    });
  }

  const readerActions: ReadingActions = { read, task: openProgress, file: openFileInPanel };
  const related =
    preview && actions.entries
      ? fileChapter(
          actions.entries,
          preview.rel,
          markdownBody?.target === preview ? markdownBody.content : undefined,
          preview.owner
        )
      : undefined;

  function returnToDesignList() {
    setDesignView('list');
    toggle.current?.focus();
  }

  const ScopeIcon = scope ? FolderOpen : MessageSquareDashed;
  const present = parties.filter((party) => team.invitedIds.includes(party.id));
  // 主控只能是在场传奇：集群没有统一人格，未受邀传奇也不能直接接手。
  const leaders = present.filter((item) => item.kind === 'legend');
  const partner = present.find((party) => party.id === configuring);

  useEffect(() => () => rename.current?.close(), []);

  async function changeTeam(next: DuskTeam) {
    if (changing) return;
    setChanging(true);
    setError('');
    try {
      const problem = await onTeam(resolveDuskTeam(next, parties));
      if (problem) setError(problem);
    } catch {
      setError('暂时无法保存参与者，请重试。');
    } finally {
      setChanging(false);
    }
  }

  const content = (
    <div
      ref={conversation}
      className="dusk-conversation"
      style={
        {
          '--dusk-activity-max-width': `${ACTIVITY_MAX_WIDTH_PERCENT}%`,
          ...(activityWidth === undefined
            ? {}
            : { '--dusk-activity-custom-width': `${activityWidth}px` }),
        } as CSSProperties
      }
      data-dusk="conversation"
      data-activity-open={Boolean(activeTab) || undefined}
      data-browser-open={activeTab === 'browser' || undefined}
      data-android-open={activeTab === 'android' || undefined}
      data-canvas-open={canvasOpen || undefined}
      data-markdown-open={filePreviewOpen || undefined}
    >
      <div className="dusk-conversation-head">
        <header
          className="dusk-start-header dusk-conversation-header drag-region"
          data-enso="title-bar"
        >
          {actions.recent?.(startRename, view)}
          {!actions.recent && (
            <>
              <span className={`dusk-conversation-scope${scope ? '' : ' dusk-scope-loose'}`}>
                <ScopeIcon size={16} aria-hidden="true" />
                {scope ?? '临时会话'}
              </span>
              <ChevronRight size={14} aria-hidden="true" />
              <button
                type="button"
                className="dusk-conversation-rename no-drag"
                aria-label="重命名当前会话"
                title="重命名会话"
                onClick={() => startRename(title, onRename)}
              >
                <span>{title}</span>
                <Pencil size={14} aria-hidden="true" />
              </button>
              {working && (
                <Loader2
                  size={14}
                  className="shrink-0 text-primary motion-safe:animate-spin"
                  aria-hidden="false"
                  role="img"
                  aria-label="工作中"
                />
              )}
            </>
          )}
          <button
            type="button"
            className="dm-work-toggle no-drag"
            aria-pressed={activeTab === 'work'}
            onClick={() => (activeTab === 'work' ? closeActivity() : setView('work'))}
          >
            <ListChecks size={16} />
            工作状态
          </button>
          <DuskActivityToggle
            panelId={activityId}
            open={activeTab !== null}
            buttonRef={toggle}
            onToggle={() => (activeTab ? closeActivity() : setView(lastActivityView.current))}
          />
          <WindowControls kind={actions.chromeKind} />
        </header>
        {actions.tasks?.(memory, openProgress)}
      </div>
      <section className="dusk-conversation-main" aria-label="会话">
        {actions.recent && (
          <div className="dusk-session-crumbs">
            <ScopeIcon size={14} />
            <span>{scope ?? '临时会话'}</span>
            <ChevronRight size={13} />
            <button
              type="button"
              className="dusk-conversation-rename"
              aria-label="重命名当前会话"
              onClick={() => startRename(title, onRename)}
            >
              <span>{title}</span>
              <Pencil size={13} />
            </button>
          </div>
        )}
        {showCover && (
          <div className="dusk-conversation-cover-space">
            <section className="dusk-conversation-cover" aria-label="会话封面">
              <img src={forest} alt="" />
              <div>
                <h1>{title}</h1>
                <p>{scope ? '这场会话属于当前目录。' : '这场会话未关联目录，不会使用项目文件。'}</p>
              </div>
            </section>
          </div>
        )}
        <ConversationFilePanelContext.Provider value={openFileInPanel}>
          <DuskProgressContext.Provider value={openProgress}>
            {children}
          </DuskProgressContext.Provider>
        </ConversationFilePanelContext.Provider>
      </section>
      <aside
        ref={activity}
        id={activityId}
        aria-label="会话面板"
        className="dusk-activity"
        aria-hidden={!activeTab || undefined}
        inert={!activeTab}
        onKeyDown={(event) => {
          if (
            event.key !== 'Escape' ||
            event.defaultPrevented ||
            !(event.target instanceof HTMLElement) ||
            !event.currentTarget.contains(event.target) ||
            event.target.tagName === 'SELECT'
          )
            return;
          event.stopPropagation();
          closeActivity();
        }}
      >
        <Tabs
          value={activeTab ?? 'partners'}
          onValueChange={(value) => {
            if (
              value === 'work' ||
              value === 'partners' ||
              value === 'design' ||
              value === 'files' ||
              value === 'browser' ||
              value === 'android'
            )
              setView(value);
          }}
          className="dusk-activity-tabs"
        >
          <div className="dusk-activity-header">
            <TabsList aria-label="会话面板标签" className="dusk-activity-tablist">
              <TabsTab value="partners">
                <UsersRound size={16} aria-hidden="true" />
                在场伙伴
              </TabsTab>
              <TabsTab value="work">
                <ListChecks size={16} aria-hidden="true" />
                工作状态
              </TabsTab>
              <TabsTab value="files">
                <Folders size={16} aria-hidden="true" />
                文件
              </TabsTab>
              <TabsTab value="design">
                <PanelsTopLeft size={16} aria-hidden="true" />
                设计画布
              </TabsTab>
              <TabsTab value="browser">
                <Globe size={16} aria-hidden="true" />
                浏览器
              </TabsTab>
              <TabsTab value="android">
                <MonitorSmartphone size={16} aria-hidden="true" />
                模拟器
              </TabsTab>
            </TabsList>
            <button
              type="button"
              className="dusk-activity-close"
              aria-label="关闭会话面板"
              title="关闭会话面板"
              onClick={closeActivity}
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
          <TabsPanel value="work" className="dusk-activity-body">
            {activeTab === 'work' && (
              <DuskWorkPanel
                reading={readerActions}
                entries={actions.entries}
                key={progressRequest}
                id={sessionId}
                memory={memory}
                onMemory={actions.onMemory}
              />
            )}
          </TabsPanel>
          <TabsPanel value="partners" className="dusk-activity-body" keepMounted>
            <section
              className="dusk-companions"
              aria-label="会话参与者"
              hidden={activeTab !== 'partners'}
            >
              <div className="dusk-companions-heading">
                <h2>在场伙伴</h2>
                <span>{present.length} 位 / 组</span>
              </div>
              <p className="dusk-companions-caption">只显示已受邀进入本会话的伙伴。</p>
              <label className="dusk-conversation-leader">
                <span>
                  <Flag size={16} aria-hidden="true" /> 会话主控
                </span>
                <select
                  aria-label="本会话主控"
                  value={team.leaderId ?? ''}
                  disabled={locked || changing || !leaders.length}
                  onChange={(event) => {
                    const id = event.target.value || null;
                    void changeTeam({ ...team, leaderId: id });
                  }}
                >
                  <option value="">未指定</option>
                  {leaders.map((legend) => (
                    <option key={legend.id} value={legend.id}>
                      {legend.name}
                    </option>
                  ))}
                </select>
                <small>
                  {leaders.length
                    ? '未点名的消息由本会话主控接手。'
                    : '还没有在場传奇，先邀请一位传奇再指定主控。'}
                </small>
              </label>
              {error && (
                <p role="alert" className="dusk-start-error">
                  {error}
                </p>
              )}
              <div className="dusk-companions-list">
                {present.map((party) => {
                  const settings = team.partnerModels?.[party.id];
                  const configLabel = [
                    settings?.model?.modelId,
                    settings?.thinkingLevel &&
                      `思考：${DUSK_THINKING_LABELS[settings.thinkingLevel]}`,
                  ]
                    .filter(Boolean)
                    .join(' · ');
                  const memberLabel = [
                    settings?.members?.model?.modelId,
                    settings?.members?.thinkingLevel &&
                      `思考：${DUSK_THINKING_LABELS[settings.members.thinkingLevel]}`,
                  ]
                    .filter(Boolean)
                    .join(' · ');
                  return (
                    <div
                      key={party.id}
                      className="dusk-companion-entry"
                      data-dusk-present={party.id}
                    >
                      <div className="dusk-companion-row">
                        <DuskStamp card={party} />
                        <div>
                          {party.name}
                          <small>
                            {party.kind === 'cluster'
                              ? `集群 · 代表 ${duskActor(party)?.name ?? '未指定'}`
                              : party.id === team.leaderId
                                ? '传奇 · 会话主控'
                                : '传奇 · 独立发言'}
                          </small>
                          {party.kind === 'cluster' && settings?.members ? (
                            <>
                              <small
                                className="dusk-partner-model-summary"
                                title={configLabel || '沿用默认'}
                              >
                                代表：{configLabel || '沿用默认'}
                              </small>
                              <small
                                className="dusk-partner-model-summary"
                                title={memberLabel || '沿用默认'}
                              >
                                成员：{memberLabel || '沿用默认'}
                                {settings.byMember &&
                                  ` · ${Object.keys(settings.byMember).length} 人单独设置`}
                              </small>
                            </>
                          ) : (
                            configLabel && (
                              <small className="dusk-partner-model-summary" title={configLabel}>
                                {configLabel}
                              </small>
                            )
                          )}
                        </div>
                      </div>
                      <div className="dusk-partner-actions">
                        <button
                          type="button"
                          className="dusk-history-tool"
                          title={`配置${party.name}的模型和思考程度`}
                          aria-label={`配置${party.name}的模型和思考程度`}
                          disabled={changing || (locked && team.leaderId === party.id)}
                          onClick={() => setConfiguring(party.id)}
                        >
                          <SlidersHorizontal size={15} aria-hidden="true" />
                        </button>
                        <Menu>
                          <MenuTrigger
                            className="dusk-history-tool"
                            aria-label={`管理${party.name}`}
                            disabled={changing || (locked && team.leaderId === party.id)}
                          >
                            <Ellipsis size={15} aria-hidden="true" />
                          </MenuTrigger>
                          <MenuPopup align="end">
                            <MenuItem
                              variant="destructive"
                              onClick={() =>
                                void changeTeam({
                                  ...team,
                                  invitedIds: team.invitedIds.filter((id) => id !== party.id),
                                  leaderId: team.leaderId === party.id ? null : team.leaderId,
                                })
                              }
                            >
                              移出当前会话
                            </MenuItem>
                          </MenuPopup>
                        </Menu>
                      </div>
                    </div>
                  );
                })}
                {!present.length && <p>还没有邀请任何伙伴。</p>}
              </div>
              <button
                type="button"
                className="dusk-roster-secondary dusk-companion-invite"
                onClick={() => onInviteOpen(true)}
                disabled={changing}
              >
                <UserPlus size={16} aria-hidden="true" />
                邀请参与者
              </button>
              <div className="dusk-companion-note">
                <h3>谁会发言？</h3>
                <p>
                  可以用 @
                  点名，也可以请主控转交集群。集群代表决定分工，成员回复和汇总直接显示在主聊天。
                </p>
                <button type="button" className="dusk-roster-text" onClick={actions.onRoster}>
                  查看智能体名册 <ArrowUpRight size={12} aria-hidden="true" />
                </button>
              </div>
            </section>
          </TabsPanel>
          {/* 保留画布宿主，关抽屉或切标签不释放预览租约。 */}
          <TabsPanel
            value="design"
            className="dusk-activity-body dusk-activity-design-panel"
            keepMounted
          >
            <div hidden={activeTab !== 'design' || canvasOpen}>
              <DuskVettaDesignTab
                designs={catalog.designs}
                error={catalog.error || catalog.notice || requestError}
                busy={catalog.busy}
                onChangeSource={(sourceId) => {
                  setRequestError('');
                  void catalog.changeSource(sourceId);
                }}
                onRefresh={() => {
                  setRequestError('');
                  catalog.refresh();
                }}
                onOpen={(id) => {
                  setRequestError('');
                  setSelectedDesign(id);
                  setDesignView('vetta');
                }}
                onLegacy={canvas.data?.versions.length ? openCanvas : undefined}
              />
            </div>
            {canvasMounted && (
              <div className="dusk-activity-canvas-view" hidden={!legacyOpen}>
                <DuskCanvas
                  sessionId={sessionId}
                  title={title}
                  model={canvasModel}
                  document={canvas.data}
                  readError={canvas.error}
                  onDocumentChange={canvas.setData}
                  onRefresh={canvas.refresh}
                  onClose={returnToDesignList}
                />
              </div>
            )}
            {vettaOpen && !catalog.designs && !catalog.error && (
              <p className="p-6 text-sm" role="status">
                正在核对设计稿…
              </p>
            )}
            {(vettaOpen || vettaMounted) && selectedDesign !== undefined && validDesign && (
              <div className="dusk-activity-canvas-view" hidden={!vettaOpen}>
                <Suspense
                  fallback={
                    <p role="status" className="p-6 text-sm">
                      正在加载原版画布…
                    </p>
                  }
                >
                  <VettaCanvas
                    renderReview={(scope) =>
                      catalog.designs?.some(
                        (d) => d.id === selectedDesign && d.source === 'external'
                      ) ? (
                        <p className="border-b px-3 py-1 text-xs text-muted-foreground">
                          外部设计稿 · 支持本地编辑和批注，不关联项目工单
                        </p>
                      ) : (
                        <DesignReview
                          key={scope.lease}
                          {...scope}
                          entries={actions.entries ?? []}
                          working={working}
                          onTask={openProgress}
                        />
                      )
                    }
                    memory={memory}
                    sessionId={sessionId}
                    designs={catalog.designs ?? []}
                    current={selectedDesign}
                    onSelect={setSelectedDesign}
                    onReturn={returnToDesignList}
                  />
                </Suspense>
              </div>
            )}
          </TabsPanel>
          <TabsPanel value="files" className="dusk-activity-body dusk-activity-files-panel">
            {/* 文件树常驻：预览打开时不重置展开目录和选中项。 */}
            <div className="dusk-activity-files-tree" hidden={preview !== undefined}>
              <DuskFilesPanel
                memory={memory}
                key={projectId}
                conversationId={sessionId}
                projectId={projectId}
                title={scope}
                scratch={scratch}
                working={working}
                onOpenMarkdown={(target) => {
                  const { rel } = target;
                  const viewer = fileOpenViewer(rel);
                  if (
                    linkScope &&
                    (/\.html?$/i.test(rel) || (viewer !== 'markdown' && viewer !== 'text'))
                  ) {
                    void openDuskTarget(
                      linkScope,
                      rel,
                      'file',
                      linkBrowser ? openBrowserLink : null,
                      showDesign
                    ).catch(() => addToast({ type: 'error', title: '文件不可用，请刷新后重试' }));
                    return;
                  }
                  setPreview({
                    rel: target.rel,
                    name: target.name,
                    mode: isMarkdownPath(target.rel) ? 'markdown' : 'text',
                  });
                }}
              />
            </div>
            {preview && (
              <MarkdownLinkContext.Provider value={documentScope}>
                <DuskMarkdownPreview
                  review={
                    related && (
                      <div
                        className="dm dm-row flex-wrap border-b px-3 py-2 text-xs"
                        aria-live="polite"
                      >
                        <span>
                          {related.job.name} ·{' '}
                          {related.exact
                            ? related.status
                            : `交付快照：${related.status} · 当前文件未核对`}
                        </span>
                        <button
                          type="button"
                          className="dm-pill"
                          onClick={() => openProgress(related.run, related.member)}
                        >
                          核对任务
                        </button>
                        <button
                          type="button"
                          className="dm-pill"
                          onClick={() => read({ run: related.run, member: related.member })}
                        >
                          读交付稿
                        </button>
                      </div>
                    )
                  }
                  memory={memory}
                  key={preview.rel}
                  name={preview.name}
                  path={preview.rel}
                  mode={preview.mode}
                  source={markdownBody?.target === preview ? markdownBody.content : undefined}
                  readError={markdownBody?.target === preview ? markdownBody.error : undefined}
                  onClose={() => setPreview(undefined)}
                />
              </MarkdownLinkContext.Provider>
            )}
          </TabsPanel>
          <TabsPanel value="browser" className="dusk-activity-body dusk-activity-browser">
            {activeTab === 'browser' && browserTab && <DuskBrowserPanel {...browserTab} />}
          </TabsPanel>
          <TabsPanel value="android" className="dusk-activity-body dusk-activity-android">
            {activeTab === 'android' && (
              <DuskAndroidEmulator key={sessionId} sessionId={sessionId} />
            )}
          </TabsPanel>
        </Tabs>
      </aside>
      {activeTab && (
        <ResizeHandle
          className="dusk-activity-resize no-drag"
          onResize={resizeActivity}
          onResizingChange={(resizing) => {
            if (resizing) dragWidth.current = activity.current?.getBoundingClientRect().width ?? 0;
          }}
          onReset={() => setActivityWidth(undefined)}
        />
      )}
      {reading && (
        <ManuscriptReader
          member={reading.member}
          chapters={readingList(actions.entries ?? [], reading.run)}
          actions={readerActions}
          close={() => read(undefined)}
        />
      )}
      {partner && (
        <DuskPartnerModelDialog
          key={partner.id}
          party={partner}
          value={team.partnerModels?.[partner.id]}
          inheritedModel={
            partner.id === team.leaderId || (team.modelExplicit && partner.kind === 'legend')
              ? conversationModel
              : (duskActor(partner)?.model ?? partner.model ?? conversationModel)
          }
          inheritedMemberModel={
            team.modelExplicit ? conversationModel : (partner.model ?? conversationModel)
          }
          onClose={() => setConfiguring(undefined)}
          onSave={(value) =>
            onTeam(
              resolveDuskTeam(
                {
                  ...team,
                  partnerModels: { ...team.partnerModels, [partner.id]: value },
                },
                parties
              )
            )
          }
        />
      )}
      {inviting && (
        <DuskInvitation
          title={title}
          parties={parties}
          joined={team.invitedIds}
          onCancel={() => {
            setView('partners');
            onInviteOpen(false);
          }}
          onInvite={(ids) => onTeam(addDuskInvites(team, ids, parties))}
        />
      )}
      <dialog
        ref={rename}
        className="dusk-session-rename-dialog"
        aria-labelledby="dusk-rename-heading"
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!name.trim()) return;
            saveName.current(name.trim());
            rename.current?.close();
          }}
        >
          <h2 id="dusk-rename-heading">重命名会话</h2>
          <label>
            会话名称
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={100}
              required
            />
          </label>
          <div>
            <button
              type="button"
              className="dusk-welcome-quiet"
              onClick={() => rename.current?.close()}
            >
              取消
            </button>
            <button type="submit" className="dusk-welcome-primary" disabled={!name.trim()}>
              保存
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
  return (
    <DuskDesignLinkContext.Provider value={showDesign}>
      <MarkdownLinkContext.Provider value={linkScope}>
        <DuskBrowserContext.Provider value={openBrowserLink}>{content}</DuskBrowserContext.Provider>
      </MarkdownLinkContext.Provider>
    </DuskDesignLinkContext.Provider>
  );
}

export function DuskConversationEmpty({
  legend,
  onInvite,
}: {
  legend?: string;
  onInvite?: () => void;
}) {
  return (
    <section className="dusk-conversation-empty">
      <h2>从一条消息开始</h2>
      <p>
        {legend
          ? `直接告诉${legend}你想做什么。`
          : '邀请伙伴并用 @ 点名，或指定一位会话主控后发送。'}
      </p>
      {onInvite && (
        <button type="button" className="dusk-roster-text mt-3" onClick={onInvite}>
          <UserPlus size={16} aria-hidden="true" />
          邀请参与者
        </button>
      )}
    </section>
  );
}
