# Spec Delta

## ADDED Requirements

### Requirement: 小说创建按真实空间主目录核验绑定

创建、幂等重试、书架状态核验与作品解析 MUST 以 DSH 空间默认环境的主目录与绑定作品目录一致为准（支持 `environments.mainDirectory` 并提供兼容回退），两侧路径规范化后再比较，不得仅因空间实体不含直接路径字段而判为不一致。空间或默认环境缺失与目录指向不一致 MUST 区分错误码；校验失败不得新建额外空间、覆盖目录或改写骨架。

#### Scenario: 真实实体结构下创建并落盘骨架

- **WHEN** 用户确认在专用空文件夹创建小说，且空间服务 `get(id)` 返回含 `id`、`defaultEnvironmentId`、`sessionIds` 而不含 `path` 的实体，`environments.mainDirectory(defaultEnvironmentId)` 指向该文件夹
- **THEN** 新 DSH 空间仅创建一次，小说骨架与登记均完成并在书架显示可用作品卡（`0` 章、`0` 字），不再抛 `novel_workspace_mismatch`

#### Scenario: 空间主目录被改指其它位置

- **WHEN** 已登记作品对应空间仍存在，但其默认环境主目录被改为另一个目录
- **THEN** 作品解析与书架核验返回 `novel_workspace_mismatch`，作品卡标为不可用并提供重试，不读写其它目录、不自动重绑或新建空间

#### Scenario: 空间或默认环境记录缺失

- **WHEN** 已登记作品的空间 id 在登记服务中不存在，或空间存在但其默认环境记录缺失（`mainDirectory` 返回空或抛环境未知错误）
- **THEN** 核验返回 `novel_workspace_missing` 或明确的 `novel_workspace_unavailable`，而非误判目录被替换或落盘失败，且不触碰磁盘目录

#### Scenario: 空间创建返回值路径经别名规范化比较

- **WHEN** `workspaceController.create` 返回 `created: true`、`workspaceId` 有效且 `workspace.path` 为指向同一实际目录的符号链接或等价拼写
- **THEN** 两侧经 `realpath` 归一化相等后视为匹配并继续骨架初始化；若归一化后仍不等或 `created` 非 `true` 才按空间创建未确认处理

### Requirement: 小说目录重叠与非空判定准确可解释

新建与目录预检 MUST 在产生空间或文件副作用前按「目录存在且可读写 → 重叠 → 非空 → 既有 DSH 空间占用」顺序判定。重叠拦截已登记作品目录、插件私有存储目录及未清理的冲突未完成记录（含符号链接与等价目录身份），错误需区分已登记作品与未完成记录并给出相关书名或目录。除 `.DS_Store` 外任何条目均使目录非空；`.DS_Store` 在骨架归属核对中同样被忽略且不被增删改。

#### Scenario: 非空且已被空间占用的目录优先说明非空

- **WHEN** 选定目录含用户文件且该目录同时已绑定某个 DSH 空间
- **THEN** 返回 `novel_directory_not_empty` 而非 `novel_workspace_occupied`，不写入文件、不新增登记条目、不注册新空间

#### Scenario: 残留未完成记录导致的重叠给出区分提示

- **WHEN** 新请求的目录与一个未清理的 `pending` 目录重叠（相同、父子或等价目录身份）
- **THEN** 返回 `novel_directory_overlap`，其 `message`（及 `details`）明确说明冲突来自「未完成创建记录」并给出该记录书名或路径、提示可在创建面板清理后重试或另选空目录，且磁盘内容与既有登记不变

#### Scenario: 与已登记作品重叠仍严格拒绝

- **WHEN** 选定目录是某已发布 `ready` 作品目录本身、其子目录、父目录或指向同一目录的符号链接
- **THEN** 返回 `novel_directory_overlap`（`conflictKind` 为 `work`），不创建空间、不写入骨架，既有作品绑定不变

#### Scenario: 仅含 .DS_Store 的目录视为可用空目录

- **WHEN** 空文件夹中只有 Finder 生成的 `.DS_Store`，或骨架写入前后 Finder 在该目录新增了 `.DS_Store`
- **THEN** 不抛 `novel_directory_not_empty` 或 `novel_creation_ownership_unknown`，创建成功且原 `.DS_Store` 保留、不被插件删除或写入骨架回执

#### Scenario: 其它隐藏文件仍判定非空

- **WHEN** 候选文件夹中含 `.active-book`、`.git` 或除 `.DS_Store` 外的任意文件/子目录
- **THEN** 返回 `novel_directory_not_empty`，所有原文件与目录原样保留

