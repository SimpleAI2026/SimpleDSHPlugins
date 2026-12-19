# Design

## Context

- 需求与背景见 `proposal.md`。三份只读对照留档（`thirdparty/dsh-mote-media`、`thirdparty/dsh-game-studio`、`thirdparty/oh-story-dsh`）均为 MIT。
- 插件规范基线：`docs/how-to-build-a-dsh-plugin.md` 与 `docs/dsh-plugin-dev/`，对齐本机实测版本 **`dsh 0.2.2-rc.5`**（实测细节包括：`ctx.workingDirectory.current(session)` 需要传参，无参调用仅兼容单测 mock；`connection.fetch.register` 同一 path 重复注册会报错，需幂等守护并在 `ctx.effect` 清理）。
- 核心产品决策：
  1. 激活创作模式时用统一工作台整体替代默认聊天主区；
  2. 彻底移除短剧与视频解说，聚焦 **图片、视频、游戏、小说** 四大模式；
  3. 默认内置 **MiniMax** 官方图片/视频 API（`https://api.minimaxi.com`）及 OpenAI Images / SiliconFlow / 智谱 CogView 预设，彻底去除 `platform.sgt.site`；
  4. 界面深度参考即梦 AI 风格（含自定义悬浮 `JimengSelect` 替换全部原生 `<select>`），游戏与小说依据各自上游及实践完整落地。
- 最新现状：媒体输入框在 `style.css` 中的默认最小高度为 `74px`；`AgentDrawer` 默认快速生成；`chat_send` 仅查询 `ctx.agents.get(sessionId)`。0.2.2-rc.5 文档已列出 `ctx.sessionController` 能力，Session Controller 参考明确 `prompt(request, signal)` 可在解析或恢复普通 Session 后受理提示词，因此修复不自造激活接口。

## Goals / Non-Goals

**Goals:**

- 以单一双端 DSH Bundle 交付 `dsh-mycreator-plugin`，不与三上游并行占用侧栏与钩子。
- 打通 `Host Tool / HTTP API → Channel Driver → Durable Submission → Client Workbench / ToolView` 闭环。
- 确保配置校验 fail loudly、密钥脱敏与落盘隔离、长任务 `exec.signal` 可取消、路径防穿越与回环探针安全。

**Non-Goals:**

- 不保留短剧/视频解说代码、技能与枚举。
- 不内嵌 `thirdparty/` 三上游整树或 `playwright-core` 浏览器二进制。
- 不依赖非公开或编造的 DSH / 即梦官方私有接口。

## Decisions

### D1. 目录结构与双端 Bundle 构建

```text
MyCreatorPlugin/
  package.json                      # name: dsh-mycreator-plugin, dsh.bundle + dsh.client + engines.dsh
  cordis.patch.yml                  # 插入 id: mycreator, name: dsh-mycreator-plugin, MiniMax 默认渠道
  icon.svg / LICENSE / NOTICE / README.md
  locale/{zh,zh-CN,en}.json         # Client 侧多语言资源映射来源
  skills/                           # 4 个 Bundled Skills（无 drama / recap）
    mycreator-creator/SKILL.md
    mycreator-image/SKILL.md
    game-build/SKILL.md
    story/SKILL.md
  templates/game/collector/         # 内置 Collector 2D 游戏模板（game.json, game.js, assets/）
  scripts/
    build.mjs                       # tsc 检查 + esbuild 编译 lib/index.js 与 lib/client.js（--check 校验一致性）
    check-bundle.mjs                # 校验 __ModuleLoader__.load 包裹与外部白名单纯度门禁
  src/
    host/
      index.ts                      # 导出 name, inject=['tools'], Config, apply()
      types.ts
      channels/
        minimax.ts                  # MiniMax 官方生图/生视频/查询/取链驱动
        openai-images.ts            # OpenAI / SiliconFlow / 智谱兼容生图驱动
        mote.ts                     # 兼容协议驱动
        registry.ts                 # 渠道注册、模型归属、outputDir 解析
        request.ts                  # abortableFetch / abortableSleep / 安全头部
      config/
        schema.ts                   # Schemastery Config 与加载期 assertValidConfig
        store.ts                    # $DSH_HOME/plugins/dsh-mycreator-plugin/ 状态隔离与持久化
      hooks/
        outline-guard.ts            # 作用域化小说大纲写守卫（tools/pre-execute）
      media/
        artifacts.ts / catalog.ts / references.ts / service.ts / submissions.ts / task-view.ts / tasks.ts
      routes/
        api.ts / assets.ts / register.ts
      skills/
        register.ts                 # 可选注入 skills 服务注册 4 个 bundled skills
      tools/
        image-workflow.ts / presenters.ts / register.ts
      ui/
        bridge.ts                   # uiBridge：单调 seq 意图队列 + Client 心跳记录
      workspace/
        preflight.ts / projects.ts / views.ts / zip.ts
    client/
      index.tsx                     # 注册 main、sidebar.panellist、tool.call.toolview 与 8s 心跳
      i18n.ts / types.ts
      api/host-client.ts
      app/ConsoleShell.tsx
      domain/{drafts,model-capabilities,works}.ts
      features/
        agent/AgentDrawer.tsx
        channels/SettingsDialog.tsx
        chat/ToolViews.tsx
        game/GameWorkbench.tsx + game-templates.json  # JSON 内容模板与新建游戏弹窗
        media/MediaStudio.tsx
        narrative/NovelWorkbench.tsx
      storage/works-storage.ts
      styles/console.ts             # .mc-* 作用域样式与 --dsw-alias-* token 映射
      ui/{Icons,JimengSelect,MarkdownReader}.tsx
  test/
    host-contract.test.mjs
    client-contract.test.mjs
```

