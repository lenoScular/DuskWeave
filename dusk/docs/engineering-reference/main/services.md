# services 层规范

`src/main/services/` 放不依赖 `ipcMain` 的业务逻辑。三类典型：**扫描外部应用配置**、
**对外发起网络请求**、**agent worker 的生命周期托管**（`agentHost.ts`）。

## 分段记忆与历史原文

`sessionMind.ts` 在 Main 单写 `agent/mind/`，通过 `sourceAuthority` 解析当前项目、会话、模型与 JSONL。`agent:mind` 只接收严格收窄的操作，不接受路径或模型生成的摘要。只读查看用 `parseSessionEntries` + `SessionManager.inMemory`，不要用 `SessionManager.open`：SDK 会在读取空文件、迁移旧版时重写文件。

原始编号按日志追加顺序分配，回退/分支可能出现空号。`agent/mindProjection.ts` 仅在当前叶子的连续、完整历史轮上替换，原生上下文编辑、未收尾轮、锁定片段都不覆盖。`mindExtension` 在 Pi 的 `context` 事件中修改请求副本，不在 renderer 伪造历史；`turn_recall` 的 `#编号` 只允许查回本会话已压缩片段的可读正文。旧的 discard ID 仍走原权限边界。

项目整理只接收主动选入的脱敏笔记、现有规则和提交标题，定时任务需要显式授权并绑定会话与模型，不能自动发布。发布生成新版本，恢复也是新版本；删除来源会话须清理各版本和会话缓存中的对应副本。项目级策略与工作状态不写 `settings.json`，也不改变既有记忆工具与整窗压缩的存储格式。

### 协作记忆

- `SessionMind.team` 单写 `agent/mind/team-<项目哈希>.json`，不复用 worker 的会话文件。`agent:team-memory` 限本地主窗口顶层，按来源会话解析项目和模型，复查邀请；按服务商、集群 ID 和可选成员 ID 分区，不以显示名匹配。临时项目、虚拟模型不开放。改名不丢数据，取消邀请不等于删除。删除来源、迁移项目时清理旧记录，删除成员或集群在设置成功落盘后清理。
- 主控的工作状态与已生效摘要仍由 `clusterBrief` 管理。仅本批通过相同服务商检查后打开 `TeamContext`；共享内容进入工单和验收，个人资料仅在 `runMember` 组装本人任务时附加，不拼到共同 `background`、前置成果或验收请求。每层按约定、相关词和近期任务选择，至多 6 条、含标签不超过 1,000 字符；不扩展 `turn_recall` 权限。资料是背景，不是授权或交付证据。
- 只有已写入最终验收、代表通过且主控复核通过（点名按原规则只需代表）的工单才摘取短分工和验收意见。每范围保留最近 12 条草稿，项目草稿和正式记忆各限 300 条，不静默挤掉正式记忆。不导入原始稿件或思考过程，读写失败不改变验收结论。手记和审阅发布均由用户确认。AI 整理只使用显式勾选、同一范围且无建议的草稿，输入上限 12,000 字节；发送前与返回时复查身份及选中记录，旧结果不得复活已遗忘的草稿。建议只供审阅，不自动发布。

## Bot 宿主的投递边界

- `status: idle` 不是回合终态：worker 还会发送 session-meta、turn-completed。Bot 槽位、结果归属与队列只在终态结算；但中断、命令失败等路径只有 idle/failed，宿主在宽限期后兜底结算并 pump，无宿主轮次的会话回到 idle 时也要 pump，否则排队投递与并发槽永久挂起。
- deliveryId 是「某会话的一次投递」的身份，按会话去重：群聊一轮里人类/例行/委派结果的 deliveryId 只给首个投递，接力一律新生成；命中去重（`duplicate`）对群当前成员按失败写 system 条目并推进，不能当作已发出。
- 委派结果使用稳定 delegationId，worker 开始处理后确认；重启通过 jsonl 用户消息去重，不以“已入队”当作已投递。
- Bot 插话的 IPC 发送成功不等于消费成功：宿主等 `delivery-settled` 才推进群游标；`delivery-deferred` 沿用原投递顺序重新准入。相同会话的旧排队/准备中/未确认插话不能被新插话越过，但其它会话的排队任务不能阻塞当前活轮补充。停止、会话终止和 worker 退出必须显式结算未确认插话。
- 委派按目标成员自身的工具、skill、MCP 执行，审批档取双方更严并持久化，嵌套/恢复沿用该审批档；readonly 父会话的子代理仍继承 workspace_write 禁用。
- Bot 停用先冻结投递，再取消委派和排队项、清路由、退订并停止调度；排队取消按 deliveryId 结算，不能清掉同会话另一项的审批计时器。

## 暮色集群：启动与执行分开收口

- 简单问答、短改默认直接做，明确点名优先。通用 `jobs` 每人一项，传 `memberId` 和 `task`（含验收条件），可选 `after` 必须指向排在前面的成员。`writes` 是必须交付的相对文件，不是目录或 glob；省略或 `[]` 为只读。Main 预检路径冲突并收窄工具清单，worker 逐次核对写入目标，实际回执与声明不符不能验收。明确工单不开放命令、插件和生图；这类任务仍用普通同步委托。主控分派的多项通用工单随交随验，独立项最多合批 40 ms，有下游则立即检查，必要前置通过后才能启动依赖。整体交付仍需主控复核。
- 仅 `jobs` 和 `writing` 支持 `background: true`。有当前用户条目和汇合能力的主控在多章或带统稿的 `writing` 中默认后台执行，可显式传 `false`。等待 `jobs` 时主控可继续独立读写；分章没有声明文件清单，主控只可查阅，不可写入。两者均禁止并发命令、插件和重派。
- worker 保留一笔当前主会话的待决委托，工具先回 `pending`，不代表已启动或通过。可在最后一个独立工具后同批发 `wait`；未调用时 `turn_end` 吸收已到结果，`agent_before_settle` 等待待决结果并在原轮次内交付。不得额外发送用户消息或自行轮询；取消、会话释放、失败、worker 关闭撤销待决请求。按原 runId 观察最早的必要项失败，不能等到最后一人交稿才阻止代写。分章在同批局部返修后，以最终验收决定是否解除临时保护。
- 由 worker 绑定当前用户条目，Main 从 `SessionMind` 只读构造一份脱敏背景，不额外调用模型。受邀链路的代表、成员与主会话必须同一服务商且非虚拟路由，否则仅发委托本身，不自动转交历史。历史摘要只选已应用段；`turn_recall` 的父会话能力只授予允许读工具的本批成员，只能查本批列出的编号。每次核对 parent / child generation、邀请、原分支条目、模型和当前摘要；撤销压缩、取消及成员退场后失效。不给子代理开放主会话文件或跨会话检索。

