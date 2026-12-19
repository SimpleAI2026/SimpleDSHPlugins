# Design

## Context

当前 `MyCreatorPlugin`（0.4.0）小说模式由 `src/client/features/narrative/NovelWorkbench.tsx`（目录树 + 分栏编辑器 + 「让 DeepSeek 续写/审校」按钮）、`src/host/hooks/outline-guard.ts`（仅检查 `大纲/*.md` 去标题后 ≥40 字）、`src/host/workspace/projects.ts`（`workspace_scan` 过滤 `大纲|设定|正文|追踪|人物|参考`，`workspace_scaffold` 写 5 个模板文件）与 `src/host/workspace/views.ts`（五类视图分组）构成。它没有权威状态、逐章合同、质量门禁、版本化提交或可恢复运行；AI 续写结果只作为文本插入编辑器。

仓库内三个进行中 change 与本 change 相关：`integrate-mycreator-plugin`（定义四模式与小说四目录、旧大纲守卫）、`polish-mycreator-workbench-runtime`（定义小说扫描/草稿/冲突/导航保护）、`replace-mycreator-drawer-with-session-dispatch`（定义统一会话选择弹窗与经 `ctx.sessionController.prompt` / `wait` 的会话派发）。本 change 以新增能力承载增量，`openspec/specs/` 基线仍为空，冲突条款在迁移与任务中显式修订（见 D9）。

已核对的 DSH 能力（来自本仓库文档与已落地 change 的实测记录）：Host `defineTool` + `ctx.tools.register`、`tools/pre-execute` 中间件、`ctx.on`、`ctx.effect`、`connection.fetch` 路由、可选服务探测（`ctx.get('skills')` 等）、`ctx.sessionController.create` / `state` / `prompt` / `wait`、`ctx.workspaceRegistry.resolveByPath`、`ctx.jobs.start({ kind, label, owner?, run })`（官方 Tool authoring / jobs reference；`run()` 返回 `cancel`、`done`、`output`，`ctx.jobs.start()` 发布 id 后使用任务自有取消信号）。`ctx.jobs` 按可选服务处理，缺失时插件内运行管理器降级，不假定所有组合都挂载 `dsh-tool-jobs`。**不引入任何文档或实测未确认的 DSH API**。

上游分析基线：`thirdparty/` 中 14 个小说项目与 `docs/ai-novel-writing-projects.md`。设计层面参考其数据模型与流程；代码借鉴只限 MIT / Apache-2.0 项目（如 `oh-story-dsh`、`oh-story-claudecode`、`chinese-novelist-skill`、`storyforge`、`denova`、`OpenFic`），AGPL/GPL/源码可用/无许可项目只作设计对照，不复制代码。

## Goals / Non-Goals

**Goals:**

- 小说模式主界面与图片/视频模式一致：顶部输入卡（对话框）+ 自定义选择器 + 发送按钮，下方卡片画廊展示章节与单章流水线进度。
- 细化目录契约：`细纲`、`追踪/state.json` 权威状态、`.novel/` 运行/提交/索引产物分离，派生视图与索引可重建。
- 守卫升级为按章细纲 + 合法状态文件的确定性校验，且保持作用域化与对已有正文/非小说工作区放行。
- 打通单章七阶段流水线，所有阶段产物落盘、可验证、可恢复；提交前不改正文与权威状态。
- 确定性检查由 Host 脚本执行；审稿 Finding 必须带可逐字校验的原文证据；阻断项必须由作者显式豁免。
- 状态提交具备乐观并发、类型化 delta、原子写入与幂等；投影失败可独立修复且不重复递增 revision。
- 保持旧四目录小说工作区只读兼容，不自动改写既有文件。

**Non-Goals（设计层补充）:**

- 不在本次引入 SQLite/FTS/向量检索、多章批量自动连载、独立服务进程或新运行时依赖。
- 不让 LLM 直接写 `正文/`、`追踪/state.json` 或自行判分决定提交；不做自由多 Agent swarm。
- 不实现「手改既有正文后的状态自动对账」：本次只检测漂移并警告，不自动改写 `state.json`。
- 不改图片/视频/游戏模式、模型渠道配置与会话派发基础设施；仅复用其契约。
- 不解决所有语义级连续性错误；硬门禁只覆盖可确定性验证的规则，其余由带证据审稿 + 作者裁决处理。

## AI 写小说的重点实现（详细分析）

以下 9 点是从 `thirdparty/` 14 个小说项目收敛出的关键实现，以及本设计的具体落点。

### 1. 一致性首先是状态管理，不是提示词问题

**问题本质：** 长篇连载的上下文窗口永远装不下整本书；真正的失败模式是角色记忆冲突、伏笔遗忘、时间线矛盾、补写/重写旧章后剧情泄露或设定回退。提示词只能临时注入片段，无法约束多次写入之间的一致性，因此必须把「故事哪些是既定事实、哪些只是计划、文风是什么」变成可校验、可持久化的数据。

**上游实践：**

- InkOS：`story/state/current_state.json` 以 `facts[{subject, predicate, object, validFromChapter, validUntilChapter, sourceChapter}]` 记录带生效区间的事实；`hooks.json` 记录伏笔 `open|progressing|deferred|resolved|superseded`；`chapter_summaries.json` 记录逐章摘要；Markdown 只是自动投影，`memory.db` 是可重建检索索引。
- oh-story：`追踪/_tracking-state.json` 主数据包含 `last_chapter`、`context{position, active_character_names, continuity_risks, recent_chapters, next_chapter_commitments}`、`character_snapshots{identity, location, goal, state, abilities_resources, relationships, knowledge, open_threads}`、`foreshadow[id, status, 埋设章, 计划回收章, 重要度]`、`timeline_events{objective_fact, reader_knowledge, reveal_status}`；Markdown 状态卡由提交自动派生。
- storyforge：`temporalFacts`（predicate、validFrom/ToChapterId、confirmed/superseded/stale、locked）、`knowledgeLedger`（谁知道什么）、`itemLedger`（物品在谁手里）。
- Pagekin：`character_continuity_events(aspect, effective_chapter, provenance)` 为只追加记录，读取人物状态按 `effective_chapter` 取对应版本，避免补写前章时使用未来状态（剧透）。
- AI-Novel：`StoryStateSnapshot` 下挂角色/关系/信息/伏笔/冲突快照与 `PayoffLedgerItem`。

**本设计落点：**

- 四层分离并固定存放位置：
  1. **稳定设定（canon）**：`设定/世界观.md`、`设定/人物卡.md`、`设定/文风基准.md`；
  2. **计划**：`大纲/总纲.md`、`大纲/卷纲_第X卷.md`、`大纲/细纲_第NNN章.md`；
  3. **已发生事实**：`追踪/state.json` 内 `character_snapshots`（含 `as_of_chapter`）、`foreshadows`、`timeline_events`（区分 `objective_fact` 与 `reader_knowledge`、`reveal_status: hidden|partial|revealed`）、`constraints`、`next_chapter_commitments`、`chapter_summaries`（含章节 `content_hash`）；
  4. **文风**：`设定/文风基准.md` 进入上下文包 P2 优先级，并由确定性检查与审稿引用。
- `tracking/state.json`（schema v1）：
  ```json
  {
    "schema_version": 1,
    "state_revision": 3,
    "last_chapter": 3,
    "book": {
      "title": "书名",
      "min_words_per_chapter": 2000,
      "target_words_per_chapter": 3000,
      "context_budget_chars": 12000
    },
    "character_snapshots": {
      "沈砚": {
        "as_of_chapter": 3,
        "identity": "…",
        "location": "…",
        "goal": "…",
        "state": "…",
        "abilities_resources": "…",
        "relationships": { "林晚": "同门师姐" },
        "knowledge": ["知道玉佩来自北境"],
        "open_threads": ["追查失踪的师父"]
      }
    },
    "foreshadows": [
      { "id": "F001", "title": "玉佩裂纹", "status": "open", "planted_chapter": 1, "planned_payoff_chapter": 9, "importance": "high", "notes": "…" }
    ],
    "timeline_events": [
      { "id": "T004", "chapter": 3, "objective_fact": "沈砚在藏书阁得到残页", "reader_knowledge": "知道残页画着地图", "reveal_status": "partial" }
    ],
    "constraints": ["沈砚此时不会御剑"],
    "next_chapter_commitments": ["第4章必须交代玉佩裂纹的来历"],
    "chapter_summaries": [
      { "chapter": 3, "summary": "…", "content_hash": "sha256-12:…", "state_revision": 3 }
    ]
  }
  ```