- `lib/client.js` 由 `esbuild` 编译为单文件浏览器 CJS（`codeSplitting: false`），通过 `window.__ModuleLoader__.load({ id: "dsh-mycreator-plugin", factory })` 包装；仅外部化 DSH 平台共享模块（`react`、`react/jsx-runtime`、`react-dom`、`@deepseek-ai/cordis`、`@deepseek-ai/dsh-client-*`、`lucide-react` 等），严禁打入第二份 React 或非白名单 `@deepseek-ai/*` 运行时。

### D2. 布局契约、`root` 作用域绑定与 Host↔Client 联动

- Client 向 `@deepseek-ai/dsh-client-ui-layout` 的 `main`（`key: 'mycreator'`、`root` 作用域）与 `sidebar.panellist`（`id: 'mycreator'`、`label` 为 `() => locale.t('panelLabel')`）注册入口；激活 `'mycreator'` 后整体替代 `main[key=conversation]`。
- 顶栏「返回对话」调用 `ctx.layout.selectPanel(null)` 切回默认对话视图。
- `AgentDrawer` 默认收起且只提供 Agent 模式，显式列出可选目标会话，经 `POST /api/mycreator { action: 'chat_send' }` 派发协作消息。Host 优先调用 `ctx.sessionController.prompt(...)` 恢复并受理冷 Session，仅在控制器不可用时回退 `ctx.get('agents').get(sessionId).followup(...)`；具体请求与失败边界见 D14。
- **Host↔Client 联动（`uiBridge` + 心跳 + `tool.call.toolview`）**：
  - Client 启动后每 `8000ms` 以及切换模式/工作区时向 `/api/mycreator` 发送 `heartbeat`（上报 `clientId`、`mainSlotReady`、`layoutAvailable`、`activePanelId`、`activeMode`、`activeWorkspace`）。
  - Host `mycreator_open` / `mycreator_close` 根据心跳判断 `clientReady`（`mainSlotReady && layoutAvailable`）；未就绪或 headless 时返回 `clientReady: false`，不假绿。
  - 就绪时 Host 生成单调递增 `seq` 的 `uiCommand` 并返回 `presentationMeta`；Client 侧 `UiControlToolView` 仅在实时完成态消费命令切换 `main` 与工作台模式，历史会话回放绝不劫持主区；心跳轮询同时兜底拉取未处理的最新 `seq`。

### D3. 四模式界面架构（即梦 AI 风格 + 自定义组件）

```text
+------------------------------------------------------------------------+
| MyCreator  [图片][视频] (+可选游戏/小说) [状态] [DeepSeek协作] [设置] [返回对话] |
+------------------------------------------------------------------------+
| (图片/视频) 极光问候 + 磨砂大输入卡(参考图/首尾帧) + JimengSelect参数胶囊  |
|            + 灵感标签 + 1-4列作品瀑布流 & 详情灯箱(下载/复用提示词)       |
| (游戏)     工作区选择 + JimengSelect项目切换 + 模板新建 + HTML/ZIP导出    |
|            + 自适应/16:9/9:16 视口模拟器沙箱试玩 + 实时遥测 + 资产槽位    |
| (小说)     对话框输入卡 + 章节/七阶段流水线卡片 + 审稿证据与作者裁决        |
|            + 可展开文件面板（设定/大纲/正文/追踪/运行产物，只读标注）       |
+------------------------------------------------------------------------+
```

