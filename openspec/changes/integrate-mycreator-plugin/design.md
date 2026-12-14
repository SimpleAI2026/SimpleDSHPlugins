# Design

## Context

- 需求与背景见 `proposal.md`。三份只读对照留档（`thirdparty/dsh-mote-media`、`thirdparty/dsh-game-studio`、`thirdparty/oh-story-dsh`）均为 MIT。
- 插件规范基线：`docs/how-to-build-a-dsh-plugin.md` 与 `docs/dsh-plugin-dev/`，对齐本机实测版本 **`dsh 0.2.2-rc.5`**（实测细节包括：`ctx.workingDirectory.current(session)` 需要传参，无参调用仅兼容单测 mock；`connection.fetch.register` 同一 path 重复注册会报错，需幂等守护并在 `ctx.effect` 清理）。
- 核心产品决策：
  1. 激活创作模式时用统一工作台整体替代默认聊天主区；
  2. 彻底移除短剧与视频解说，聚焦 **图片、视频、游戏、小说** 四大模式；
  3. 默认内置 **MiniMax** 官方图片/视频 API（`https://api.minimaxi.com`）及 OpenAI Images / SiliconFlow / 智谱 CogView 预设，彻底去除 `platform.sgt.site`；
  4. 界面深度参考即梦 AI 风格（含自定义悬浮 `JimengSelect` 替换全部原生 `<select>`），游戏与小说依据各自上游及实践完整落地。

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
- `AgentDrawer` 默认收起，显式列出可选目标会话，优先经 `ctx.sessions.binding(sessionId)` 或兜底 `POST /api/mycreator { action: 'chat_send' }`（转发 `ctx.get('agents').get(sessionId).followup(...)`）派发协作消息；无可用会话时诚实提示。
- **Host↔Client 联动（`uiBridge` + 心跳 + `tool.call.toolview`）**：
  - Client 启动后每 `8000ms` 以及切换模式/工作区时向 `/api/mycreator` 发送 `heartbeat`（上报 `clientId`、`mainSlotReady`、`layoutAvailable`、`activePanelId`、`activeMode`、`activeWorkspace`）。
  - Host `mycreator_open` / `mycreator_close` 根据心跳判断 `clientReady`（`mainSlotReady && layoutAvailable`）；未就绪或 headless 时返回 `clientReady: false`，不假绿。
  - 就绪时 Host 生成单调递增 `seq` 的 `uiCommand` 并返回 `presentationMeta`；Client 侧 `UiControlToolView` 仅在实时完成态消费命令切换 `main` 与工作台模式，历史会话回放绝不劫持主区；心跳轮询同时兜底拉取未处理的最新 `seq`。

### D3. 四模式界面架构（即梦 AI 风格 + 自定义组件）

```text
+------------------------------------------------------------------------+
| MyCreator  [图片][视频][游戏][小说]  [状态] [DeepSeek协作] [设置] [返回对话] |
+------------------------------------------------------------------------+
| (图片/视频) 极光问候 + 磨砂大输入卡(参考图/首尾帧) + JimengSelect参数胶囊  |
|            + 灵感标签 + 1-4列作品瀑布流 & 详情灯箱(下载/复用提示词)       |
| (游戏)     工作区选择 + JimengSelect项目切换 + 模板新建 + HTML/ZIP导出    |
|            + 自适应/16:9/9:16 视口模拟器沙箱试玩 + 实时遥测 + 资产槽位    |
| (小说)     工作区选择 + 大纲/设定/正文/追踪 四分组树 + 全书/单章字数       |
|            + MarkdownReader阅读排版(上下章翻页) / 编辑保存 / AI快捷指令   |
+------------------------------------------------------------------------+
```

- **自定义悬浮选择器（`JimengSelect`）**：彻底替换所有原生 `<select>`，支持分组标题、搜索过滤、自动计算视口上下空间防遮挡、`ArrowUp`/`ArrowDown`/`Enter`/`Escape` 键盘导航及点击外部关闭。
- **`MediaStudio`**：根据所选模型能力（`domain/model-capabilities.ts`）动态渲染比例可视化胶囊、清晰度/分辨率、时长、张数、参考图（最多 4 张）或视频首帧/尾帧输入，支持 `localStorage` 持久化作品墙与草稿；图片与视频分别使用 6 条独立灵感提示词。
- **`SettingsDialog`**：仅提供服务预设与 API Key 输入，预置 MiniMax 国内/国际、OpenAI Images、SiliconFlow；接口地址、驱动、模型列表与默认图片/视频模型由预设自动构造，空白密钥保存时沿用旧密钥。`probe`、`confirmSpending` 与自定义渠道仍保留 Host 能力，但不暴露在精简设置表单。

### D4. 默认渠道与 MiniMax / 兼容驱动

