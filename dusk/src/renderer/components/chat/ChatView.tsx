import { agentTypeDisplayName } from '@shared/builtinAgents';
import { conversationCwd } from '@shared/conversationCwd';
import { conversationDotTone } from '@shared/conversationDotTone';
import { scopedDefaultModels } from '@shared/defaultModel';
import { forDuskMode } from '@shared/duskFlow';
import {
  type DuskPartnerModel,
  duskActor,
  legacyDuskLeader,
  parseDuskAddress,
  resolveDuskChatModel,
  resolveDuskRoster,
  resolveDuskTeam,
} from '@shared/duskRoster';
import { presetOverlay } from '@shared/extensionPlugins/preset';
import { type MindRow, mindNo } from '@shared/mind';
import { planPhase } from '@shared/planMode';
import { projectDisplayName } from '@shared/projectName';
import { isBuiltinToolEnabledForProject } from '@shared/types/builtinTools';
import { isVirtualRef, modelDisplayName } from '@shared/virtualModels';
import { Loader2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  DuskConversation,
  type DuskConversationActions,
  DuskConversationEmpty,
} from '@/components/app/DuskConversation';
import { parseVettaOpenIntent } from '@/components/app/DuskVettaDesign';
import { ChromeRow, useShellChrome } from '@/components/app/WindowChrome';
import { SecretaryReturnButton } from '@/components/secretary/SecretaryReturnButton';
import { SecretaryTakeoverControl } from '@/components/secretary/SecretaryTakeover';
import { SecretaryTransferControl } from '@/components/secretary/SecretaryTransfer';
import { addToast } from '@/components/ui/toast';
import { useMemberName } from '@/hooks/useMemberName';
import { toChatMentionCandidates } from '@/hooks/useMentionSearch';
import { useIsMobile } from '@/hooks/useViewport';
import { useI18n } from '@/i18n';
import { useMaterializedProviders, useUsableProviders } from '@/stores/modelDirectory/useProviders';
import { oauthCredentialContext, useOauthCredentialStore } from '@/stores/oauthCredentials';
import { useSessionsStore } from '@/stores/sessions';
import { selectChatChrome, selectEmptyChatState } from '@/stores/sessions/chatChrome';
import { selectChatCandidateConversations } from '@/stores/sessions/sidebarDirectory';
import { useSettingsStore } from '@/stores/settings';
import { usePluginSlashCommands } from '../../plugins/commands';
import { ElevationBar } from '../elevation/ElevationPrompt';
import { quoteRows } from '../mind/traceLayout';
import { ApprovalBar } from './ApprovalBar';
import { ApprovalModePicker } from './ApprovalModePicker';
import { AskBar } from './AskBar';
import { ChatSessionTimeline } from './ChatSessionTimeline';
import { ChildRunsButton } from './ChildRunsButton';
import { Composer } from './Composer';
import { ConversationStatusIndicator } from './ConversationStatusIndicator';
import { CoworkerTabs } from './CoworkerTabs';
import { insertComposerText, requestFocusComposer } from './composerMentionBridge';
import { routeComposerPayload } from './composerRouting';
import { DuskContextAnalysis } from './DuskContextAnalysis';
import { DuskMemberActivity } from './DuskMemberActivity';
import { DuskTaskStrip } from './DuskTaskStrip';
import { DuskWritingMode, type WritingChoice } from './DuskWritingMode';
import { showDuskConversationCover } from './duskChatPresentation';
import { GeneratedImageContext, type ReferenceTarget } from './GeneratedImageReference';
import { GoalBar } from './GoalBar';
import { MarkdownLinkContext } from './Markdown';
import { MessageQueue } from './MessageQueue';
import { CHAT_COL, type MessageTimelineHandle } from './MessageTimeline';
import { ModelPicker } from './ModelPicker';
import type { ComposerPayload } from './mentionComposer';
import { PlanBar } from './PlanBar';
import { PlanModeToggle } from './PlanModeToggle';
import { PresetPicker } from './PresetPicker';
import { ProjectCodeTrustBar } from './ProjectCodeTrustBar';
import { RetryBar } from './RetryBar';
import { StatsLine } from './StatsLine';
import { resolveSessionUsageAccount } from './sessionUsageAccount';
import { dedupeSlashCommands } from './skillCompletion';
import { TaskBar } from './TaskBar';
import { TodoBar } from './TodoBar';
import { WorkspaceBadge } from './WorkspaceBadge';
import { WorktreeMissingDialog } from './WorktreeMissingDialog';
import { WorktreePicker } from './WorktreePicker';

/** 虚拟模型最近一次实际路由到的真实模型：取最后一条成功回复记录的 model */
function lastReplyModel(
  messages: readonly { role: string; model?: string; stopReason?: string }[] | undefined
) {
  if (!messages) return undefined;
  for (let index = messages.length - 1; index >= 0; index--) {
    const message = messages[index]!;
    if (message.role !== 'assistant' || !message.model) continue;
    if (message.stopReason === 'error' || message.stopReason === 'aborted') continue;
    return message.model;
  }
  return undefined;
}