- 为什么 v1 不引入通用 `facts[]` 三元组：`character_snapshots` + `foreshadows` + `timeline_events` + `constraints` 已覆盖单章写作契约所需的一致性维度，通用本体账本（InkOS 式）会显著推高 schema 复杂度与 LLM 抽取成本；`schema_version` 为后续扩展 `facts[]` 保留空间。
- 覆盖写入而非无界增长：快照按 `as_of_chapter` 记录当前值，历史由 `.novel/commits/` 与已提交正文保留；`chapter_summaries` 按章去重，重写某章时替换该章摘要并更新 `content_hash`、`state_revision`，提交记录写 `retconOfChapter`。
- 漂移检测：preflight 重新计算 `正文/` 已提交章节的 hash 与 `chapter_summaries[].content_hash` 比对；不一致产生 `state_drift` 警告（不自动改 state），提醒作者手改正文后状态可能已过期。

### 2. 真源与派生投影分离，索引可重建

**上游实践：**

- InkOS：`story/state/*.json` 为权威，`story/*.md` 是投影，`memory.db`（SQLite FTS5/BM25）可重建；状态投影失败会写 `pendingStateProjection: degraded`，后续触发 `STATE_PROJECTION_GAP` 必须先补投影。
- webnovel-writer：写前真源 `.story-system/`（`MASTER_SETTING.json`、卷/章合同、review/commit/events JSON）与读模型 `.webnovel/`（`state.json`、`index.db`、`summaries/`、`memory_scratchpad.json`）分离，投影可重放。
- storyforge：摘要/上下文带 `sourceTextHash`，源变则标记 stale；Context Manifest 记录读取/省略与预算。

**本设计落点：**

- **唯一权威源**：`追踪/state.json` + 已提交的 `正文/` + `.novel/commits/*.json`（只追加的提交审计）。`大纲/`、`设定/` 是外部编辑输入；`.novel/runs/` 是尚未提交的过程产物。
- **派生**：`追踪/上下文.md`、`追踪/伏笔.md`、`追踪/时间线.md`（顶部固定 `> 由 MyCreator 投影生成 · 依据 state_revision=N · 请勿手改`）与 `.novel/index.json`。投影永远从 `state.json` + 正文 + commits 全量生成，覆盖写派生文件且不改 `state_revision`。
- **索引**：`.novel/index.json` v1 为纯 JSON（章节路径、字数、`content_hash`、摘要、revision、更新时间），删除或损坏可由重算恢复；FTS/向量留作后续可选加速层，永远不是权威。
- **不变量**：任何代码路径不得从派生 Markdown 回读并写回 `state.json`；派生文件被手改后下一次投影直接覆盖并在界面提示只读。

### 3. 合同化的章节循环

**上游实践：** 成熟项目都收敛到同一个章节闭环，差别在阶段命名：

- InkOS：Planner（`intent.md`）→ Composer（`ContextPackage` + `trace.json`）→ Writer → Auditor（只产出带原文行区间的 `Observation`，宿主校验 `REVIEW_SOURCE_MISMATCH`）→ Reviser → Settler（类型化 `RuntimeStateDelta`，factOps/hookOps）→ `state-validator` → 原子落盘。
- oh-story：`/story-long-write` → `chapter check` → `consistency-checker` → `tracking_commit.js draft` → `storyctl chapter commit`，带 `expected_state_revision` 与 `mode=revision`。
- webnovel-writer：`prepare → draft → review_and_repair → commit → reconcile`，`chapter-commit` 受 `write-gate` 与 blocking 约束，`run_ledger` 续跑失败步。
- AI-Novel：`prepare→draft→review_and_repair→commit→reconcile` 五段运行时 + `DirectorRun` 检查点。
- autonovel：`evaluate`（机械 slop 分 + LLM 分）→ `adversarial_edit` → `apply_cuts` → `reader_panel`（4 人设共识）→ 保留或 git 回滚。

**本设计落点：七阶段与硬不变量**

| # | 阶段 | 执行者 | 输入 | 产物（`.novel/runs/<runId>/`） | 失败语义 |
| --- | --- | --- | --- | --- | --- |
| 1 | `brief` 细纲 | Host 确定性 | `大纲/细纲_第NNN章.md`、`追踪/state.json` | 规范化章号、细纲摘要记入 `run.json` | 缺失/空壳/章号不唯一/状态非法 → `failed`，不产生后续产物 |
| 2 | `context_pack` 上下文包 | Host 确定性 | 阶段 1 结果、设定、状态、上章结尾、摘要 | `context-pack.json`、`context-pack.md` | 必含项缺失 → `failed`；可选来源缺失 → 记录 `missing` 继续 |
| 3 | `draft` 起草 | Agent（DSH 会话） | `context-pack.md`、用户写作要求 | `draft.md` | 产物缺失/空/越界修改受保护文件 → `failed`，可重试 |
| 4 | `checks` 确定性检查 | Host 脚本 | `draft.md`（或选定修订稿） | `checks.json` | 有 `error` → 阻断提交；阶段仍记录为 `succeeded`（检查执行完成）但运行停在待处理，或标记 `failed`；见下 |
| 5 | `review` 带证据审稿（含按需修订） | Agent + Host 校验 | `draft.md`、`context-pack.md` | `review.json`（模型输出）、`review-verified.json`（Host 校验后）、按需 `revision.md`/`revision-notes.json`/`delta.json` | JSON 非法、证据校验失败不致命（标记 `source_mismatch`）、模型篡改 `draft.md` 或修改正文/状态 → `failed` |
| 6 | `commit` 状态提交 | Host + 作者确认 | `delta.json`、选定稿、豁免列表、`expected_state_revision` | 更新 `正文/`、`追踪/state.json`、`.novel/commits/<commitId>.json` | 冲突/非法/阻断未清/写入失败 → 拒绝且无部分写入 |
| 7 | `projection` 投影 | Host 确定性 | `state.json`、正文、提交记录 | `追踪/*.md`、`.novel/index.json` | 失败 → 运行 `projection_pending`，权威状态保留，可重建 |

**硬不变量：**

1. 阶段 1–5 不得写 `正文/` 与 `追踪/state.json`（Host 在阶段前后对比受保护路径的 hash 与 mtime，发现变更即判该阶段失败）。
2. 阶段 5 完成后，写运行（`write_next` / `rewrite_chapter`）进入 `awaiting_commit`，必须由作者查看审稿证据并确认后才执行阶段 6；`review_chapter`（审校当前章）以当前正文快照作为 `draft.md`，跳过 LLM 起草（阶段 3 标 `skipped`），完成检查与审稿后以 `succeeded` 结束，阶段 6、7 标 `skipped`，不改正文与状态。
3. 确定性检查出现 `error` 时提交按钮禁用；运行在 `awaiting_commit` 前可发起修订（重新运行阶段 4–5），修订后选择 `acceptedArtifact: "draft.md" | "revision.md"`，Host 校验选定稿 hash 与 `review-verified.json` 中的目标一致。
4. 提交成功是正文与状态变化的唯一入口；提交记录最后写入 `.novel/commits/`，记录存在即视为已提交。
5. 阶段产物全部落盘在 run 目录，重试/恢复复用已完成阶段产物，不重复调用已成功的 AI 阶段。

