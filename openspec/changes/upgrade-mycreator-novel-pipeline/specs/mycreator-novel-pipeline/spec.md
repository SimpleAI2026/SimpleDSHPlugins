# Spec Delta

## Purpose

规定 MyCreator 小说模式的细化目录契约、升级后的大纲守卫、单章七阶段写作流水线、上下文包组装、确定性检查、带证据审稿校验、事务化状态提交、可重建投影、运行账本恢复与取消，以及既有小说工作区的兼容行为。

## ADDED Requirements

### Requirement: 细化小说目录契约

小说工作区 MUST 遵循细化目录契约：`设定/` 存世界观、人物与 `文风基准.md`；`大纲/` 以 `细纲_第NNN章.md` 作为每章写作合同；`追踪/state.json` 为唯一权威状态，包含 `schema_version`、`state_revision`、`last_chapter`、`character_snapshots`、`foreshadows`、`timeline_events`、`constraints`、`next_chapter_commitments` 与 `chapter_summaries`；`追踪/*.md` 为派生视图；`.novel/runs/<runId>/` 存运行产物，`.novel/commits/` 存提交记录，`.novel/index.json` 为可重建索引；`.novel/` 与 `追踪/state.json` 不进入字数统计与正文分组。

#### Scenario: 逐章细纲按章号识别

- **WHEN** 工作区存在 `大纲/细纲_第001章.md`、`大纲/细纲_第12章.md` 或其他前导零写法
- **THEN** Host 将其规范化为对应章号的细纲合同，并能为目标章匹配到唯一细纲文件

#### Scenario: 字数统计排除状态与运行产物

- **WHEN** 扫描小说工作区计算全书字数与文件数
- **THEN** 仅正文章节计入字数，`.novel/`、`追踪/state.json` 与 `追踪/` 派生视图不计入正文字数，且文件面板仍能查看这些文件

#### Scenario: 索引与运行缓存可删除重建

- **WHEN** 用户删除 `.novel/index.json` 或旧运行缓存后重新扫描或执行投影
- **THEN** Host 能由 `追踪/state.json`、正文与提交记录重建索引，权威状态不丢失

### Requirement: 升级后的大纲守卫

`tools/pre-execute` 小说守卫 MUST 仅在小说工作区（存在 `大纲/`、`追踪/` 或 `.novel/`）生效，并在代理调用写工具**新建** `正文.md` 或 `正文/第N章…` 时，要求目标章存在非空壳细纲且工作区存在合法 `追踪/state.json`；缺少任一条件 MUST 返回 `deny` 与可操作原因。「非空壳」指去除 Markdown 标题与占位标记后正文不少于 40 字；编辑已有正文、非小说工作区与 `apply_patch` MUST NOT 被该守卫拦截。

#### Scenario: 缺少目标章细纲时拒绝新建正文

- **WHEN** 代理在含 `大纲/总纲.md` 但缺少 `大纲/细纲_第003章.md` 的小说工作区尝试新建 `正文/第3章.md`
- **THEN** 守卫返回拒绝，原因说明需先补齐第 3 章细纲与追踪状态，不创建文件

#### Scenario: 空壳细纲或缺失状态文件时拒绝

- **WHEN** 代理尝试新建章节，但目标章细纲仅有标题/模板占位（不足 40 字），或 `追踪/state.json` 不存在、不是合法 JSON、缺少必要字段
- **THEN** 守卫返回拒绝并指出具体缺失项，不创建文件

#### Scenario: 前置齐备时放行新建

- **WHEN** 目标章细纲正文达到门槛且 `追踪/state.json` 合法
- **THEN** 守卫放行新建 `正文/第N章…` 的写工具调用

#### Scenario: 已有正文与非小说工作区不受影响

- **WHEN** 代理修改已存在的正文章节，或在不含小说目录特征的普通工程工作区写文件
- **THEN** 守卫直接放行，不读取或要求任何小说契约文件

### Requirement: 单章七阶段流水线与阶段产物

每次「写下一章」「重写指定章」或「审校当前章节」提交 MUST 创建带唯一 `runId` 的运行，并按「细纲 → 上下文包 → 起草 → 确定性检查 → 带证据审稿 → 状态提交 → 投影」顺序推进；每阶段 MUST 将产物写入 `.novel/runs/<runId>/`（至少 `run.json`、`context-pack.json`、`context-pack.md`、`draft.md`、`checks.json`、`review.json`，修订时另有 `revision.md` 与 `delta.json`）；起草、检查、审稿与修订阶段 MUST NOT 直接写入 `正文/` 或 `追踪/state.json`；审稿与证据校验完成后运行 MUST 进入等待作者裁决（`awaiting_commit`），只有作者确认的状态提交成功后才写入章节并递增 `state_revision`。