- **自定义悬浮选择器（`JimengSelect`）**：彻底替换所有原生 `<select>`，支持分组标题、搜索过滤、自动计算视口上下空间防遮挡、`ArrowUp`/`ArrowDown`/`Enter`/`Escape` 键盘导航及点击外部关闭。
- **`MediaStudio`**：根据所选模型能力（`domain/model-capabilities.ts`）动态渲染比例可视化胶囊、清晰度/分辨率、时长、张数、参考图（最多 4 张）或视频首帧/尾帧输入，支持 `localStorage` 持久化作品墙与草稿；图片与视频分别使用 6 条独立灵感提示词。媒体主提示词的默认最小高度由 `74px` 调整为 `111px`，作用域仅限 `.mc-composer`。
- **`SettingsDialog`**：外观区除主题三态外，新增独立的游戏、小说显示开关，默认均关闭并即时本地持久化；渠道区仍提供服务预设与 API Key 输入，预置 MiniMax 国内/国际、OpenAI Images、SiliconFlow。接口地址、驱动、模型列表与默认图片/视频模型由预设自动构造，空白密钥保存时沿用旧密钥。`probe`、`confirmSpending` 与自定义渠道仍保留 Host 能力，但不暴露在精简设置表单。

### D4. 默认渠道与 MiniMax / 兼容驱动

- **MiniMax 驱动（`src/host/channels/minimax.ts`）**：
  - 生图：`POST /v1/image_generation`（支持 `image-01`、`image-01-live`、`aspect_ratio`、`n`、`subject_reference`、`aigc_watermark`），校验 `base_resp.status_code === 0`。
  - 生视频：`POST /v1/video_generation`（支持 `MiniMax-Hailuo-2.3`、`MiniMax-Hailuo-2.3-Fast`、`MiniMax-Hailuo-02`、`T2V-01`、`I2V-01`、`duration`、`resolution`、`first_frame_image`、`last_frame_image`）。
  - 任务轮询与取链：`GET /v1/query/video_generation?task_id=...` 状态映射（`Preparing`/`Queueing`/`Processing`/`Success`/`Fail`），成功后自动请求 `GET /v1/files/retrieve?file_id=...` 获取真实可下载视频 URL。
- **OpenAI 兼容驱动（`openai-images.ts`）**：覆盖 OpenAI Images、SiliconFlow、智谱 CogView 的 `/v1/images/generations` 协议。
- **密钥来源优先级**：显式配置 `apiKey` > DSH `ctx.credentials` > 环境变量兜底（`MINIMAX_API_KEY`、`OPENAI_API_KEY`、`SILICONFLOW_API_KEY`、`ZHIPU_API_KEY`）。所有返回给前端或模型的结果均剥离密钥，仅暴露 `configured: boolean`。

### D5. Host 工具面、幂等提交与严格取消

- 顶层 `inject = ['tools']` 保持最小强依赖；`skills`、`connection`、`webServer`、`workingDirectory`、`workspaceRegistry`、`credentials`、`approval`、`configEditor`、`agents`、`sessionController`、`llm` 均通过 `ctx.get` / `ctx.inject` 可选获取。
- 注册 7 个 `defineTool` 工具：`mycreator_open`、`mycreator_close`、`mycreator_models`、`mycreator_image`、`mycreator_video`、`mycreator_task`、`mycreator_project`。
- 媒体生成采用 `submissions.ts` 落盘的 `prepare → generate → status` 幂等状态机（支持多图 `n > 1` 拆分为独立 `submissionId`），底层 `abortableFetch` 与 `abortableSleep` 严格监听 `exec.signal` 中止。
- 当 `confirmSpending: true` 且 `approval` 服务可用时，`mycreator_image` / `mycreator_video` 在提交付费请求前必须等待用户审批确认。
- `presentCall` / `presentResult` 保持纯函数（零 I/O、零全局时间/随机数）。

### D6. 通信路由、状态隔离、工作区解析与安全边界