### 4. 上下文工程比堆 prompt 重要

**上游实践：**

- oh-story：`build_writer_prompt.js`、`outline_view.js` 确定性组装 writer 提示包，禁止整读卷纲；`recall_long_benchmark.js` 控制召回。
- InkOS：Composer 生成带 protected/compressible 预算的 `ContextPackage`，并写 `context.json` / `trace.json`。
- Pagekin：`chapter-materials.ts` 按章选材并记录预算与 omission；无向量检索时回退全文检索。
- storyforge：渐进披露（目录→预选→原文），Manifest 记录读取/hash/预算/omitted；检索硬过滤「当前章前 + 同 worldGroupId」。
- AI-Novel：`GenerationContextAssembler` 按书合同、卷窗口、章合同、角色硬事实、状态、上章首尾等分层组装，并做批次上下文缓存。

**本设计落点：确定性上下文包算法**

优先级从高到低：

| 优先级 | 内容 | 是否必含 | 预算策略 |
| --- | --- | --- | --- |
| P0 | 用户写作要求（对话框输入） | 必含 | 原样保留，上限 1500 字，超长提示用户 |
| P1 | 目标章细纲 `细纲_第NNN章.md` | 必含 | 原样保留；超长截断并标 `truncated` 并警告 |
| P2 | 硬事实：`设定/文风基准.md`、`character_snapshots` 活跃角色、`constraints`、未回收 `foreshadows`、`next_chapter_commitments`、`设定/世界观.md`/`人物卡.md` 摘要或片段 | 必含核心字段 | 按字段预算约 4500 字；设定文件超预算按段落截断并记录 |
| P3 | 上一章结尾（默认取末尾 800 字）、最近 5 章 `chapter_summaries`、上一章 `next_chapter_commitments` 对应内容 | 必含（无则 missing） | 约 3500 字 |
| P4 | `大纲/总纲.md` 片段、`卷纲` 仅结构化摘要（不整读）、可选检索片段 | 可选 | 剩余预算内贪心纳入 |

- 预算单位以「去空白字符数」作为确定性代理（记录 `budget.unit: "chars"`，避免不同 tokenizer 差异），默认 `book.context_budget_chars = 12000`，可在 `state.json` 覆盖。
- 组装完全由 Host 确定性执行：按固定读取顺序读文件、归一化换行、计算 `sha256-12` hash、按预算截断并记录省略原因；同一输入与同一状态产生字节级一致的 `context-pack.json`（时间戳字段除外）。
- Manifest schema（`context-pack.json`）：
  ```json
  {
    "schema_version": 1,
    "runId": "…",
    "chapter": 4,
    "stateRevision": 3,
    "generatedAt": "…",
    "budget": { "unit": "chars", "total": 12000, "used": 8734 },
    "sources": [
      { "id": "brief", "kind": "outline_brief", "path": "大纲/细纲_第004章.md", "priority": "P1", "hash": "sha256-12:…", "chars": 620, "included": true, "reason": "full" },
      { "id": "prev-tail", "kind": "chapter_tail", "path": "正文/第003章.md", "priority": "P3", "hash": "sha256-12:…", "chars": 800, "included": true, "reason": "tail:800" }
    ],
    "missing": ["大纲/卷纲_第1卷.md"],
    "omitted": [{ "path": "设定/世界观.md", "section": "势力详表", "reason": "budget_exceeded" }],
    "warnings": ["state_drift: 正文/第003章.md 与 state.json content_hash 不一致"]
  }
  ```
- `context-pack.md` 按同顺序渲染为带来源标注的 Markdown，供模型读取；阶段 prompt 只给路径与输出契约，不把整包内容塞进聊天消息里（避免二次转义与 token 重复），同时附上 manifest 摘要。
- 不引入向量检索：当前数据量可用确定性读取 + 最新摘要覆盖；后续可在 P4 增加 `.novel/index.json` 关键词检索，不改变真源结构。

### 5. 质量门禁必须分层，硬约束要落到脚本/钩子而不是靠 Agent 自觉

**上游实践：**

- 硬检查：oh-story `pre-tool-prose-guard` 阻断缺细纲/空壳细纲；`check-degeneration.js` blocking、`check-ai-patterns.js` 需 `--ack`；`check-outline-contract.js`；storyforge Fast Guard 零 token 硬查重复获物/认知边界/存亡时序；webnovel-writer `write-gate`；chinese-novelist `validate_project.mjs` 与 `.chapter-state.lock`。
- LLM 审稿只诊断：InkOS 审稿只产出 `Observation{code, evidence, sourceRefs, targetHash}`，宿主校验 `REVIEW_SOURCE_MISMATCH`；webnovel-writer reviewer 只查 setting/timeline/continuity/character/logic 五维，输出带 `evidence` 的 issue 不评分，`blocking` 由 critical 触发；autonovel 用机械 `slop_score` + LLM 分与读者面板共识。
- 作者裁决：Pagekin findings 哈希 + 原文区间 + `author-waived`；reveric `WorkingChanges` 接受/回滚。

**本设计落点：三层门禁**

1. **Layer 1 确定性硬检查（`src/host/novel/checks.ts`，`checks.json`）**：

   | 规则 id | 级别 | 判定 |
   | --- | --- | --- |
   | `length` | error | 去空白字数 `< book.min_words_per_chapter`（默认 2000） |
   | `truncation` | error | 末尾非句末标点（`。！？!?…」』”’`）或引号/括号未闭合 |
   | `repetition` | error | 长度 ≥20 字的重复段落；或连续 12-gram 重复率 > 0.15 |
   | `placeholder_leak` | error | 命中 `TODO`、`TBD`、`待补充`、`在此撰写`、`在此填写`、`占位`、`第X章` 等模板/工程词 |
   | `brief_contract` | error | 细纲缺失/空壳/章号歧义/与目标章不一致 |
   | `file_tamper` | error | 阶段前后 `正文/`、`追踪/state.json`、`大纲/`、`设定/` hash 变化（Host 计算） |
   | `state_drift` | warning | 已提交章节磁盘 hash 与 `chapter_summaries[].content_hash` 不一致 |

   `checks.json` 结构：`{ schema_version, runId, chapter, target, checkedAt, errors: [{ rule, message, evidence: [{ path, line?, offset?, excerpt? }] }], warnings: [...], stats: { chars, paragraphs, repetitionRatio } }`。所有检查为纯函数，可用临时目录做 Host 契约测试。

2. **Layer 2 带证据审稿（Agent 产出 `review.json` + Host 校验 `review-verified.json`）**：

   ```json
   {
     "schema_version": 1,
     "runId": "…",
     "chapter": 4,
     "findings": [
       {
         "id": "R-001",
         "severity": "blocker",
         "category": "timeline",
         "message": "与第 2 章设定矛盾：沈砚此时尚未得知玉佩来源",
         "suggestion": "改为沈砚只注意到裂纹，不解释来源",
         "evidence": { "quote": "沈砚一眼便认出这玉佩来自北境王府" }
       }
     ]
   }
   ```

   - `severity ∈ {blocker, major, minor}`；`category ∈ {setting, timeline, continuity, character, logic, foreshadow, style}`。
   - Host 校验：schema 检查（手写轻量校验器，不新增依赖）→ 对选定稿统一 CRLF→LF、`quote.trim()` 后在原文中 `indexOf` 查找；命中记录行号/偏移；未命中标记 `source_mismatch: true` 且**不计入阻断**（spec 明确）；重复 `id` 判非法；输出 `review-verified.json`。
   - 审稿阶段前后 Host 校验 `draft.md` hash 未变（模型不得改稿）；要求修订时由修订 prompt 产出独立的 `revision.md` + `revision-notes.json`（记录每条 Finding 的 applied/not_applied/waived 建议）与 `delta.json`，Host 重新对选定稿运行 Layer 1 与证据校验。
   - 无「总分」概念：阻断只看 `blocker`（有效证据）与 Layer 1 error。