#### Scenario: 正常完成的七阶段运行

- **WHEN** 第 N 章满足细纲与状态前置条件并提交「写下一章」
- **THEN** Host 创建运行并按七阶段顺序产出对应产物文件，每个阶段状态记录在 `run.json`；阶段 1 至 6 期间 `正文/` 与 `追踪/state.json` 保持原样，状态提交成功后才出现新章节且 `state_revision` 加一

#### Scenario: 细纲阶段校验失败不进入后续阶段

- **WHEN** 提交运行时目标章细纲缺失、空壳或 `追踪/state.json` 非法
- **THEN** 运行在细纲阶段失败并记录原因，不生成后续阶段产物，不修改正文与状态

#### Scenario: 提交被阻断时正文与状态不变

- **WHEN** 确定性检查存在 error，或审稿存在未豁免 blocker 导致状态提交被拒绝
- **THEN** 运行标记失败或等待作者处理，不写入 `正文/` 与 `追踪/state.json`

### Requirement: 上下文包组装与预算清单

上下文包 MUST 由 Host 按确定性规则组装，优先级为：用户写作要求 > 本章细纲 > 设定与文风基准 > 追踪状态（角色快照、未回收伏笔、约束、下一章承诺、最近章节摘要）> 上一章结尾 > 按需检索片段。必须常驻项 MUST 完整纳入，软上下文受预算约束并在清单中记录省略项；MUST NOT 整本读入全部卷纲或全部正文；`context-pack.json` 的 manifest MUST 记录每个来源的路径、内容 hash、优先级、是否纳入、字数或预算估算与省略原因，`context-pack.md` MUST 与清单一致且可复核。

#### Scenario: 构建第 N 章上下文包

- **WHEN** Host 为第 N 章构建上下文包
- **THEN** 包内必含用户写作要求、`细纲_第N章`、`追踪/state.json` 的关键状态、上一章结尾与最近章节摘要；manifest 列出各来源路径、hash 与优先级

#### Scenario: 超预算时按优先级省略并记录

- **WHEN** 软上下文总长度超过配置预算
- **THEN** Host 按优先级保留必须常驻项、截断或省略低优先级内容，并在 manifest 中逐项记录 omitted 与原因

#### Scenario: 缺失可选来源如实标记

- **WHEN** 工作区没有卷纲、上一章结尾或最近摘要
- **THEN** 上下文包仍能生成，manifest 标注这些来源缺失或省略，不编造内容

### Requirement: 确定性检查规则

确定性检查 MUST 由 Host 脚本执行而非模型判断，至少覆盖：正文字数下限、结尾截断与未闭合引号、重复段落或重复短句退化、模板占位与工程词残留、目标章号与细纲章号一致性；结果 MUST 写入 `checks.json`，含 `errors[]`、`warnings[]` 及规则标识与证据位置；存在 `error` MUST 阻断状态提交，`warning` 不阻断但 MUST 在审稿与提交界面展示。

#### Scenario: 字数不足或结尾截断产生阻断错误

- **WHEN** 草稿正文去空白后字数低于该章配置下限（默认 2000，可读取 `追踪/state.json` 中设置），或结尾以未完成标点/未闭合引号截断
- **THEN** `checks.json` 产生对应规则标识的 error 并记录位置或实测值，状态提交不可用

#### Scenario: 重复退化与占位残留被检出

- **WHEN** 草稿包含反复重复的段落/短句或模板占位与工程词
- **THEN** `checks.json` 产生对应 error，包含命中片段的位置与证据

#### Scenario: 全部检查通过后可进入提交

- **WHEN** 草稿满足全部确定性规则
- **THEN** `checks.json` 的 `errors` 为空（可有 warning），运行可继续审稿并在满足其他条件后提交

### Requirement: 带证据审稿与证据校验

带证据审稿 MUST 输出结构化 `review.json`，每个 Finding MUST 包含 `id`、`severity`（`blocker`、`major`、`minor`）、`category`、`message`、`suggestion` 与 `evidence.quote`；Host MUST 逐条校验 `quote` 能在当前草稿/选定修订稿原文中逐字命中（仅统一换行与首尾空白），命中时记录位置，未命中 MUST 标记 `source_mismatch` 且不得作为有效的阻断项；审稿 MUST NOT 改写草稿本身；`blocker` 默认阻断状态提交，`major` 与 `minor` 仅作提示并可被作者豁免，豁免原因写入提交记录。