- **路由协议（`routes/api.ts`、`routes/assets.ts`、`routes/register.ts`）**：
  - `GET/POST /api/mycreator`（经 `connection.fetch.register`）：覆盖 `state`、`heartbeat`、`selftest`、`models`、`prepare`、`generate`、`submission`、`submissions`、`chat_works`、`tasks`、`task`、`cancel`、`pick_output_directory`、`list_output_directory`、`create_output_directory`、`download`、`probe`、`config`、`preflight`、`workspace_scan`、`workspace_read`、`workspace_write`、`workspace_scaffold`、`game_build`、`game_export_zip`、`chat_send`、`llm_models`、`llm_generate`。
  - `GET /api/mycreator/asset`：强制基于 `realpathSync` 校验路径留在 `outputDir` 或指定 `workspace` 内，越界返回 `403`；默认关闭远程代理（`allowNonLocalhostProxy: false`），开启时仅允许内网非公网目标（`isNonPublicUrl`）且限制 64MB。
  - `GET /mycreator/status`（经 `ctx.webServer.register` 可选挂载）：仅允许回环 Host（`127.0.0.1` / `localhost` / `[::1]`）且拒绝 `Sec-Fetch-Site: cross-site`。
- **状态隔离（`config/store.ts`）**：可写状态与提交记录统一保存在 `$DSH_HOME/plugins/dsh-mycreator-plugin/`（或显式 `stateDir`），绝不写入插件安装目录；加载期通过 `assertValidConfig` 对非法 URL、超时或 `trustedHosts` 立即报错。
- **工作区兼容**：默认工作区解析优先 `workspaceRegistry.list()`，回退读取 `workingDirectory.path` 或仅当 `workingDirectory.current.length === 0` 时调用无参 `current()`；工具内优先 `args.workspace` → `exec.agent.session.header.cwd` → `workingDirectory.ensure(exec.agent, exec.signal)`。

### D7. 游戏、小说工作区与 Bundled Skills

- **游戏模式（`workspace/projects.ts` + `workspace/zip.ts`）**：
  - 扫描 `<project>/game.json`、`game.js`、`assets/`、`build/`，识别各资产槽位文件并生成资产预览路径。
  - 用户显式触发初始化支持 `collector`（`templates/game/collector/`、`lantern-meadow`）与 `arcade`（`starlight-dodger`）双模板；支持构建自包含单文件 HTML（内联 JS/CSS/安全资源并注入 `mycreator-game` 遥测桥与错误捕获）及标准 ZIP 导出。
  - 试玩运行在 `<iframe sandbox="allow-scripts">` 内，支持自适应 / 16:9 横屏 / 9:16 竖屏切换。
- **小说模式（`NovelWorkbench.tsx` + `hooks/outline-guard.ts`）**：
  - 采用 `upgrade-mycreator-novel-pipeline` 的细化目录契约与七阶段单章流水线；主界面为对话框式输入卡 + 章节/流水线卡片画廊 + 审稿证据/作者裁决，文件面板按设定、大纲、正文、追踪、运行产物分组并保留阅读排版/上下章/编辑保存/草稿保护（详见新 change 的 `mycreator-novel-workbench`）。
  - 字数统计仅计正文章节；`.novel/`、`追踪/state.json` 与派生视图只读且不计入。
  - `outline-guard.ts` 仅当 cwd 存在 `大纲/`、`追踪/` 或 `.novel/` 时，对新建 `正文.md`/`正文/第N章...` 要求唯一的非空壳目标章细纲（去标题与占位后 ≥ 40 字）与合法 `追踪/state.json`；不拦截已有正文修改、非小说工作区或 `apply_patch`。
- **Bundled Skills**：`skills/register.ts` 注册 `mycreator-image`、`mycreator-creator`、`game-build`、`story` 四个技能（已剔除 `drama`、`recap`）。

### D8. 创作交互与项目作品卡增强