### Requirement: 小说目录选择器的起点、可见项与取消

目录选择路由与浏览组件 MUST 把调用方取消信号传给底层原生选择或目录列举能力；关闭、切换目录或请求中止不得当作错误展示。选择器的浏览起点、隐藏项过滤与错误本地化 MUST 以可选参数提供且默认保持现有媒体/设置调用行为；小说选目录时使用已选目录作浏览起点（未选回退 home）、过滤可选子目录列表中的隐藏项但保留面包屑完整层级，并对浏览错误码给出本地化提示。

#### Scenario: Host 透传取消信号到 pick 和 list

- **WHEN** 客户端中止 `pick_output_directory` 或 `list_output_directory` 请求
- **THEN** Host 把该请求的 `request.signal` 传给 `capability.pick` 与 `capability.list`，使底层原生选择器或目录扫描收到同一中止信号

#### Scenario: 关闭浏览或取消选择不显示错误

- **WHEN** 用户在浏览加载中关闭选择器、快速切换目录导致前一次读取被取消，或在原生选择器中点击取消
- **THEN** 界面不显示 `role="alert"` 错误条、不写入 `failedListing`，也不发起目录预检或小说创建请求

#### Scenario: 小说浏览起点与隐藏项过滤不影响媒体调用

- **WHEN** 小说表单已有选定路径 `/a/b`，用户重新打开浏览选择器，当前目录列举含 `.git`（`hidden: true`）与 `sub`（`hidden: false`）
- **THEN** 首次列举目标为 `/a/b`（若该目录已不可读则回退可加载祖先或 home 并保留重试能力），可选子目录列表只显示 `sub` 而面包屑仍保留完整祖先链；未传新参数调用 `DirectoryPickerDialog` 时仍从默认目录开始且不滤掉隐藏项

#### Scenario: 浏览底层错误码映射为本地化文案

- **WHEN** 列举目录失败且错误码为 `directory-unreadable`，或新建文件夹返回 `directory-exists`、`directory-create-failed`
- **THEN** 选择器分别展示本地化的「无法读取目录」「同名文件夹已存在」「无法创建文件夹」提示（中英随界面语言），不原样展示 `cannot list ...` 等底层英文异常串

### Requirement: 小说选定目录即时预检与提交门禁

Host MUST 提供 owner 专用的只读目录预检动作 `novel_library_validate_directory`，以与正式创建一致的规则判定给定绝对 `path`（及可选 `novelId` 排除项）能否用于新建，返回 `ok: true` 和 `{ valid, code?, message?, conflictKind?, canonicalPath? }`，不产生空间、文件或登记副作用。小说创建在原生或浏览选定目录时立即预检：浏览预检失败保持选择器打开就地报错；原生选定后在表单显示候选路径与检查状态；检查中、未通过或路径为空时 MUST 禁用「确认创建」。正式创建仍在服务端原子复核全部条件。

#### Scenario: 预检合法目录零副作用

- **WHEN** 对存在、可读写、为空、未占用且不重叠的绝对目录调用 `novel_library_validate_directory`
- **THEN** 返回 `ok: true` 且 `valid: true`、带规范化 `canonicalPath`，磁盘目录仍为空、无新 DSH 空间、小说登记文件无新增或改动

#### Scenario: 预检拒绝非法目录返回结构化原因

- **WHEN** 分别预检非空目录、与已登记作品重叠目录、与残留 `pending` 重叠目录、被其它 DSH 空间占用目录、不存在目录
- **THEN** 均返回 `ok: true` 且 `valid: false`，附对应错误码（依次为 `novel_directory_not_empty`、`novel_directory_overlap`（按对象给 `conflictKind` 为 `work` 或 `pending`）、`novel_workspace_occupied`、`novel_directory_missing`）和本地化 `message`，不抛通用传输失败

#### Scenario: 浏览选定无效目录就地保留选择器

- **WHEN** 用户在应用内目录浏览点击「选定此目录」，而当前目录预检 `valid: false`
- **THEN** 浏览选择器保持打开并展示具体原因，不关闭、不回填无效路径到表单、不调用 `novel_library_create`；用户改选合法目录预检通过后才关闭浏览并回填路径

#### Scenario: 原生选定无效目录禁用提交并在通过后放行