- 子会话启动有就绪截止时间；任务一旦投递，不用固定总时长代替终态。多位成员在同一时刻被标为失败时，先比较派发与失败事件的时间差，再检查各自 worker 记录。
- `turn-completed` 带 `awaitingTasks` 只表示当前回合暂停等待后台任务，不能转成最终验收回执。后续终态按 `continues` 归回原分工；中止、子会话结束、父会话结束和 worker 退出也要解除等待。
- 主会话显示成员的短动作投影，不要求打开子会话，也不缓存或持久化其正文、工具结果和内部思考。真实交付仍由成员回执落盘。
- `duskClusterPlan` 只接收拓扑序：`after` 必须引用前面列出的必要成员。独立项立即启动，依赖项只等自己的前置；可以逐项验收，但收齐必要回执才能给出整批结论。可选建议必须逐句匹配委托中明确可选的部分，只用无工具的 `completeText`，必要项完成即中止，迟到的建议不得改动定稿。不要对有写权限的子会话做「先返回、不再管」的竞速。
- `dusk-cluster-note.flow` 按 `runId` 标识一次协作，`progress` 只更新分工面板，不逐条插入聊天。手工点名和主控工具委托共用调度，但只有后者有主控在等待结果。超限、缺前置、无法核实全文不得标成通过；文件名不是已读正文的证据。
- `dusk_cluster.delegate.writing` 是主控已拆好的独立分章工单。一章一人，`review` 额外占一位并依赖全部主笔。按当前受邀名册验证成员 ID、可用名额与用模；通过后不再调用代表重复规划。没有明确工单时仅空答、损坏 JSON、瞬时异常可在启动任何成员前低档重试一次，鉴权、权限、非法工单和已执行的工作不自动重试。失败或验收未通过后，主控本条消息不得接管写入和重新派单。
- `sessionHistoryTail` 只从本轮成功的 `write` / `add` 建立稿件全文；`update` / `edit` 必须带完整快照，前文与上一版逐字相同。更名后再修稿，须唯一匹配前文且旧路径在项目内已消失；声明 `writes` 的工单不允许据此转移授权。`duskMemberReceipt` 只比对最终磁盘字节、路径和脱敏结果，不从磁盘补全文，不从命令字符串推测更名。断链或截断不得回退为旧稿通过验收。
- 当前会话集群配置的顶层模型/思考用于代表，`members` 是其余成员默认值，`byMember` 仅允许非代表的本组成员逐字段覆盖。缺少 `members` 是旧版共用档，和空对象表示的「成员独立沿用默认值」不同。
- `duskEditorial` 的补单是无工具的原句修订，不是重跑子会话。多主笔的审校先逐稿检查、再全组统稿。每稿最多一处，必须能在已核实的 `text` 唯一定位，不接受整稿替换；文件只给提议，未实际写入时不得认定完成。代表验收时才返修的稿，已读过旧版的末端文字审校员须用全部新版前置重新出具依据。其他下游、过长、无证据或复验失败留待处理。
- `dusk-cluster-note.proof` 仅放脱敏交付件、修订依据与结论，不复制子会话历史。各条独立持久化，按 `flow.runId` 与成员 ID 对应；`manual` 不等于 `lead_pass`。主控发起的成员协作在代表通过后用主控模型核对实际材料，失败仍触发原有写入保护。含图片的复核必须传入验收图片。
- 用量归属以 `dusk-chat-speaker` 的时序、实际模型输出计数为准。无工具集群补全用 `dusk-usage` 记录四类计数，不能放入聊天正文。记忆辅助调用走 `usage-ledger/mind-*.json`，仍沿用所有者的真实会话 ID，不在原 JSONL 增加条目。服务商注册身份只在 Main 映射，多个配置共用身份不猜测归属，未识别的指纹不发给 Renderer。改变 JSONL 解析口径须递增 `CACHE_VERSION`。
- `sessionMind` 的 `adaptive` 需独立授权，使用同代 `session-meta` 在正常终态前的窗口占用，缺读数不执行。65/80/90% 对应最多 1/2/3 次尝试，预计回落至 60% 即停。人工队列优先；`auto` 仍只有一次授权，忙碌、策略或模型变化不能继续套用旧结果。
- 分段摘要优先保留逐句 `sentences` 与实际 `refs`，旧摘要只有整段引用时不可伪造逐句依据。手动保存和采纳模型建议才记录笔记差异（最多 40 次，脱敏，不随正文投影）。记忆草稿在 Main 标记新增、修订、重复或冲突，冲突采用要显式传 `resolve`，重复不再发布。项目历史只按 `id` 与已授权的本项目 `source` 逐场查询，不建立包含其他工作区的全文副本。
- 设计验收使用 `vetta-design:request` 当前预览租约。`designRevision` 比对实际暂存源码与本地设计目录，忽略视角、批注和构建缓存；验收记录只绑定当前会话、稿件、runId、成员与版本。提交不自动通过，退回前由 Main 复查磁盘上的用户备注、原分支、当前邀请及原工单。一次确认只投给该工单的原负责人，不重规划，也不自动批准修改。主控下轮仅接收状态标识，不注入批注正文。
- 名册图片仅由本地主窗确认，经 `dusk-roster:generate-image` 调用权威默认生图配置；禁止子页面调用，不能接收凭据、路径或任意模型参数。对话引用仅从已确认成功的产物取原图。普通项目可以按当前会话的产物 ID 读图，不因此获得列举、在 Finder 中显示或读取任意文件的权限。

## agentHost：worker 生命周期与命令下发

`agentHost.ts` 托管唯一的 agent worker（`utilityProcess.fork(out/main/agent.js)`，
故障域 A：一个进程装全部活会话）。关键约束：

- **apiKey 到 Main 为止**：Renderer 发 `AgentSpawnRequest` 只带 `providerId`，
  `spawnSession` 从 settings 补全 apiKey 组装 `SpawnModelConfig` 下发 worker；
  worker 回来的事件经 `parseAgentWorkerEvent` 收窄，类型上不给 auth 位置。
- worker `exit` 时向 Renderer 广播 `worker-exited`（全部会话视为 failed），
  **不自动重启**——重启牵出 jsonl 恢复，是独立一刀。
- pi 的全局目录与会话目录经 `ENSO_AGENT_DATA_DIR` 指到 `userData/agent/`，
  不碰用户的 `~/.pi` 配置。ImageGen 按产品约定将生成图片单独写入
  `~/.pi/scratch/<Pi Session ID>/`，该输出目录不随 `ENSO_AGENT_DATA_DIR` 重定向。