3. **Layer 3 作者裁决（UI + 提交校验）**：
   - 作者可在审稿面板逐条查看等级、类别、说明、建议、原文引用（高亮到草稿对应行）；选择采纳修订候选或保留原稿；对未解决 `blocker`（及可选的 `major`）填写豁免原因。
   - 豁免记录 `{ findingId, reason, waivedAt }` 随提交写入 `.novel/commits/<commitId>.json`；Host 在提交前重新校验：`errors` 为空、有效 `blocker` 全部被修订消除（以选定的 `review-verified.json` / `revision-notes.json` 与可选复核审稿为准）或存在非空原因豁免；不信任客户端缓存。

### 6. 状态提交要事务化

**上游实践：**

- oh-story：`tracking_commit.js draft` 产生 delta，`storyctl chapter commit` 以 `expected_state_revision` 做 CAS，提交体 `{ expected_state_revision, delta{result, character_changes, foreshadow_changes, timeline_events, constraints, next_chapter_commitments} }`，派生视图自动生成。
- InkOS：Settler 用类型化 `RuntimeStateDelta`（`factOps{upsert, expire}`、`hookOps{upsert, mention, resolve, defer}`）并经 `state-validator` 对账，原子文件集写入；投影缺口阻断后续章节。
- webnovel-writer：chapter-commit 受 blocking 约束，`run_ledger` 支持 `projections retry` 失败隔离。
- AI-Novel：持久化 job、`executionLease`、`attempts`、checkpoint；`ChapterQualityGateService` 按 `contentHash+requestKey` 缓存复用。
- Pagekin：findings hash + 原文区间闭环，`author-waived`，迁移到追加式 `character_continuity_events`。

**本设计落点：**

- 提交请求（Host 动作/工具入参）：`{ workspace, runId, expectedStateRevision, acceptedArtifact: "draft.md" | "revision.md", delta, waivers[], retconOfChapter? }`；`delta` 可由 Host 直接从 run 目录 `delta.json` 读取并与请求一致校验，避免客户端篡改。
- `delta.json`（schema v1，由修订/审稿阶段 Agent 产出、作者可见）：
  ```json
  {
    "schema_version": 1,
    "chapter_summary": "…",
    "character_changes": [
      { "name": "沈砚", "changes": { "location": "藏书阁", "state": "警觉", "knowledge": ["……"] } }
    ],
    "foreshadow_changes": [
      { "action": "upsert", "id": "F001", "title": "玉佩裂纹", "status": "progressing", "planted_chapter": 1, "planned_payoff_chapter": 9, "importance": "high" },
      { "action": "resolve", "id": "F000", "notes": "已在第 4 章回收" }
    ],
    "timeline_events": [
      { "id": "T009", "chapter": 4, "objective_fact": "…", "reader_knowledge": "…", "reveal_status": "partial" }
    ],
    "constraints": ["新增约束"],
    "next_chapter_commitments": ["第5章必须揭示残页来历"]
  }
  ```
  合并语义：`character_changes` 对 `changes` 浅合并并置 `as_of_chapter = 目标章`；`foreshadow_changes.action ∈ {upsert, advance, resolve, abandon}` 按 `id` 合并/创建；`timeline_events` 按 `id` upsert（重写旧章时同章事件可替换）；`constraints` 追加去重；`next_chapter_commitments` 整体替换；`chapter_summary` 按章 upsert 并写入选定稿 `content_hash` 与新 revision。
- 提交前置校验（Host 侧）：run 属于该工作区且处于 `awaiting_commit`；`state_revisionAtStart === state.state_revision === expectedStateRevision`；`checks.json.errors` 为空（针对选定稿重跑一次轻量 hash 校验防过期）；无未豁免有效 blocker；`delta` schema 校验通过；目标章路径在 `正文/` 内且经 `resolveInsideRoot` 防穿越；`retconOfChapter` 仅允许等于目标章且该章已存在。
- 提交写入顺序与回滚：
  1. 计算 `commitId = c-<补零章号>-rev<newRevision>-<acceptedHash前8位>`；读取并保留 `正文/目标章`、`state.json` 原内容于内存备份。
  2. 生成新 state JSON 与正文章节内容；在各自目录写临时文件（`*.tmp-<uuid>`）并全部落盘。
  3. rename 正文章节 → rename `追踪/state.json` → rename `.novel/commits/<commitId>.json`（最后一步代表提交完成；commit 记录存在即提交生效的判定依据）。
  4. 任一步失败：用备份恢复已替换的章节与 state（temp+rename），删除未完成的临时文件与 commit 记录，返回错误；不递增 revision。
  5. 幂等：若同一 `runId` + `commitId` 已存在提交记录且 `contentHash`、`newRevision` 一致，重试直接返回已存在记录，不重复应用 delta 或递增 revision；工作区内用进程内 promise 队列串行化提交请求。
- 提交记录 schema（`.novel/commits/<commitId>.json`）：`{ schema_version, commitId, runId, chapter, committedAt, previousRevision, newRevision, chapterPath, acceptedArtifact, draftHash, contentHash, delta, waivers, findingsSummary: { blocker, major, minor, source_mismatch }, retconOfChapter }`。

### 7. 长任务必须可中断、可恢复、可批处理

**上游实践：** webnovel-writer 的 `run_ledger` 记录 draft/review/data/commit/projection/backup 步骤并只重跑失败步；AI-Novel 持久化 `DirectorRun`/`DirectorStepRun`/检查点与租约；oh-story 的 `last_chapter`/`state_revision` 与 `mode=revision` 支持续写；InkOS 有 `intent.md` 即跳过 Planner，投影缺口阻断后续；Pagekin 批量最多 10 章可暂停。DSH 官方工具文档：长耗时前台响应 `exec.signal`；后台任务 `ctx.jobs.start({ kind, label, owner?, run })` 发布 id 后使用任务自有取消信号，不能用 `exec.signal` 取消已发布任务。

**本设计落点：**

- **运行账本 `run.json`**：
  ```json
  {
    "schema_version": 1,
    "runId": "r-20261216-8f3a1c",
    "action": "write_next",
    "chapter": 4,
    "status": "running",
    "currentStage": "draft",
    "sessionId": "…",
    "stateRevisionAtStart": 3,
    "acceptedArtifact": "draft.md",
    "waivers": [],
    "startedAt": "…",
    "updatedAt": "…",
    "stages": {
      "brief": { "status": "succeeded", "startedAt": "…", "endedAt": "…" },
      "context_pack": { "status": "succeeded" },
      "draft": { "status": "running" },
      "checks": { "status": "pending" },
      "review": { "status": "pending" },
      "commit": { "status": "pending" },
      "projection": { "status": "pending" }
    },
    "artifacts": ["context-pack.json", "context-pack.md", "draft.md"]
  }
  ```
  阶段状态：`pending | running | succeeded | failed | skipped | waiting`。每次状态变化原子写 `run.json`（temp+rename），进程崩溃后以磁盘账本为准。