#### Scenario: 证据引用命中原文

- **WHEN** 审稿 Finding 的 `evidence.quote` 是草稿中的连续原文子串
- **THEN** Host 校验通过并记录该引用在草稿中的行号或偏移，作为有效 Finding 展示

#### Scenario: 证据引用不命中

- **WHEN** Finding 的 `evidence.quote` 在草稿中找不到逐字匹配
- **THEN** Host 将该 Finding 标记 `source_mismatch`，界面显示来源不匹配，且不因该 Finding 阻断提交

#### Scenario: 审稿产物非法时阶段失败

- **WHEN** `review.json` 缺失、不是合法 JSON、缺少必要字段或 `severity` 不在允许枚举内
- **THEN** 审稿阶段判定失败并记录原因，可重试，不修改正文与状态

### Requirement: 事务化状态提交

状态提交 MUST 接收 `expected_state_revision` 与类型化 `delta`（至少包含 `chapter_summary`、`character_changes`、`foreshadow_changes`、`timeline_events`、`constraints`、`next_chapter_commitments`），在 Host 校验 schema 合法、确定性检查无 error、无未豁免 blocker 且 `expected_state_revision` 等于当前 `追踪/state.json` 的 `state_revision` 后才执行；成功时 MUST 原子写入正文章节、更新状态（`state_revision` 加一、更新 `last_chapter` 与摘要及增量字段）并写入 `.novel/commits/<commitId>.json`（记录前后 revision、内容 hash、runId、采用的草稿/修订、豁免列表与时间）；任何失败或并发冲突 MUST NOT 产生部分写入。

#### Scenario: 提交成功与记录可追溯

- **WHEN** 前置检查与审稿处置满足条件且 revision 匹配时执行状态提交
- **THEN** 正文章节文件按契约写入，`追踪/state.json` 的 `state_revision` 加一、`last_chapter` 更新并合并 delta，`.novel/commits/` 出现提交记录且含内容 hash、前后 revision、runId 与豁免列表

#### Scenario: 乐观并发冲突拒绝写入

- **WHEN** 提交时的 `expected_state_revision` 与当前 `state_revision` 不一致
- **THEN** Host 返回冲突错误，正文、`追踪/state.json` 与提交记录均保持不变

#### Scenario: 非法 delta 或阻断项未清

- **WHEN** delta 缺少必要字段、类型错误、存在检查 error 或存在未豁免 blocker
- **THEN** Host 拒绝提交并返回可读原因，不写入任何文件，不递增 revision

#### Scenario: 写入失败不留半成品

- **WHEN** 提交过程中写章节或写状态发生错误
- **THEN** 已写入部分回滚或仅保留临时文件不被识别为正式章节/提交记录，重试不会重复递增 `state_revision`

### Requirement: 状态投影与索引可重建

状态提交成功后 MUST 由 Host 基于 `追踪/state.json` 与已提交章节确定性生成派生视图（至少 `追踪/上下文.md`、`追踪/伏笔.md`、`追踪/时间线.md`，均标注生成依据的 `state_revision`）并更新 `.novel/index.json`（章节清单、字数与状态摘要）；投影失败 MUST 保留已提交权威状态并把运行标记为 `projection_pending`，提供重建动作且重建不重复递增 revision；MUST NOT 以派生视图作为权威来源回写 `追踪/state.json`。

#### Scenario: 提交后投影反映最新状态

- **WHEN** 状态提交成功并执行投影
- **THEN** `追踪/上下文.md` 展示最新位置、活跃角色与未回收伏笔，`追踪/伏笔.md` 与 `追踪/时间线.md` 与 `state.json` 一致，并标注当前 `state_revision`

#### Scenario: 投影失败可独立重建

- **WHEN** 投影写入失败或被手动删除派生文件/索引
- **THEN** 运行标记 `projection_pending` 或保持成功状态，权威状态与正文可读；重建动作从 `state.json` 与正文重新生成派生视图与索引且不改变 `state_revision`

#### Scenario: 手改派生视图不回写权威状态

- **WHEN** 用户手动编辑 `追踪/上下文.md` 等派生文件后执行重建或下一次投影
- **THEN** 派生文件被重新生成覆盖并提示其为投影产物，`追踪/state.json` 内容不受影响

