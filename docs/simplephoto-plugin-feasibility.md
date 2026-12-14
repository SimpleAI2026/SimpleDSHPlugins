# SimplePhoto → DeepSeek Harness 插件可行性调研

> 日期：2026-12-06（Asia/Shanghai）  
> 范围：评估将 [SimpleAI2026/SimplePhoto](https://github.com/SimpleAI2026/SimplePhoto) 以 DSH 插件形式嵌入/对接的可行性，**重点评估「通过 WebMCP 操作 SimplePhoto」**。  
> 本文件是**调研**，不是实施任务清单；**本轮不创建 OpenSpec change，不写插件业务源码**。  
> 对照仓库：`/Volumes/my/github/SimplePhoto`（默认分支 `main`；Chrome Web Store 上架版见下文）。  
> 上游子模块：`thirdparty/photocraft` → [storytold/photocraft](https://github.com/storytold/photocraft)，钉死提交 `38e8bb8f6e5c67a32ca2e9bb92eb371e75bc1e84`；定制只经 `patches/*.patch` + `./scripts/apply-patches.sh`。

## 结论（先读）

**有条件可行——但默认路径不应是「把 SimplePhoto 扩展塞进 DSH」，也不应假设「现在就能用 WebMCP 操作 SimplePhoto」。**

| 问题 | 结论 |
| --- | --- |
| 现在能否用 WebMCP 操作 SimplePhoto？ | **不能。** SimplePhoto / 其 WASM 编辑页**未**注册 `document.modelContext` / WebMCP 工具（本地全库检索无命中）；上游 DSH 的 Streamable HTTP MCP 客户端**不等于**浏览器 WebMCP（见社区讨论与 handbook）。 |
| 做成 DSH 插件是否可行？ | **有条件可行。** 推荐走「DSH Host 客户端 ↔ 独立运行的 PhotoCraft 自动化面」；与 ComfyUI / motion-anything 同一原则。 |
| 推荐默认架构 | **优先：标准 MCP（`photocraft-cli mcp`）+ `@deepseek-ai/dsh-mcp-client`（或薄 Host `defineTool` 包装）**，驱动 **PhotoCraft 原生 headless/桌面自动化**。WebMCP 仅作为**针对 SimplePhoto Web/扩展页、面向「人在浏览器里看得到编辑过程」**的可选二期，且须先在 SimplePhoto 侧新增工具面。 |
| 明确不推荐 | 把 Chrome 扩展运行时、完整 WASM Studio、或 `thirdparty/photocraft` 桌面/CLI 整包默认打进 DSH Electron；直接改子模块上游工作树而不走 patches。 |

条件概要：接受「商店上的 SimplePhoto 扩展」与「可被 Agent 驱动的 PhotoCraft MCP」目前是**两条产品面**；若目标是 Agent 批处理修图，应对接上游已有 MCP，而不是强行遥控扩展 UI。若目标必须是「用户打开的 SimplePhoto 页面被 Agent 调用」，则必须先补 WebMCP（或扩展消息桥），并另备 WebMCP→DSH 消费链路（上游尚未一等公民支持）。

---

## 1. 事实（有来源）

### 1.1 DeepSeek Harness / 本仓库文档

| 事实 | 来源 |
| --- | --- |
| DSH「一切皆插件」；插件导出 `name` + `apply(ctx)`；工具插件 `inject: ['tools']` + `defineTool` | `docs/how-to-build-a-dsh-plugin.md` §1、§4 |
| Bundle：`package.json` → `dsh.bundle` → `cordis.patch.yml`；`engines.dsh`；安装到自定义 profile；**不要用桌面独占的 `desktop` profile 做 CLI 验证** | 同上 §8、§9 |
| 官方 MCP 客户端：`@deepseek-ai/dsh-mcp-client`，stdio 或 Streamable HTTP；工具名形如 `mcp__<server>__<tool>` | [packages/mcp/mcp-client/README.md](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/mcp/mcp-client/README.md) |
| **webMCP ≠ 现有 MCP 客户端**：Host 组合的 Streamable HTTP MCP **不应**被解读为浏览器原生 webMCP | [Discussion #4971](https://github.com/deepseek-ai/deepseek-harness/discussions/4971)；[handbook integrations/mcp.md](https://raw.githubusercontent.com/sandbaseai/deepseek-harness-handbook/main/docs/en/integrations/mcp.md)（`verified_at: 2026-08-29`，文中写明 webMCP **not verified**） |
| 本仓库原则：Host 客户端对接独立服务；**禁止**把重型上游默认内嵌进 Electron；不改 `thirdparty/` 既有留档业务文件 | `AGENTS.md` §1–§2；对照 `docs/comfyui-plugin-feasibility.md`、`docs/motion-anything-plugin-feasibility.md` |
| 文档基线常见 `dsh 0.2.2-rc.1`；本机已装约 `0.2.2-rc.5`（以实施前 `"$DSH" -V` 为准） | `how-to-build-a-dsh-plugin.md`；任务说明 |

### 1.2 SimplePhoto 产品与形态（本地仓库）

| 事实 | 来源 |
| --- | --- |
| 定位：Chrome **Manifest V3** 扩展，把 PhotoCraft **WASM Web 编辑器**嵌成全页本地修图工具；核心编辑不上传云端 | `README.md` / `README_ZH.md` |
| 上架：[Chrome Web Store SimplePhoto](https://chromewebstore.google.com/detail/simplephoto/llkgpgpkggdpadceigehghpppghdloob)；抓取页显示 Version **0.1.21**，Updated December 5, 2026，约 45.21MiB | WebFetch 该 URL（2026-12-06） |
| 本地 `extension/manifest.json`：`version` **0.1.21**，`"permissions": []`，无 `host_permissions` / Native Messaging / `externally_connectable` | `extension/manifest.json` |
| 入口：`background.js` 监听 `chrome.action.onClicked`，打开 `editor/index.html` 的 popup 窗口（1280×800）；另有内部 `open-editor` 消息 | `extension/background.js` |
| 构建：`./build.sh` → apply-patches → branding → WASM web → 扩展 zip；另有独立 Web 产物 `dist/web/`（静态托管即可） | `build.sh`、`scripts/assemble-web-dist.sh`、`plan/02-build-pipeline.md`（示例 `python3 -m http.server`） |
| 定制：**只**经 `patches/*.patch`（0001–0006：语言选择、品牌、web frame、Home sample PSD、PSD JPEG channel、Learn 内嵌教程）；`apply-patches.sh` 拒绝错误 pin | `patches/`、`scripts/apply-patches.sh`、`AGENTS.md` |
| 平台能力表明确：**TCP control：无**（静态 web 与扩展页皆无） | `extension/PLATFORM.md` |
| README 声明：扩展**不加权限、不加远程代码** | `README.md` Repository map / conventions |
| 根目录**无** `package.json`；不发布 npm 服务；脚本为 bash/Python/Rust+trunk | 仓库根目录清单 |

**主要用户操作（产品面）**：打开扩展 → New/Open 图片 → 图层/画笔/调整/滤镜/文字等 PhotoCraft 编辑 → Export/Save（浏览器下载语义）→ Home › Learn 教程。**不是**「本机常驻 HTTP API 服务」。

### 1.3 上游 PhotoCraft 的自动化面（存在，但不等于 SimplePhoto 已暴露）

| 事实 | 来源 |
| --- | --- |
| 同一套 500+ engine command：UI / CLI / JSON control / **MCP server** 共用 | `thirdparty/photocraft/README.md`「Built for agents」 |
| `photocraft-cli run` / `batch` / **`photocraft-cli mcp`**（headless 或桥接运行中的桌面应用） | 同上代码块 |
| MCP 工具示例：`doc_new`、`doc_open`、`doc_save`、`doc_export`、`doc_inspect`、`command_list`、`command_run`、`command_batch`、`render_preview`、以及 bridge 模式 `ui_*` / `control_call` 等 | `crates/automation/src/server.rs`、`server/conventions.rs` |
| `photocraft-cli` / 桌面 `photocraft` **依赖** `photocraft-automation`；**`photocraft-web` Cargo.toml 不依赖 automation** | 各 app 的 `Cargo.toml` |
| SimplePhoto 的 README/AGENTS/scripts/**未**提及 `photocraft-cli`、MCP、control server | 本地 `rg` 无产品文档命中 |
| SimplePhoto 打包只同步 WASM `extension/editor/` + tutorials/samples，**不**分发 `photocraft-cli` 二进制 | `scripts/package-extension.sh`、`build-web-assets.sh` |

结论（事实推导）：**「PhotoCraft 能被 MCP 驱动」是真的；「SimplePhoto 扩展当前能被 MCP/WebMCP 驱动」在仓库与上架形态上没有证据。**

### 1.4 WebMCP 是什么（公开资料；与「浏览器 MCP / Playwright MCP」区分）

| 名称 | 含义 | 与本任务关系 |
| --- | --- | --- |
| **WebMCP（W3C CG 草案）** | 网页用 JS（`document.modelContext.registerTool`）或声明式表单注解，向**浏览器侧 Agent**暴露带 JSON Schema 的工具；在页内执行，强调人机同屏 | [webmachinelearning/webmcp](https://webmachinelearning.github.io/webmcp/)（Draft，2026-12-04）；[Chrome WebMCP 概述](https://developer.chrome.com/docs/ai/webmcp)（Origin trial / `chrome://flags/#enable-webmcp-testing`） |
| **标准 MCP（Model Context Protocol）** | 进程/HTTP 上的工具服务器（stdio / Streamable HTTP）；DSH 已有官方客户端 | PhotoCraft `photocraft-cli mcp` 属于此类 |
| **浏览器自动化 MCP**（Playwright / CDP / Open Browser Use 等） | 用选择器或快照驱动任意页面；可叠 WebMCP 发现，但不是 WebMCP 协议本身 | 社区插件如 discussion 中提到的 `dsh-browser-use` 等；**不等于**站点已声明 WebMCP |
| **扩展自身暴露工具** | MV3 background / native messaging / `externally_connectable` | SimplePhoto 当前**未**实现 |

Chrome 文档要点（2026-10 / 2026-11 更新页）：WebMCP 主要面向**本地浏览器、人在环**工作流；客户端须**直接访问该页**才能发现工具；`chrome-extension://` 页是否完整支持 Origin Trial / flag 行为**未在 SimplePhoto 场景验证**——实施前须单独核实。

社区侧存在非官方桥接尝试（例如 [T-Markus-Liang/dsh-webmcp](https://github.com/T-Markus-Liang/dsh-webmcp)、DeepDeck 相关讨论 [#5856](https://github.com/deepseek-ai/deepseek-harness/discussions/5856)）。它们证明「社区在补 WebMCP 消费端」，**不能**当作上游 DSH 0.2.x 已一等公民支持 WebMCP 的证据；第三方「DeepSeek Harness in Chrome」营销页与官方 harness 主仓能力需分开看待，本调研**不以营销页为事实基线**。

### 1.5 对照（非照搬）

| 集成 | 外部运行时 | DSH 侧角色 |
| --- | --- | --- |
| ComfyUI | 已有 HTTP/WS Server API | Host 客户端插件 |
| motion-anything | 已有 `motion.js serve` 本地 HTTP | Host 客户端插件 |
| SimplePhoto（本调研） | **扩展/WASM 页无服务 API**；上游 PhotoCraft **另有** MCP/CLI | 见 §3；默认借上游 MCP，而非塞扩展 |

---

## 2. 推断与建议（非事实）

### 2.1 路径比较

#### A. DSH 插件通过 WebMCP（或等价机制）操作已打开的 SimplePhoto

| 项 | 评估 |
| --- | --- |
| 可行性 | **当前不可用；远期有条件可行** |
| 前提 | ① SimplePhoto（优先 `dist/web` 的 https/localhost 页，其次再评估扩展页）实现 `registerTool`；② 浏览器开启 WebMCP（OT/flag 或日后稳定版）；③ DSH 侧有官方或可接受的 WebMCP 消费链路（今日上游未验证） |
| 主要风险 | 协议与 Chrome 实现仍在演进；扩展页 `chrome-extension://` 兼容未证；无工具面则「空转」；社区桥接质量与安全模型不一 |
| 对 patches / 上架版影响 | 需**新增** patch 或扩展壳 JS 以注册工具并桥到 WASM/egui 命令；可能触及 CSP、权限声明 → **影响商店审核叙事**（今日零权限） |
| 与「在 DSH 里用照片工具」匹配度 | 高（人看得到编辑过程），但交付链条最长 |

#### B. 把 SimplePhoto 功能直接做成 DSH 插件（移植/嵌入 UI 或核心逻辑）

| 项 | 评估 |
| --- | --- |
| 可行性 | **不可行（作为默认路径）** |
| 前提 | 在 Electron 内重跑 WASM+WebGPU 编辑器或 vendoring 大量 Rust/web 资产 |
| 主要风险 | 违背本仓库「不内嵌重型上游」；体积（商店包已 ~45MB）、GPU/CSP、与 DSH Host 生命周期耦合；维护 patches 的复杂度指数上升 |
| 对 patches / 上架版影响 | 极易迫使分叉 photocraft 或在 Electron 内再维护一套壳，**破坏「扩展为零权限产品壳」边界** |
| 匹配度 | 表面「一键嵌入」，工程与产品风险最高 |

#### C. 给 SimplePhoto / PhotoCraft 加本地服务，DSH 当客户端

拆成两条，避免混谈：

**C1. 直接使用上游已有 `photocraft-cli mcp`（推荐默认）**

| 项 | 评估 |
| --- | --- |
| 可行性 | **有条件可行** |
| 前提 | 本机构建/安装 `photocraft-cli`（来自钉死的 photocraft 源码或上游发行物）；配置读写根目录与 agents 同意策略；DSH profile 挂载 `dsh-mcp-client` 或薄封装插件 |
| 主要风险 | 驱动的是 **PhotoCraft CLI/桌面自动化**，**不是** Chrome 商店里的 SimplePhoto 窗口；版本需与 pin `38e8bb8…` 对齐；许可证需保留 MIT/Apache 归属（上游双许可） |
| 对 SimplePhoto patches / 上架版影响 | **可为零**：不改扩展即可先做 DSH 修图 Agent；若要坚持「SimplePhoto 品牌体验」，仅文档/包装层说明「引擎同源」 |
| 匹配度 | Agent 批处理、命令级编辑：**高**；「操作用户正在点的那个扩展窗口」：**低** |

**C2. 为 SimplePhoto Web 新建 HTTP/MCP 门面**

| 项 | 评估 |
| --- | --- |
| 可行性 | **有条件可行，但成本高于 C1** |
| 前提 | 新建 Node/Rust 桥：托管 `dist/web`、或 CDP 附着已打开页面、或扩展 Native Messaging；再对外暴露 MCP/HTTP |
| 主要风险 | WASM 编辑状态在浏览器进程内，服务端「真编辑」要么再拉一套 headless（回到 C1），要么脆弱地驱 UI；与 PLATFORM「无 TCP control」现状冲突，属新产品能力 |
| 对上架版影响 | Native Messaging / 额外权限会改变零权限故事 |

#### D. 混合（建议作为路线图）

1. **MVP**：C1（标准 MCP → PhotoCraft）满足「DSH 里能修图/导出」。  
2. **可选二期**：在 SimplePhoto `dist/web` 增加少量 WebMCP 工具（打开样张、导出、切换语言、打开教程等**粗粒度**动作），供浏览器 Agent / 未来 DSH WebMCP 消费；扩展商店版保持零权限，WebMCP 先落在可 https/localhost 托管的 Web 构建。  
3. **薄 DSH Host 插件**（可选）：在 MCP 直连之外，用 `defineTool` 提供「探测 CLI 是否存在 / 包装常用 doc_* 流程 / presentCall 进度」，避免模型直接面对过多 engine command——但仍是客户端，不内嵌引擎。

### 2.2 对「WebMCP 操作 SimplePhoto」一句话判定

**今天：不可用（缺生产者 + 缺官方消费者）。**  
**若补齐生产者且接受社区/自研消费者：有条件可行，且更适合挂在 `dist/web`，而不是强行塞进 Electron。**

---

## 3. 推荐架构

```text
【默认 · 阶段 1】标准 MCP（已存在于上游 PhotoCraft）

┌─────────────────────────────┐      stdio MCP       ┌──────────────────────────┐
│ DeepSeek Harness (Host)     │ ───────────────────► │ photocraft-cli mcp         │
│  dsh-mcp-client 或薄插件     │   doc_open / command_ │ headless 或桥接桌面 App    │
│  Config: command/args/roots │ ◄─────────────────── │ （非 Chrome 扩展进程）      │
└─────────────────────────────┘   run / doc_save …   └──────────────────────────┘

【可选 · 阶段 2】WebMCP（需 SimplePhoto 新增工具面）

┌─────────────────────────────┐   WebMCP 消费链路    ┌──────────────────────────┐
│ DSH 或浏览器 Agent          │ ──(官方未就绪/社区)─► │ SimplePhoto dist/web 页面  │
│                             │   registerTool …     │ document.modelContext      │
└─────────────────────────────┘                      │ （扩展页兼容性待证）        │
                                                     └──────────────────────────┘
```

### 3.1 插件应注册的能力（工具粒度建议）

**阶段 1（对接 PhotoCraft MCP 时，优先包装而非 1:1 暴露全部 engine id）：**

| 工具（建议名） | 作用 |
| --- | --- |
| `photo_probe` | 探测 `photocraft-cli` 是否可用、MCP 是否可启动、读写根 |
| `photo_open` / `photo_new` | 打开路径或新建文档 |
| `photo_inspect` | 文档/图层摘要（只读） |
| `photo_run_command` | 受控执行 `command_run`（白名单或需用户确认） |
| `photo_export` / `photo_save` | 导出/保存到写根 |
| `photo_preview` | 返回预览图路径或附件策略允许的表示 |

底层已有 `doc_*` / `command_*` 时，也可 **直接**挂 `dsh-mcp-client`、少写一层；薄插件仅在需要品牌、白名单、Host 卡片时引入。

**阶段 2（WebMCP，若做）：** 保持**粗粒度**（`open_sample`、`export_png`、`set_language`、`open_learn`），不要试图把 500+ 命令全部注册进页内工具——token 与同意成本过高。

### 3.2 WebMCP 在架构中的角色

- **不是**阶段 1 的阻塞依赖。  
- **是**「人机同屏操作 SimplePhoto 页面」的协议候选。  
- **生产者**必须落在 SimplePhoto（或其 Web 构建）——今日没有。  
- **消费者**落在浏览器 Agent / 未来 DSH；当前官方边界写明未验证。

### 3.3 尚不具备的先决条件（清单）

1. SimplePhoto **未**实现任何 WebMCP endpoint / `registerTool`。  
2. SimplePhoto **未**分发或文档化 `photocraft-cli mcp`。  
3. DSH 上游 **未**将 WebMCP 列为已验证能力。  
4. `chrome-extension://` 页的 WebMCP 可用性未测。  
5. 若坚持只驱动「已打开的扩展窗口」，还缺扩展消息桥或 Native Messaging 设计（今日 `permissions: []`）。

### 3.4 不该做什么

- 不把整个 Chrome 扩展或 WASM Studio 默认塞进 DSH Electron。  
- 不在 `thirdparty/photocraft` 工作树直接改业务代码；定制继续走 `patches/`。  
- 不把「已有 MCP 客户端」宣传成「已支持 WebMCP」。  
- 不编造 SimplePhoto 已有 HTTP/MCP/WebMCP API。  
- 不用 `desktop` profile 做 CLI 实验。

---

## 4. 不可行或高风险路径

| 路径 | 原因 |
| --- | --- |
| 假设商店扩展已被 WebMCP 暴露 | 源码与 manifest 无证据 |
| 在 DSH 内嵌完整 SimplePhoto 扩展运行时 | 违背仓库原则；权限/CSP/体积/维护灾难 |
| 仅靠 Playwright 点选 egui 画布冒充「插件集成」 | 脆弱、高 token、非产品级；可作探索，不可作默认架构 |
| 修改上游子模块而不刷新 patches/pin | 违反 SimplePhoto `AGENTS.md` / `apply-patches.sh` 契约 |
| 为 WebMCP 轻易为扩展申请宽权限 | 破坏零权限与商店隐私叙事 |

---

## 5. 边界与风险

- **产品同一性**：DSH+`photocraft-cli` 的输出引擎可与 SimplePhoto 同源，但**用户可见壳**（教程、品牌、扩展窗）不同；对外表述需诚实。  
- **安全**：MCP/control 面向本地 agents，有读写根与同意模型；配置错误等于开放本地文件与命令面。WebMCP 则有提示注入与「页面声明的工具被过度信任」问题（Chrome 文档亦提示扩展可查询执行 WebMCP）。  
- **版本**：photocraft pin、DSH rc、Chrome WebMCP OT 三线独立演进。  
- **许可证**：PhotoCraft MIT + Apache-2.0；客户端调用不分发引擎时义务通常较低；若捆绑二进制/源码需保留 NOTICE/LICENSE（法律结论用户自行确认）。  
- **图像进会话**：DSH 对非文本 MCP 内容的模型侧渲染可能有损（handbook 已提示）；MVP 可先返回路径。

---

## 6. 待核实项（实施前 / 待用户决策）

1. 目标到底是 **A**「Agent 批处理修图（引擎级）」还是 **B**「操作用户正在使用的 SimplePhoto 窗口」？二者默认架构不同。  
2. 本机是否已能 `cargo build -p photocraft-cli`（钉死 pin）并跑通 `photocraft-cli mcp`？  
3. 当前 `"$DSH" -V` 与 `dsh-mcp-client` 在目标 profile 的配置方式。  
4. WebMCP：本机 Chrome 版本是否在 OT/flag 可用范围；`dist/web` 经 localhost 注册工具后，社区/自研消费者能否被接受。  
5. 商店扩展是否**必须**保持 `permissions: []`；若必须，WebMCP/Native Messaging 应落在 Web 构建或独立开发通道。  
6. 是否允许 SimpleDSHPlugins 新增 photocraft 留档副本（仅对照、不改业务），或文档只链到 SimplePhoto 子模块路径。

---

## 7. 与 OpenSpec 的关系

- 本文件为调研，**本轮不创建** `openspec/changes/...`。  
- 若用户后续批准集成：建议 change-id 示例 `integrate-simplephoto-plugin` 或更名以反映真实默认路径（例如 `integrate-photocraft-mcp-plugin`），避免名称暗示「已通过 WebMCP 驱动扩展」。  
- 批准前仍遵守 `AGENTS.md`：不写插件业务源码、不 vendor 重型运行时、不 commit/push。

---

## 8. 关键证据索引（防幻觉）

| 断言 | 证据 |
| --- | --- |
| SimplePhoto 无 WebMCP | 对 `/Volumes/my/github/SimplePhoto` 检索 `webmcp`/`modelContext`/`registerTool`：产品代码无命中；仅上游测试出现 MCP 协议字符串 |
| 扩展无 TCP/HTTP API | `extension/PLATFORM.md`「TCP control \| 无」；`permissions: []` |
| 上游有 MCP | `thirdparty/photocraft/README.md`；`photocraft-cli` + `crates/automation` |
| Web 构建无 automation | `apps/photocraft-web/Cargo.toml` 无 `photocraft-automation` |
| DSH 未验证 webMCP | Discussion #4971；handbook `integrations/mcp.md` 「webMCP is a separate boundary」「not verified」 |
| 商店存在且为 0.1.21 | Chrome Web Store 页面抓取（2026-12-06） |