- **Host 编排方式**：`novel_run_start` 做同步前置校验、创建 run 与目录、返回 runId 后启动后台执行器。后台执行器优先通过 `ctx.get?.('jobs')?.start({ kind: 'mycreator-novel', label: '写第N章', run })` 注册为 DSH job（`run()` 内创建任务自有 `AbortController`，输出阶段进度到环；返回 `cancel` 与 `done`）；`jobs` 服务不可用时使用插件内运行管理器（Map<runId, controller> + 持久化账本），两种路径共用同一执行逻辑。后台阶段拒绝直接使用 `exec.signal` 作为任务取消信号。
- **AI 阶段与会话**：对话框提交时沿用统一会话选择弹窗（`replace-mycreator-drawer-with-session-dispatch` 契约）让用户选择已有会话或新建会话，`novel_run_start` 接收 `sessionId`。Host 执行器在每个 AI 阶段：先通过既有会话控制器 `state` 记录 cursor，再 `prompt({ requestId, sessionId, mode: 'queue', content: [{ type: 'text', text }] }, signal)` 投递带 runId 与产物路径的阶段指令，并 `wait({ sessionId, afterSeq, timeoutMs: 120000, maxMessages: 1 }, signal)` 等待空闲；等待超时、`input-required`、空文本或调用异常记为阶段失败（保留可重试），不取消 Agent、不自动重发。新建会话在启动运行前由客户端复用既有 `session_create` 完成。
- **阶段指令契约**：起草阶段要求读取 `context-pack.md`、写 run 目录 `draft.md`，不得修改 `正文/`、`追踪/`、`大纲/`、`设定/`；审稿阶段要求写 `review.json`，不得修改 `draft.md`；修订阶段要求写 `revision.md`、`revision-notes.json`、`delta.json`。Host 在 `wait` 返回后读取并校验产物（存在性、非空、schema、受保护文件 hash 未变），校验失败即以可读原因标记阶段 `failed`。
- **恢复**：`novel_run_resume` 读取 `run.json`，将 `failed`/`cancelled` 且未提交的运行置回 `running`，定位首个未成功且非 `skipped` 的阶段继续；`succeeded` 阶段产物已存在时校验 hash 后直接复用，不重新投递 AI prompt；`projection_pending` 只需重跑 `projection`；`awaiting_commit` 的恢复只返回待裁决快照，不自动提交。
- **取消**：`novel_run_cancel` 调用该 run 的 controller.abort()，执行器在阶段边界与 `wait` 期间响应 `signal`，把 `run.json` 置 `cancelled` 并保留已写产物；`正文/` 与 `state.json` 不变。
- **客户端进度**：运行中客户端以约 1.5s 间隔轮询 `novel_run_status`（带 `AbortController`，卸载即中止；仅状态为 `queued`/`running` 时轮询），`awaiting_commit`/`succeeded`/`failed`/`cancelled` 时停止并刷新画廊与文件面板。批量多章自动连载不在本次范围，但账本与执行器按单 run 设计，后续可在外层增加队列。

### 8. 作者主导与文风资产

**上游实践：** reveric 让 Agent 改稿先进入 `WorkingChanges` 待人接受或回滚；Pagekin 用 `novel_propose_change` 提案箱；OpenFic 用 revision/commit 快照；NovelForge 对卡片字段做人工确认；chinese-novelist 维护 `03-文风基准.md`（指纹/基准段/负面清单/第 1 章校准段）并在每章上下文注入；webnovel-writer 有 `StyleProfile` / `AntiAiRule{detectPatternsJson, rewriteSuggestion, promptInstruction, autoRewrite, severity}`；oh-story 有 `.story/作者记忆` 只记作者明示偏好。

**本设计落点：**

- 所有 AI 生产先在 `.novel/runs/` 作为候选，作者通过「审稿面板 + 确认提交」控制落盘；正文落盘后仍可在文件面板修改（保留未保存/草稿/冲突保护），修改会产生 `state_drift` 警告而非被静默覆盖。
- 审稿 Finding 不评分、不改稿；修订候选与原文并列可比；作者可选 `draft.md` 或 `revision.md` 作为提交稿，选择记录在 `run.json` 与 commit 记录。
- 文风资产：初始化创建 `设定/文风基准.md`，上下文包 P2 必含；确定性 `placeholder_leak` 规则与审稿中的 `style` 类 Finding 对其引用；MVP 不引入可配置正则规则库与跨书作者记忆，保留后续扩展（schemas 已预留 `schema_version`）。
- 入口/出口扩展（扫榜、拆文、导入旧稿、导出 EPUB、小说→短剧改编）不在本次范围，但目录契约与 run 账本可支撑后续接入。

### 9. 编排要务实

**上游实践：** 产出可复现的项目大多是「确定性脚本 + 单主控 Agent + 少量窄角色审稿/数据子代理」：InkOS 按 agent 路由模型但由确定性 Composer/Settler 管上下文与状态结算；oh-story 用 `storyctl.js`/`build_writer_prompt.js` 等确定性脚本加按宿主降级的角色派发；webnovel-writer 主流程按步委派 subagent 并由 `write-gate`/`chapter-commit` 兜底；autonovel 单写手 + 评审/读者面板脚本。反例：terminal-velocity 无状态机自驱代理、NovelForge/StoryForge 的重型表结构难以维护。Skill 提供方法论，硬约束必须落到脚本/工具/钩子。

**本设计落点：**

- Host 承担所有确定性阶段（细纲校验、上下文包、检查、证据校验、提交、投影）与状态机；DSH 会话 Agent 只执行 3 个窄任务（起草、带证据审稿、按需修订并产出 delta），输入输出都是 run 目录中的文件契约，由 Host 校验产物而不是解析自然语言。
- 不引入多 Agent 并行 swarm；不新增子代理角色注册。`skills/story/SKILL.md` 补充说明小说工作台的流水线目录、产物路径与「不得绕过提交直接写状态/正文」的约定，作为模型侧引导，但不作为唯一约束。
- Host 工具面（基于 `defineTool`）与路由面职责区分：面向模型的小而稳工具（如查询小说状态、运行/查询流水线、读取细纲与状态摘要）使用 `defineTool` 并允许 `exec.signal` 取消；客户端工作台使用既有 `connection.fetch` 路由动作（`novel_scan`、`novel_status`、`novel_run_start`、`novel_run_status`、`novel_run_resume`、`novel_run_cancel`、`novel_review_decide`、`novel_commit`、`novel_project_rebuild`、`novel_state_delta` 校验等）。所有失败返回 `{ ok: false, error: { code, message, details? } }`，成果返回 `ok: true`。

## 界面蓝图

以下 ASCII 线框作为小说模式实现与人工验收的界面参考，区域结构对齐图片生成模式（`mc-hero` + `mc-composer` + `mc-gallery`），并展示细化目录契约与单章流水线。

### U1 主界面（运行态 · 对话框与流水线卡片）

```text
+--------------------------------------------------------------------------------------+
| MyCreator  [图片] [视频] [游戏] [小说*]                                 [设置] [返回对话] |
+--------------------------------------------------------------------------------------+
|                              今天想写哪一章？                                         |
|                                                                                      |
|  +--------------------------------------------------------------------------------+  |
|  | [书目录 · 长夜行舟] [第 004 章] [rev 3] [未回收伏笔 2] [细纲 细纲_第004章.md ✓]  |  |
|  | +----------------------------------------------------------------------------+ |  |
|  | | 输入本章写作要求，例如「节奏收紧，突出玉佩裂纹的悬念，结尾留钩子」...      | |  |
|  | +----------------------------------------------------------------------------+ |  |
|  | [动作: 写下一章 ▾]  [章节: 第 004 章 ▾]          状态: 运行中     ( 开始写作 )  |  |
|  +--------------------------------------------------------------------------------+  |
|  快捷指令: [写下一章] [审校当前章] [加强冲突] [去 AI 味] [补齐细纲]                  |
|                                                                                      |
|  流水线 · 第 004 章 · 写下一章                        运行中（起草）       [取消运行]  |
|  +---------+   +---------+   +---------+   +---------+   +---------+   +-------+   +------+
|  | 1 细纲  | ->| 2 上下文| ->| 3 起草  | ->| 4 确定性| ->| 5 带证据| ->| 6 状态| ->| 7 投影|
|  | [✓] 完成|   | [✓] 完成|   | [>] 写作|   | [ ] 等待|   | [ ] 等待|   | [ ]等待|   |[ ]等待|
|  +---------+   +---------+   +---------+   +---------+   +---------+   +-------+   +------+
|  阶段产物（只读）: [context-pack.md] [context-pack.json] [draft.md]    查看对话: [打开] |
|                                                                                      |
|  [ 正在等待 DeepSeek 起草 · 会话「长夜行舟」 ]   完成后自动进入确定性检查              |
|                                                                                      |
|  章节作品                                                                             |
|  +---------------------+  +---------------------+  +---------------------+            |
|  | [01] 第001章.md     |  | [02] 第002章.md     |  | [03] 第003章.md     |  ...      |
|  | 正文/第001章.md      |  | 正文/第002章.md      |  | 正文/第003章.md      |            |
|  | 2,860 字 · rev 1    |  | 3,120 字 · rev 2    |  | 3,040 字 · rev 3    |            |
|  +---------------------+  +---------------------+  +---------------------+            |
|                                                                                      |
|  [ 展开文件面板 ]  分组: 设定 · 大纲（含逐章细纲）· 正文 · 追踪 · 运行产物（只读）      |
+--------------------------------------------------------------------------------------+
```