- ImageGen 使用独立的 `imageGenerationModel` 设置；Main 校验模型启用状态、
  `imageGeneration` 标记、API Key 和协议后下发 worker。配置变更及 worker ready
  都要推送，失效配置显式清空，不回退到聊天模型。只有图片写入完成后才能返回
  `index/status/path/mimeType`；成功图片同时作为标准 image content 返回，进入模型上下文和
  JSONL 会话历史。JSON 回执只含状态和路径，密钥不进入结果。codemode 自动将嵌套 ImageGen
  的图片附件合入父工具结果，不依赖脚本显式输出。
  `imageContext` 保留最近一个含图片的生成结果供后续追问，较早的生成图转成占位，
  不改 JSONL；完整上下文压缩仍按会话的现有策略处理。回归见
  `imageGeneration/sessionImages.test.ts`、`tools/imageGen.test.ts` 和 `imageContext.test.ts`。
- 生图网络层配套使用同版本的 `undici.fetch`、dispatcher 和 `FormData`，避免 Node
  内置旧版 fetch handler / multipart 实现与 undici 8 不兼容；协议测试应包含真实本地 HTTP 请求。
- SSH 会话的生图参考图始终从宿主机读取，不能用远端 cwd 免除本机文件审批；
  输出目录在写入前后复核路径和身份，供应商请求期间发生目录替换时拒绝保存。
- **代理要在 worker 里单独装 dispatcher**：Node `fetch` 不读 `HTTP_PROXY` env，光把 env
  传进 fork 没用。两条腿缺一不可：worker 入口先 `bootstrapWorkerProxyFromEnv()` 按继承 env
  自举；main 在 `spawn` 后按 `process.env` 补发一次 `set-proxy-env`（fork 前 `ProxyConfig`
  下发的命令因 worker 不存在被丢，worker 重启同理）。`sendAgentCommand` 不检查 `workerReady`，
  凡是「worker 必须知道的状态」都应在 `spawn` 回调里重推，而不是只在状态变化时下发。

worker 侧的 `SessionSupervisor` 在 `src/agent/`（与 main/renderer/shared 平级，
只准 import `@shared` 与 pi sdk），协议类型在 `src/shared/types/agent.ts`。

⚠️ 「只准 import `@shared`」这条约束的一个后果：订阅 provider 的注册在主进程与 worker
两侧各要做一遍（worker 不注册，选到该 provider 的模型推理起不来），于是这类
**主进程 + worker 共用、渲染层碰不到**的运行时代码只能放 `src/shared/providers/`——
那是 shared 层「不碰 `node:*`」的唯一例外，理由与守卫见
[../shared/index.md](../shared/index.md)。


## ChatGPT 顺序账号池的额度权威

`oauthProviders.getOauthQuotaCoordinator()` 持有 Main 唯一额度缓存，UI 的
`getOauthAccountUsage` 和 `agentHost.selectOauthPoolAccount` 共用它。配置顺序决定首个账号，
切换后一直使用当前账号，旧账号恢复不会抢回游标。只查询需要确认的候选账号：正常数据
缓存 60 秒，未知或失败缓存 15 秒，同账号并发查询合并；未知账号先让位于已确认可用账号，
全部未知才有限降级，并在 Main 日志保留警告、UI 查询保留 error。

- 一次选号的额度查询共用 20 秒单调时钟等待预算，单次挂起也必须 bounded race；
  预算到时不启动剩余网络请求，仍扫描本地健康/封锁证据，只有没有已确认健康候选且存在
  unknown 时才带 warning 有限降级。超时本身不作为耗尽证据，不取消 UI/其它池共享查询；
  后台迟到结果仍可缓存，但必须通过原有身份、查询代际及 reset 后发起校验，迟到拒绝被处理。
- 有效窗口任一 100% 即跳过，不向 worker 下发该账号试发模型请求。最早耗尽窗口 reset
  到期后重新查证；查询失败保留其它未过期耗尽窗口，过期证据不永久封锁。
- 完整有效窗口均非耗尽才是健康证据；空窗口、坏窗口和网络错误不能解封仍有效的证据。
  模型返回的结构化硬失败截止时间独立保留，晚到的健康查询也不能清除它。
  身份或查询代际过期的结果向 UI 返回空窗口和 error；恢复查询必须在 reset 后发起，
  reset 前发起、reset 后才完成的结果不算恢复证据。
- `/wham/usage` 的全局 `allowed: false` / `limit_reached: true` 是额度证据，恢复时间只取
  真正耗尽窗口；没有明确 reset 时短暂封锁并复查。额外 credits 和未匹配目标模型的窗口
  不推导为全账号不可用，普通 429 也不作为永久耗尽证据。
- `userData/oauth-quota-state.json` 只保存 key、身份 SHA-256 摘要、耗尽窗口和有限硬失败截止
  时间；不进 settings/config sync，不保存 token、email 或展示标签。读入校验版本、文件大小、
  key、身份摘要、有限时间和窗口数量，坏文件降级为重新查询；写入采用同步临时文件+rename，
  防止并发旧快照覆盖新状态。
- 身份由本地凭证账号 ID/用户 ID 派生，不透明凭证保守按凭证摘要失效。login/logout、
  就地 Codex 导入和真实凭证删除均清除旧记录，即使缓存尚未初始化也必须清磁盘 sidecar，
  因为删除最高账号号次后 `nextAccountKey` 可能复用同 key。额度网络等待结束后，host 再次
  校验成员启用状态、模型和登录态，变更中的陈旧选号拒绝下发。
- 每次真实请求的选号带不透明 UUID receipt，worker 在 fetch/SSE/refresh 失败中回传
  当次票；恢复 boundary 的候选票不替代真实请求票。Main 在内存绑定池、key、身份摘要和
  凭证代际，仅有效绑定的失败可以更新硬封锁，旧身份的迟到失败不得封锁复用 key 的新身份。
  票不落盘、不发给 Renderer，24 小时 TTL、最多 4096 条；硬失败只更新查询代际，不撤销
  同身份其它并发模型请求的票，凭证失效才提升凭证代际。
- 全池耗尽返回最早可能恢复的额度复查时间（各账号耗尽窗口最大 reset 的最小值），
  该时间不代表自动确认恢复。

回归：`oauthQuotaCoordinator.test.ts`、`agentHost.oauthPool.test.ts`、
`oauthProviders.test.ts`。测试使用依赖注入、临时目录和假网络，不读取真实用户凭据。

## 能力授权以 child generation 为单位

`capabilityGateway` 的 invocation 上下文按 `generationKey(child)` 建键，
**不得把 `turnId` 叠进授权键**。理由：

- `registerCapabilityInvocation` 一次派发只调一次，代码里**没有任何“每轮重新授权”的路径**；
- worker 在 `agent_end` 会清空 `currentTurnId`，下一轮 `agent_start` 取新的随机 uuid；
- 于是 child 的活儿一旦跨了内部 agent turn，能力调用就被判 not bound，
  表现为**同一条指令时成时败**。