- **MiniMax 驱动（`src/host/channels/minimax.ts`）**：
  - 生图：`POST /v1/image_generation`（支持 `image-01`、`image-01-live`、`aspect_ratio`、`n`、`subject_reference`、`aigc_watermark`），校验 `base_resp.status_code === 0`。
  - 生视频：`POST /v1/video_generation`（支持 `MiniMax-Hailuo-2.3`、`MiniMax-Hailuo-2.3-Fast`、`MiniMax-Hailuo-02`、`T2V-01`、`I2V-01`、`duration`、`resolution`、`first_frame_image`、`last_frame_image`）。
  - 任务轮询与取链：`GET /v1/query/video_generation?task_id=...` 状态映射（`Preparing`/`Queueing`/`Processing`/`Success`/`Fail`），成功后自动请求 `GET /v1/files/retrieve?file_id=...` 获取真实可下载视频 URL。
- **OpenAI 兼容驱动（`openai-images.ts`）**：覆盖 OpenAI Images、SiliconFlow、智谱 CogView 的 `/v1/images/generations` 协议。
- **密钥来源优先级**：显式配置 `apiKey` > DSH `ctx.credentials` > 环境变量兜底（`MINIMAX_API_KEY`、`OPENAI_API_KEY`、`SILICONFLOW_API_KEY`、`ZHIPU_API_KEY`）。所有返回给前端或模型的结果均剥离密钥，仅暴露 `configured: boolean`。

### D5. Host 工具面、幂等提交与严格取消

- 顶层 `inject = ['tools']` 保持最小强依赖；`skills`、`connection`、`webServer`、`workingDirectory`、`workspaceRegistry`、`credentials`、`approval`、`configEditor`、`agents`、`llm` 均通过 `ctx.get` / `ctx.inject` 可选获取。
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
  - 扫描工作区按 `大纲/`（`outline`）、`设定/`（`settings`）、`正文/`（`body`）、`追踪/`（`timeline`）分组统计字数。
  - 阅读视图使用 `MarkdownReader` 渲染并支持上下章翻页；写作视图支持编辑保存；提供续写、润色、设定一致性检查快捷 AI 指令。
  - `outline-guard.ts` 仅当 `exec.agent.session.header.cwd` 存在 `大纲/` 或 `追踪/` 目录、且调用新建写工具（`write`/`edit`/`str_replace_editor`）创建尚不存在的 `正文.md` 或 `正文/第N章...`、同时 `大纲/` 下有效文本不足 40 字时拦截拒绝；不拦截已有正文修改、非小说工作区或 `apply_patch`。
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
2. **Host 契约测试（`test/host-contract.test.mjs`）**：覆盖 MiniMax 默认渠道、Schemastery `Config` 失败、`exec.signal` 取消、`connection` 延迟注入与卸载清理、`/api/mycreator/asset` 越界 `403`、`/mycreator/status` 回环安全、状态隔离、工作区扫描/模板构建/ZIP 导出与作用域大纲守卫。
3. **Client 契约测试（`test/client-contract.test.mjs`）**：JSDOM + `vm` 加载真实 `lib/client.js`，验证 `__ModuleLoader__.load` 协议、四模式渲染、无原生 `<select>` 与 `JimengSelect` Popover 切换、游戏沙箱/小说读写、`tool.call.toolview` 实时态与历史回放不劫持主区、`ctx.layout.selectPanel(null)` 返回对话。
4. **实机 CLI / 桌面验收**：`dsh plugin --profile mycreator-dev add ./MyCreatorPlugin` + `dsh --profile mycreator-dev --dump-config` 可见配置层与工具正常加载；桌面 App 经「设置 → 插件」人工验证四模式交互。

### D13. 轻量直接生成与复杂 Agent 任务分流

- 官方 `llm-streaming` 文档提供 Host `ctx.llm.stream(GenerateOptions)`，支持一次性 user 输入、system、provider/model 与 `AbortSignal`；0.2.2 留档亦存在同一 LLM 适配器模型，因此继续保持现有 `engines.dsh >=0.2.0-0 <0.3.0`，不新增运行时依赖或顶层强 `inject`。
- Host 新增独立直接文本服务：`llm_models` 从 `listProviders()` / `listModels()` 聚合可选模型，DeepSeek 路由优先，单 provider 目录失败不拖垮其他 provider；`llm_generate` 仅接收已选 provider/model、提示词与创作模式上下文，复用适配器鉴权，不接触 API Key。
- 第一期使用现有一元 `/api/mycreator` 聚合文本，而非新造浏览器直连或另写 SSE。消费 `text-delta`，并对只提供 `block-end` 的适配器做去重补全；返回 usage 与 max-tokens 截断标记。error/aborted、空文本和 tool-calls 均明确失败，绝不执行工具或补造 Agent Loop；`request.signal` 直达模型流。
- `AgentDrawer` 默认展示「快速生成」，模型选择、生成 Loading/取消、Markdown 结果与错误均在抽屉内闭环，无 Session 也可使用；切换「Agent 协作」后完整保留原 session 选择、只读镜像、`chat_send` 与完整对话入口。快速生成失败保留草稿，模式切换和卸载取消在途请求。
- 直接结果不自动写工作区、不宣称完成文件修改；需要多步读写、构建、审批与轨迹的任务仍由 Agent 路径处理，避免在插件内重复实现一套低保障 Agent。