### U2 审稿证据与作者裁决（`awaiting_commit`）

```text
+--------------------------------------------------------------------------------------+
| MyCreator  [图片] [视频] [游戏] [小说*]                                 [设置] [返回对话] |
+--------------------------------------------------------------------------------------+
| 流水线 · 第 004 章                               等待作者裁决 (awaiting_commit)         |
| 1 细纲[✓] -> 2 上下文[✓] -> 3 起草[✓] -> 4 检查[✓] -> 5 审稿[✓] -> 6 提交[暂停] -> 7 投影[ ] |
+--------------------------------------------------------------------------------------+
| 审稿证据 (3 条) · 确定性检查: 0 error / 1 warning                                     |
| +----------------------------------------------------------------------------------+ |
| | [!] blocker · timeline · R-001                                                   | |
| | 原文: 「沈砚一眼便认出这玉佩来自北境王府」            <-- 逐字命中，高亮草稿对应行 | |
| | 说明: 与第 2 章设定矛盾：沈砚此时尚未得知玉佩来源                                  | |
| | 建议: 改为沈砚只注意到裂纹，不解释来源                                            | |
| | 处置: ( ) 已按修订消除   ( ) 保留并豁免   原因: [____________________________]    | |
| +----------------------------------------------------------------------------------+ |
| | [i] major · style · R-002    原文: 「……」                                         | |
| | 处置: ( ) 接受   ( ) 豁免   原因: [____________________________________]          | |
| +----------------------------------------------------------------------------------+ |
| | [?] source_mismatch · R-003   引用未在草稿中逐字命中，不产生阻断                   | |
| +----------------------------------------------------------------------------------+ |
| 采用稿:  (●) revision.md   ( ) draft.md      查看: [修订说明] [draft.md] [context-pack.md] |
| 确定性检查: warning 1 ▸ state_drift（正文/第003章.md 与 state.json 不一致）            |
|                                                       [ 确认提交 ]   [ 返回修订 ]    |
+--------------------------------------------------------------------------------------+
```

### U3 空工作区（显式初始化）与文件面板展开

```text
空工作区（只读引导，不自动写文件）                    文件面板展开（阅读/编辑 + 既有保护保留）
+-------------------------------------------+      +---------------------------------------------+
|  当前工作区尚未初始化小说结构              |      | 文件面板   [收起]                            |
|  将创建（不生成正文文件）：                |      | 设定/ 大纲/ 正文/ 追踪/ 运行产物/            |
|   大纲/总纲.md  大纲/细纲_第001章.md       |      | +---------------------+-------------------+ |
|   设定/世界观.md  设定/人物卡.md           |      | | v 大纲/             | 正文/第003章.md   |
|   设定/文风基准.md                         |      | |   总纲.md           | [阅读] [写作]     |
|   追踪/state.json  追踪/上下文.md 等派生   |      | |   细纲_第001章.md   |                   |
|                                            |      | |   细纲_第004章.md   |  已保存 / 未保存* |
|           [ 初始化小说目录 ]               |      | | > 设定/             |  (MarkdownReader  |
|                                            |      | | > 正文/             |   或 textarea)    |
|  说明: 初始化只补齐缺失项，不覆盖已有文件  |      | | > 追踪/ (派生只读)  | [上一章] [下一章] |
|                                            |      | | > .novel/ (只读)    |                   |
+-------------------------------------------+      | +---------------------+-------------------+ |
                                                   +---------------------------------------------+
```

### U4 书目录契约与运行产物

```text
书目录/
├─ 设定/
│  ├─ 世界观.md
│  ├─ 人物卡.md
│  └─ 文风基准.md
├─ 大纲/
│  ├─ 总纲.md
│  ├─ 卷纲_第1卷.md
│  └─ 细纲_第004章.md                <- 目标章写作合同（每章一份）
├─ 正文/
│  └─ 第003章.md                     <- 仅由「状态提交」成功时写入/更新
├─ 追踪/
│  ├─ state.json                     <- 唯一权威状态: state_revision / last_chapter /
│  │                                    character_snapshots / foreshadows / timeline_events /
│  │                                    constraints / next_chapter_commitments / chapter_summaries
│  ├─ 上下文.md                       <- 投影生成（只读，首行标注 state_revision）
│  ├─ 伏笔.md                         <- 投影生成
│  └─ 时间线.md                       <- 投影生成
└─ .novel/                           <- 运行产物（不计字数，索引可删可重建）
   ├─ runs/r-20261216-8f3a1c/
   │  ├─ run.json                    <- 七阶段状态、错误、账本
   │  ├─ context-pack.json / .md     <- 上下文包 + manifest（来源/hash/预算/省略）
   │  ├─ draft.md                    <- 起草候选（不直接进入正文/）
   │  ├─ checks.json                 <- 确定性检查结果
   │  ├─ review.json / review-verified.json   <- 模型审稿原文 + Host 证据校验
   │  ├─ revision.md / revision-notes.json    <- 修订候选与逐条处置（按需）
   │  └─ delta.json                  <- 类型化状态增量（待作者确认提交）
   ├─ commits/c-0004-rev4-xxxxxxxx.json       <- 提交审计（hash、waivers、前后 revision）
   └─ index.json                     <- 可重建索引（章节、字数、摘要、revision）
```

### U5 提交流程（对话框 → 运行 → 裁决 → 提交 → 投影）

```text
输入要求 + 点发送
      |
      v
[会话选择弹窗: 选择已有会话 / 新建会话] --取消--> 不创建会话、不启动运行
      | 确认
      v
novel_run_start({ workspace, action, chapter, instruction, sessionId })
      |
      v
Host 后台执行器: 1 细纲 -> 2 上下文包 -> 3 起草(会话) -> 4 确定性检查 -> 5 带证据审稿(会话)
      |                                              (每步写 .novel/runs/<runId>/ 产物)
      v
awaiting_commit: 审稿面板展示证据/豁免/选稿 --(确认提交)--> novel_commit(expectedStateRevision, waivers)
      |                                                        |
      | 失败/取消 -> 阶段卡片显示原因 -> 从失败阶段重试/重新发起    v
      |                                                    6 状态提交(原子写入正文 + state.json + commit 记录)
      |                                                        |
      +--------------------------------------------------------+
                                                               v
                                             7 投影(追踪/*.md + index.json)
                                                         失败 -> projection_pending -> [重建投影]
                                                         成功 -> succeeded -> 画廊刷新
```

### 区域职责与组件映射