/** 空会话建议：填入输入框并聚焦，由用户确认后再发送 */
const pickSuggestion = (prompt: string) => {
  if (insertComposerText(prompt)) requestFocusComposer();
};

export function ChatView({ dusk }: { dusk?: DuskConversationActions } = {}) {
  const { t } = useI18n();
  const [invitationFor, setInvitationFor] = useState<string>();
  const [choice, choose] = useState<{ id: string; mode: WritingChoice }>();
  const [references, setReferences] = useState<{ id: string; rows: MindRow[] }>();
  const [designRequest, setDesignRequest] = useState<{
    id: string;
    target: string;
    sequence: number;
  }>();
  const designSequence = useRef(0);
  const isMobile = useIsMobile();
  const shellChrome = useShellChrome();
  const providers = useMaterializedProviders();
  const virtualModels = useSettingsStore((state) => state.virtualModels);
  const customAgentTypes = useSettingsStore((state) => state.agentTypes);
  const defaultModel = useSettingsStore((state) => state.defaultModel);
  const projects = useSettingsStore((state) => state.projects);
  const projectGroups = useSettingsStore((state) => state.projectGroups);
  const presets = useSettingsStore((state) => state.presets);
  const sessionsHydrated = useSyncExternalStore(
    (onChange) => useSessionsStore.persist?.onFinishHydration?.(onChange) ?? (() => {}),
    () => useSessionsStore.persist?.hasHydrated?.() ?? true
  );
  const chrome = useSessionsStore(useShallow(selectChatChrome));
  const showCover = useSessionsStore((state) =>
    showDuskConversationCover(state.conversations[chrome?.parentId ?? ''])
  );
  const taskSpeakerName = useSessionsStore(
    (state) => state.conversations[chrome?.id ?? '']?.coworkerName
  );
  const parentTitle = useSessionsStore(
    (state) => state.conversations[chrome?.parentId ?? '']?.title
  );
  const coworkerIds = useSessionsStore(
    (state) => state.conversations[chrome?.parentId ?? '']?.coworkerIds
  );
  const rosterConfig = useSettingsStore((state) => state.duskRoster);
  const clusterEntries = useSessionsStore((state) =>
    dusk && chrome?.parentId ? state.conversations[chrome.parentId]?.customEntries : undefined
  );
  const parentTeam = useSessionsStore(
    (state) => state.conversations[chrome?.parentId ?? '']?.duskTeam
  );
  const fastModel = useSessionsStore((state) => state.conversations[chrome?.id ?? '']?.fastModel);
  const parentPreset = useSessionsStore(
    (state) => state.conversations[chrome?.parentId ?? '']?.presetId
  );
  const { parties } = useMemo(() => resolveDuskRoster(rosterConfig), [rosterConfig]);
  const team = useMemo(
    () => resolveDuskTeam(parentTeam, parties, legacyDuskLeader(parentPreset, presets)),
    [parentTeam, parties, parentPreset, presets]
  );
  const leader = parties.find((party) => party.id === team.leaderId);
  const leaderModel = dusk && leader ? team.partnerModels?.[leader.id] : undefined;
  const roleModel = dusk && !team.modelExplicit ? leader?.model : undefined;
  const present = useMemo(
    () => parties.filter((party) => team.invitedIds.includes(party.id)),
    [parties, team.invitedIds]
  );
  const agentCandidates = useMemo(
    () =>
      present.filter(duskActor).map((party) => {
        const typeKey = `dusk:${party.id}` as const;
        return {
          kind: 'agent-type' as const,
          id: typeKey,
          typeKey,
          label: party.name,
          displayName: party.name,
          description: party.role,
          source: 'custom' as const,
          locked: true,
          canDisable: false,
          canEdit: false,
        };
      }),
    [present]
  );
  const pluginPresetId =
    presetOverlay(chrome?.presetId, (id) => presets.find((preset) => preset.id === id))
      .pluginPresetId ?? null;
  const memberName = useMemberName(chrome?.displayedParentId ? chrome.agentType : undefined);
  const oauthSnapshot = useOauthCredentialStore((state) => state.snapshot);
  const enabledProviders = useUsableProviders();
  const candidateConversations = useSessionsStore((state) =>
    selectChatCandidateConversations(state.conversations)
  );
  const parentId = chrome?.parentId;
  useEffect(() => {
    setDesignRequest((previous) => (previous?.id === parentId ? previous : undefined));
    setInvitationFor((previous) => (previous === parentId ? previous : undefined));
  }, [parentId]);
  const parentProjectId = chrome?.parentProjectId;
  const chatCandidates = useMemo(
    () =>
      parentId !== undefined && parentProjectId !== undefined
        ? toChatMentionCandidates(candidateConversations, parentProjectId, parentId)
        : [],
    [candidateConversations, parentId, parentProjectId]
  );
  // 会话显式选择优先；新草稿沿 项目默认 → 分组默认 → 全局默认，不再退化到 providers 第一项。
  const conversationProject = useMemo(
    () => projects.find((entry) => entry.id === chrome?.projectId),
    [chrome?.projectId, projects]
  );
  const parentProject = useMemo(
    () => projects.find((entry) => entry.id === chrome?.parentProjectId),
    [chrome?.parentProjectId, projects]
  );
  const conversationDefaults = useMemo(
    () => scopedDefaultModels(conversationProject, projectGroups),
    [conversationProject, projectGroups]
  );
  const parentDefaults = useMemo(
    () => scopedDefaultModels(parentProject, projectGroups),
    [parentProject, projectGroups]
  );
  const modelResolution = useMemo(
    () =>
      resolveDuskChatModel(
        {
          defaultModel,
          ...conversationDefaults,
          ...(roleModel && !chrome?.displayedParentId ? { projectDefaultModel: roleModel } : {}),
          lastProviderId: chrome?.lastProviderId,
          lastModelId: chrome?.lastModelId,
          providers,
          credentials: oauthCredentialContext(oauthSnapshot),
          virtualModels,
        },
        chrome?.displayedParentId ? undefined : leaderModel?.model
      ),
    [
      chrome?.lastModelId,
      chrome?.lastProviderId,
      conversationDefaults,
      leaderModel?.model,
      roleModel,
      chrome?.displayedParentId,
      defaultModel,
      oauthSnapshot,
      providers,
      virtualModels,
    ]
  );
  const parentModelResolution = useMemo(
    () =>
      resolveDuskChatModel(
        {
          defaultModel,
          ...parentDefaults,
          ...(roleModel ? { projectDefaultModel: roleModel } : {}),
          lastProviderId: chrome?.parentLastProviderId,
          lastModelId: chrome?.parentLastModelId,
          providers,
          credentials: oauthCredentialContext(oauthSnapshot),
          virtualModels,
        },
        leaderModel?.model
      ),
    [
      defaultModel,
      oauthSnapshot,
      chrome?.parentLastModelId,
      chrome?.parentLastProviderId,
      parentDefaults,
      leaderModel?.model,
      roleModel,
      providers,
      virtualModels,
    ]
  );
  const parentSelectedModel =
    parentModelResolution.source === 'none'
      ? null
      : {
          providerId: parentModelResolution.providerId,
          modelId: parentModelResolution.modelId,
        };
  const provider =
    modelResolution.source === 'none'
      ? undefined
      : enabledProviders.find((entry) => entry.id === modelResolution.providerId);
  const effectiveModelId = modelResolution.source === 'none' ? '' : modelResolution.modelId;
  const selectedProviderId =
    modelResolution.source === 'none'
      ? ''
      : isVirtualRef(modelResolution)
        ? modelResolution.providerId
        : (provider?.id ?? '');
  const routedModelLabel = useSessionsStore((state) =>
    isVirtualRef(modelResolution) && chrome?.id
      ? lastReplyModel(state.conversations[chrome.id]?.messages)
      : undefined
  );
  const activeAccount = useSessionsStore(
    useShallow((state) =>
      resolveSessionUsageAccount(providers, chrome?.id ? state.conversations[chrome.id] : undefined)
    )
  );
  const modelBlockMessage =
    modelResolution.source !== 'none'
      ? null
      : modelResolution.reason === 'oauth-credentials-error'
        ? t(
            'Subscription credentials could not be loaded. Choose an API-key model or retry the credential refresh.'
          )
        : modelResolution.reason === 'oauth-credentials-loading' ||
            modelResolution.reason === 'oauth-credentials-unloaded'
          ? t('Subscription credentials are loading. Choose an API-key model or wait, then retry.')
          : enabledProviders.length > 0
            ? t(
                'Choose a model for this conversation or set a project, group, or global default before sending.'
              )
            : t(
                'No usable model is available. Configure provider credentials and enable a model first.'
              );

  const project = projects.find((p) => p.id === chrome?.projectId);
  const linkBrowser = useSettingsStore(
    (state) =>
      state.openLinksInBuiltinBrowser &&
      isBuiltinToolEnabledForProject(
        state.disabledBuiltinTools,
        state.projects,
        project?.id,
        'browser'
      )
  );
  const pickerId = chrome?.id;
  const [localBranch, setLocalBranch] = useState<{ id: string; branch: string }>();
  const handleBranchChange = useCallback(
    (branch: string | undefined) =>
      setLocalBranch(pickerId && branch ? { id: pickerId, branch } : undefined),
    [pickerId]
  );
  const branch =
    chrome?.parentWorktreeBranch ??
    (localBranch?.id === chrome?.parentId ? localBranch?.branch : undefined);
  const skills = useSettingsStore((state) => state.skills);
  const loadLocalSkills = useSettingsStore((state) => state.loadLocalSkills);
  const planAvailable = useSettingsStore((state) =>
    isBuiltinToolEnabledForProject(
      state.disabledBuiltinTools,
      state.projects,
      chrome?.projectId,
      'plan'
    )
  );
  const [projectSkills, setProjectSkills] = useState<{ name: string; description: string }[]>([]);

  const skillCwd = loadLocalSkills ? (project?.path ?? '') : '';
  const presetId = chrome?.presetId;
  useEffect(() => {
    let cancelled = false;
    window.electronAPI.assets
      .listProjectSkills(skillCwd, presetId)
      .then((listed) => {
        if (!cancelled) setProjectSkills(listed);
      })
      .catch(() => {
        if (!cancelled) setProjectSkills([]);
      });
    return () => {
      cancelled = true;
    };
  }, [skillCwd, presetId]);

  const chromeCommands = chrome?.commands;
  const pluginCommands = usePluginSlashCommands();
  const slashCommands = useMemo(() => {
    if (!chromeCommands) return [];
    const goal = {
      name: '/goal',
      description: t('Set a session goal (/goal <objective> · pause · resume · clear)'),
    };
    const compact = {
      name: '/compact',
      description: t('Compact the context now (/compact [summary focus])'),
    };
    const plan = {
      name: '/plan',
      description: t('Plan mode: research read-only, then approve a plan (/plan [task] · off)'),
    };
    const fromSettings = skills
      .filter((skill) => skill.enabled !== false)
      .map((skill) => ({
        name: `/skill:${skill.name}`,
        description: skill.description,
      }));
    const fromProject = projectSkills.map((skill) => ({
      name: `/skill:${skill.name}`,
      description: skill.description,
    }));
    // 设置里登记的同名技能优先；项目扫描和会话命令里的副本不再各占一行
    return dedupeSlashCommands([
      goal,
      compact,
      ...(planAvailable ? [plan] : []),
      ...fromSettings,
      ...fromProject,
      ...chromeCommands,
      ...pluginCommands,
    ]);
  }, [t, skills, projectSkills, chromeCommands, pluginCommands, planAvailable]);

  const timelineRef = useRef<MessageTimelineHandle>(null);
  const imageTarget = useRef<ReferenceTarget>(null);
  const planning =
    !chrome?.displayedParentId &&
    ['planning', 'awaiting_review'].includes(planPhase(chrome?.planState));
  const running = chrome?.status === 'running';
  const busy = chrome?.busy === true;
  const toolCwd =
    chrome && project
      ? (conversationCwd({
          kind: project.kind,
          canonicalPath: project.path,
          conversationId: chrome.id,
          worktreePath: chrome.parentWorktreePath,
        }) ?? undefined)
      : undefined;

  const activateParent = useCallback(() => {
    if (
      chrome &&
      !chrome.parentStarted &&
      chrome.parentSessionFile &&
      !chrome.parentWorktreeMissing &&
      chrome.parentStatus !== 'failed'
    ) {
      void useSessionsStore.getState().resumeConversation(chrome.parentId);
    }
  }, [chrome]);

  useEffect(() => {
    const error = chrome?.compactionError;
    if (!error || !chrome) return;
    addToast({ type: 'error', title: t('Compaction failed'), description: error });
    useSessionsStore.getState().clearCompactionError(chrome.id);
  }, [chrome, t]);

  const emptyState = selectEmptyChatState(chrome, sessionsHydrated);
  if (!chrome) {
    return (
      <div
        className="flex min-h-0 min-w-0 flex-1 flex-col"
        {...(emptyState === 'hydrating' ? { 'data-timeline-loading': '' } : {})}
      >
        {shellChrome && <ChromeRow data-enso="title-bar" />}
        {emptyState === 'empty' && (
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-1 text-center">
            <p className="text-lg font-medium">暮色</p>
            <p className="text-sm text-muted-foreground">
              {t('Create or select a project to start a conversation')}
            </p>
          </div>
        )}
      </div>
    );
  }

  const title = parentTitle || '新会话';
  const legend =
    leader?.name ??
    (!parentTeam ? presets.find((entry) => entry.id === parentPreset)?.name : undefined);
  const duskTask = Boolean(dusk && chrome.displayedParentId);
  const mode: WritingChoice =
    dusk && !duskTask && choice?.id === chrome.id ? choice.mode : { kind: 'auto' };
  const quotes = dusk && !duskTask && references?.id === chrome.id ? references.rows : [];
  function updateLeaderModel(change: DuskPartnerModel) {
    if (!parentId || !leader) return;
    void useSessionsStore
      .getState()
      .setDuskTeam(parentId, {
        ...team,
        partnerModels: {
          ...team.partnerModels,
          [leader.id]: { ...leaderModel, ...change },
        },
      })
      .then((error) => {
        if (error) addToast({ type: 'error', title: '未能保存伙伴配置', description: error });
      });
  }
  function submitDuskRequest(payload: ComposerPayload): Promise<boolean> | undefined {
    if (parentId && !duskTask && !payload.recipient && !payload.images.length) {
      const target = parseVettaOpenIntent(payload.text);
      if (target !== null) {
        setDesignRequest({ id: parentId, target, sequence: ++designSequence.current });
        return Promise.resolve(true);
      }
    }

    const address = parseDuskAddress(payload.text, present);
    const directed = Boolean(payload.recipient || address.addressed);
    const selected =
      !directed && mode.kind === 'team' && !payload.text.trimStart().startsWith('/')
        ? mode.target
        : undefined;
    if (!directed && !selected) return;
    if (selected && quotes.length) {
      addToast({
        type: 'error',
        title: '未发送',
        description: '引用的历史原文仅可发送给主控，请移除引用或切换为自动。',
      });
      return Promise.resolve(false);
    }
    const typeKey = selected ? `dusk:${selected}` : payload.recipient?.typeKey;
    const party = typeKey
      ? present.find((entry) => `dusk:${entry.id}` === typeKey)
      : present.find((entry) => entry.id === (address.addressed ? address.id : null));
    const text = payload.recipient ? payload.text : address.text;
    if (!party || !duskActor(party) || (selected && party.kind !== 'cluster')) {
      addToast({
        type: 'error',
        title: '未发送',
        description: '请先邀请该智能体或集群，再用 @ 点名。',
      });
      return Promise.resolve(false);
    }
    if (!text.trim() && !payload.images.length) {
      addToast({ type: 'error', title: '未发送', description: '请填写要交给对方的内容。' });
      return Promise.resolve(false);
    }
    if (useSessionsStore.getState().activeId !== parentId) return Promise.resolve(false);
    timelineRef.current?.scrollToBottom();
    return useSessionsStore
      .getState()
      .dispatchAgent(
        `dusk:${party.id}`,
        {
          text: forDuskMode(text.trim() || '请查看附件。', selected ? 'team' : 'auto'),
          images: payload.images,
          fileMentions: payload.mentions.flatMap((mention) =>
            mention.kind === 'file' ? [{ id: mention.id, relativePath: mention.relativePath }] : []
          ),
        },
        parentSelectedModel
      )
      .then((result) => {
        if (result.accepted) choose((current) => (current === choice ? undefined : current));
        if (!result.accepted)
          addToast({ type: 'error', title: '任务没有发送', description: result.message });
        return result.accepted;
      });
  }
  const statusDot = (
    <StatusDot
      status={chrome.spawning ? 'running' : chrome.status}
      pendingAskCount={(chrome.pendingAsks ?? []).length}
      hasRunningChild={chrome.id === chrome.parentId && chrome.parentHasRunningChild}
    />
  );

  const modelPicker =
    dusk && !effectiveModelId && enabledProviders.length === 0 ? (
      <button type="button" className="dusk-model-link" onClick={dusk.onModels}>
        选择对话模型
      </button>
    ) : (
      <ModelPicker
        listenHotkey
        refreshAllModels
        compact={isMobile}
        providers={enabledProviders}
        virtualModels={virtualModels}
        routedModelLabel={routedModelLabel}
        activeAccount={activeAccount}
        providerId={selectedProviderId}
        modelId={effectiveModelId}
        requireThinkingLevel={Boolean(dusk)}
        fastMode={
          fastModel?.providerId === selectedProviderId && fastModel.modelId === effectiveModelId
        }
        onFastModeChange={
          dusk && !duskTask && project?.kind !== 'ssh' && project?.kind !== 'secretary'
            ? (enabled) =>
                useSessionsStore
                  .getState()
                  .setFastModel(
                    chrome.id,
                    enabled
                      ? { providerId: selectedProviderId, modelId: effectiveModelId }
                      : undefined
                  )
            : undefined
        }
        reasoningEnabled={chrome.reasoningEnabled ?? false}
        thinkingLevel={leaderModel?.thinkingLevel ?? chrome.thinkingLevel ?? 'medium'}
        onSelect={(pid, mid) =>
          leaderModel?.model
            ? updateLeaderModel({ model: { providerId: pid, modelId: mid } })
            : useSessionsStore.getState().setModel(chrome.id, pid, mid, Boolean(dusk))
        }
        onReasoningChange={(enabled) =>
          useSessionsStore.getState().setReasoning(chrome.id, enabled)
        }
        onThinkingChange={(level) =>
          leaderModel?.thinkingLevel
            ? updateLeaderModel({ thinkingLevel: level })
            : useSessionsStore.getState().setThinking(chrome.id, level)
        }
        onThinkingNormalize={leaderModel?.thinkingLevel ? () => {} : undefined}
      />
    );

  const composerLocked =
    (chrome.pendingApprovals ?? []).length > 0 ||
    Boolean(chrome.rewinding || chrome.restoringFiles);
  const body = (
    <GeneratedImageContext.Provider
      value={
        project && !chrome.displayedParentId && !chrome.parentWorktreeMissing
          ? {
              conversationId: chrome.id,
              projectId: chrome.projectId,
              cwd: toolCwd,
              kind: project.kind,
              locked: composerLocked,
              target: imageTarget,
            }
          : null
      }
    >
      <WorktreeMissingDialog conversationId={chrome.parentId} />
      {!dusk && (
        <CoworkerTabs
          parentId={chrome.parentId}
          displayedId={chrome.id}
          trailing={
            <div className="flex min-w-0 shrink-0 items-center gap-1">
              <SecretaryReturnButton conversationId={chrome.parentId} />
              <SecretaryTakeoverControl conversationId={chrome.parentId} />
              <SecretaryTransferControl conversationId={chrome.parentId} />
              <ChildRunsButton parentId={chrome.parentId} coworkerIds={coworkerIds ?? []} />
              {project ? (
                <WorkspaceBadge
                  project={project}
                  conversationId={chrome.parentId}
                  path={chrome.parentWorktreePath ?? project.path}
                  branch={branch}
                  openDisabled={chrome.parentWorktreeMissing}
                >
                  {statusDot}
                </WorkspaceBadge>
              ) : (
                <div className="flex min-w-0 shrink-0 items-center">{statusDot}</div>
              )}
            </div>
          }
        />
      )}
      {dusk && !duskTask && <DuskMemberActivity parentId={chrome.parentId} />}
      <ChatSessionTimeline
        conversationId={chrome.id}
        cwd={toolCwd}
        duskAuthors={
          dusk
            ? {
                parties,
                fallback: chrome.displayedParentId
                  ? chrome.agentType?.startsWith('dusk:') && taskSpeakerName
                    ? {
                        id: chrome.agentType.slice(5),
                        name: taskSpeakerName
                          .replace(/-[0-9a-f]{8}$/u, '')
                          .replace(/（[^）]+）$/u, ''),
                      }
                    : undefined
                  : leader,
                legacy: chrome.displayedParentId
                  ? undefined
                  : parties.find((party) => party.id === legacyDuskLeader(parentPreset, presets)),
              }
            : undefined
        }
        emptyTitle={
          project?.kind === 'scratch'
            ? t('Temporary chats')
            : project
              ? projectDisplayName(project)
              : '暮色'
        }
        onSuggestion={project && !dusk ? pickSuggestion : undefined}
        emptyContent={
          dusk &&
          (duskTask ? (
            <p className="dusk-conversation-empty">此任务尚无回复。</p>
          ) : (
            <DuskConversationEmpty
              legend={legend}
              onInvite={() => setInvitationFor(chrome.parentId)}
            />
          ))
        }
        timelineRef={timelineRef}
      />

      <div className={dusk ? 'dusk-composer-area @container' : '@container pt-1'}>
        <div className={dusk ? undefined : CHAT_COL}>
          {!dusk &&
            project &&
            project.kind !== 'ssh' &&
            project.kind !== 'scratch' &&
            project.kind !== 'secretary' &&
            !chrome.displayedParentId && (
              <ProjectCodeTrustBar
                key={`${project.id}:${chrome.id}`}
                projectId={project.id}
                conversationId={chrome.id}
              />
            )}
          {chrome.retry && (
            <RetryBar
              retry={chrome.retry}
              onCancel={() => void window.electronAPI.agent.abortRetry(chrome.id)}
            />
          )}
          {(chrome.rewinding || chrome.restoringFiles) && (
            <div
              role="status"
              className="mb-1 flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-muted-foreground text-xs"
            >
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
              <span>
                {chrome.restoringFiles && !chrome.rewinding
                  ? t('Restoring files…')
                  : chrome.restoringFiles
                    ? t('Rewinding conversation and files…')
                    : t('Rewinding…')}
              </span>
            </div>
          )}
          <MarkdownLinkContext.Provider
            value={{
              conversationId: chrome.id,
              projectId: chrome.projectId,
              ...(toolCwd ? { cwd: toolCwd } : {}),
            }}
          >
            <TaskBar
              key={chrome.id}
              sessionId={chrome.id}
              tasks={chrome.backgroundTasks ?? []}
              subagents={chrome.subagents ?? []}
            />
          </MarkdownLinkContext.Provider>
          <ApprovalBar
            approvals={chrome.pendingApprovals ?? []}
            allowSession={chrome.childLockedProfileId === undefined}
            onRespond={(requestId, decision) =>
              void window.electronAPI.agent.respondApproval(chrome.id, requestId, decision)
            }
          />
          <ElevationBar />
          <AskBar
            asks={chrome.pendingAsks ?? []}
            onAnswer={(requestId, answer) =>
              void window.electronAPI.agent.respondAsk(chrome.id, requestId, answer)
            }
          />
          {!chrome.displayedParentId && (
            <PlanBar
              conversationId={chrome.id}
              planState={chrome.planState}
              approvalMode={chrome.approvalMode ?? 'full'}
            />
          )}
          <MessageQueue conversationId={chrome.id} queued={chrome.queuedMessages ?? []} />
          {chrome.goal && <GoalBar conversationId={chrome.id} goal={chrome.goal} />}
          <TodoBar key={chrome.id} conversationId={chrome.id} />
          {quotes.length > 0 && (
            <div className="dm dm-row py-2" role="group" aria-label="待引用原文">
              仅随下次普通消息发送
              {quotes.map((r) => (
                <button
                  type="button"
                  className="dm-pill"
                  key={r.id}
                  title={r.text.slice(0, 400)}
                  aria-label={`移除引用 ${mindNo(r.no)}`}
                  onClick={() =>
                    setReferences({
                      id: chrome.id,
                      rows: quotes.filter((item) => item.id !== r.id),
                    })
                  }
                >
                  {mindNo(r.no)} ×
                </button>
              ))}
              <small>约 {quotes.reduce((n, r) => n + r.tokens, 0)} Token</small>
              <button type="button" onClick={() => setReferences(undefined)}>
                全部移除
              </button>
            </div>
          )}
          {!dusk && !chrome.displayedParentId && modelBlockMessage && (
            <div
              role="status"
              className="rounded-md border border-dashed px-3 py-2 text-muted-foreground text-xs"
            >
              {modelBlockMessage}
            </div>
          )}
          {duskTask ? (
            <div className="dusk-roster-inline">
              <span className="dusk-roster-muted">任务回复记录</span>
              {running && (
                <button
                  type="button"
                  className="dusk-roster-secondary"
                  onClick={() => void useSessionsStore.getState().abort(chrome.id)}
                >
                  停止任务
                </button>
              )}
            </div>
          ) : (
            <Composer
              dusk={Boolean(dusk)}
              referenceTarget={imageTarget}
              agentCandidates={dusk ? agentCandidates : undefined}
              onSubmitRequest={dusk ? submitDuskRequest : undefined}
              sendDisabled={Boolean(dusk && !chrome.displayedParentId && modelBlockMessage)}
              cwd={project?.path}
              chatCandidates={chatCandidates}
              commands={slashCommands}
              running={running}
              busy={busy}
              locked={composerLocked}
              focusKey={chrome.id}
              pluginPresetId={pluginPresetId}
              planMode={planning}
              savePastedText={
                project?.kind === 'ssh'
                  ? undefined
                  : (text) =>
                      window.electronAPI.files.savePastedText({ conversationId: chrome.id, text })
              }
              placeholder={
                dusk
                  ? legend
                    ? `和${legend}说点什么，或用 @ 点名…`
                    : '写消息，或用 @ 点名伙伴…'
                  : planning
                    ? t('Describe the task — a plan comes first')
                    : undefined
              }
              injectedDraft={chrome.draftText}
              injectedImages={chrome.draftImages}
              injectedDraftAppend={chrome.draftAppend}
              onDraftConsumed={() => useSessionsStore.getState().clearDraft(chrome.id)}
              queuedCount={chrome.queuedMessages?.length ?? 0}
              onSteerQueued={() => useSessionsStore.getState().steerQueued(chrome.id)}
              rightToolbar={
                dusk && !chrome.displayedParentId ? (
                  <>
                    {modelPicker}
                    <DuskContextAnalysis
                      key={chrome.id}
                      conversationId={chrome.id}
                      onQuote={(rows) => {
                        const unique = [
                          ...new Map([...quotes, ...rows].map((row) => [row.id, row])).values(),
                        ];
                        if (
                          unique.length > 50 ||
                          unique.reduce((n, r) => n + r.text.length, 0) > 48000
                        ) {
                          addToast({
                            type: 'error',
                            title: '引用超出 50 条或 48,000 字，请减少选择。',
                          });
                          return;
                        }
                        setReferences({ id: chrome.id, rows: unique });
                      }}
                    />
                  </>
                ) : undefined
              }
              toolbar={
                <>
                  {dusk && !duskTask && (
                    <DuskWritingMode
                      mode={mode}
                      hasLeader={Boolean(leader)}
                      clusters={present.filter((p) => p.kind === 'cluster' && duskActor(p))}
                      onChange={(next) => choose({ id: chrome.id, mode: next })}
                    />
                  )}
                  {!chrome.displayedParentId && (
                    <>
                      {!dusk && (
                        <>
                          <PresetPicker
                            presetId={chrome.presetId ?? 'default'}
                            disabled={chrome.started}
                            onSelect={(presetId) =>
                              useSessionsStore.getState().setPreset(chrome.id, presetId)
                            }
                            onModel={(model) =>
                              useSessionsStore
                                .getState()
                                .setModel(chrome.id, model.providerId, model.modelId)
                            }
                          />
                          <WorktreePicker
                            conversationId={chrome.id}
                            onBranchChange={handleBranchChange}
                          />
                          {(planAvailable || chrome.planState?.active) && (
                            <PlanModeToggle
                              active={chrome.planState?.active ?? false}
                              onToggle={(active) =>
                                useSessionsStore.getState().setPlanMode(chrome.id, active)
                              }
                            />
                          )}
                          <ApprovalModePicker
                            mode={chrome.approvalMode ?? 'full'}
                            autoReject={chrome.autoRejectApprovals === true}
                            onSelect={(mode) =>
                              useSessionsStore.getState().setApprovalMode(chrome.id, mode)
                            }
                            onToggleAutoReject={(value) =>
                              useSessionsStore.getState().setAutoRejectApprovals(chrome.id, value)
                            }
                          />
                        </>
                      )}
                      {!dusk && modelPicker}
                    </>
                  )}
                  {chrome.displayedParentId && (
                    <span className="text-[11px] text-muted-foreground">
                      {memberName ??
                        (chrome.agentType
                          ? agentTypeDisplayName(chrome.agentType, customAgentTypes)
                          : 'coworker')}
                      {chrome.lastModelId
                        ? ` · ${modelDisplayName(virtualModels, chrome.lastModelId)}`
                        : ''}
                    </span>
                  )}
                </>
              }
              onActivate={activateParent}
              onSend={(payload) => {
                if (
                  dusk &&
                  (payload.recipient ||
                    parseDuskAddress(payload.text, present).addressed ||
                    (mode.kind === 'team' && !payload.text.trimStart().startsWith('/')))
                )
                  return false;
                if (dusk && parentTeam && !team.leaderId) {
                  addToast({
                    type: 'error',
                    title: '未发送',
                    description: '请设置会话主控，或用 @ 点名在场伙伴。',
                  });
                  return false;
                }
                if (!payload.recipient && !project) return false;
                if (
                  !payload.recipient &&
                  !chrome.displayedParentId &&
                  (!selectedProviderId || !effectiveModelId)
                ) {
                  return false;
                }
                // 秘书会话里用户点名的会话先授权（独立 IPC，不改提示词）；失败不阻断发送
                if (project?.kind === 'secretary' && !payload.recipient) {
                  const named = payload.mentions
                    .filter((mention) => mention.kind === 'chat')
                    .map((mention) => mention.id);
                  if (named.length > 0) {
                    void window.electronAPI.secretary
                      .referenceConversations(chrome.id, named)
                      .catch(() => undefined);
                  }
                }
                routeComposerPayload(payload, {
                  dispatchAgent: (typeKey, task) => {
                    void useSessionsStore
                      .getState()
                      .dispatchAgent(typeKey, task, parentSelectedModel);
                  },
                  sendCoding: (text, images) => {
                    if (!project) return;
                    // 发送后强制回到跟随（ref-chat-b 的 post-submit scroll）
                    timelineRef.current?.scrollToBottom();
                    const attach = quotes.length > 0 && !text.trimStart().startsWith('/');
                    const outgoing = forDuskMode(text, mode.kind);
                    const direct = outgoing !== text;
                    if (direct) choose(undefined);
                    if (attach) setReferences(undefined);
                    void useSessionsStore
                      .getState()
                      .send(
                        attach ? quoteRows(outgoing, quotes) : outgoing,
                        {
                          providerId: selectedProviderId,
                          modelId: effectiveModelId,
                          cwd: project.path,
                        },
                        images,
                        attach ? chrome.id : undefined
                      )
                      .then((error) => {
                        if (error && direct) choose((current) => current ?? choice);
                        if (error && attach)
                          setReferences((previous) => previous ?? { id: chrome.id, rows: quotes });
                      });
                  },
                });
                return true;
              }}
              onAbort={() => void useSessionsStore.getState().abort()}
            />
          )}
          {!dusk && <StatsLine conversationId={chrome.id} cwd={toolCwd} />}
        </div>
      </div>
    </GeneratedImageContext.Provider>
  );

  if (dusk) {
    const id = chrome.parentId;
    return (
      <DuskConversation
        linkBrowser={linkBrowser}
        cwd={toolCwd}
        key={JSON.stringify([id, project?.id])}
        sessionId={id}
        openDesignRequest={designRequest?.id === id ? designRequest : undefined}
        scope={project && project.kind !== 'scratch' ? projectDisplayName(project) : undefined}
        projectId={project?.id}
        scratch={project?.kind === 'scratch'}
        working={chrome.spawning || running || chrome.parentHasRunningChild}
        title={title}
        showCover={showCover}
        parties={parties}
        team={team}
        inviting={invitationFor === id}
        onInviteOpen={(open) => setInvitationFor(open ? id : undefined)}
        locked={chrome.spawning || running || chrome.parentHasRunningChild}
        actions={{
          ...dusk,
          entries: clusterEntries,
          tasks: (memory, progress) => (
            <DuskTaskStrip
              parent={id}
              id={chrome.id}
              entries={clusterEntries}
              memory={memory}
              progress={progress}
            />
          ),
        }}
        canvasModel={
          selectedProviderId && effectiveModelId
            ? { providerId: selectedProviderId, modelId: effectiveModelId }
            : undefined
        }
        conversationModel={parentSelectedModel ?? undefined}
        onRename={(name) => useSessionsStore.getState().renameConversation(id, name)}
        onTeam={(next) => useSessionsStore.getState().setDuskTeam(id, next)}
      >
        {body}
      </DuskConversation>
    );
  }
  return <div className="flex min-h-0 min-w-0 flex-1 flex-col">{body}</div>;
}

function StatusDot({
  status,
  pendingAskCount = 0,
  hasRunningChild = false,
}: {
  status: string;
  pendingAskCount?: number;
  hasRunningChild?: boolean;
}) {
  const tone = conversationDotTone({ status, pendingAskCount, hasRunningChild });
  return <ConversationStatusIndicator tone={tone} title={status} />;
}