- **WHEN** 原生选择器先后为用户返回一个与作品重叠的目录和一个合法空目录
- **THEN** 第一次表单显示该路径与具体失败原因且「确认创建」禁用；第二次检查通过后错误清除且「确认创建」可用，点击后才发送 `novel_library_create`

### Requirement: 未完成创建记录可见且可安全放弃

Host MUST 提供只读的 `novel_library_pending`（返回 `pending` 摘要数组，含 `novelId`、`title`、`path`、`createdAt` 及可选模板标记，不含内部回执）与 `novel_library_discard_pending`（必须 `confirm: true`，仅处理 `stage: 'pending'` 条目）。放弃时若条目绑定的 DSH 空间仍存在、主目录与条目一致、`sessionIds` 为空且登记服务支持 `delete`，先注销该空间登记（保留目录），再移除插件 `pending` 记录及指向它的 `templateTargets` 引用并返回 `workspaceRemoved: true`；空间有会话、主目录不符或服务不支持注销时不注销空间，仍移除插件 `pending` 记录并返回 `workspaceRemoved: false`。全过程不删除磁盘目录、文件或会话，不触碰 `ready` 作品。

#### Scenario: 放弃卡死的无会话空空间意图后可原地建书

- **WHEN** 某非模板 `pending` 记录含 `workspaceId`，对应空间主目录与该记录一致且 `sessionIds` 为空，用户在确认后调用 `novel_library_discard_pending`
- **THEN** 该 DSH 空壳空间登记被注销且返回 `workspaceRemoved: true`，磁盘目录仍存在且未被写入，插件 `pending` 记录被移除；随后用户可在同一目录以新书名成功创建小说

#### Scenario: 有会话或主目录不符的空间不被注销

- **WHEN** `pending` 记录关联的空间 `sessionIds` 非空，或其主目录已指向其它路径，或空间服务无 `delete` 方法
- **THEN** 不调用 `workspaceRegistry.delete`，会话与磁盘文件均不受影响；插件 `pending` 记录仍被移除并返回 `workspaceRemoved: false`，此后该目录若仍绑定空间则按空间占用规则处理

#### Scenario: 未确认或目标是已登记作品时拒绝放弃

- **WHEN** 以 `confirm` 非 `true` 调用 `novel_library_discard_pending`，或传入 `novelId` 对应的是 `ready` 作品（或不存在）
- **THEN** 返回明确错误（`novel_delete_confirmation_required` 或 `novel_not_found`），`library-v2.json`、DSH 空间与磁盘文件均不改动

#### Scenario: 创建面板展示并清理未完成记录且不污染书架网格

- **WHEN** 登记中存在 `pending` 记录（如本机 `new1`、`new2` 类卡死记录），用户打开「创建小说」对话框并确认清理其中一项
- **THEN** 清理列表出现在对话框内而非书架作品网格内，展示未完成项书名、目录与模板标签；放弃成功后列表与目录预检状态刷新，用户可在原目录重新创建；无 `pending` 时该区块不显示，书架网格仅含创建卡与已发布作品卡

#### Scenario: 未完成列表接口只读且仅含摘要

- **WHEN** 调用 `novel_library_pending`
- **THEN** 返回 `ok: true` 与 `pending` 数组，每项含 `novelId`、`title`、`path`、`createdAt` 及存在的 `templateId`/`templateLaunch` 标记，不含 `receipts` 等内部字段，且调用前后登记文件、目录与空间均无变化

### Requirement: 模板未完成初始化可显式续作或放弃

当模板目标返回 `empty, pending: true`、查询报 `novel_template_initialization_pending` 或续作报 `novel_template_resume_mismatch` 时，界面 MUST 基于 `novel_library_pending` 展示该模板未完成记录的原书名与原目录，并提供两个显式分支：「按原书名和原目录继续」（预填/锁定原值并以 `resumePending: true`、`templateLaunch: true` 提交，由服务端恢复原 `novelId`）与「放弃并重新创建」（确认放弃后重新查询模板目标，进入可自由填写书名与选新目录的表单）。不得自动新建额外作品或自动切换模板关联。

#### Scenario: 丢失本地回执后按展示的原值一键续作

- **WHEN** 某模板有一条 `templateLaunch` 的 `pending` 记录，用户刷新页面（本地回执已丢）后进入该模板页
- **THEN** 页面直接展示并预填原书名与原目录，点击继续后发送 `resumePending: true`、`templateLaunch: true`、`confirm: true`，服务端恢复原 `novelId` 并打开同一作品工作台，不新建第二个 DSH 空间

#### Scenario: 显式放弃后可用新书名新目录创建该模板