```text
小说模式（mc-wrap）
├─ mc-hero（紧凑问候，与图片模式共用样式）
├─ mc-composer（图片模式同构输入卡）
│  ├─ 上下文引用条：工作区/书目录 chip · 第N章 · rev N · 未回收伏笔 N · 细纲✓/缺失
│  ├─ mc-ai-input textarea（对话框：输入写作要求）
│  └─ mc-composer-bar：动作▾（JimengSelect） 章节▾（JimengSelect） 状态提示 发送●（mc-send-circle）
├─ mc-ideas（快捷写作指令：写下一章、审校当前章、加强冲突、去 AI 味、补齐细纲…只填提示词）
├─ 未初始化时：mc-empty 只读引导 +「初始化小说目录」按钮（不显示可提交输入）
├─ 流水线区 mc-gallery：当前/历史 run 卡片（七阶段状态徽标、失败原因、重试/取消、产物查看）
│   + 审稿面板（awaiting_commit 时显示）：Finding 证据高亮、采纳 draft/revision、豁免原因、「确认提交」
├─ 章节作品画廊 mc-gallery + mc-project-card（章节名、路径、字数、revision；点击打开文件面板）
└─ 可展开文件面板 mc-split（原有目录树 + 阅读/编辑、未保存/草稿/冲突保护保留）
     分组：设定 · 大纲（含逐章细纲）· 正文 · 追踪（state.json 与派生只读）· 运行产物（只读）
```

- 复用现有组件与样式契约：`JimengSelect`、`mc-composer`/`mc-ai-input`/`mc-textarea`/`mc-composer-bar`/`mc-send-circle`、`mc-hero`、`mc-gallery`/`mc-grid`、`AiWaitVeil`、`useDialogFocus`、`MarkdownReader`；不新增原生 `<select>`，新类名沿用 `.mc-*` 并遵守既有视觉体系 change 的语义边框/层级/间距约定。
- 交互流程：
  1. 打开小说工作区 → Host `novel_status` / `novel_scan` 返回状态摘要、章节、当前 run 与缺失项；渲染上下文条与画廊。
  2. 选择动作与目标章，输入可选写作要求，点击发送 → 客户端打开统一会话选择弹窗（选择已有会话或新建会话）；确认后调用 `novel_run_start({ workspace, action, chapter, instruction, sessionId })`。
  3. Host 返回 run 快照并后台推进；客户端轮询阶段卡片；AI 阶段等待时卡片显示等待态与「查看对话」入口（`onOpenConversation(sessionId)`），发送按钮与其他写入入口禁用。
  4. 运行进入 `awaiting_commit`：显示审稿证据与作者裁决；作者可选择 `revision.md`、填写豁免、点击「确认提交」调用 `novel_commit({ workspace, runId, expectedStateRevision, acceptedArtifact, waivers })`；提交成功 Host 自动投影并返回最终状态。
  5. 失败：阶段卡片显示原因，提供「从失败阶段重试」（`novel_run_resume`）与取消后的重新发起；`projection_pending` 显示「重建投影」。
- 空态/错误态：工作区未选、无权限、路径不存在沿用现有提示；工作区未初始化只显示引导与初始化按钮；提交冲突展示冲突原因并刷新状态，不覆盖。
- 中英文案：全部新增文案走 `i18n.ts` 双语词典；草稿键包含工作区（如 `mycreator.novel.prompt.v1:<workspace>` 与既有 `mycreator.novel.draft.v1` 不冲突）。

## Decisions

### D1：小说主界面改为图片生成式对话框 + 画廊，文件编辑降为可展开面板

- 选择：顶部沿用 `MediaStudio` 的 `mc-hero` + `mc-composer` + `mc-ai-input` + `mc-composer-bar` + `mc-send-circle` 结构；底栏用 `JimengSelect` 选动作与章节；下方用流水线卡片和章节卡片画廊；目录树与编辑器保留在可展开的 `mc-split` 面板。
- 理由：用户明确要求小说样式与图片生成一致、有对话框并呈现流水线样式；同时不能丢失既有阅读/编辑/草稿/冲突保护（`polish-mycreator-workbench-runtime` 的契约继续成立）。
- 备选：A) 仅给旧目录树加一个输入框——割裂且无法突出流水线；B) 新开独立页面/独立插件——重复入口与状态；均不采用。

### D2：文件为真源，`追踪/state.json` 为唯一权威状态，`.novel/` 可删可重建

- 选择：书目录内 Markdown/JSON 文件是权威；`state.json` 存结构化状态；`追踪/*.md`、`.novel/index.json` 为派生；`.novel/runs/` 与 `.novel/commits/` 存过程与审计。不引入 SQLite 或新依赖。
- 理由：作者可直接读改、Git 友好、跨工具可迁移；符合本仓库不引入重型运行时的边界；可测试、可复现。
- 备选：A) 桌面应用式 SQLite 为权威——与现有文件工作台冲突且难手改；B) 现有 Markdown 时间线为权威——无法做类型化 delta/CAS 与确定性校验。

### D3：Host 编排单章运行，LLM 阶段经 DSH 会话以文件契约交付

- 选择：`novel_run_start` 创建 run 并启动后台执行器（优先 `ctx.jobs.start`，缺失时插件内管理器降级）；确定性阶段在 Host 内同步执行；起草/审稿/修订通过 `ctx.sessionController.prompt` + `wait` 投递到用户在统一弹窗选择的会话，要求把产物写入 run 目录；Host 校验产物后才推进阶段。
- 理由：Host 掌握确定性规则与状态，模型只做创作与诊断；复用已落地的会话派发能力，不自造 LLM API；产物文件化可审计、可恢复、可测试（契约测试注入假 sessionController）。
- 备选：A) 直接用 `llm_generate` Host 路由——属于可选 LLM 路由且非会话空间，不满足作者可见与统一派发；B) 让 Agent 自行调用工具推进流程——依赖 Agent 自律，无法保证阶段顺序与提交约束。

### D4：大纲守卫升级为按章细纲 + 合法 state.json 检查

- 选择：保留 `decideOutlineGuard` 纯函数形态并扩展：`isNovelGuardWorkspace(cwd)` 识别 `大纲/`、`追踪/` 或 `.novel/`；解析目标路径新建 `正文.md`/`正文/第N章…`，`正文.md` 视为第 1 章（候选细纲含 `细纲.md`）；按章号匹配 `大纲/细纲_第NNN章.md`（支持前导零，多文件匹配同一章视为歧义拒绝）；细纲去标题与占位标记后正文 ≥40 字；`追踪/state.json` 存在且通过 v1 schema 校验。只拦截 `write`/`edit`/`str_replace_editor` 中新建动作，不拦截已有文件编辑、非小说工作区与 `apply_patch`。
- 理由：满足「细化目录契约（细纲 + 追踪/state.json + .novel/），升级大纲守卫」；旧守卫只检查任意大纲 ≥40 字，无法阻止跳过细纲或绕过状态直接写正文。
- 备选：A) 仅在流水线提交处校验不做钩子拦截——代理从对话直接写正文仍能绕过；B) 全局拦截所有写操作——违反既有作用域化要求。

### D5：上下文包采用固定优先级 + 确定性截断 + manifest

- 选择：按 P0–P4 优先级组装，必含项 P0–P2，P3 摘要与上章结尾，P4 可选片段；字符预算默认 12000，可按 `state.json` 调整；manifest 记录来源路径、hash、优先级、是否纳入、字数与省略原因；不整读卷纲/全文。
- 理由：可复现、可调试、可测试；减少无关上下文挤占与「Lost in the middle」；审查者可核对为何某内容被纳入/省略。
- 备选：A) 全量注入设定与最近章节——大书超限且不可控；B) 向量检索优先——需嵌入模型与额外存储，且本项目数据规模不需要。

### D6：审稿只诊断，证据逐字校验，阻断由作者显式豁免

- 选择：Finding schema 固定且必须含 `evidence.quote`；Host 校验 quote 逐字命中并记录偏移，未命中标 `source_mismatch` 且不作为阻断；审稿阶段前后校验 `draft.md` hash 不变；作者在 UI 逐条裁决/豁免并写入 commit 记录。
- 理由：避免模型编造原文证据或「审稿即改稿」造成不可审计的变化；把最终决定权留给作者。
- 备选：A) 审稿直接返回改写稿——不可审计且丢失诊断信息；B) 只输出总分/通过与否——无法定位问题，前文项目均证明结构化 Findings 更可靠。

### D7：提交采用 CAS + 类型化 delta + 原子写入 + 幂等，投影可独立重建