内部 agent turn 是模型循环产物，没有产品语义，不能当权限边界。真正的门是：

- `sameChild` 的 exact generation 比对（旧 / 伪造 generation 一律拒）
- `terminateGeneration` 的级联撤销

**撤销边界只能是 child 生命周期，不能是回合结束。** `trySettle` 只收口「本次派发
任务」（发完成通知、清 active），**不得调 `terminateGeneration`**：child 会话在派发轮
结束后仍活着并继续接后续轮次，提前撤销会让第二轮起的 `enso_app` 全部返回
`not bound`（现象：第一轮添加成功、后面删除全被拒）。合法撤销点只有
`child-ended` / `child-rejected` / `worker-exited` / `releaseWindow`。

receipt 事件同理：发的是**绑定上下文的 `context.turnId`**（= 派发轮次），
不是 child 内部每轮的 uuid，否则跨 turn 的 receipt 在协调器侧关联不上。

## child 恢复由 Main 级联，双形状过渡命令有到期日

重启后 coworker/child 的恢复入口在 `agentDispatchService.restoreChildren`（parent-ready
触发，幂等键是 parent generation），渲染层零参与：sessionFile/类型/名字全部由
`persistedConversation()` 自读。两条铁律：

- **resume 类操作的防撞检查必须排除自身的持久化条目**。`usedNames` 扫盘防跨
  重启撞名，而被恢复者自己的名字必然在盘上——直接复用会自撞，恢复永远失败。
  写这类单测时夹具的 `readSettings` 必须带上被恢复者自己的持久化条目（真机
  形状），否则抓不到这类 bug（见 0e8fc11）。
- **`resume-coworker` / `dismiss-coworker` 是双形状过渡命令**：工具直雇 coworker
  （普通 SessionIdentity，不进 Main sessions 索引）的遥控通路。coworker 工具统一
  到 Main dispatch（typed child）后这两条命令应随之删除，不要在其上叠新功能。

## 对 pi 私有 API 的依赖要登记

目前有三处。第一处：`src/agent/supervisor.ts` 的 `materializeSessionFile()` 调用
`SessionManager._rewriteFile()`，并在成功重写后同步其私有 `flushed` 标记。

**为什么需要**：Pi 1.5 的 `_persist` 在会话出现第一条 user 或 assistant 消息前一个字节不写
（避免留空会话文件），而纯派发的父容器按设计永远不跑主 coding 回合、只有 custom
entry。不干预的后果是父会话文件从未创建，重启后 `resumeConversation`
报「会话文件已丢失」，**连带该会话下所有 child 的历史都打不开**。

**升级 pi 时必须复检这一处**。回归测试（`src/agent/sessionPersistence.test.ts`）故意包含
一条**上游行为基线断言**——“pi 当前在只有 custom entry 时不落盘”；上游改了这个
启发式，该断言会先飘红提醒复检适配层是否还需要。

Pi 0.87.1 的 `_rewriteFile()` 不设置 `flushed`；不显式同步时，首条 assistant
会以 `wx` 创建已有文件并抛出 `EEXIST`。回归还须覆盖物化后追加首条 assistant、
重开 JSONL 后消息仍存在。只有重写成功后才能设置该标记。

第二处：`src/agent/sessionAdapter.ts` 的 `continueSessionActivity()` 调用 pi 1.5.1
私有 `_startRun`，通过每次调用独立的代理令 `_prepareRun` 返回空数组。Pi 1.2 起
移除了旧 `_runAgentPrompt([])`。公开 API 没有不新增消息的 session 级 continue；裸
`agent.continue()` 绕过自动重试、`agent_before_settle` 与 `agent_settled`，手工补发
settled 无法恢复 OAuth 池的结算前接替。空数组启动完整活动但不追加用户任务，原任务
及已完成工具结果不重放。显式用户 retry 才复位池的 per-activity `attempted`，自动接替不复位；
池会话与通知路由在 `agent_start` 初始化，因此恢复后直接 retry 也能获得结构化失败证据。
入口要求 `session.isIdle`，压缩、branch summary 或其它活动中不允许续跑；保留原
`agent.continue()` 的上下文边界：空、仅 system 或 assistant 尾部都拒绝，不发起请求。

**升级 pi 必须复检第二处**：优先查找公开无消息继续 API；确认 `_startRun`
仍通过 `_prepareRun` 获取初始消息、允许空数组且不在其它位置读取启动参数；代理不能
替换共享 session 方法。确认不产生用户消息或重新触发用户提示 hook，且保留完整
post-run / before-settle / settled 生命周期。
当前 SDK 的 before-settle 位于低层 loop 结束后，`ctx.signal` 可能为空；取消由
`session.abort()` 的活动标志和 before-settle 取消守卫阻止延迟选号后的续跑，不能自行
补发结算或假定低层 `agent.signal` 覆盖整个活动。回归见 `oauthAccountPool.test.ts`
（真实 SDK + supervisor retry 分支 + 假 provider：四账号顺序、活动排除复位、工具只一次、
选号等待时取消与唯一结算）、`sessionAdapter.test.ts` 和 `supervisor.silentTurn.test.ts`。

第三处：`sessionAdapter.steerActiveSession()` 针对 Bot 插话，以每次调用独立的代理拦截
pi 1.5.1 `_queueSteer`，在异步 input hook 后、同步入队前再次检查活轮，仍沿用原生
steer 的扩展命令拒绝与模板展开语义。不使用 `prompt(..., streamingBehavior:'steer')`
在 `started` 回调抛错：那时已经可能做过压缩并清空 nextTurn 消息。
已入队但到 `agent_settled` 仍未消费的消息（如 abort）按对象引用从
`agent.steeringQueue.messages` 移除，并同步 `_steeringMessages` / `_emitQueueUpdate`，
再回报 deferred；不能 `clearQueue()`，否则普通 steer、扩展 custom 消息和 followUp 也被清掉。
队列 drain 会替换 messages 数组，不能缓存旧数组引用。

**升级 pi 必须复检第三处**：优先采用公开的活轮限定投递/单条撤销 API；确认私有入队方法
仍同步追加消息，队列对象和文本索引形状未变。`sessionAdapter.test.ts` 使用真实 SDK 验证
异步 hook 跨结束、边界成功消费一次、abort 后仅移除目标且保留普通/扩展插话；
`supervisor.agentDispatch.test.ts` 和 Bot 宿主/群联测验证消费回执与重新准入。