- 参考图/首尾帧的缩略图与删除按钮分离，删除按钮阻止冒泡和默认标签行为；主提示词聚焦只保留输入卡阴影，不再叠加输入框与外层两道焦点边框。
- 保存前通过 DSH 已有 `ctx.directoryPicker` 选择目录：`native` 后端弹系统选择框，`browse` 后端通过目录 list/create 路由驱动应用内选择框；取消时不发起下载。`download` 接收本次选择的绝对 `outputDir`，落盘后才在 `reveal: true` 时使用 Node `child_process.spawn` 调用 macOS `open`、Windows `explorer` 或 Linux `xdg-open`；不经过 shell，打开目录只能来自本次保存结果。已有 `local_path` 缓存产物同样复制到所选目录，系统打开失败作为独立警告返回。
- 游戏新建统一使用大弹窗：从 `works-storage` 读取可使用的图片/视频，按 `submissionId + artifactIndex` 导入新项目 `assets/`。随后由 Client 通过既有 `chat_send` 通道向当前会话发送玩法需求、项目路径和素材相对路径；项目脚手架成功与 Agent 发送成功分别反馈。
- 游戏卡片直接复用 `workspace_scan.games`，小说卡片复用正文文件扫描结果，不新增第二套持久化数据源。

### D9. 作品状态、纵向详情与控件一致性

- 无可用产物且 `isPending` 的媒体卡片使用统一 `mc-loading-spinner`，状态文本继续复用本地化词典；有产物后自然替换 Loading。
- 图片/视频与游戏详情共用纵向 `mc-lightbox-grid`：媒体/沙箱预览在上，提示词或项目元信息在中，操作按钮在下。游戏卡片点击仍切换当前项目，同时打开详情，不破坏原预览与导出流程。
- `mc-input` 与 `mc-popover-search` 从全局 `focus-visible` outline 规则中移除，只保留单一焦点边框；主按钮使用独立的深绿/蓝色动作色和白色前景，不复用浅薄荷装饰色。
- 工作区切换统一提交函数处理： trim 后校验、同步 input/workspace、递增 revision 触发游戏与小说重新扫描，同路径也有效；空路径与成功反馈均可见，未保存小说仍先经过原守卫。

### D10. JSON 游戏模板与生成状态归一化

- `scripts/convert-game-templates.mjs` 使用支持引号、逗号和 CRLF 的 CSV 解析器生成 `src/client/features/game/game-templates.json`；1000 条数据以英文难度 id 分类，源「超级复杂」映射为 `hard` /「困难」，项目名使用稳定 `kids-game-NNN` slug，后续由既有唯一 slug 逻辑防重名。
- Client 直接静态 import JSON，由 esbuild 内联进 `lib/client.js`，运行时不依赖仓库 `docs/` 路径。弹窗先选择难度与游戏，再渲染作品名、项目名和提示词；技术脚手架只作为底层 collector/arcade 实现细节，不与内容模板混为一谈。
- `normalizeWorkStatus` 将 `accepted/pending/preparing/queueing` 归为 `queued`，`processing` 归为 `running`，并统一小写；持久化恢复、提交合并和轮询合并共用该归一化，确保 `isPending` 与 Loading 一致。

### D11. 媒体作品卡信息密度与模式隔离

- 媒体列表按容器实际宽度与 `260px + 14px` 基准实时计算 1–4 列，作品按索引轮转分配到独立列以保留逐行阅读顺序；整组宽度为 `列数 × 260 + 间距`，通过 `margin: 0 auto` 居中，窄于单卡时由 `max-width: 100%` 收缩。媒体元素 `width: 100%; height: auto`，由浏览器按自然尺寸撑开容器，不设置统一 `aspect-ratio`。仅无媒体的 Loading/失败占位使用独立高度。标签仅在媒体卡作用域右置，由类型文字和 10px 状态点组成，非失败为绿色、失败/待核实为红色。
- `MediaStudio` 以当前 `kind` 派生 `matchesKind`，过滤、计数和空状态共享；清理时保留另一类型全部记录以及当前类型进行中记录。
- 用户可见的「MyCreator 控制台」统一改为「创作控制台」，产品 id、包名与 MyCreator 品牌标识不变。

### D12. 验证与验收矩阵