- **WHEN** 用户在模板未完成页选择「放弃并重新创建」并确认
- **THEN** 对应 `pending` 记录被放弃（磁盘目录保留），随后重新查询模板目标返回非 `pending` 的空目标，表单恢复空白可编辑并可另选目录，确认后创建全新 `novelId` 作品并关联该模板

#### Scenario: 多条或混杂 pending 阻塞不再形成重试死循环

- **WHEN** 同一模板存在多条 `pending` 或混杂的未完成记录导致 `novel_template_target` 抛 `novel_template_initialization_pending`
- **THEN** 模板页展示可理解说明以及该模板各未完成记录的列表与逐项放弃入口，而非只有反复请求同一失败接口的「重试」按钮；清理后按零条或多条剩余状态进入空白表单或显式选择

#### Scenario: 续作不匹配时不另建作品或改关联

- **WHEN** 提交 `resumePending` 的书名、目录或目录身份与原 `pending` 记录不匹配
- **THEN** 服务端返回 `novel_template_resume_mismatch` 且不新建空间、不改 `templateTargets`；界面保留页内错误并继续提供「填入原值重试」与「放弃后重建」入口

### Requirement: 小说作品卡删除按钮与确认流程对齐图片和视频

小说作品卡删除入口 MUST 使用与图片/视频卡片一致的 `mc-tile-remove` 圆形半透明徽标与 `×` 字符（封面左上区域、`title` 取 `delete` 文案，桌面悬停卡片或聚焦按钮时显现，无悬停设备常显），保留含作品标题的无障碍名称，替代原右上角垃圾桶 SVG 按钮。点击后弹出与图片/视频 `RemoveWorksDialog` 同构的共享 `Modal`（`mc-confirm-modal`）：头部仅标题 `removeRecordTitle`、正文含作品名与 `mc-hint` 范围说明、底栏直接排列「取消」与危险色「确认移除」按钮。后端移除仍只注销登记/清理私有封面与模板关联、保留本地目录/空间/会话并拦截活跃运行。

#### Scenario: 删除按钮图标、样式与可达性一致

- **WHEN** 渲染作品卡（含 `available: false` 的作品卡）
- **THEN** 删除按钮 class 含 `mc-tile-remove`、内容文本为 `×` 而非垃圾桶 SVG，可访问名称含作品标题（`novelLibraryDeleteFor`），悬停提示为 `delete` 文案，且点击不触发进入作品；小说卡片悬停或按钮聚焦时按钮 `opacity: 1`，`(hover: none)` 设备下常显

#### Scenario: 取消、Escape 或遮罩关闭零请求且弹窗结构同构

- **WHEN** 点击 `×` 打开确认弹窗后分别点击「取消」、按 Escape 或点击遮罩（非忙碌状态）
- **THEN** 弹窗以共享 `Modal` 渲染并带 `mc-confirm-modal`，头部无额外「关闭」按钮、底部直接排列「取消」与「确认移除」两个按钮，三种关闭方式均直接关闭弹窗且 `novel_library_delete` 调用次数为 `0`、作品卡保留

#### Scenario: 确认移除成功仅移除该卡并复位焦点

- **WHEN** 在确认弹窗点击「确认移除」且 Host 返回匹配 `novelId`
- **THEN** 客户端以 `{ novelId, confirm: true }` 调用一次 `novel_library_delete`（忙碌期间重复点击不再发送），成功后关闭弹窗、仅该作品卡从书架消失、其它作品卡不变、播报移除结果且焦点落在书架主标题

#### Scenario: 删除失败与活跃运行拦截保持卡片可重试

- **WHEN** `novel_library_delete` 首次抛出错误（含 `novel_delete_run_active` 或存储错误）
- **THEN** 弹窗保持打开、作品卡仍在，`role="alert"` 内显示具体原因，确认按钮文案变为 `retry`（「重试」）；点击重试以同一 `novelId` 再次请求并在成功后按成功路径移除；忙碌期间「取消」禁用且关闭回调不关闭弹窗

#### Scenario: 移除只注销登记而不删本地内容

- **WHEN** 对已登记作品确认移除（包括作品目录暂时丢失或已移动的作品卡）
- **THEN** 服务端仅删除 `library-v2.json` 中该 `ready` 条目、私有封面文件及指向它的 `templateTargets` 项（不要求目录仍可访问），磁盘作品目录、文件、DSH 空间与会话均保留，弹窗 `mc-hint` 说明文案与此范围一致