- 选择：提交前置检查 revision、checks、blockers、delta schema；temp+rename 写入章节、state、commit 记录，失败回滚；commitId 确定性生成，重复请求返回已有记录；投影全量生成派生视图与索引，失败标 `projection_pending` 并通过 `novel_project_rebuild` 修复。
- 理由：解决并发、重试与半写状态损坏；保证 `state_revision` 严格递增一次；投影失败不回滚已提交内容。
- 备选：A) 直接覆盖写无 revision——并发与重试会静默丢数据；B) 提交与投影绑定为一次事务——投影只是派生视图，失败不应否定已提交事实。

### D8：兼容旧工作区但不自动迁移

- 选择：`workspace_scan` 兼容未初始化细化结构的工作区；字数统计排除 `.novel/`、`追踪/state.json` 与派生视图；`workspace_scaffold` 升级为细化骨架（含 `细纲_第001章.md`、`文风基准.md`、`追踪/state.json` 与派生视图，不写正文）。派生视图文件名固定为 `追踪/上下文.md`、`追踪/伏笔.md`、`追踪/时间线.md`；旧工作区仅在用户显式点击初始化/迁移时补齐缺失项，保留 `追踪/时间线.md` 等既有文件，若检测到同名文件可能包含作者旧内容，迁移先返回冲突与计划清单并要求用户确认，不静默覆盖非派生内容（迁移任务覆盖该分支测试）。
- 理由：非破坏原则是既有产品契约；用户已有正文不能被打断。
- 备选：打开即自动补文件——违反「空/既有工作区不静默写入」的既有要求。

### D9：与进行中 change 协调（归档前必须修订）

- `integrate-mycreator-plugin`：`mycreator-creation-modes` 中「游戏双模板试玩、导出与小说工作区契约及作用域守卫」需替换为细化目录契约与新守卫；`mycreator-workbench-ui` 中「四模式交互与渠道设置完整可用」的小说阅读/写作切换场景、「游戏与小说我的作品卡片列表」需与对话框式工作台/new gallery 对齐；「媒体提示词输入区高度」中不得影响小说编辑器高度的例外保持。
- `polish-mycreator-workbench-runtime`：`mycreator-project-workbench` 的「小说扫描与打开解耦」「未保存内容保护与草稿恢复」「保存冲突检测」「章节导航与统计一致」继续有效，但需更新为文件面板语境与排除 `.novel/`、`state.json` 的统计口径。
- `replace-mycreator-drawer-with-session-dispatch`：`mycreator-ai-session-dispatch` 中「所有 AI 动作先选会话」「发起按钮禁用与目标输入 loading 遮罩」「游戏和小说操作互斥禁用」「AI 结果回填与工作台刷新」涉及小说按钮与章节遮罩的部分，由本 change 的对话框提交与阶段卡片等待态取代；会话选择弹窗、会话创建与会话投递契约继续复用；该 change 的 `session_wait` 能力继续作为 Host 调用 `sessionController.wait` 的参考实现。
- 处理方式与 `replace-mycreator-drawer-with-session-dispatch` 的 tasks 4.1 相同：在 tasks.md 中列入跨 change 修订与逐个 `openspec validate --strict`。

### D10：许可与上游借鉴边界

- 只把 MIT / Apache-2.0 项目作为可参考实现的来源并保留归属说明（`MyCreatorPlugin/NOTICE` 如有新增引用需补充）；AGPL-3.0（InkOS、AI-Novel、NovelForge 等）、GPL-3.0（Pagekin、webnovel-writer）、Reveric 源码可用许可与无许可项目（autonovel、terminal-velocity）仅参考设计思想，不复制代码、不引入运行时依赖。不修改 `thirdparty/`。

## Risks / Trade-offs

| 风险 | 影响 | 缓解 |
| --- | --- | --- |
| 模型没有按要求写 run 产物（漏写、写到错误目录、格式非法） | AI 阶段反复失败 | 阶段 prompt 明确文件路径与最小 JSON schema；Host 每次 `wait` 后严格校验存在性/schema/受保护文件 hash；失败可从该阶段重试且不污染正文 |
| `ctx.sessionController.wait` 120 秒上限对长章起草过短 | 起草超时 | 等待上限作为常量与文档说明；超时记阶段失败可重试，不自动取消 Agent 或重发；后续如 DSH 支持更长等待再调参 |
| 模型生成 JSON 夹带 Markdown 代码围栏或解释文本 | `review.json`/`delta.json` 解析失败 | 校验器容忍首尾代码围栏并在失败时回传可读原因；提示词要求只输出 JSON；不把非法内容当成功 |
| 作者手改已提交正文导致 state 过期 | 后续上下文与摘要漂移 | preflight 计算 hash 生成 `state_drift` 警告并在 UI 展示；不自动改写状态；提交记录保留 hash 供审计 |
| 重写旧章引发时间线/快照回退复杂 | 状态可能不再反映「第 N 章时刻」 | v1 快照带 `as_of_chapter`，时间线事件按章记录；重写提交记录 `retconOfChapter` 与 `chapter_summaries` 替换，派生视图显示 retcon 标注；完整 `effective_chapter` 历史快照留待后续 |
| 文件跨文件写入并非真正事务 | 极端断电/进程崩溃可能留下章节已写而 state 未写 | 写入顺序固定（章节→state→commit 记录），失败回滚；启动/恢复时检查 `commit` 记录与 state/content_hash 一致性并报告孤儿文件，不自动提交；测试覆盖写入中断回滚 |
| 旧工作区 `追踪/时间线.md` 与派生视图同名冲突 | 迁移时可能覆盖作者旧内容 | 显式迁移先返回冲突/计划清单，检测到既有同名非派生文件时要求确认或改用备份名（不静默覆盖），并测试该分支 |
| 与 3 个进行中 change 的条款冲突 | 归档后 specs 自相矛盾 | tasks 列入跨 change 修订并提供逐个 `validate --strict` 验证 |
| 上下文包字符预算与真实 token 偏差 | 极端情况下提示过长/过短 | 记录单位与估算说明；预算可按 `state.json` 调整；硬事实必须有上限与截断记录，防止挤爆 |
| 流水线运行与客户端轮询状态不同步 | 卡片显示过期 | 账本磁盘权威，每次轮询返回完整 run 快照与 `updatedAt`；客户端以服务端快照覆盖本地；页面隐藏/卸载停止轮询并中止请求 |

## Migration Plan

1. **数据与代码增量**：新增 `src/host/novel/` 模块与路由/工具，升级 `views.ts`/`projects.ts`/`outline-guard.ts`；`NovelWorkbench` 重构为新布局，旧阅读/编辑保护迁入文件面板并保持 localStorage 键兼容。
2. **兼容窗口**：既有工作区打开不改文件；旧正文与字数可读。新章创建在未迁移工作区会被守卫拒绝并提示初始化；显式初始化只创建缺失文件。
3. **回滚**：客户端/插件代码回滚不影响书目录权威文件；`.novel/` 为可删除过程产物；`追踪/state.json` 与派生视图保留但旧代码会当作普通文件忽略。已提交正文与 `正文/` 保持可用；无需数据库迁移。
4. **发布与验收**：按 AGENTS 4.1 递增 `MyCreatorPlugin` MINOR 版本并同步 `package-lock.json`、发布说明，运行 `npm run build` 重新生成 `lib/` 与 `npm run verify`；`openspec validate upgrade-mycreator-novel-pipeline --strict` 与跨 change 校验通过；在 DSH Desktop 做人工验收（对话框提交、会话选择、阶段卡片、失败重试、豁免提交、投影重建、旧工作区兼容）。

## Open Questions

- 后续是否把 P4 检索升级为 `.novel/index.json` 关键词检索或外部向量检索：不影响本次目录契约与流水线，延后到独立 change 评估。
- 批量连续写多章与定时自动连载：本次只交付单章运行与可恢复账本，批量队列留待后续 change 设计。