### Requirement: 运行账本、重试恢复与取消

每个运行 MUST 在 `.novel/runs/<runId>/run.json` 持久化 `runId`、章号、动作、状态（`queued`/`running`/`awaiting_commit`/`succeeded`/`failed`/`cancelled`/`projection_pending`）、当前阶段、逐阶段状态与错误、开始本章时的 `state_revision` 及产物清单；恢复 MUST 从首个未成功阶段继续并复用已完成阶段产物，不重复调用已成功的 AI 阶段；取消 MUST 响应取消信号并保留已有产物；失败或取消 MUST 不改动正文与权威状态；长耗时后台执行 MUST 使用任务自有取消信号，前台请求 MUST 响应调用方中止信号。

#### Scenario: 失败后从失败阶段恢复

- **WHEN** 运行在带证据审稿阶段失败后用户点击重试
- **THEN** Host 从审稿阶段继续，复用已生成的 `context-pack`、`draft` 与 `checks` 产物，不重新执行起草阶段

#### Scenario: 取消运行不污染正文与状态

- **WHEN** 用户在运行中点击取消或请求信号被中止
- **THEN** `run.json` 标记 `cancelled`，正在进行的阶段停止，正文与 `追踪/state.json` 保持运行前状态，已完成产物保留在运行目录

#### Scenario: 重新打开工作台可恢复运行

- **WHEN** 服务重启、客户端刷新或用户稍后返回同一工作区
- **THEN** Host 能从磁盘上的 `run.json` 恢复当前运行状态与历史运行列表，并允许继续未完成或失败且可恢复的运行

### Requirement: Host 能力面与诚实的错误契约

Host MUST 为小说流水线提供可测试的确定性动作与工具面，覆盖状态扫描/初始化、运行启动/恢复/取消/状态查询、上下文包生成、确定性检查、审稿证据校验、状态提交与投影重建；新增面向模型的工具 MUST 基于 `defineTool` 注册并声明参数与输出 schema；操作 MUST 诚实返回缺失前置、冲突、非法产物与失败原因，MUST NOT 在失败时报告成功或写入占位内容；MUST NOT 使用文档与实测未确认的 DSH API。

#### Scenario: 查询小说状态返回进度与缺失项

- **WHEN** 客户端或模型查询小说工作区状态
- **THEN** 返回 `state_revision`、`last_chapter`、当前与历史运行阶段摘要、细纲/状态/派生视图的缺失清单，不修改文件

#### Scenario: 依赖缺失时返回结构化错误

- **WHEN** 未初始化、缺细纲或状态非法时请求启动运行或提交
- **THEN** Host 返回含错误码与可读说明的结构化失败结果，不创建运行产物或写入正文

#### Scenario: 取消信号传播到长任务

- **WHEN** 调用方中止请求或任务被取消
- **THEN** Host 停止当前阶段工作，将运行保留为可恢复或已取消状态，不把部分产物当作成功结果返回

### Requirement: 既有小说工作区兼容与显式迁移

对既有含 `大纲/`、`设定/`、`正文/`、`追踪/` 的小说工作区，系统 MUST 保持只读兼容，MUST NOT 自动改写或删除既有文件；仅在用户显式初始化或迁移时补齐缺失的 `大纲/细纲_第NNN章.md`、`追踪/state.json`、派生视图与 `.novel/` 结构，并返回将创建的文件清单；迁移前既有工作区的字数统计与正文章节读取 MUST 保持可用。

#### Scenario: 打开旧工作区不自动改动文件

- **WHEN** 用户打开仅有四目录与普通 Markdown 的既有小说工作区
- **THEN** 工作台可读取章节目录与字数，不自动创建 `state.json`、细纲或 `.novel/` 文件

#### Scenario: 显式迁移补齐缺失结构

- **WHEN** 用户在旧工作区点击初始化/迁移
- **THEN** Host 仅新增缺失的细纲模板、`追踪/state.json`（从空的合法初始状态开始）、派生视图与 `.novel/`，不覆盖已有大纲、设定与正文，并返回新建与已存在清单

#### Scenario: 未迁移旧工作区的守卫行为

- **WHEN** 旧工作区尚未补齐 `追踪/state.json` 或目标章细纲且代理尝试新建章节
- **THEN** 守卫拒绝并给出先完成初始化/迁移与补齐细纲的可操作提示