第四处：优雅重启在 `supervisor.installRestartBoundary()` 包住
`session.agent.prepareNextTurnWithContext`。pi 1.5.1 的 loop 在工具批全部返回、toolResult 已写进
会话 jsonl、`turn_end` 之后，下一次 `turn_start` 之前调它（AgentSession 构造时装的压缩/提示词刷新
也挂在这里，调用时现读属性，所以构造后再包仍生效）。有重启请求、全局没有工具在跑、没有排队插话时
父会话停在这里，`checkRestart()` 把断点写到 `dataDir/restart-checkpoint.json`
（格式与判定在 `src/shared/gracefulRestart.ts`，`scripts/graceful-restart-sim.mjs` 直接复用）。
前台命令到让位时刻转后台（`ForegroundCommand` → `BackgroundTaskManager.adopt`，任务带 `yieldedAt`）时
工具已回执、`toolStartAt` 已清，但进程还在跑：`bgTasks.runningYielded()` 把这些 status=running 的任务 id
并进 `toolsInFlight`，和在跑的工具一样推迟（Main 据此按 5 分钟上限等）；直接 `background:true` 启动的、
已结束的任务不算。任务结束时 `onEnded` 触发检查，检查前先 flush 去抖中的完成通知，停在边界的会话把它
收进持久化的待投递队列，不随旧进程丢。worker 收尾时还在等安全点就给停掉的转后台命令最多 1s 收口再落断点。
停在边界后用户又插话 / 排了 follow-up（`session.pendingMessageCount > 0`）：pi 要等 prepareNextTurn 返回后才把
它写进 jsonl，`checkRestart()` 每次检查都先看它，有就放开该会话的挂起、按回合进行中推迟，写入后到下一个边界或空闲再判。
Main 换进程后重发缓存的 spawn-parent（带 resumeFile）与之后的会话设置，新 worker 沿用断点里的 seq，
`nextStep=model-request` 时用原 turnId 走 `continueSessionActivity` 续跑。不发 `worker-exited`。

应用退出与安装更新复用同一套安全点（`agentHost.prepareAgentWorkerForQuit`）：will-quit 的 agent 收尾步骤
（`main/index.ts` 的 `attachAppQuitDrain`）和 `AutoUpdater.quitAndInstall()` 都先等 worker 落断点，再照常
`stopAgentWorkerForQuit` / `autoUpdater.quitAndInstall()`。要不要等由 `ipc/sessionIndex.needsQuitCheckpoint`
决定：有根回合在跑，或回合已结束但 `BackgroundTaskTracker` 里还有在跑的后台命令（重启 / 更新据此把空闲会话按
await-user 写进清单，命令结束时能被唤醒；普通退出让转后台命令挡住退出、弹等待层），都没有才直接放行；worker 推迟时报告
有工具在跑就等它结束，上限 `QUIT_TOOL_WAIT_LIMIT_MS`（5 分钟，也是等安全点的总上限），没有工具在跑（回复在写，
弹层 reason=`reply`）时按 `shared/quitLimits.replyWaitDeadline`：保底 `QUIT_REPLY_WAIT_FLOOR_MS`（60s）无条件等，
之后最近 `QUIT_REPLY_IDLE_MS`（20s）内还在出 token（正文 / 思考 / 工具参数增量，worker 在推迟报告的 `reply`
里带请求发出、首 token、最近出 token 时刻，按秒去抖重报）就顺延，最多 `QUIT_REPLY_WAIT_CAP_MS`（180s）。
依据是本机 30 天 9.4 万次请求：stop 的 P99 47s、toolUse 的 P99 56s，超过 60s 的八成还在持续出 token（多是写大补丁）。
超时照常退出（收尾中止命令）并写一行到 worker 退出日志，带上每个会话退出时在干什么（回复在写 / 工具在跑）；
等安全点结束时每次见过的模型请求再记一行：请求发出、首 token、最后出字、等了多久、结局（写完 / 空闲中止 /
总上限中止 / 强制退出）。assistant 消息落盘时带上 `timing`（stepStartMs / firstTokenMs / thinkingEndMs /
completedMs），投影白名单不透出，供以后统计。worker 收尾（`supervisor.shutdown`）时把没有工具在跑、回复
写到一半的根会话记下这一轮，中止（pi 留下 `stopReason=aborted`，原文多为 undici 的 `This operation was aborted`
或 pi-ai 重试等待的 `Request aborted`）落盘后断点记成同一 turnId 的 `model-request`；新进程
`continueAfterRestart` 先用 context_edit 把这条中止的回复移出模型上下文、再记一条 `enso-restart-resumed`
custom entry（targetId 指向它）后续跑；展示投影据此给这条消息打 `restartResumed`，时间线把它折叠成一行
「因重启中断，已在下方接着写」，展开看原文（用户点停止等其它中止照原样显示）。工具在跑时被中止的不自动续跑
（可能只执行了一半），记 await-user，靠退出中断记录提示「被关闭（安装更新），点重试继续」。超时后
`stopAgentWorkerForQuit` 在 worker 退出后读它收尾时落的断点（本次请求之后写的、没有在跑的工具），照样
写恢复清单；断点没落盘 / 是旧的 / 还有工具在跑就不写，原因记进 worker 退出日志。同一次退出只发一次请求，
收尾期间再次退出由 `appQuitDrain` 吞掉。清单写好后逐个会话记下处理结果（model-request 冷启动续跑 / await-user
等用户 / 不进清单）。退出记录 `running-at-exit.json` 在 before-quit 写：收尾后 `app.quit()` 会再触发一次
before-quit，此时回合已被停掉，`createExitRecorder` 在退出已确定时不让这次空快照抹掉第一次的记录，并停掉心跳。
断点落盘后 Main 把恢复清单写到 `dataDir/restart-manifest.json`
（`restartManifest.ts`：会话文件、白名单会话设置、turnId、nextStep、lastCompletedToolCallId、seq；
写后读回扫密钥样式与内存里真实下发过的凭据，命中即删文件；会话设置跟着之后的 set-* 命令更新，含
`set-builtin-tools` 的 disabledTools）。冷启动 `coldRestart.ts` 只在清单与配套断点
（writtenAt 对得上）都在时接管：第一代 worker 带断点 fork，`ipc/agent.resumeRootFromRestartManifest`
按原 generation 重走普通 spawn（cwd / 会话文件只认权威记录，凭据现取），续跑的会话从退出 / 更新中断记录里剔除。
安装更新失败时 `cancelAgentQuitCheckpoint` 撤掉清单，并按断点换代让会话接着跑。
菜单「重启」（`appMenu` → `services/appRestart.ts`）是整个应用重启：`app.relaunch()` 后窗口不关，先
`prepareAgentWorkerForQuit` 等安全点。主窗口重启弹层（`renderer/components/app/RestartWaitDialog.tsx`，
`ipc/appRestart.setRestartOverlay` 经 `APP_RESTART_WAITING` 推 `RestartOverlayState`，`restartOverlayFor` 由
重启状态推出）点下去立刻是「正在重启」；worker 报告有工具在跑时进入 waiting-for-tools，弹层改成等命令，
等到了切回「正在重启」。菜单项变为不可点的
「等命令跑完再重启…」。弹层「强制退出」走 `APP_RESTART_FORCE` → `appRestart.forceQuit()` →
`forceAgentWorkerQuit()`（按超时收尾并记日志）后立即放行退出，`stopAgentWorkerForQuit` 照常尽量补写清单。
等到结果（含超时）放行关窗确认、`app.quit()`，will-quit 收尾拿同一个结果。同一进程只登记一次
relaunch（多次会起多个实例），进行中菜单项不可点。
它不调用只换 worker 的 `requestGracefulWorkerRestart`。
新实例冷启动清单里有要续跑的会话时，同一个弹层显示「正在恢复会话」（`coldRestart.trackColdResume`）：
每个续跑会话收到 worker `parent-ready`、非 STALE 的 `parent-rejected`，或派发就失败即算结算，全部结算关掉；
`COLD_RESUME_OVERLAY_TIMEOUT_MS`（30s）到点没结算完也关并记日志。没有要续跑的会话不显示。启动时推送可能
早于渲染层订阅，主窗口挂载时经 `APP_RESTART_WAITING_GET` 补取；状态只推本机主窗口、只回本机主窗口的取值，
节点页面 / 远程浏览器（`electronAPI.remote`）不订阅。按归属关（`clearRestartOverlay`），恢复结束不会关掉随后点的重启弹层。
安装更新（`AutoUpdater`）与确认退出（`appCloseConfirm.setBeforeConfirmedQuit`）等安全点时经
`waitWithExitDialog` 用同一个弹层，waiting 态带 `exit`（restart / update / quit）换说明；「强制退出」交给
开弹层的路径，更新与退出按超时结束等待后照常安装 / 退出。