1. **静态与打包门禁**：`npm run verify`（`tsc --noEmit` + `build.mjs --check` + `check-bundle.mjs` + `node --test test/*.test.mjs`）全通过。
2. **Host 契约测试（`test/host-contract.test.mjs`）**：覆盖 MiniMax 默认渠道、Schemastery `Config` 失败、`exec.signal` 取消、`connection` 延迟注入与卸载清理、`/api/mycreator/asset` 越界 `403`、`/mycreator/status` 回环安全、状态隔离、工作区扫描/模板构建/ZIP 导出、作用域大纲守卫，以及 Session Controller 冷 Session 受理、请求取消、已激活 Agent 回退和真实失败。
3. **Client 契约测试（`test/client-contract.test.mjs`）**：JSDOM + `vm` 加载真实 `lib/client.js`，验证 `__ModuleLoader__.load` 协议、默认图片/视频双 Tab、游戏/小说开关持久化与隐藏模式回退、媒体输入框 `111px` 最小高度、Agent 单模式无快速生成请求、无原生 `<select>`、游戏沙箱/小说读写、`tool.call.toolview` 实时态与历史回放不劫持主区、`ctx.layout.selectPanel(null)` 返回对话。
4. **实机 CLI / 桌面验收**：`dsh plugin --profile mycreator-dev add ./MyCreatorPlugin` + `dsh --profile mycreator-dev --dump-config` 可见配置层与工具正常加载；桌面 App 经「设置 → 插件」人工验证默认隐藏、开关持久化、两种媒体输入高度、Agent 单模式和冷 Session 实际发送。

### D13. 轻量直接生成与复杂 Agent 任务分流

- 官方 `llm-streaming` 文档提供 Host `ctx.llm.stream(GenerateOptions)`，支持一次性 user 输入、system、provider/model 与 `AbortSignal`；0.2.2 留档亦存在同一 LLM 适配器模型，因此继续保持现有 `engines.dsh >=0.2.0-0 <0.3.0`，不新增运行时依赖或顶层强 `inject`。
- Host 新增独立直接文本服务：`llm_models` 从 `listProviders()` / `listModels()` 聚合可选模型，DeepSeek 路由优先，单 provider 目录失败不拖垮其他 provider；`llm_generate` 仅接收已选 provider/model、提示词与创作模式上下文，复用适配器鉴权，不接触 API Key。
- 第一期使用现有一元 `/api/mycreator` 聚合文本，而非新造浏览器直连或另写 SSE。消费 `text-delta`，并对只提供 `block-end` 的适配器做去重补全；返回 usage 与 max-tokens 截断标记。error/aborted、空文本和 tool-calls 均明确失败，绝不执行工具或补造 Agent Loop；`request.signal` 直达模型流。
- Host 可选 `llm_models` / `llm_generate` 路由为既有 API 兼容保留，但 `AgentDrawer` 不再展示或调用直接文本能力：没有模式 Tab、文本模型目录、快速生成结果及其 Client 请求状态。抽屉始终呈现 Agent 的 Session 选择、只读镜像、`chat_send` 与完整对话入口。
- 直接结果不自动写工作区、不宣称完成文件修改；需要多步读写、构建、审批与轨迹的任务仍由 Agent 路径处理，避免在插件内重复实现一套低保障 Agent。


### D14. 默认模式可见性、媒体输入高度与 Agent 会话修复

**本地偏好与统一回退**

```ts
type ModeVisibility = { game: boolean; novel: boolean }
const DEFAULT_MODE_VISIBILITY: ModeVisibility = { game: false, novel: false }
const MODE_VISIBILITY_KEY = 'mycreator.mode_visibility.v1'
```

- `types.ts` 提供偏好类型、非法值归一和 `resolveVisibleMode(mode, visibility)`；只有显式布尔 `true` 开启对应模式，缺失、损坏或旧版本数据均回退双关闭。`works-storage.ts` 提供 `loadModeVisibility` / `saveModeVisibility`，不写 Host 渠道配置。
- `SettingsDialog` 的外观区使用两个带标签的 checkbox，像主题偏好一样即时调用 `onModeVisibilityChange` 并持久化，不依赖渠道保存按钮或 API Key。`ConsoleShell` 按偏好过滤 `CREATOR_MODES`，图片、视频始终保留。
- 初始模式、交接快照、`subscribeCommand` 外部命令和开关变更都经过同一个 `resolveVisibleMode`。游戏/小说隐藏时返回 `image`，由现有模式持久化与心跳 effect 写回可见状态；不修改 `CREATOR_MODES` 的工具枚举，不删除游戏/小说组件或数据。
- `index.tsx` 恢复交接快照时也使用同一归一函数，避免尚未挂载工作台时把隐藏模式作为有效命令传播。

**媒体输入区作用域**

在 `style.css` 使用 `.mc-composer .mc-textarea { min-height: 111px; }`，只覆盖 `MediaStudio` 输入卡。既有 `resize: vertical`、字号、行高、焦点与主题变量保持不变；`.mc-game-prompt`、小说编辑器与 `.mc-drawer-textarea` 不受该选择器影响。