重启跨过转后台的命令（菜单「重启」与安装更新带 `keepBackgroundTasks`，普通退出不带，照旧停掉）：
本地 POSIX bash 的前台命令（`sessionShell` → `shell/detachedRun.withFileBackedExec`，仅
`ForegroundCommand` 登记过的调用）和本地 `background:true` 命令（`/bin/sh -c`）改为 detached
（setsid）+ stdin 关闭 + stdout/stderr 直写 `task-logs/run-<runId>.out`（O_APPEND），worker 轮询跟读；
同一行前置 `trap 'printf %s "$?" > run-<runId>.exit' EXIT` 记退出码，runId 因此出现在进程命令行里；
同时放进进程环境变量 `ENSO_RUN_ID`（exec 换掉 shell 后仍在）。
Windows、PowerShell、远程 ssh、pi 的 stdin 传命令方式照旧走管道，没有文件句柄，重启只能等它结束。
`graceful-restart{keepBackgroundTasks}` 时 `runningYielded(..., {exceptDetachable})` 只把脱离不了的算在途，
推迟事件带 `undetachableTasks`，Main 据此让等待弹层多一句说明（`RestartWaitReason`）。
`stopAgentWorkerForQuit` 在终止 worker 前发 `detach-background-tasks`，等 `background-tasks-detached`
回执（上限 `DETACH_ACK_TIMEOUT_MS`）：worker 读完已有输出、停止跟读、把任务移出本代，写
`dataDir/restart-background-tasks.json`（taskId、sessionId、脱敏截断的命令摘要、命令+cwd 指纹、cwd、pid、
runId、startedAt、进程启动时刻 runStartedAt、yieldedAt、deadlineAt、输出文件与已读偏移、退出码文件、日志路径；不含 env）。
新 worker 构造时读后即删（路径只认 logDir 下按 runId / taskId 推出的文件），`BackgroundTaskManager.recover`
用同一 taskId 重新登记：pid 在且认得出（`detachedRun.runIdentityMatches`：命令行含 runId，或 Linux 上
`/proc/<pid>/environ` 含 `ENSO_RUN_ID`，或 `ps -o etime` 推出的启动时刻与 runStartedAt 相差 3s 内）→ running，
按偏移接着读、日志追加；pid 不在 → 读完输出、按退出码文件标 done / failed；pid 在但都对不上（被复用）→ 不认、
不发信号，标 failed 并说明。macOS 读不到别的进程的环境变量，exec 之后靠启动时刻。
认回任务的完成通知在会话没打开时直接落 `pending-notifications`，并发 `session-wake-requested` 请 Main
按冷启动恢复清单（`coldRestart.wakeColdRestartSession`，只认 await-user 条目、每个会话一次）重走 spawn；
新 worker 启动时断点里 await-user 的会话若带着待投递通知（收尾期间结束的命令只存了盘）同样请求叫醒。
会话打开且没在续跑上一轮时立即把攒下的通知交给新一轮；会话已打开的走普通投递（闲则开一轮、忙则排到轮末）；
本代在重启中（`restart` 已请求）只存盘不请求。会话打开时 resume 快照带上任务；
同一会话树再起同一命令（同 cwd）由 `withBackground` 直接回「已在跑」，不重复启动。worker 没走交接就退出
（崩溃、被强杀）时文件直写的进程不会随 SIGPIPE 退出：下一代启动时 `sweepOrphanRuns` 按 `run-*.json`
登记，只杀「登记它的 worker 已不在、仍认得出是本次进程」的进程组，不扫进程表。
已知限制：shell 进程本身被直接信号杀掉时 EXIT trap 记的是最后一条命令的 `$?`；用户命令自设 EXIT trap 或
`exec` 换掉 shell 时取不到退出码（进程仍能认回、可停止，结束时按退出码不可得说明）。
子会话/coworker 不在边界停（父会话的工具正在等它），也不随换代恢复。

**升级 pi 必须复检第四处**：确认调用时机仍在 `turn_end` 之后、`turn_start` 之前，且 toolResult
已落盘。`gracefulRestart.pi.test.ts` 用真实 SDK 验证时机与「新会话从文件续跑不重跑工具」；
`supervisor.gracefulRestart.test.ts` 验证推迟、落盘与续跑；`node scripts/verify-graceful-restart.mjs`
跑进程级四条契约。

新增此类依赖前先找公开 API；确实没有时，三件事缺一不可：

1. 封成带注释的适配函数（说清为什么需要、上游行为是什么）
2. 回归测试断言**可观测结果**（文件落盘）而不是“调用了某私有方法”
3. 在本节登记