**Agent 单模式精简**

- 删除 `AgentDrawer` 的 `drawerMode`、文本模型、快速生成、取消与结果状态，以及不再使用的 `call` prop 和快速生成样式；保留 Session 选择所需的 `JimengSelect` 与镜像所需的 `MarkdownReader`。
- 镜像 effect 只依赖 `mirror` 与 `selectedSessionId`；`Enter`、重试和主按钮都直接走 `handleSend`，不再分支到快速生成。中英文词典删除 `quick*` 文案，保留 `agentQuick*` 创作快捷指令。
- 实机发现 `ctx.sessions.binding(sessionId)` 只能借用已存在 generation，冷 Session 发送成功后镜像仍可能无绑定。`mirror.subscribe` 优先通过文档化 `sessions.retain(sessionId, { source: 'mycreator-agent-drawer' })` 建立只读历史连接，`ready` 后读取公开的 `session.eventSource.getSnapshot().entries` 并用 `eventSource.subscribe` 接收更新；切换会话/关闭抽屉时释放订阅与 retain 引用，失败仍按既有原因降级。
- Host `llm/direct-text.ts` 及其路由和契约测试作为既有可选 API 保留，但 Client 不再发起 `llm_models` / `llm_generate`；测试通过请求日志证明打开抽屉与发送 Agent 消息均不调用这两个动作。

**Host 冷 Session 受理链路**

```ts
const controller = ctx.get?.('sessionController')
if (sessionId && typeof controller?.prompt === 'function') {
  const requestId = randomUUID()
  await controller.prompt({
    requestId,
    sessionId,
    mode: 'queue',
    content: [{ type: 'text', text: prompt }],
  }, request.signal)
  return { ok: true, dispatched: true, via: 'host.sessionController', sessionId, requestId }
}
// 仅控制器缺失时，回退 ctx.agents.get(sessionId).followup(...)
```

- 实机源码确认 `SessionPromptRequest` 需要 `requestId`、`sessionId`、`mode` 与 `content`；使用 `node:crypto.randomUUID()` 生成每次调用的 `requestId`，普通追加消息使用 `mode: 'queue'`，并返回该 id 便于诊断。消息 `source` 由 Session Controller 根据请求构造，Host 不直接传入；取消信号作为第二个参数传递。`prompt` 的返回表示已受理，不表示 Agent 已完成执行。
- Session Controller 存在且调用已开始时，其拒绝直接经 `ACTION_FAILURE` 返回真实错误，**不再回退 `followup`**，避免请求可能已受理后重复插入。只有服务或 `prompt` 方法不存在时才使用已激活 Agent 兼容路径。
- 两条路径都不可用时仍返回 `agent_unavailable`，但文案改为重新选择会话或返回 DeepSeek 对话重试，不再声称只需“在 Host 激活”。空 `sessionId` 与空提示词在调用服务前拒绝。
- `request.signal` 直达 Session Controller，取消只阻止尚未完成的受理；已受理消息不因 HTTP 断开而伪造回滚。Client 沿用现有发送中、失败保留草稿与重试行为。

## Risks / Trade-offs

- [旧本地模式或外部命令绕过隐藏入口] → 所有恢复与命令入口共享 `resolveVisibleMode`，并分别测试存储、handoff、工具命令和关闭当前模式。
- [Session Controller 在恢复或受理后失败，回退可能重复发送] → 仅在控制器缺失时回退；控制器抛错直接保留草稿并显示真实错误。
- [保留 Host 可选 LLM 路由被误解为控制台仍有快速生成] → Client 删除全部入口和调用，README 明确路由兼容边界，Client 契约测试断言零调用。
- [默认偏好变化影响既有用户] → 缺少偏好即双关闭；用户主动开启后立即持久化，既有模式、作品和项目文件不迁移、不删除。

## Migration Plan

1. 先落地偏好归一、UI 过滤与 Agent/Host 回归测试，再构建双端产物；无需迁移 Host 配置或工作区文件。
2. 升级后首次打开默认只显示图片/视频，旧的隐藏模式状态自动回退并保存为图片；用户可在外观设置重新开启游戏/小说。
3. 回滚代码时本地 `mycreator.mode_visibility.v1` 可保留且被旧版本忽略；不回滚任何 Session、媒体、游戏或小说数据。