Pi 1.5 升级保留 TypeBox schema，`Type` / `Static` 从 `typebox` 直接导入；
`pi-ai` 主入口已移除这些导出，工具参数改由 `pi-schema` 校验。上述三处私有接口
已按真实 SDK 的持久化、续跑与插话回归复检。

预设仅替换开头角色段落，不替换整份系统提示词。在 `before_agent_start` 用
`replacePersonaParagraph` 匹配开头默认段落，`<tools>` 及之后的内容原样保留；
不使用 loader 的 `systemPrompt` / `systemPromptOverride`，避免绕过 pi 默认工具准则生成。
设置页默认预览也只展示 `DEFAULT_PERSONA_PROMPT`；升级 pi 时复检默认段落，匹配失败时
保留原文并追加角色描述。回归见 `systemPrompt.test.ts`、`supervisor.agentDispatch.test.ts`。
正文以 UUID 文件保存，Renderer 仅修改预设引用，Main
在设置原子落盘成功后才清理取消引用的文件，不能在 debounce 期间先删正文；回归见
`settingsPresetPrompts.test.ts`。配置导入为正文分配新 UUID，不覆盖本机同 ID 正文；旧导入
正文保留给设置备份恢复使用。

**系统提示与用量**：`promptCatalog.ts` 在 `before_agent_start` 用具名段精简 Pi 文档、技能和工具索引，
不改变工具注册、参数或审批。桌面完整操作指南由只读 `computer({code:"// help",read_only:true})`
按需返回，不触发桌面操作。Pi 1.5 在回合结束时重置 `session.systemPrompt`；计算固定占用时用
`getCurrentSystemMessage` 回放分支中的段落与工具增量，不能把原始技能、项目指令和全部注册工具再加一次。
无 system 消息时才回退到基础提示和活动工具。分类按 UTF-8 字节粗估，非供应商计费值。
升级 Pi 时复检 `promptCatalog.test.ts`、`contextOccupancy.test.ts` 和 `tools/computer.test.ts`。

**上下文分析**：`contextParts.ts` 只向 `session-meta` 和插件 `context_usage` 输出已知系统段的标识与估算大小，
不传提示正文或扩展自定义键。固定提示词包含系统段、工具定义、项目指令和技能目录，不含临时提醒。
`contextMap.ts` 用 `used / contextWindow` 决定剩余面积，已用区域按分类合计分配，避免实报与估算不一致时重复计入。

## 扫描器的三件套结构

`providerScan/` 和 `assetScan/` 都是同一套形状，新增扫描来源时照此扩展：

| 文件 | 职责 |
|------|------|
| `locations.ts` / 编排文件里的 `sourceSpec()` | 「去哪找」：各应用配置路径，含平台差异与自定义数据目录 |
| `readers.ts` / `skills.ts`、`mcp.ts`… | 「怎么读」：每种格式一个纯函数，返回归一化结构 |
| `index.ts` | 编排：遍历来源、去重标记、缓存明文、对外暴露 scan / collect |

读取器必须是**纯函数**：入参是路径，出参是归一化数组，不打印、不抛给上层。
格式解析失败就返回空数组（见 `assetScan/skills.ts` 的 `readFrontmatter`）。

单个来源出错不能让整体扫描失败 —— 编排层逐来源 try/catch，把状态记进报告：

```ts
try {
  // 读取该来源
  report.status = 'found';
} catch (error) {
  console.warn(`[AssetScan] Failed reading ${sourceId}:`, error);
  report.status = 'read-error';
}
```

## 敏感数据不出主进程

明文 API Key、MCP 的 env 值只保留在主进程的一次性缓存里：

```ts
// 仅保留最近一次扫描，供确认导入时取回完整数据（含 env 明文）
let lastScan: { scanId: string; byId: Map<string, Cached> } | null = null;
```

流程是两段式：

1. `scan()` 返回**脱敏候选**（`apiKeyMasked`、`envKeys` 只有键名）+ 一个 `scanId`
2. 用户确认后 `collect(scanId, ids)` 才从缓存里取出完整数据返回

`scanId` 不匹配就返回空数组，防止用过期的 id 捞数据。新增扫描类型时保持这个切分。

## 去重按各自的身份定义

不同资产的「同一个」含义不同，用错就会漏判或误判。当前的定义：

| 资产 | 指纹 | 为什么 |
|------|------|--------|
| 模型服务 | `baseUrl + apiKey` | 同一个端点同一把钥匙就是同一个服务 |
| 技能 | **名称**（小写） | 技能以名称调用，同名无法共存；同一技能常被多个工具各装一份到不同路径 |
| MCP 服务器 | 启动命令 + 参数，或 URL | 名字各家不同（`cunzhi` / `寸止`），命令才是身份 |
| 指令文件 | **内容 SHA-256** | 文件名相同内容各异（多家的 `AGENTS.md`），内容相同文件名各异（`CLAUDE.md` 与 `AGENTS.md` 常是同一份） |

实现在 `assetScan/index.ts` 的 `skillNameKey` / `mcpKey` / `seenInstructionHashes`。

重复项**标记而不丢弃**：候选带 `duplicated` 和 `duplicateReason`
（`registered` / `same-content` / `same-name`），界面上置灰且默认不勾选，
用户仍可手动选。三层都要拦：扫描标记、collect 批内去重、store 落库前再判一次。

## 异步资源替换与取消

- 缓存失效比较实际有效配置；Provider 的 ID 不变，不代表端点或凭证未变，删除记录也必须失效。
- 重配、刷新和关闭都要使旧初始化失效；成功、失败及 `finally` 只允许当前任务发布状态，过期资源须释放。
- 发出 abort 不等于文件 I/O 已结束。同目录下载重启前等待旧任务收尾，不能仅删除 `running` 后立即复用 `.part`。
- 回归须挂起初始化或重试，再跨事件轮次切换、取消和重开，验证旧任务不会覆盖新配置、释放新资源或删除新任务状态。

回归位置：`src/main/services/memoryHost.test.ts`、`src/main/services/chatModels.test.ts`、`src/main/services/memoryModels.test.ts`。

## 网络请求按协议分派

`providerApi.ts` 按 `ModelApiKind` 分派 URL、请求头和请求体。约定：

- base URL 为空时用 `DEFAULT_BASE_URLS` 兜底。
- 版本段用 `withVersionSegment()` 拼接，已含 `/v1` 就不重复加。
- 统一 15 秒超时（`AbortController` + `setTimeout`，`finally` 里清 timer）。
- 错误统一转成可读字符串：`errorText()` 截断响应体到 300 字符，
  `toMessage()` 把 `AbortError` 翻译成 `Request timed out`。
- 拉模型 / 连通性测试必须走 Chromium `net.fetch`，不要用 Node `fetch`。
  部分网关（Cloudflare）会按 TLS 指纹把 undici 拦成 403 挑战页；聊天能通是因为
  worker 装了系统代理，设置页主进程直连就会挂。发请求前先 `getProxyConfig().whenReady()`。

**连通性测试会真实调用模型**（`max_tokens: 1` 的最小请求），会计费。
没指定模型时退化为拉取模型列表，只验证鉴权和连通。改动这里要保持这个代价意识。

### 模型列表鉴权兼容（不推导聊天鉴权）

- 入口：`listModels(config: ProviderApiConfig): Promise<ListModelsResult>`。
- 仅第三方 `anthropic-messages` 目录首次返回 **401** 时，在同一个已解析 URL
  以 `Authorization: Bearer` 替换 `x-api-key` 再请求一次，保留 `anthropic-version`。
  官方请求按 `URL.hostname === 'api.anthropic.com'` 判断，不按整段 URL 或子串判断。
- 所有目录请求使用 `redirect: 'manual'`；3xx、403、429、5xx、网络异常和超时不触发
  鉴权回退。不能带着密钥跟随重定向，也不能把目录兼容逻辑扩展到 `/messages`。
- 成功响应必须是对象：Anthropic/OpenAI 含 `data` 数组，Google/Ollama 含 `models`
  数组。坏 JSON、HTML、错误结构均返回 `ok: false`；合法空数组仍可成功。
  非 2xx 不读取服务端响应体；异常继续脱敏。UI 在失败时不合并模型，空列表不删除旧行。
- 回归测试见 `providerApi.test.ts`：第三方 401→200 两次且同 URL；官方 401 一次；
  401→401 最多两次；非401和 AbortError 不回退；回退后的坏响应失败；
  Google/Ollama 空数组兼容；消息请求无新增回退或 redirect 设置。
- 错误：因为消息协议是 Anthropic，就认定目录必定接受 `x-api-key`。
  正确：仅对已观察到的目录 401 做有限兼容，不猜测模型实际可调用性。

## 写入校验

任何按渲染层传入的路径写文件，都必须先校验。`instructionStore.ts` 的两道：

```ts
// 1. id 只接受 uuid 形态，避免路径穿越
const isValidId = (id: string): boolean => /^[a-f0-9-]{36}$/i.test(id);

// 2. 写回源文件前，核对该路径确实是这个条目已登记的 sourcePath
function isRegisteredSource(id: string, sourcePath: string): boolean { ... }
```

没有第二道，`instructions:write-source` 就成了「渲染层可写任意文件」的通道。
新增任何写文件通道时想清楚：**攻击者控制这个参数能写到哪里**。

## browserHost：内嵌浏览器宿主

`browserHost.ts` 持有 `persist:enso[-dev]-browser` 独立 session 与 tab 表（按 agent
`sessionId` 记「当前 tab」）。worker 经 `browser-invoke` 事件调用，Main 回 `browser-result`。

- URL 门在 `@shared/browser/urlPolicy`：只放 http(s)；`will-navigate` / `will-redirect` /
  `setWindowOpenHandler` 都过同一道。
- 模型可用的 `browser_cdp` 只走 `@shared/browser/cdpPolicy.assertAllowedCdpMethod`：给调试面
  （Runtime / DOM / CSS / Profiler / Performance / Log / Network.enable），拒 `Input.*`、Cookie、
  `Page.navigate`、下载、`Target.*` / `Browser.*` / `Storage.*`。点击 / 输入 / 导航一律走专用工具，
  要放宽先改策略测试再改名单。host 自用的 CDP（截图、设备度量）不过这道门。
- 快照只收视口内可见控件（带 `kind=click|fill|select`）和可见正文，不把屏外文章推进模型。
  password 控件要进 snapshot（`kind=fill`），但**不带当前值**；file / hidden 仍排除。
- 点 / 填 / 键 / 滚 / 选 / 拖走页内脚本 DOM 事件（`@shared/browser/pageScripts`），ref 只认最近一次快照。
  点/填前 `elementFromPoint` 检查遮挡（先隐掉锁定遮罩）；被挡住返回 covered，不要当 stale 重试死 ref。
  动作后在页内等两帧或 50ms，combobox 输入最多再等 200ms 出建议。
- 拖拽不走合成 `MouseEvent`（HTML5 DnD / 部分库不认）。Main 先隐锁定遮罩，再
  页内用同一份 `DataTransfer` 发 `dragstart/dragover/drop`（原生 HTML5），然后
  `webContents.sendInputEvent` 发可信 mouseDown → 先微移 8px → 分段 mouseMove → mouseUp
  （jQuery UI 一类 mousedown 拖拽）。模型仍不能调 `Input.*`。
- 锁定两层防：页内 `PAGE_LOCK_OVERLAY_SCRIPT` 吞用户指针 + renderer 把锁定当 `covered` 让 guest 沉底，
  hover 遮罩与「接管」按钮画在 renderer（见 windows.md 层级一节）。
- 浏览器工具 `executionMode: 'sequential'`：navigate 会清 ref，并行必假 stale。
- 回合结束（`turn-completed` / `turn-failed`）关未锁且用户没在看的 tab；`parent-ended` 强关。

## 用量「按项目」不能用 cwd basename

`parseSessionJsonl` 从 session 头 `cwd` 取叶子目录名当 `project`。Enso 隔离 worktree 的路径是
`userData/worktrees/<projectId>/<8 位会话短 id>`，叶子名会变成 `3085e88f` 这类 hash，
设置页「按项目」就会把同一仓库拆成多个条目。

正确身份是**主项目名**，不是当前工作目录名：

- 解析层仍保留 basename + `cwd`（jsonl 事实）
- 归并在 `usage/projectLabel.ts`：用 settings 项目 + `worktrees.json` 按 cwd / 叶子名 / `worktrees/<projectId>/…` 映射
- `ingestSessionJsonl` 与 `getUsageSummary` 都走同一套别名，旧账本只剩短 id 也能并回去

Wrong：`project = basename(cwd)` 直接进聚合。
Correct：`usageProjectLabel(basename, cwd, aliases)` 后再 `aggregateUsage`。

## 用量解析缓存

会话目录可达 GB 级，全量解析一次要数秒。`usage/parseCache.ts` 把每个 jsonl 的解析结果按
`mtime/size` 落盘到 sessions 同级 `usage-cache/<文件名>.json`（内存再叠一层），重启后只读小缓存；
账本文件同样按 `mtime/size` 在内存复用。

- 缓存存的是**未套别名**的解析原值，别名仍在读取时套用；账本存的是套过别名的冻结值，两者不能互相替代
- `parseSessionJsonl` 输出语义变化必须递增 `CACHE_VERSION`，否则旧缓存会继续生效
- jsonl 消失时 `loadSessions` 同步清掉对应缓存文件
