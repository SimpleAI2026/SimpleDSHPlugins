# Orca 架构、代码与功能全景及与 Multica 协作分析

> **文档性质**：只读源码调研与架构分析，不是实施计划，也不代表已批准任何行为变更。若后续要把本文任一集成方案落地为插件或行为修改，须先按仓库根 `AGENTS.md` 走 OpenSpec（`proposal → specs → design → tasks`）并获得用户批准。
>
> **调研日期**：2026-12-28（Asia/Shanghai）
>
> **分析快照**：
>
> | 对象 | 路径 | 上游 / 包 | 版本与修订 | 许可证 |
> | --- | --- | --- | --- | --- |
> | Orca 源码留档 | [`thirdparty/orca/`](../../thirdparty/orca/) | `git@github.com:stablyai/orca.git` | HEAD `5358949eacae4198c2075dfbfba81e3cbc24b6aa`（分支 `main`，2026-12-26，`fix(wsl): load images and @ from the host in a moved chat (#79764)`）；`package.json` 标 `1.4.214` | MIT（[`LICENSE`](../../thirdparty/orca/LICENSE)） |
> | Multica 上游源码留档 | [`thirdparty/multica/`](../../thirdparty/multica/) | `git@github.com:multica-ai/multica.git` | HEAD `424f961ff6a134ef031f9fdf62e6206bfdcd28db`（`v0.17.2-18-g424f961ff`） | Multica License（源码可用，非 OSI 开源；见第 12 节） |
> | 本仓 Multica 插件 | [`MulticaPlugin/`](../../MulticaPlugin/) | `dsh-multica-plugin` | `0.11.0`（`private: true`） | Multica License（见 [`MulticaPlugin/LICENSE`](../../MulticaPlugin/LICENSE)） |

## 阅读约定与一句话结论

**证据分级标记**（全文通用）：

- **✅ 代码已证实**：直接读源码、schema 或 `git` 元数据确认，附路径与行号。
- **📖 文档声明**：来自被分析仓库自带的 README、`docs/`、`AGENTS.md` 或用户文档源；文档可能滞后于代码，已在冲突处指出。
- **🧭 方案设想**：本文提出的协作或集成设计，当前代码中**尚不存在**，需要额外开发、配置与验证。

**关于 Orca 版本号的一个重要提醒**：✅ 本地 HEAD 的 [`package.json`](../../thirdparty/orca/package.json) 写的是 `"version": "1.4.214"`，但本地同时存在 `v1.4.323` tag（提交 `d0ea893`，并非 HEAD 祖先），且当前源码中的插件字段 `Since` 常量已包含 `1.4.245`～`1.4.291`（如 [`plugin-schema-field-docs.ts`](../../thirdparty/orca/src/shared/plugins/manifest/plugin-schema-field-docs.ts) 与 [`plugin-mcp-server-contribution.ts`](../../thirdparty/orca/src/shared/plugins/contributions/plugin-mcp-server-contribution.ts)）。这说明 Orca 的开发分支 `package.json` 版本与 release tag / 字段元数据并不同步递增。**判断某能力在本留档中是否存在，应以代码与 schema 为准，不能只看 `package.json.version`。**

**一句话结论**：

1. **Orca 是什么**：一个以 **Git worktree / Folder Workspace** 为基本工作单位、以 **`OrcaRuntimeService` 单一运行时 + 单一 RPC 协议** 为核心，向桌面（Electron）、Web、CLI、手机（React Native）和远程服务器（`orcad`）提供同一套并行 Agent 工作台的开源 ADE（Agentic Development Environment）；近几个版本的主线是 **Bots inside of your ADE**（常驻 Bot、记忆、连接器、触发器、受监督多 Agent 编排）。
2. **Orca × Multica 现状**：✅ **当前留档中两边互相都没有对方的原生集成代码**。Orca 全仓唯一的 `multica` 命中是飞书合并转发附件下载逻辑里引用 Multica Go 实现的一条注释（[`lark-merge-forward.ts`](../../thirdparty/orca/src/main/lark/lark-merge-forward.ts) 第 97 行）；Multica 官方文档把 Orca 列为「本地 worktree 管理工具」对照品，并明确表示**两者「并不互斥」**（[`worktree-managers.zh.mdx`](../../thirdparty/multica/apps/docs/content/docs/compare/worktree-managers.zh.mdx) 第 6、16 行）。
3. **天然的交汇点是 DSH（DeepSeek Harness）与 Git**：Orca 原生支持 DSH（结构化 Chat 和 Bots 走官方 `dsh --profile acp`，终端模式走 `dsh-tui` + Orca 托管 hooks）；而本仓 `MulticaPlugin` 是运行在 DSH 内的 Multica 工作台移植，并且自己也内置了 `dsh --profile multica` 受管 Runtime。因此 Orca、Multica（上游或 `MulticaPlugin`）、DSH 三者在同一台机器上可以形成「**人在 Orca 做交互攻坚与 diff 精修，Multica 做任务/智能体/运行管理与长任务分派，DSH 作为共同 Agent 底座之一**」的组合。真正的难点不在「能不能调通」，而在 **profile 隔离、worktree 归属、并发配额、会话续跑锁与权限模型差异**（详见第 13、14 节）。

---

## 第一部分：Orca 项目架构与代码详解

## 1. 项目定位、规模与技术栈

### 1.1 产品定位与「一等公民」约束

Orca 自我定位为 `Next-gen IDE for parallel agentic development`（[`package.json`](../../thirdparty/orca/package.json) 第 4 行），README 的主标题则是 **Bots inside of your ADE**（[`README.md`](../../thirdparty/orca/README.md) 第 18–22 行）：开源、自带工具与账号（BYO Claude Code / Codex / 其他 CLI）、本机或自有远程机器运行、支持从 Slack/手机发起并在需要人介入时回到 Orca 标签页。

仓库根的 [`AGENTS.md`](../../thirdparty/orca/AGENTS.md) 第 53–63 行规定了四项「First Class Citizens」，任何功能改动都必须同时考虑：

1. **跨平台**：macOS / Linux / Windows（路径、shell、快捷键、原生模块都要按平台分支处理）；
2. **远程主机（Remote hosts）**：功能既要能在本机工作，也要能在远程主机工作；
3. **移动端（Mobile）**；
4. **Folder Workspaces**：不能假设所有工作区都是 Git worktree——普通文件夹也能作为工作区。

这四条约束解释了后文大量看似「过度设计」的代码：host-qualified ID、RPC `callers` 准入矩阵、远端 managed server、工作区 host 迁移、非 Git 目录分支处理等，都是为了让同一套功能在这四个维度上同时成立。

### 1.2 代码规模与目录分布

以下数字由 `git ls-files` 在留档 HEAD 上实测（只统计 Git 跟踪文件，避免未跟踪产物污染；测试数按文件名含 `.test.` / `.spec.` 统计）：

| 目录 | Git 跟踪文件数 | 非 `.d.ts` 的 TS/TSX 文件数 | 其中测试文件 | 主要职责 |
| --- | ---: | ---: | ---: | --- |
| `src/`（整体） | 41,615 | — | — | 主仓全部 TS 主体 |
| `src/main/` | 19,494 | 19,123 | 2,647 | Electron 主进程、Runtime、RPC、终端 daemon 客户端、各 Agent 集成、Bots、Browser、Git/托管平台、插件宿主 |
| `src/main/runtime/` | 4,680（其中 TS 4,416） | 4,416 | — | 运行时各 part、RPC 方法、编排（orchestration）、worktree 生命周期 |
| `src/main/native-chat/` | 1,512 | — | — | 结构化会话时间线、transcript 解析/流式读取、journal、MCP Apps、checkpoint |
| `src/main/browser/` | 1,027 | — | — | 内嵌 Chromium 浏览器、CDP、`agent-browser`、Design Mode、Cookie/密码库、扩展 |
| `src/main/bots/` | 709 | — | — | Bots 的 items、记忆、群组、自动化、连接器、分享、DB worker |
| `src/main/daemon/` | 668 | — | — | 独立终端 daemon：会话、VT/scrollback、重连回放、热切换（live handover） |
| `src/renderer/` | 15,004 | 14,875 | 559 | React 19 UI、Zustand store、Monaco/TipTap/xterm/diff 组件、Web 端 `window.api` 重实现 |
| `src/shared/` | 5,633 | 5,446 | 375 | 跨进程纯类型与纯逻辑：RPC contract、设置、插件 schema、agent catalog、worktree ID、skills |
| `src/preload/` | 289 | 289 | 8 | `window.api` 类型与桥接 |
| `src/cli/` | 762 | 697 | 50 | `orca` CLI：参数 specs、命令分发、runtime 连接、skills 指南与 eval |
| `src/packages/` | 380 | 305 | 84 | `@orca/process-host` 与自维护的 `xterm` fork/addons |
| `src/wsl-guest/` | 49 | 49 | 4 | 跑在 WSL distro 内的小 Node 脚本（如 hook 转发），区别于完整的 WSL `orcad` |
| `native/` | 167 | 0（含 32 个 `.rs`） | — | Rust PTY host、Rust 文件监听 sidecar、macOS Swift 工具、Windows C/C++ 插件、C/Python/PowerShell 计算机控制助手 |
| `mobile/` | 4,589 | 4,205 | 152 | React Native / Expo 手机 App（独立 pnpm workspace 与 lockfile） |
| `cloud/` | 578 | 517 | 43 | Orca Relay（director/cell）、Push 网关、连接器契约（独立 pnpm workspace 与 lockfile） |
| `config/` | 1,037 | — | — | 构建、测试策略、静态检查、ratchet、本地化、CI/打包脚本（仓库规则要求脚本不堆在根目录） |

**为什么 `src/main` 会有近 1.9 万个 TS 文件？** 这不是生成的临时文件，而是刻意的小文件模块化：

- ✅ oxlint `max-lines` 默认上限 **500 行**（不计空行与注释，[`.oxlintrc.json`](../../thirdparty/orca/.oxlintrc.json) 第 583 行；部分覆盖档位为 600/800，见第 589、604 行），并由 `check:max-lines-ratchet` 配合基线文件 `config/max-lines-baseline.txt` 防止超限豁免增长（[`check-max-lines-ratchet.mjs`](../../thirdparty/orca/config/scripts/static-analysis/ratchets/source-budget/check-max-lines-ratchet.mjs) 第 1–20 行）。
- ✅ Runtime 的每个 part 拆成 `*-contract.ts` + `*-part.ts` 两个文件；每个 RPC 方法倾向独立文件（如 `terminal-send-method.ts`）；每个状态判断、选择器、错误文案拆成小模块，并配套大量按规则命名的测试。
- 结果是「按名字找文件非常快、单文件职责极纯」，但跨文件跳转阅读一个完整流程时，需要沿着 `runtime-part-list.ts`、RPC registry 或 command surface 顺藤摸瓜，不能只看单个目录。

### 1.3 技术栈与运行时版本

| 层 | 选型（✅ 来自 `package.json`、`pnpm-workspace.yaml`、`docs/development.md`） |
| --- | --- |
| 桌面壳 | Electron `45.8.2`、electron-builder `26.15.3`、`electron-updater` `^6.8.12` |
| 前端 | React `~19.3.1`、React DOM `~19.3.1`、Zustand `^5.1.0`、Tailwind CSS `^4.3.5`、Radix UI（shadcn 风格 primitives，`src/renderer/src/components/ui/`）、`lucide-react`、`sonner`、`cmdk`、`@tanstack/react-virtual` |
| 编辑器与终端 | Monaco `^0.55.1`（含 `monaco-vim`，monkey-patch 见 `config/patches`）、自维护 xterm workspace fork（`src/packages/xterm` 及 webgl/ligatures/image/search/serialize/unicode11/headless addons）、TipTap `3.31.3`（Markdown）、`@pierre/diffs`、`shiki` |
| Agent 协议与 SDK | `@anthropic-ai/claude-agent-sdk` `0.3.346`（排除其自带捆绑 CLI，强制用用户/路径解析的 Claude CLI，见 `pnpm-workspace.yaml:20-30`）、自研 ACP 客户端（`src/main/acp` + 生成的 `acp-protocol.generated.ts`）、`@modelcontextprotocol/sdk` `1.32.2`、`ws` `^8.23.2` |
| 数据与校验 | `zod` `~4.6.7`（`lazyZodSchema` 延迟初始化控制启动开销）、Node 内置 `node:sqlite`（`DatabaseSync`）、`yaml`、`jsonc-parser`、`smol-toml` |
| 网络与远端 | `ssh2`（内置 SSH 客户端；Kerberos/FIDO2 等自动切系统 OpenSSH）、`tweetnacl`（X25519 配对与 E2EE）、`undici` |
| 工具链 | Node `24`（`engines.node`，且服务端要求 **24.16.0+** 或 **26.1.0+**，因为旧 `node:sqlite` 会在第一个 NUL 处截断已存 operation key，见 [`development.md`](../../thirdparty/orca/docs/development.md) 第 7–11 行）；pnpm `12.18.0`；Bun `1.5.0`（`config/.bun-version` 同为 `1.5.0`）；TypeScript `^7.0.2` 与 `typescript-api: npm:typescript@6.0.3`、`tsrs` 并存 |
| 原生与语音 | `node-pty`（fallback）、`@parcel/watcher`、`transcribe-cpp`（macOS Metal / Linux Vulkan / CPU 本地语音听写可选依赖）、Rust `portable-pty`、Windows ConPTY / Job Object |
| 构建 | electron-vite `^6`、Vite `^8.4.4`、rolldown `^1.5.1`、esbuild `^0.28.2`、Bun AOT 单文件编译（`build:orcad:bun-aot`、`build:cli:bun-aot`、`build:desktop:bun-aot`） |

### 1.4 包管理与 workspace 边界

- 根 [`pnpm-workspace.yaml`](../../thirdparty/orca/pnpm-workspace.yaml) 包含 `src/packages/*`、xterm headless/addons，以及 4 个显式列出的 Windows 原生 addon 包（`native/windows-*`）。注释说明显式列出 Windows 包是为了避免 `file:` 依赖在 `node-gyp` 重建中途产生虚拟 store churn 删掉 `binding.gyp`（第 1–3 行）。
- `mobile/` 和 `cloud/` **不加入根 workspace**：`mobile` 有独立 lockfile，避免递归发现导致 `ERR_PNPM_UNUSED_PATCH`（`pnpm-workspace.yaml` 第 1 行）；`cloud` 是独立 pnpm workspace（[`cloud/README.md`](../../thirdparty/orca/cloud/README.md) 第 9–10 行）。
- 供应链安全策略严格：`minimumReleaseAge: 4320`（新发布包至少冷却 3 天才安装，`pnpm-workspace.yaml:13`）、大量精确 `overrides` 修安全漏洞、`patchedDependencies` 管理 20+ 个上游补丁、禁用 `@swc/core` 等不必要的 install 脚本（`allowBuilds`）、`ignoredOptionalDependencies` 排除 Claude SDK 各平台 95MB 捆绑二进制。
- 进程调用统一收敛到内部包 **`@orca/process-host`**（[`src/packages/process-host/README.md`](../../thirdparty/orca/src/packages/process-host/README.md)）：桌面、headless server、CLI、SSH relay、daemon 共用同一套 `runProcess` / `spawnProcess`，负责有界输出、取消、Windows 参数转义与进程树终止；该包无运行时 npm 依赖、不 import `electron`、不加载原生 addon，`engines` 下限为 Node 18（因为远端 relay 会被打包到只有 Node 18 的机器上运行）。

---

## 2. 进程模型与 Runtime 内核

### 2.1 进程全景图

下面这张图在仓库官方 [`docs/ARCHITECTURE.md`](../../thirdparty/orca/docs/ARCHITECTURE.md) 的基础上，补进了 Backend 运行时所有权开关、插件 worker、Agent 子进程与 hook HTTP 回传：

```mermaid
flowchart TB
  subgraph clients[客户端层]
    renderer["Renderer<br/>React 19 UI + Zustand"]
    preload["Preload<br/>window.api"]
    web["Web 浏览器客户端<br/>同一 Renderer + web-preload-api"]
    cli["CLI：orca<br/>src/cli"]
    mobile["Mobile App<br/>React Native / Expo"]
  end

  subgraph desktop["桌面机（或运行 orcad 的主机）"]
    main["Electron main<br/>窗口/菜单/更新 + 默认托管 Runtime"]
    backend["Backend utility process<br/>默认算 usage；开关打开时托管整个 Runtime"]
    daemon["Terminal daemon（detached）<br/>会话/VT/scrollback/回放，跨 App 重启存活"]
    ptyhost["orca-terminal-host（Rust）<br/>只持有 PTY 句柄与子进程 I/O"]
    helpers["Native sidecars<br/>orca-sidecar 文件监听 / computer-use / CoW clone"]
    pluginWorker["Plugin host worker（独立 Node 进程）<br/>activate(orca) + Host API"]
    agents["Agent 子进程<br/>dsh / claude / codex / shell ..."]
    workers["Worker threads / 子进程池<br/>SQL reader、usage scan、worktree catalog、截图拼接..."]
  end

  subgraph remote["SSH 主机 / WSL distro / 远程服务器"]
    orcad["orcad（headless Runtime）<br/>Node 24 prebuild 或 Bun AOT 单文件"]
    rdaemon["远端 Terminal daemon<br/>+ 远端 PTY host"]
  end

  relay["Orca Relay（cloud/apps/relay）<br/>director 分派 cell，cell 拼接双向出站 WS"]
  push["Push 网关（cloud/apps/push）<br/>APNs / FCM"]
  ocloud["Orca Cloud 托管服务（闭源部分）<br/>账号 / Slack / Discord / GitHub / Linear / Webhook 连接器事件"]

  renderer --- preload
  preload -- "Electron IPC / MessagePort" --> main
  web -- "WebSocket RPC（配对 token + E2EE）" --> main
  web -- "WebSocket RPC" --> orcad
  main -- "MessagePort（backend 模式转发 Runtime/PTY）" --> backend
  cli -- "Unix socket / Named pipe" --> main
  cli -- "WebSocket（或配对远端）" --> orcad
  main -- "UDS / Named pipe" --> daemon
  daemon -- "pty-bridge-v1 帧（UDS/命名管道或 stdio）" --> ptyhost
  main -- "stdio" --> helpers
  main -- "spawn / PTY" --> pluginWorker
  daemon --> agents
  main -- "本地 HTTP hook 回调（ORCA_AGENT_HOOK_PORT/TOKEN）" --> agents
  agents -- "触发 hooks（脚本/curl/spool）" --> main
  main -- "大量 worker 入口（不进 Electron 主线程）" --> workers
  main -- "WS（直连或 SSH / wsl.exe 隧道）" --> orcad
  orcad --> rdaemon
  mobile -- "LAN WebSocket（默认 6768）" --> main
  mobile -- "出站 WSS（E2EE 帧拼接）" --> relay
  main -- "出站 WSS" --> relay
  orcad -- "出站 WSS" --> relay
  main -- "出站 WSS 拉取云端连接器请求" --> ocloud
  main -- "加密挑战换 24h session 后发推送" --> push
```

进程职责与入口对照表（✅ 事实来源为 [`docs/ARCHITECTURE.md`](../../thirdparty/orca/docs/ARCHITECTURE.md) 第 52–67 行及各入口文件）：

| 进程 | 拥有什么（Owns） | 入口 / 监督者 | 关键边界 |
| --- | --- | --- | --- |
| Electron main | 窗口、菜单、更新、系统托盘与 OS 集成；**默认同时托管 `OrcaRuntimeService`** | [`src/main/index.ts`](../../thirdparty/orca/src/main/index.ts) | 业务逻辑应尽量放 Runtime / worker，不放窗口壳层 |
| Backend 子进程 | 默认只算 usage 统计；设置 `ORCA_DESKTOP_CORE_OWNER=backend` 后接管整个桌面 Runtime，main 退化为转发壳，终端流量走 MessagePort | [`src/main/backend/backend-entry.ts`](../../thirdparty/orca/src/main/backend/backend-entry.ts)，由 `src/main/backend-desktop/` 监督；[`main-process-ready-backend.ts`](../../thirdparty/orca/src/main/startup/main-process-ready-backend.ts) 第 69 行 | 这是把核心运行时从 Electron main 剥离的渐进迁移开关；开启时 main 禁止打开 profile Store（`profile-state-startup-authority.ts:62`） |
| Terminal daemon | 终端会话身份、VT 模拟与屏幕快照、scrollback、attach/replay、shell 启动计划。**detached 运行，App 退出后终端不死** | [`src/main/daemon/daemon-entry.ts`](../../thirdparty/orca/src/main/daemon/daemon-entry.ts) | 触摸 socket 路径前必须读 `src/main/daemon/AGENTS.md`；支持 daemon 升级时的 live handover |
| `orca-terminal-host` | **只**拥有 OS PTY master FD / Windows ConPTY 句柄、子进程 I/O 与进程树检查 | [`native/orca-terminal-host/`](../../thirdparty/orca/native/orca-terminal-host/README.md) | 无 VT 模拟、无 scrollback、无 worktree/tab/agent 概念（README 明确写入 ownership contract，并有 CI forbidden-token 测试守卫） |
| `orcad` | 不带 Electron 的同一份 `OrcaRuntimeService`；自带 Web/移动客户端服务、配对与远程连接 | `src/main/orcad/launcher.cjs` → `src/main/orcad/main.ts` | `orca serve` 默认跑 `orcad`；例外见 2.3 节 |
| Preload | 类型化 `window.api` 桥，无产品逻辑 | [`src/preload/index.ts`](../../thirdparty/orca/src/preload/index.ts) | 纯桌面 OS 能力走 IPC；业务动作走 Runtime RPC |
| Renderer / Web | React UI 与 Zustand store；Web 端用 [`web-preload-api.ts`](../../thirdparty/orca/src/renderer/src/web/web-preload-api.ts) 按域重实现 `window.api` | `src/renderer/src/main.tsx`、`src/renderer/src/web/main.tsx` | 同一份 React 组件树服务桌面与浏览器；Web 缺失的桌面专属能力通过 `withFallback` 降级（如原生保存对话框） |
| CLI | 解析参数 → 调 Runtime RPC → 格式化输出（短文本 / `--json` / `--full --json`） | [`src/cli/index.ts`](../../thirdparty/orca/src/cli/index.ts)、`src/cli/cli-main.ts` | 本身不实现 worktree/终端业务，只是 Runtime 的客户端 |
| Mobile | 监控 worktree、看终端/聊天流、回复与 steer、审批、收推送 | `mobile/` | 局域网可直连主机 WS（默认 6768），异地经 Relay 拼接双方出站连接 |
| Plugin worker | 运行 `trusted-worker` 插件的 `main` 模块（默认导出 `activate(orca)`） | `src/main/plugins/workers/plugin-host-entry.ts`（由 `lazy-plugin-worker-controller` / manager 拉起） | 独立 Node 进程，跑在插件宿主所在机器上；拥有完整 Node 能力（详见第 10 节） |

### 2.2 终端三层架构：为什么 App 重启终端不死，daemon 升级还不丢字节

Orca 把「终端」拆成三层，各自只干一件事，这是它区别于普通 Electron 终端 IDE 的核心工程设计：

1. **Runtime / PTY 控制层**（在 Runtime 宿主进程内，即 Electron main、Backend 或 `orcad`）：
   - 通过 `DaemonPtyAdapter`（`src/main/daemon/providers/adapter/`）用 UDS / 命名管道连接 Terminal daemon；
   - 维护 worktree/tab/pane 与 PTY 的映射、输入注入策略（`terminal-text-sends.ts`）、输出摄取管线（`PtyOutputIngestionPart`）。若 `node-pty` 被直接打包且未走 daemon，也有对应的本地 provider fallback，但默认路径是 detached daemon。
2. **Terminal daemon（TypeScript，detached 进程）**：
   - **唯一的会话所有者**：session ID、shell 启动参数与 login flags、headless VT 状态（使用 workspace 内的 `@xterm/headless`）、scrollback 快照、重连回放（[`native/orca-terminal-host/README.md`](../../thirdparty/orca/native/orca-terminal-host/README.md) 第 24–32 行）。
   - 因为 daemon 独立于 Electron 生命周期，关闭或升级桌面 App 时 PTY 不随父进程退出；客户端重新 attach 时用 daemon 里已经渲染好的 VT 帧与 scrollback 恢复全屏 TUI（如 Claude Code / `dsh-tui`），而不是得到一块空白终端等重绘。
   - 输出回流有 stream batcher（`daemon-stream-data-batcher.ts`）做批处理，再经 `bind-listeners.ts` 分发给 Runtime（`pty-output-ingestion-part.ts`）和窗口（`pty:data` → preload → renderer `pty-dispatcher.ts`）。
3. **`orca-terminal-host`（Rust，最薄的一层）**：
   - **职责极简**：`openpty`/ConPTY、`resize`、`signal`、`kill`、`pause`/`resume`（背压）、`dispose`、前台进程组/pgpgid 检查、Windows Job Object 管理、退出与 `inputClosed` 事件上报（README 第 17–23 行）。
   - **协议 `pty-bridge-v1`**：帧格式为 `[u32 BE payload_len][u8 kind][payload]`，上限 16 MiB，JSON 负载为 camelCase（`CMD_JSON`/`CMD_WRITE`/`CMD_FENCED_WRITE`/`EVT_JSON`/`EVT_DATA`；`CMD_FENCED_WRITE` 带 `expected_fg_pgid`，写按键前核对前台进程组，避免把字打进错误的子进程）。
   - **安全与隔离**：默认 detached server 模式监听权限 `0600` 的 Unix socket（`getpeereid`/`SO_PEERCRED` 校验对端 UID + 从 `0600` token 文件读取的 bearer token 常量时间比较）或 Windows 仅属主 SID DACL 的命名管道；**每个会话独立写线程 + 16 MiB 写有界队列**，Unix 端使用 `O_NONBLOCK`，避免子进程 `Ctrl-S`(XOFF) 或 `SIGSTOP` 卡死整个 PTY host（README 第 9–22 行）。
   - **Live handover（协议 v69+）**：daemon 自身升级时，`prepareHandover` 在精确因果屏障冻结流并缓冲输出/退出事件（每 PTY 最多 4 MiB，绝不丢 `exit`/`inputClosed`），新 daemon 以 `claimController: true, startBuffered: true` 原子驱逐旧控制器、接管存活 PTY 并 `resumeStream` 排空缓冲——**JS daemon 升级而 Rust PTY host 与子进程不动**（README 第 11–13 行）。
   - **回退规则**：Node 运行时默认用 Rust host，设 `ORCA_USE_RUST_PTY_HOST=0` 可退回 `node-pty`；**独立打包的 Bun `orcad` 永远使用 Rust host**（因为单文件里不带 `node-pty`，缺二进制直接报错，不做静默回退）（README 第 53–59 行）。

另外，`terminal.send`（原始 PTY 字节/文本写入，面向 shell、dev server、REPL）与「给运行中的 agent 发 prompt」（`sendTerminalAgentPrompt`，走 prompt readiness 检测、粘贴折叠与提交重试）在 Runtime 内是**两条不同路径**（[`docs/ARCHITECTURE.md`](../../thirdparty/orca/docs/ARCHITECTURE.md) 第 177 行明确强调）。这也是 Orchestration 文档反复告诫「不要用 `orca terminal send` 给 agent 发消息」的原因。

### 2.3 `orcad` 与 `orca serve`：无 Electron 运行时

- `orcad` 复用 `src/main/runtime/`，**禁止 import `electron`**，由 CI 的 import-boundary 检查强制执行（[`docs/ARCHITECTURE.md`](../../thirdparty/orca/docs/ARCHITECTURE.md) 第 77 行）。
- 发行形态有三种构建脚本：Node 24 预构建包（`build:orcad`）、Bun bundle（`build:orcad:bun`）与 Bun AOT 编译可执行文件（`build:orcad:bun-aot`）。远程部署的引导脚本（`launcher.cjs`）不打包，允许 Node 18 的旧系统先执行它，再切到随附/下载校验过的 Node 24 或自带运行时（[`development.md`](../../thirdparty/orca/docs/development.md) 第 9–11 行）。
- ✅ `orca serve` 运行时的选择逻辑在 [`serve-orcad-launch.ts`](../../thirdparty/orca/src/cli/runtime/serve/startup/serve-orcad-launch.ts) 第 52–86 行：
  - 一般情况下选择 `orcad`；
  - **例外**：打包的 macOS App 默认停留在 `electron`（因为 `orcad` 自身没有 App updater，用 Electron 才能继续给配对客户端提供 macOS 更新交接），除非显式设置环境变量 `SERVE_RUNTIME_ENV=orcad` 强制指定（或经 SSH 无桌面会话部署 `orcad`）；
  - 如果当前可执行文件本身已是 Bun AOT 编译的 `orcad`，直接以自身作为 runtime 运行，不再生成选择脚本。

### 2.4 `OrcaRuntimeService`：50 个 Part 的门面

✅ [`src/main/runtime/orca-runtime.ts`](../../thirdparty/orca/src/main/runtime/orca-runtime.ts) 整个文件只有 **47 行**，是理解 Orca 后端代码组织的最重要文件：

```ts
export class OrcaRuntimeService {
  readonly parts: RuntimeParts

  constructor(store?, stats?, dependencies?) {
    this.parts = createRuntimeParts(this, runtimeInputs(store, stats, dependencies))
    forwardParts(this, this.parts)
    installCommandSurfaces(this, this.parts)
    startRuntimeSubscriptions(this.parts)
  }
}
export interface OrcaRuntimeService
  extends RuntimeApi, RuntimeInstalledCommandSurfaces, RuntimeKey {}
```

核心规则（✅ 见 [`runtime-part-list.ts`](../../thirdparty/orca/src/main/runtime/parts/runtime-part-list.ts)、[`late.ts`](../../thirdparty/orca/src/main/runtime/parts/late.ts) 与 `docs/ARCHITECTURE.md:90-112`）：

1. **`OrcaRuntimeService` 自己不存业务状态**，只是 RPC handler、IPC、CLI 共同调用的前门（front door）。它持有 **恰好 50 个命名 Part**（`runtime-part-list.ts` 中 50 个 `readonly` 字段）。
2. **按构建阶段分 7 组**（`runtime-part-list.ts:53-167`）：
   - `ground`（7 个）：`mainSurfaces`、`window`、`host`、`orchestration`（编排 DB/联邦/权威）、`records`（PTY/leaf/tab 记录与 handle）、`catalog`（仓库/worktree/selector 解析）、`events`（客户端事件总线）；
   - `terminals`（7 个）：`ptyHost`、`sessions`、`output`、`screens`（主进程侧终端屏幕模型）、`agents`（每个 pane 跑哪个 agent 及状态）、`views`（谁在看/谁驱动/尺寸）、`input`（写入等待、prompt、input hold、turn stop）；
   - `conversations`（3 个）：`bots`、`phoneAlerts`（完成/需人介入时通知手机）、`mail`（编排邮件投递进终端与聊天）；
   - `tabs`（8 个）：`browser`、`layout`、`tabs`、`queries`、`tabEdits`、`chatHost`、`chats`、`tabClose`；
   - `launches`（6 个）：`restoredPanes`、`startupPrompts`、`launches`、`resume`、`mobileTerminals`、`restarts`；
   - `work`（13 个）：`stops`、`commands`、`workers`、`recovery`、`usageLimits`（额度用尽跨账号迁移 pane）、`crew`、`workspaceRemoval`、`projects`、`workspaces`、`overview`、`hostMoves`（跨机迁移工作区与终端）、`sidebar`、`workspaceCreation`；
   - `sequences`（6 个，串行流水线与生命周期次序）：`ingestion`（每块 PTY 输出依次过所有步骤）、`pruning`、`ending`、`registry`、`exits`（进程退出入口：先结束 PTY 再刷新展示）、`graph`。
3. **Part 的两文件契约**：
   - `<name>-contract.ts` 声明类型与 `Deps`（依赖哪些其他 part），并区分两个清单：`type` 是其他 Part 可以调用的成员，`_API` 是对 Runtime 外部（RPC/IPC/CLI）暴露的成员；`runtime-api.ts` 汇总所有 `_API`。
   - `<name>-part.ts` 持有该领域状态与实现。
4. **严格单向构建 + 受限延迟反向依赖（`Late`）**：
   - `runtime-parts.ts` 按顺序构造，后面的 Part 可以直接注入前面的 Part；
   - 若前面的 Part 需要回调后面的 Part，只能在 `Deps` 中声明 `Late<Part, 'member'>`（定义是 `() => Pick<Part, Member>`，`late.ts:4`），拿到由 `later.<part>` 提供的延迟取值器，且**禁止在构造阶段调用**；
   - 有 10 个 `NeverLate` Part（`mainSurfaces`、`window`、`host`、`orchestration`、`catalog`、`phoneAlerts`、`tabClose`、`overview`、`hostMoves`、`ending`）声明「绝不被更早构建的 Part 反向回调」（`late.ts:7-17`），把循环依赖锁死在可审计的类型列表里。
5. **门面合成方式**：`forwardParts` 把各 Part 的 `_API` 方法转发到 service 实例上，TypeScript 用声明合并（`interface OrcaRuntimeService extends RuntimeApi, ...`）拼出完整类型。文件、Git、Review、Skill、仓库、浏览器、自动化命令则由 `installCommandSurfaces` 从各控制器挂载；Linear 命令面由 `installRuntimeLinearCommandSurface` 首次使用时懒加载。最后 `startRuntimeSubscriptions` 在所有 Part 就绪后才启动监听。
6. **工程细节**：测试要替换某个方法时必须替换在 Part 上（如 `runtime.parts.mail`），因为其他 Part 调的是 `parts` 上的对象，而不是 `service` 上的转发函数（`docs/ARCHITECTURE.md:112`）。

### 2.5 不把主进程拖垮：Main 构建的多进程 / Worker 拓扑

✅ [`config/build-plugins/main-build-entry-points.ts`](../../thirdparty/orca/config/build-plugins/main-build-entry-points.ts) 列出了桌面 main bundle 的 **30 多个独立入口**。除了主入口 `index` 和 `backend-entry`、`daemon-entry`、`plugin-host-entry`，还有大量专门的 worker / 子进程入口，注释直接写明原因：

- **数据库读写与查询隔离**：`journal-sql-reader-entry` / `journal-sql-worker-entry`（注释：「让聊天读取线程的堆不占用 main 的 V8 cage」）、`orchestration-reader-entry`（编排库只读 worker）、`bots-db-worker-entry`、`github-cache-writer-worker-entry`（「打开 GitHub 缓存并提交行在慢盘上会卡数秒」）。
- **扫描与索引**：`session-scanner-service-entry`（扫描各 CLI 落盘 transcript）、`session-search-worker-entry`、`usage-scan-worker-entry`（「同步遍历历史/SQLite，必须离开主循环」）、`worktree-catalog-worker-entry`、`workspace-space-scan-worker-entry`、`codex-history-disk-usage-worker-entry`。
- **重型编码 / IO / 子进程探测**：`cdp-screenshot-stitch-worker-entry`（截图分块解码、拼接、PNG 编码）、`google-pdf-text-worker-entry`（长 PDF 提文本）、`port-scan-command-worker-entry`（「libuv 是内联 spawn，端口探测放 worker 保持 UI 循环空闲」）、`command-path-directory-worker-entry`、`worker-thread-child-process-entry`（避免 Windows 冷 `CreateProcessW` 卡 UI）。
- **配置信任与账号复制**：`codex-project-trust-worker-entry`（改大型 Codex 配置与所有权账本）、`codex-account-copies-worker-entry`、`codex-rollout-history-references-worker-entry`、`claude-conversation-fork-worker-entry`。
- **其他独立职责**：`plugin-source-transpile-worker-entry`（插件 TS/TSX 源码 sucrase 转译）、`computer-sidecar.ts`（计算机控制 sidecar）、`stt-worker.ts`（本地语音转写）、`foreign-sqlite-reader-entry.ts`（只读外部 agent 的 SQLite，如 OpenCode/ZCode）、`wsl-transcript-fs-process-entry.ts`（WSL 文件系统访问隔离）、`imessage-worker-entry.ts`。

这套结构解释了一个关键点：**Orca 对「Electron main 进程事件循环不能被阻塞」执行到了近乎苛刻的程度**——连 `node:sqlite` 读查询、Git worktree 目录枚举、`libuv` spawn 端口探测、Codex 配置写入都被赶到独立 worker 或子进程里。此外仓库还有 `check:main-sync-spawn-ratchet`、`check:main-sync-fs-ratchet`、`check:daemon-blocking-call-ratchet` 等静态门禁，防止同步阻塞调用回流到主路径。

---

## 3. RPC、IPC 与 CLI 通信架构

### 3.1 为什么业务方法都走 RPC 而不是 IPC

Orca 的架构原则很明确：**只要 UI、CLI、手机或另一台电脑未来可能调用某个能力，就加 Runtime RPC 方法；只有纯桌面壳能力（原生对话框、窗口、dock、菜单）才加 Electron IPC**（`docs/ARCHITECTURE.md:152-158`）。

这带来一个直接好处：Electron IPC 处理的只是「本机窗口 ↔ 本机 Runtime」，而同一套业务方法可以无改动地暴露给：

- 桌面 Renderer（经 preload 桥接或直接 `callRuntimeRpc`）；
- 本机 CLI（Unix socket / Windows 命名管道）；
- 远程桌面 / Web 浏览器客户端 / 远端 CLI（WebSocket，可经 SSH/wsl.exe 隧道或 Relay）；
- 配对的手机 App（WebSocket + E2EE）。

### 3.2 RPC 方法声明、参数契约与懒加载

- **请求/响应骨架**：`RpcRequest`（`{ id, method, params, ...meta }`）→ `RpcResponse`；`RpcDispatcher`（[`src/main/runtime/rpc/dispatcher.ts`](../../thirdparty/orca/src/main/runtime/rpc/dispatcher.ts) 第 47–113 行）同时支持 `dispatch`（unary）与 `dispatchStreaming`（流式帧回推）。
- **声明式方法**：每个方法用 `defineMethod` 定义在 `src/main/runtime/rpc/methods/<domain>/`，声明 `name`、`permission`、`share`、`callers` 与 handler。有参数的方法必须在 `src/shared/rpc-contract/<domain>/` 定义 zod schema，无参方法 `params` 为 `null`。
- **Eager + Lazy 分组**：启动必须用的方法进 [`eager-rpc-method-registry.ts`](../../thirdparty/orca/src/main/runtime/rpc/methods/eager-rpc-method-registry.ts)；其余放进 [`lazy-rpc-method-groups.ts`](../../thirdparty/orca/src/main/runtime/rpc/methods/lazy-rpc-method-groups.ts)（文件分散在 `lazy-*-rpc-method-groups.ts` 按域拆分）。`LazyRpcMethodLoader` 在收到匹配前缀或 `exactNames` 的方法名时才加载对应组（流式方法另需列入 `streamingNames`），降低冷启动解析大量 handler 与 zod schema 的成本（仓库还有 `check:zod-prefer-lazy-ratchet`）。
- **类型一致性闭环**：
  - 运行 `pnpm generate:rpc-params-catalog` 生成 `src/shared/rpc-contract/rpc-params-catalog.generated.ts`（包含方法名、参数类型，以及准入阶段就要读的 `callers` 声明）；
  - 回复类型登记在 `src/shared/rpc-contract/rpc-result-by-method.ts`，Renderer 的 `callRuntimeRpc` 借此获得按方法名推导的参数/返回值类型（[`runtime-rpc-call.ts`](../../thirdparty/orca/src/renderer/src/runtime/rpc/calls/runtime-rpc-call.ts) 第 1–6 行）；
  - `rpc-params-type-parity.ts` / `rpc-result-type-parity.ts` 保证 catalog 与 handler 实现不漂移。

### 3.3 准入控制（Admission）：在 handler 加载之前就拦截

Orca 的多客户端安全不靠「把 socket 藏好」，而是把每次 RPC 调用按调用者身份显式分级：

```ts
defineMethod({
  name: 'worktree.sleep',
  permission: 'workspace',
  share: 'not-shared',
  callers: {
    phone: 'execution-host',
    teammate: { class: 'scoped', hostWindow: 'none', homeTabs: 'hostList' }
  },
  ...
})
```

规则与执行点（✅ 见 `docs/ARCHITECTURE.md:124-150`、`src/main/runtime/rpc/dispatch/rpc-request-admission-prologue.ts`、`dispatcher.ts:76-87`）：

1. **预加载准入**：`declared-rpc-callers.generated.ts` 保存每个方法允许的 `phone` / `teammate` 策略，**在方法 handler 代码加载之前**就能做拒绝判断；既不在生成文件也不在遗留手工名单里的方法，**默认拒绝**。
2. **三类调用者权限维度**：
   - `permission`：调用该方法所需的基础权限域（如 `'workspace'`）；
   - `share`：如果一个协作者（teammate）只被授予了某个 agent 的聊天访问权，他能否调用这个方法；多数方法用 `...notShared('workspace')` 同时拒绝 phone 之外或 teammate 越权访问；
   - `callers.phone`：手机能否调用（`'execution-host'`、`'refused'` 等）；
   - `callers.teammate`：工作区队友能做什么，例如 `'refused'` 或 `{ class: 'scoped', hostWindow: ..., homeTabs: ... }`，精确限制能否碰其他窗口的 tab、能否触发宿主窗口动作。
3. **遗留域过渡**：`RPC_DOMAINS_LISTED_BY_HAND` 里的老域暂时不能写 `callers` 字段，而是手工维护在 `runtime-rpc-mobile-method-routing.ts`（手机路由）与 `teammate-method-classes.json`（teammate 分级）里。Bot/Google/webhook 方法还额外区分 `sharedAgentOnly` 与 `accountWide`（有专门测试 `teammate-rules.test.ts` 校验）。
4. **Dispatcher 执行顺序**：`dispatch()` 先包一层慢调用 trace 与 signal 合并 → `admit()`（`admitRpcRequest`）检查参数解析、来源、feature readiness、caller scope → 通过后 `invokeUnary` 调 handler → 包 `trackOrchestrationRequest`（给编排写操作做追踪/恢复）→ `successResponse`；异常统一经 `mapDispatcherError` 映射为结构化错误响应（不向外裸抛栈）。

### 3.4 传输层与监听器生命周期

[`runtime-rpc-lifecycle.ts`](../../thirdparty/orca/src/main/runtime/rpc/server/runtime-rpc-lifecycle.ts) 第 63–120 行展示了服务器监听器的启动顺序与降级策略：

1. **先开本机 socket（必有）**：从 `userDataPath`、`pid`、平台和 `runtimeId` 计算 endpoint 元数据；Unix socket 所在目录先做属主/权限校验（`ensureDaemonSocketDir`），清理孤儿 socket 文件（`sweepOrphanedRuntimeSockets`），然后监听 Unix socket 或 Windows 命名管道（`startRuntimeSocketTransport`）。
2. **再开 WebSocket（可选补充）**：开启时加载配对身份（`deviceRegistry`）与 `host-pairing-identity`，启动 `WebSocketListener`。代码注释特别说明：「**Per-device tokens/E2EE 是为了绕开 React Native 无法 pinning 自签 TLS 证书的限制**」（第 96 行）——即不依赖自签 CA 证书 pinning，而是靠应用层设备令牌与端到端加密保护链路。
3. **故障隔离**：WebSocket 启动失败时，已经监听的本地 Unix socket 继续提供服务（除非撞上固定端口被占 `PinnedPortUnavailableError`，此时按显式固定端口契约一并失败退出，第 114–120 行）。
4. **其他传输**：
   - Relay 传输：[`transports/relay-transport.ts`](../../thirdparty/orca/src/main/runtime/rpc/transports/relay-transport.ts) 把 RPC 帧封装进与 Relay cell 拼接的加密通道；
   - SSH / WSL 隧道：桌面连 SSH 远端 managed server 或 WSL distro 时，走 SSH 端口转发或 `wsl.exe` stdio 隧道承载对远端 `orcad` 的 WebSocket/帧连接；
   - Electron IPC 本地快速路径：桌面同进程组内部分调用（如本地 PTY `pty:data` 推送、纯桌面壳接口）直接走 IPC / MessagePort。

### 3.5 CLI 如何找到正确的 Runtime 并安全重试

`orca` CLI 不是通过固定端口连桌面 App，而是「元数据文件 + 运行指纹栅栏 + 幂等重试」，对自动化工具非常稳健（[`local-runtime-send.ts`](../../thirdparty/orca/src/cli/runtime/connection/local-runtime-send.ts) 第 41–120 行）：

1. **读元数据**：`readMetadata(userDataPath)` 读取当前运行实例发布的 endpoint、PID、`runtimeId` 等；文件不可读且进程不在时报告 `runtimeNotRunning`。
2. **指纹栅栏（`fence.check`）**：发送真实业务请求前，先发只读 `status` 探针确认对端确实是期望的 runtime source（防止连接到残留的旧 socket 或另一个源码目录/profile 的实例）；探针只读，因此网络/连接失败可以安全重试。
3. **钉住 `runtimeId`（`pinnedRuntimeId`）**：如果请求是在某次重启前构造的，钉住当时的 `runtimeId`；一旦对端换成了重启后的新实例且 `runtimeId` 不同，**拒绝发送**（抛 `runtimeRestartedSincePreflightError`），防止旧上下文里的 mutation 打到新实例上。
4. **重启等待与图就绪**：若处于已宣告的重启窗口且错误是「未送达/不可用」（`isUnavailable`），按指数退避轮询（`RUNTIME_GRAPH_READY_FIRST_POLL_MS` 起，倍增到上限 1000ms）等待重启完成；且重启后除 `status.get` 外的请求必须等 session graph 就绪才发。
5. **「未发出」与「发出后断连」严格区分**：`isRequestUnsent` 用来判定失败时字节是否根本没离开客户端——**只有确认未发出的请求才自动重试**；已发出后连接断开意味着服务端可能已经执行了 mutation，代码注释明确写着「A refused connect proves nothing was sent; a dropped request may have applied」，此时交给 `recover`（恢复/对账流程）处理，绝不盲目重发。

这条原则（**mutation 超时不等于未执行，必须按送达证据决定重试或恢复**）是 Orca 在远程、SSH、手机网络下保持状态不重复的关键设计，也是后文与 Multica Run 状态机对接时最应借鉴的一点。

### 3.6 一条命令的端到端链路

以官方文档的例子 `orca terminal send --terminal <handle> --text "npm test" --enter`（发往本机 shell）为例（[`docs/ARCHITECTURE.md`](../../thirdparty/orca/docs/ARCHITECTURE.md) 第 172–188 行）：

```mermaid
sequenceDiagram
  participant CLI as orca CLI
  participant Sock as UDS / Named Pipe
  participant RPC as RpcDispatcher
  participant RT as OrcaRuntimeService.parts
  participant DC as DaemonPtyAdapter
  participant D as Terminal daemon
  participant PH as Rust orca-terminal-host
  participant SH as Shell 子进程

  CLI->>Sock: 读 metadata → fence.check → 发送 RPC terminal.send
  Sock->>RPC: 解析请求、准入检查（handler 未加载也可先拒）
  RPC->>RT: terminal.send handler → sendTerminal（先过插件 terminal.send hooks）
  Note over RT: 若是给运行中 agent 发 prompt，改走 sendTerminalAgentPrompt
  RT->>DC: 解析 handle → 活跃 PTY → 写输入
  DC->>D: 发 write 消息（daemon 协议）
  D->>PH: 会话 → subprocess handle（pty-bridge-v1 CMD_WRITE）
  PH->>SH: 写入 PTY master（O_NONBLOCK / ConPTY）
  SH-->>PH: 子进程输出字节（EVT_DATA）
  PH-->>D: 输出回流 → VT 状态更新 + scrollback
  D-->>RT: stream batcher → bind-listeners → PtyOutputIngestionPart
  RT-->>CLI: RPC 响应（--json 输出回执）
  RT-->>RT: 广播给订阅了该 PTY 的窗口/手机（pty:data 或 WS 流）
```

**其他客户端在同一链路的哪个位置汇入？**
- 桌面窗口里用户敲键盘：发 Electron IPC `pty:write`，直接进入第 5 步（Daemon 客户端），不经 CLI 的 socket；
- 配对手机发送命令：通过 WebSocket 调同一个 `terminal.send` RPC，从第 3 步（RPC server）进入；
- 远端服务器上的 CLI 或指定远程目标的客户端：通过 WebSocket 连到那台机器的 `orcad`，**在那台机器本地**执行第 3–7 步，不会绕回笔记本。

---

## 4. 领域模型、工作区隔离与持久化

### 4.1 核心对象层级

```mermaid
flowchart LR
  P["Project / Repo<br/>Git 仓库或普通文件夹（kind）"] --> MRP["Multi-Repo Project / Project Group<br/>多仓组合或父文件夹分组"]
  P --> W1["Workspace（Git Worktree）<br/>独立目录 + 独立分支 + 自有 base/start-from"]
  MRP --> W2["Folder Workspace / Task Folder<br/>共享父目录或对齐多仓 worktree 集合"]
  W1 --> L["Workspace Layout<br/>Tab / Pane 分屏树"]
  W2 --> L
  L --> T1["Terminal Tab / Pane<br/>绑定 PTY（daemon 会话）"]
  L --> T2["Structured Chat Tab<br/>绑定 Structured Agent Session"]
  L --> T3["Browser Tab / Pane<br/>Chromium 页面 + 浏览器 profile"]
  L --> T4["Editor / Diff / Viewer Tab"]
  T1 --> AG["Pane Agent 状态与 hooks"]
  T2 --> CH["Chat Host / Journal / Transcript"]
```

**Project 与 Workspace 的关系**：一个 Project 通常是一个 Git 仓库或一个普通文件夹；一个 Workspace 是该项目下的一次具体工作上下文（Git worktree 或 folder workspace）。侧边栏默认按 Project 分组，每个 Project 下有多个 Workspace 卡片（显示分支、agent 状态点、关联 PR/Issue、未读加粗、pin、父子嵌套 chip 等）。

### 4.2 身份标识：为什么跨主机必须带 `hostId`

✅ Orca 有两层 ID 拼接规则，做外部集成时必须严格遵守：

1. **Runtime 内的 `worktreeId`**：格式为 **`${repoId}::${worktreePath}`**（分隔符 `WORKTREE_ID_SEPARATOR = '::'`，见 [`id.ts`](../../thirdparty/orca/src/shared/worktree/id.ts) 第 28–49 行与 `src/shared/terminal/pty/lifecycle/pty-session-id-format.ts:8`）。
   - Git checkout 的路径拼写按 Git 列表返回的原样保留（如 Windows `C:/...`、WSL UNC `\\wsl.localhost\...`），注释强调「ids are never reassigned by a fold（ID 绝不因路径大小写折叠而重写）」；
   - **Folder workspace 特例**：`worktreePath` 可带 `::workspace:<uuid>` 后缀（`FOLDER_WORKSPACE_INSTANCE_SEPARATOR`，第 19–22 行），让**多个会话共享同一个文件夹目录**时各自拥有不同 workspace 身份，不会互相抢走对方的 PTY（`worktreeIdsEqual` 第 70–75 行特别保留这个后缀做比较）。
2. **跨主机唯一键 `HostScopedWorktreeKey`**：[`host-qualified-identity.ts`](../../thirdparty/orca/src/shared/worktree/host-qualified-identity.ts) 第 47–60 行定义：
   ```ts
   `${hostId}|${worktreeId}`  // 例如 local|<repoId>::<path> 或 ssh:<id>|<repoId>::<path>
   ```
   - `hostId` 是 `ExecutionHostId`，形态为 `local`、`ssh:<target-id>` 或 `runtime:<environment-id>`（配对服务器 / WSL 环境等）；
   - 同一份代码在不同机器上可以有完全相同的 `repoId` 或路径（注释标注 STA-4343：「Separate copies of the same repoId::path on different hosts」），不带 `hostId` 的索引会把两台机器的工作区混为一谈；
   - **安全细节**：`getExecutionHostIdFromWorktreeHostIdentity` 遇到空 `hostId` 前缀时返回 `undefined` **而不是默认当成 `local`**——注释原话是「defaulting it to local could send a destructive action to the wrong host」（第 62 行）。新 store 推荐使用 branded `HostScopedWorktreeKey`；仓库还有 `check-worktree-id-composer-ratchet` 静态门禁防止手工乱拼 ID。

**对 Multica 对接的直接启示**：Multica 用 `workspaceId / issueId / runId / agentId` 定位任务与运行，`MulticaPlugin` 还会记录自己的 worktree 路径；而 Orca 定位一个可操作的 Agent 终端至少需要 **`(hostId, worktreeId, terminalHandle/paneId)`**，定位一次受监督编排执行则需要 **`dispatchId`（外加 `taskId` 与 `runId`）**。桥接时绝不能只拿一个本地路径字符串两边通用。

### 4.3 Git worktree 生命周期与磁盘加速

Orca 是「worktree-native」：默认每个任务一个真实 `git worktree`，而不是在一个 checkout 里切分支 + stash（[`worktrees.mdx`](../../thirdparty/orca/docs/site/content/docs/model/worktrees.mdx)）。

- **创建异步化**：提交创建对话框立即关闭，`git fetch` 与 `git worktree add` 在后台执行，侧边栏出现进度行，工作区内嵌实时 setup 状态面板，可切走也可取消；完成后不强行把用户从当前工作区拽回来。失败可在原面板 Retry。
- **起点（start-from ref）**：支持仓库 base ref（通常是 `origin/main`）、任意本地分支（stacked PR）、指定 commit SHA、远程分支；关联 Linear 任务时可采用 Linear 建议的分支名，关联 GitHub PR / GitLab MR 时可重解析其源分支。还支持「Sync」把本地 base 分支超前的提交先备份到新分支再对齐远端（可 Undo，有严格前提条件）。
- **父子 worktree（Lineage）**：可基于现有 worktree 创建 child worktree，或手动 Set Parent。父子关系**只是侧边栏的嵌套展示与批量操作范围**，不改变 Git 历史与分支拓扑；校验防环、同 project/repo/host 边界，跨 host 或陈旧链接不纳入级联。对带子项的工作区 Sleep/Delete 会显式区分「仅本工作区」与「含 N 个后代」。
- **三种忽略文件共享/复制机制对比**（✅ 详见 [`orca-yaml.mdx`](../../thirdparty/orca/docs/site/content/docs/model/orca-yaml.mdx) 第 123–157 行）：

| 机制 | 配置来源 | 对 gitignored 路径做什么 | 链接还是拷贝 | 关键边界 |
| --- | --- | --- | --- | --- |
| Worktree Shared Paths | Settings → Repository（个人配置） | 存在的文件或目录 | macOS 优先 **APFS clone-copy**（内容独立），否则链接 | 最先应用 |
| `worktree.sharedDirectories` | 仓库主 checkout 的 `orca.yaml` | **已存在且被 gitignore 的目录**（如 `node_modules`、`.cache`），累加到上一项 | **始终链接**（APFS 上也是；Windows 优先 junction） | 改链接内容会改到主 checkout；路径拒绝绝对路径、`..`、空段、`.git` |
| `.worktreeinclude` | 主 checkout 根目录纯文本（一行一项，支持 `.gitignore` pattern 与 `!`） | 已存在且 gitignored 的文件/目录（如 `.env`、`.vscode/settings.json`） | **始终私有拷贝**（可 APFS clone），绝不回退为链接 | 文件 ≤256 KiB；最多 1,000 条字面规则、10,000 个 pattern 匹配；普通拷贝总量 ≤2 GiB / 50,000 项；APFS clone 不占字节预算但仍占 entry 预算；模式不会递归扫进未点名的 `node_modules/` 内部 |

应用顺序固定为 Settings 路径 → `orca.yaml` sharedDirectories → `.worktreeinclude`；已被前一步共享/链接的路径不会被后一步重复拷贝。

- **`orca.yaml` 契约要点**（✅ [`orca-yaml.mdx`](../../thirdparty/orca/docs/site/content/docs/model/orca-yaml.mdx)）：
  - 支持键：`scripts.setup`、`scripts.archive`、`setupAgentStartupPolicy`（`start-immediately` | `wait-for-setup`）、`issueCommand`、`defaultTabs`（`title/command/color`）、`worktree.sharedDirectories`、`environmentRecipes`（以及 `secrets:` 声明，见 secrets 文档）。
  - **配置从哪个 checkout 读**（非常容易配错）：
    - `scripts.setup`、`setupAgentStartupPolicy`、`defaultTabs` → 读**新 worktree** 里的 `orca.yaml`；
    - `worktree.sharedDirectories`、`.worktreeinclude`、`scripts.archive`、`issueCommand`（本地 `.orca/issue-command` 优先）→ 读**主 checkout（primary checkout）**里的文件；
    - 因此在 feature 分支上改了 `.worktreeinclude` 或 `sharedDirectories`，不会自动影响下一次创建——必须合入主 checkout 的规则来源。
  - **严格解析与安全上限**：文件 ≤256 KiB 且 ≤262,144 UTF-16 code units；单字符串 ≤64 KiB；`defaultTabs` 与 `environmentRecipes` 各 ≤256 条；`sharedDirectories` 只取前 100 条；YAML alias 展开上限 `maxAliasCount = 100`；**任意位置有重复 key 或 YAML 语法错误直接整文件作废**（不是保留最后一个值，也不是跳过单字段）。
  - **Setup runner**：POSIX 写 Bash runner（`set -e`，首行 `#!` 可重放受支持选项）；原生 Windows 用 `.cmd` 语法（给 `npm`/`pnpm` 等 shim 前补 `call` 确保子批处理返回，遇非零即停，支持 `exit /b N`），**把终端默认 shell 设为 PowerShell 并不会让 setup 脚本变成 PowerShell**。运行环境注入 `ORCA_ROOT_PATH`、`ORCA_WORKTREE_PATH`、`ORCA_WORKSPACE_NAME`，并兼容别名 `CONDUCTOR_ROOT_PATH`、`CONDUCTOR_WORKSPACE_PATH`（另有 `GHOSTX_*`、`SUPERSET_*` 别名）——方便从 Conductor 等工具迁移现有脚本。
  - 设置项（不在 `orca.yaml` 里）：setup 运行策略（自动/每次询问/跳过）、命令来源策略 `commandSourcePolicy`（`shared-only` 只跑 YAML / `local-only` 只跑本地 hook / `run-both` 先 YAML 后本地）。共享脚本需经过命令审批信任（`approvedSetupHash`）。
  - **Folder workspace 不创建 Git checkout，也不做上述 copy/share**；但 project group 的 folder workspace 的 setup/archive 会在共享文件夹里执行（各 workspace 共用同一文件夹，脚本必须考虑并发影响，`worktrees.mdx:154-158`）。

- **归档、休眠、删除与自动清理**：
  - **Sleep**：关闭活跃面板（可选含后代），终端休眠保存 agent session 信息，之后可唤醒 resume；
  - **Delete**：后台 `git worktree remove` 移除目录并清理分支；如果 Git 因存在未合并提交拒绝删本地分支，**保留分支**并弹出「Review N Branches」让用户逐个决定是否强删；Force Delete 为显式分离按钮（可记为 Always force delete）；archive hook 若失败（非零退出）会阻止删除，除非明确接受失败；
  - **非 Orca worktree 可见性**：用户在外部 `git worktree add` 的目录不会自动出现在主列表，而是出现在「Non-Orca worktrees」卡片里，可手动 Show 恢复显示（`worktrees.mdx:164-174`）——这为外部工具（包括 Multica）创建的 worktree 被 Orca 识别留了一个官方入口，但**显示 ≠ 接管其生命周期**，仍需注意双方删除权边界；
  - **Automatic workspace cleanup**：可按 host/项目定制规则与预览，支持 CLI `orca workspace cleanup preview|run|report`。默认开关需区分规则类型（✅ [`workspace-cleanup-policy.ts`](../../thirdparty/orca/src/shared/workspace-cleanup/workspace-cleanup-policy.ts) 第 85–94 行）：`merged` / `unchanged` / `inactive` / `automationRuns` / `orchestrationWorkers` 默认 `enabled: false`，**但新 profile 的 `botWorkspaces`（Bot 自动创建的工作区）默认 `enabled: true`**（`keepWhen: 'uncommitted'` 保留有未提交改动的；老 profile 通过 `keepBotWorkspacesCleanupOffForExistingProfiles` 保持关闭，见 `default-global-settings.ts:42-43`）。开启的清理规则可能在数秒内删除匹配工作区。Multica 创建的 worktree 在 Orca 归属分类中属于 `external` 而非 Orca bot workspace（见 13.2 节），不会被 `botWorkspaces` 规则命中；但若你把外部 worktree 手动纳管或调整规则，仍需留意清理边界。

### 4.4 Multi-Repo Project 与 Task Folder

当工作跨多个仓库（例如 `api/`、`web/`、`infra/` 加一个非 Git 的根目录文档/compose 文件）时，Orca 支持 **Multi-Repo Project**（[`multi-repo-projects.mdx`](../../thirdparty/orca/docs/site/content/docs/model/multi-repo-projects.mdx)）：

- **Task Folder（协调工作区）**：创建新工作区时，生成一个任务根目录（如 `checkout-flow/`），为每个选中的 Git 仓库在其中创建**同名分支的隔离 worktree**（`checkout-flow/api`、`checkout-flow/web`），普通文件（如根目录 `AGENTS.md`）通过链接共享给子目录；Agent 与终端直接开在**共享任务根目录**，一个会话即可跨仓读写。
- 成员仓库可各自设 `Remote` / `Base branch`，CLI 用重复 `--member <name|path|id:...>` 选择子集（`orca worktree create --project example-app --name add-pagination --member api --member web`）。
- 删除任务时逐个仓库清理 worktree，因此官方要求**先在每个子 checkout 各自 commit 或 stash**；Source Control 面板顶部切换成员仓库分别 stage/commit/push/开 PR。
- 与 Bot 的分工建议（官方原文对比）：想让**一个 agent 会话**直接跨仓改代码 → 用 Task Folder；想让**一个长期协调者 Bot** 持有数周项目上下文、把任务分派到各仓独立 worktree 的 worker（各自带 `CLAUDE.md` 规则）→ 用 Bot orchestrator。

### 4.5 持久化：SQLite 权威 + 领域库 + 文件态

Orca 不是只用一个 JSON 文件存所有东西。当前代码（✅）有四类持久化载体：

1. **Profile State（SQLite 权威，取代早期单一 JSON 大快照）**：
   - 实现类 `ProfileStateSqliteAuthority`（[`profile-state-sqlite-authority.ts`](../../thirdparty/orca/src/main/persistence/profile-state/profile-state-sqlite-authority.ts) 第 1–40 行）基于 `node:sqlite`（封装在 `src/main/sqlite/sync-database.ts`），按 **domain 事务写入**（`writeProfileStateDomains`，未变化的归一化行不重写）、维护单调递增 `revision` 做乐观并发（冲突抛 `ProfileStateRevisionConflictError`，写前重读校验 `assertProfileStateRevisionOnDisk`）、带磁盘 authority marker、备份轮换（`ProfileStateBackupRotation`）与损坏隔离（`quarantineProfileStateDatabase`）。
   - 保留 `legacy-json/` 导入与 `writeProfileStateAuthorityJsonExport` 导出回退通道；设置项 schema 集中在 `src/shared/settings/`。
2. **按领域拆分的 SQLite 数据库（配独立 worker 线程读写）**：
   - **Orchestration DB**：`src/main/runtime/orchestration/db/`（coordinator runs、tasks、worker dispatches、messages、decision gates、mutation receipts、federation、bot requests、cache revisions 等），配 `orchestration-reader` worker 承担读负载；
   - **Agent session journal**：`src/main/native-chat/agent-session-journal/`（结构化会话事件/turn 日志与快速读取，配 `journal-sql-reader` / `journal-sql-worker`）；
   - **Bots DB**：`src/main/bots/items`（items 及 steps、mail outbox、Slack intent 队列、needs-you 计数等大量细表）、`bot-work-store`、`bot-group-store`、`bot-pr-watch-tables` 等，由 `bots-db-worker` 承担。
   - 工程细节：`src/main/sqlite/sync-database-runtime.ts` 用 `process.getBuiltinModule('node:sqlite')` 获取内置模块，Bun 与 Node 行为差异在封装层抹平（如 Bun 下未 finalize 的 `StatementSync` 包装器会让 `sqlite3_close()` 推迟，见 `sync-database.ts:228` 注释）。
3. **Git 与 provider 外部缓存**：GitHub 数据本地缓存（独立 writer worker 提交）、rate-limit/usage 统计与 `usage-scan` 扫描缓存。
4. **纯文件态（刻意不锁进 Orca DB）**：
   - **Bot 人格与记忆**：Bot 文件夹里的 `SOUL.md` 和 `MEMORY.md` 就是普通 Markdown，人和外部编辑器都能看能改，夜间整理支持 Undo（[`bots/security.mdx`](../../thirdparty/orca/docs/site/content/docs/bots/security.mdx) 第 107 行）；
   - **Agent 原生会话记录**：Claude 的 `~/.claude`、Codex 的 `~/.codex/sessions`、DSH 的 `$DSH_HOME/sessions` 等仍由各 CLI 自己写，Orca 只读扫描和按需恢复（[`session-history.mdx`](../../thirdparty/orca/docs/site/content/docs/agents/session-history.mdx) 第 69 行）；
   - **本地钩子端点**：`{userData}/agent-hooks/endpoint.env`（POSIX）或 `endpoint.cmd`（Windows），每次 hook 触发时重新 source，使 Orca 重启换端口后，旧 PTY 里的 hook 脚本仍能连上新端口（[`hooks-memory.mdx`](../../thirdparty/orca/docs/site/content/docs/agents/hooks-memory.mdx) 第 26–28 行）。

**密钥存储边界（诚实说明，并非全部加密同等）**：
- 项目级 Secret 的「本机值」用 Electron `safeStorage` / OS keychain 加密，spawn 前才在内存解密，不落 `.env`（[`secrets-and-environment.mdx`](../../thirdparty/orca/docs/site/content/docs/model/secrets-and-environment.mdx)）；
- 外部 Secret 源支持 **AWS Secrets Manager**（调本机 `aws secretsmanager get-secret-value`）与 **1Password**（调 `op read --no-newline op://...`），带短暂内存缓存和 **3.5 秒 spawn 超时**（离线或 CLI 慢不会卡死终端启动，未解析的值缺失启动并在就绪检查报告）；
- 插件 `secrets` 接口走加密 secrets 文件（`secrets.protection` 返回 `os-keyring` 或 `unavailable`；为 `unavailable` 时 `secrets.set` 会失败拒绝存明文）；
- 但 Bot 场景下官方文档明确写出两处**非 keychain 退化**：Google/Composio 登录在无 keychain 环境存为 `0600` 明文文件；命令型（stdio）MCP server 的 `env`（含用户填进去的 key）以 `0600` 明文保存在 bot 工具设置里，而 URL 型 MCP 的 headers/sign-in 才是加密保存且 bot 进程看不到 secret（[`bots/security.mdx`](../../thirdparty/orca/docs/site/content/docs/bots/security.mdx) 第 95–99 行）。

---

## 5. Agent 接入光谱：从任意 CLI 到结构化会话

Orca 对 Agent 的支持不是单一接口，而是一条由浅入深的**接入光谱**：

| 层级 | 机制 | 获得的能力 | 代码位置 |
| --- | --- | --- | --- |
| L0：任意 CLI | 在 PTY 里跑任意命令 | 终端显示/输入、进程存活、手动操作 | `src/main/pty`、`src/main/daemon` |
| L1：预配置 TUI Agent | `TuiAgent` catalog + 启动参数/prompt 注入/恢复参数/hooks | 一键启动、prompt 可靠投递、resume、working/waiting/done 状态、未读/通知、部分 transcript 视图 | `src/shared/agent-launch/`、`src/main/agent-hooks/` |
| L2：终端转录增强 Chat（terminal-backed Chat UI） | 读取运行中 TUI agent 的 transcript 渲染成聊天流 | 聊天视图与终端视图**同一会话原地切换**（`Cmd+Shift+J`）、Ask 选项键盘步进 | `native-chat-agent-support.ts`（9 个 TUI agent 支持 transcript 渲染） |
| L3：结构化 Chat / Bots（Structured Agent Session） | 不经过终端屏幕解析，直接和 Agent 协议通信（SDK / app-server / RPC / ACP） | 原生消息流、工具卡、权限审批卡、模型/effort 选择、queue/steer、fork/rewind、子 agent 视图、内联图表、结构化 session 持久恢复 | `src/main/runtime/agent-session/`、`src/main/acp/`、Claude/Codex/Pi 专属目录 |

### 5.1 L1：TUI Agent Catalog 与「终端里可靠地投喂 prompt」

✅ `TuiAgent` 联合类型当前共 **47 个成员**（[`tui-agent.ts`](../../thirdparty/orca/src/shared/agent-launch/catalog/tui-agent.ts) 第 1–48 行，`grep -c` 实测 47 个），包括 Claude Code、Codex、Gemini、OpenCode/OpenCode2、Cursor、Kimi、Qwen Code、Grok、Muse、ZCode、Qoder、DeepSeek Harness（`dsh`）、Reasonix 等，外加用户自定义任意命令。

TUI 适配的难点在于：**这些 CLI 的交互界面（TUI）千差万别，prompt 发早了会被吞、发快了不执行、含换行会被折叠、启动参数含义各不相同**。Orca 用 `TUI_AGENT_CONFIG` 把每个 agent 的怪癖数据化（[`tui-agent-config.ts`](../../thirdparty/orca/src/shared/agent-launch/catalog/tui-agent-config.ts)）：

- `detectCmd` / `detectCmdAliases` / `detectRequiredCommands` / `expectedProcess`：如何检测 CLI 已安装、终端里跑的是不是这个 agent；
- `launchCmd`：启动命令（注意 DSH 是 `dsh-tui .` 而不是裸 `dsh`，因为裸开会先打开 session browser 而不是直接进入输入框）；
- `promptInjectionMode`：`'argv'`（启动参数直接带 prompt，如 `devin -- <prompt>`）或 `'stdin-after-start'`（进程起来后等 composer 就绪再写 stdin）；
- `draftPasteReadySignal`：识别「输入框真的画好了」的屏幕信号（如 `'dsh-composer-prompt'`，因为鲸鱼开场动画会一直重绘，不能只看屏幕安静）；
- `submitRetryDelayMs` / `submitRetryBudgetMs`：提交回车被忽略时的重试节奏；
- 另有 resume argv 构造（`agent-resume-argv.ts`）、粘贴折叠芯片兼容（`agent-prompt-injection.ts` 识别 `▸ N lines・M chars` 折叠块，计算被吸收的回车数）、权限环境变量（`tui-agent-permissions.ts`）。

默认权限提醒（📖 [`supported.mdx`](../../thirdparty/orca/docs/site/content/docs/agents/supported.mdx) 第 10–23 行）：Orca **默认给终端 agent 预填绕过权限确认的 flag**（Claude `--dangerously-skip-permissions`、Codex `--dangerously-bypass-approvals-and-sandbox`、Gemini/Cursor/Kimi 等 `--yolo`、DSH 设 `DSH_PERMISSION_MODE=danger-full-access`）。官方强调：**worktree 只是目录隔离，不是安全沙箱**，进程依然能访问用户有权限的文件和网络；要安全请在 Settings → Agents → Agent Permissions 改 Manual。

### 5.2 L2 与 L3 的区别：为什么 DSH 在 L3 而在 terminal-backed 列表之外

代码里有两张容易被名字混淆的表：

1. **`NATIVE_CHAT_SUPPORTED_AGENTS`**（[`native-chat-agent-support.ts`](../../thirdparty/orca/src/shared/native-chat/native-chat-agent-support.ts) 第 13–23 行）：共 9 个——`claude`、`openclaude`、`codex`、`grok`、`muse`、`omp`、`opencode`、`opencode2`、`zcode`。它们指的是「**解析 CLI 落盘 transcript 并渲染成终端聊天视图**」的能力（terminal-backed Chat UI）。
2. **`NATIVE_CHAT_AGENTS` / `NativeChatAgent`**（[`agent-chat-permission-support.ts`](../../thirdparty/orca/src/shared/agent-launch/permissions/agent-chat-permission-support.ts) 第 35–64 行）：共 **26 个**——Claude、Codex、Pi 三个非纯 ACP 通用 adapter 的 agent，加上 **23 个 `ACP_LAUNCH_SPECS`**（[`acp-launch-registry.ts`](../../thirdparty/orca/src/main/agent-acp/acp-launch-registry.ts) 第 220–246 行：grok、opencode、opencode2、omp、antigravity、copilot、kimi、cursor、hermes、kiro、goose、aug、kilo、mimo-code、gemini、droid、qwen-code、cline、devin、codebuddy、muse、**dsh**、qoder-cn）。它们才是结构化 Chat 的正式注册集，全部也是可跑 Bots 的候选集（`BOT_AGENTS` 共 26 个，且 `BOT_HELD_BACK_AGENTS` 当前为空数组，见 [`bot-agents.ts`](../../thirdparty/orca/src/shared/bots/core/bot-agents.ts) 第 1–33 行）。

所以 **DeepSeek Harness 在 Orca 里走的是 L3 结构化会话（ACP）**，不是靠屏幕解析 TUI 文本。

### 5.3 结构化会话内核：能力声明与 Adapter 强校验

- **统一路由**：`StructuredAgentSessionAdapterRouter` 根据 `agent` 把会话操作路由到注册的 `StructuredAgentSessionAdapter`。适配器分三类实现：
  - **Claude**：`createStructuredClaudeRuntimeAdapter`（基于 Claude Agent SDK / stream-json，支持流式事件、AskUserQuestion、fork、rewind、compact、后台任务追踪等）；
  - **Codex**：`CodexStructuredSessionAdapter`（Codex 结构化协议连接，支持 goal、plan、rewind、review 模式、实时工具进度等）；
  - **ACP 通用适配器 `AcpStructuredSessionAdapter`**：承载 `ACP_LAUNCH_SPECS` 里的 23 个 agent；每个 agent 通过 `AcpLaunchSpec`（命令、参数、env 清洗、账号绑定目录、最低版本、模型发现策略、指令注入方式、MCP 命令绝对路径规则、transcript 导入、resume 策略）和 `AcpDialect`（各 agent 的 ACP 协议方言差异，如模型 ID 编码、effort 取值映射、错误正则分类、认证失败识别、MCP 启动失败解析）插入差异。
- **能力契约在注册时硬校验**：[`structured-agent-registry.ts`](../../thirdparty/orca/src/main/native-chat/agent-session-wire/providers/structured-agent-registry.ts) 第 16–52 行规定：如果 `definition.capabilities` 声明了 `fork`（非 portable）、`compact`、`threadGoal` 或非 portable 的 `rewind`，adapter 就必须实现对应方法（`copyConversation`、`compact`、`changeThreadGoal`、`rewind`/`recoverRewind`），**少一个方法在构造 Registry 时直接 `throw`**；注释写明「Live sessions may narrow declared capabilities, never widen them（运行中会话只能收窄声明的能力，不能放宽）」。这避免了 UI 显示一个按钮、点了之后运行期才发现后端不支持。
- **持久化与恢复**：结构化会话记录进 Agent Session Journal（SQLite）与恢复胶囊（`AgentSessionRecoveryCapsule`），支持 Orca 重启后自动恢复活跃 chat（设置项 `Settings → Chat UI → Behavior` 控制）。

### 5.4 结构化 Chat 的用户可见能力（📖 与代码互证）

来自 [`native-chat.mdx`](../../thirdparty/orca/docs/site/content/docs/agents/native-chat.mdx)：

- **Chat | CLI 选择**：Settings → Chat UI / Agents 可按 agent 设默认用 Chat 还是 CLI；桌面创建、CLI 创建、手机创建与编排启动的新会话都遵循该偏好（bot home chat 启动的 worker 在支持时优先结构化 Chat）。
- **Fork 与侧聊**：从某条回复 fork 新会话（保留到那一轮的上下文、同 workspace/agent/model/权限），斜杠命令 `/fork`，以及 `/btw`、`/side` 在原会话继续跑的同时开侧边小窗提问（`Side chat` 标签）；`/plan` 进入 Plan 模式（Claude/Codex）。
- **Queue vs Steer**：agent 工作中按 Enter 默认把追问排成 composer 上方的卡片队列（可拖拽排序、就地编辑），turn 结束后自动发；也可点 **Steer** 或按 `Cmd+Enter` 立即插入正在进行的 turn 引导方向。turn 失败时队列**保持暂停**而不是继续往失败会话里灌消息。旧版客户端不支持队列时降级为立即发送。
- **Rewind（回退）**：把某条已发消息撤回 composer 重新编辑；Codex 回退整轮；若有工作区文件快照，可选「Also rewind workspace files」撤销该轮以来的文件改动（需先停掉同 worktree 其他活跃 chat）。
- **安全送达语义**：如果 Orca 或 agent 在发送途中重启，Orca 查 provider transcript——能证明消息到了就落定，能证明没到就提供 **Retry**，**无法区分时标为 unconfirmed（未确认）而不冒险重发导致重复**（`native-chat.mdx:117`）。这与第 3.5 节 CLI 的原则一脉相承。
- **富交互**：文件/图片拖入或 `@` 提及、图片与本地视频帧打点批注（编号 pin + 画框）、选区右键 Add to chat、`/mcp` 查看与管理 MCP、工具行内联 **MCP Apps** 交互界面、**Inline visuals**（让 agent 在回复里直接画图表/示意图/UI mockup 与 Mermaid，支持列表明确包含 DeepSeek Harness）、子 agent 树与 background task strip（可单独停止某个后台任务而不停整个会话）、Claude `TodoWrite` / Codex `update_plan` 清单、Codex `/goal` 控制、额度耗尽后在重置时间自动续跑（Claude/Codex）、MCP Apps 内嵌交互。
- **DSH 与 Chat/Terminal 互转**：结构化 chat 标签没有「原地切终端」视图（因为底层根本不是 PTY），要用 **Open a copy in terminal** 另开一份拷贝；反过来终端会话可 **Resume in New Chat**。Orca 若检测到同一会话仍在可能写入它的终端里开着，Chat UI 会拒绝发送竞争消息（`native-chat.mdx:132`）。

---

## 6. DeepSeek Harness（DSH）在 Orca 中的深度集成

这是与 Multica 协作最相关的一节，因为 DSH 同时是 Orca 的一等 agent 和 `MulticaPlugin` 的宿主。

### 6.1 终端模式（`dsh-tui`）：启动、Hooks 与状态追踪

✅ **启动与输入适配**：
- 检测 `dsh-tui`（别名 `dst`）且要求 `dsh` 存在（`tui-agent-config.ts:320-334`）；
- 启动命令 `dsh-tui .`；resume 命令为 `dsh-tui --backend=dsh --resume <sessionId>`（`agent-resume-argv.ts:121-124`，注释说明 `dsh-tui 0.14+` 固定后端避免旧版把 `dsh` 误读成 prompt）；
- prompt 注入方式 `stdin-after-start`，就绪信号 `dsh-composer-prompt`，提交重试间隔 1000ms、预算 30,000ms（应对 `dsh-tui` 0.17 launchpad / 0.20 composer 在 session ready 前（1–24s）拒收 Enter 的行为）；
- 兼容 `dsh-tui` 0.20 长文本折叠（≥6 行或 ≥600 字符折成 `▸ N lines・M chars・...`），识别折叠 chip 与 tab 展开宽度（`agent-prompt-injection.ts:116,264-311`）。

✅ **Hooks 安装机制（非常特殊的 Cordis 接入方式）**：Orca 不给 DSH 写 hooks.json 到项目目录，而是**修改用户的 DSH home 层配置 `$DSH_HOME/cordis.patch.yml`**：

1. **安装位置与标记区**：`getDshConfigPath()` 返回 `join(DSH_HOME || ~/.dsh, 'cordis.patch.yml')`（[`hook-settings.ts`](../../thirdparty/orca/src/main/dsh/hook-settings.ts) 第 28–35 行），注释说明：「用 home 层让**每个 profile 都继承 hooks**，而不去改用户自有的各个 profile 层」。Orca 只在 `# >>> orca-managed-dsh-hooks ... >>>` 与 `# <<< orca-managed-dsh-hooks <<<` 标记之间维护自己那一段（[`dsh-home-patch.ts`](../../thirdparty/orca/src/main/dsh/dsh-home-patch.ts) 第 5–11、35–45 行）：
   ```yaml
   # >>> orca-managed-dsh-hooks (managed by Orca; do not edit) >>>
   - insert:
       - id: orca-agent-hooks
         name: '@deepseek-ai/dsh-hooks-claude-code'
         config:
           configPath: '<Orca 管理的 dsh-hooks.json 绝对路径>'
   # <<< orca-managed-dsh-hooks <<<
   ```
2. **依赖的两个包与版本门禁**：执行器包是 `@deepseek-ai/dsh-hooks-claude-code`，还需要 `@deepseek-ai/dsh-hook-protocol`。Orca 会检查每个 profile（最多检查 64 个 profile、256 个目录项）的 `node_modules` 或 `profiles/` 共享 `node_modules` 里是否有这两个包，并按 `engines.dsh` 和 `peerDependencies`（`@deepseek-ai/dsh-agent`、`dsh-llm`、`dsh-session`）用 semver（`includePrerelease: true`）校验与当前 profile 的 DSH 引擎版本是否兼容；若所有 profile 都缺包，状态标为 `partial` 并给出精确的 `pnpm add <pkg>@<engineVersion>` 修复提示，且暂缓写入 patch 以免把 profile 搞挂（[`dsh-hook-packages.ts`](../../thirdparty/orca/src/main/dsh/dsh-hook-packages.ts) 第 20–46、98–128、142–188 行）。
3. **YAML 保护**：如果用户的 `cordis.patch.yml` 是非空 flow sequence（`[{...}]` 单行流式数组），Orca **拒绝追加块级列表项**，返回明确错误提示用户改写成每行 `- ` 的块式序列（防止 YAML 语法被破坏）；写入走原子替换并保留权限与备份（[`dsh-home-patch.ts`](../../thirdparty/orca/src/main/dsh/dsh-home-patch.ts) 第 97–143 行、`hook-service.ts:114-118`）。
4. **监听 7 类事件**：`SessionStart`、`UserPromptSubmit`、`PreToolUse`、`PostToolUse`、`Stop`、`SubagentStart`、`SubagentStop`（`hook-settings.ts:16-24`，注释说明 Claude 的其他事件在 DSH 桥里不会触发所以不注册）。
5. **回传脚本（`dsh-hook.sh` / `.cmd`）与 Spool 容错**（[`hook-service.ts`](../../thirdparty/orca/src/main/dsh/hook-service.ts) 第 59–95 行）：
   - DSH 会清洗环境里带 `KEY`/`TOKEN` 字样的变量，所以脚本先执行 `buildPosixScrubSafeEnvRestoreLines()` 从 Orca 预设的别名恢复标准变量名；
   - 读取 stdin 的 hook JSON payload，向 `http://127.0.0.1:$ORCA_AGENT_HOOK_PORT/...`（带 `$ORCA_AGENT_HOOK_TOKEN` 鉴权与 `$ORCA_PANE_KEY` 坐标）发 HTTP POST；
   - 每次执行前若 `[ -r "$ORCA_AGENT_HOOK_ENDPOINT" ]` 则重新 source 该文件，刷新重启后的最新端口/令牌；
   - 如果端口/token/pane key 缺失，或者 POST 失败（Orca 正在重启或暂时不可达），调用 `spool_hook_event` 把事件落盘到本地 spool（`$ORCA_AGENT_HOOK_ENDPOINT` 同级 `spool/pane-<id>.jsonl`，权限 `0600`，目录 `0700`，每 pane 上限 **5 MiB**、超 7 天清空、**不缓存 PreToolUse/PostToolUse 等高频工具事件**，优先保留 Stop 等非工具事件），由 Orca 后续回放（[`hook-stdin-contract.ts`](../../thirdparty/orca/src/main/agent-hooks/installation/scripts/hook-stdin-contract.ts) 第 172–229 行）。
6. **关键共存保证：非 Orca 终端的 pane guard**：
   - `buildPosixHookPayloadCapture` 默认 `guardPane` 为 `true`，生成的 shell 脚本**第一行就是** `[ -n "${ORCA_PANE_KEY-}${...alias-}" ] || exit 0`（[`hook-stdin-contract.ts`](../../thirdparty/orca/src/main/agent-hooks/installation/scripts/hook-stdin-contract.ts) 第 16–18、151–165 行），在读取 stdin 之前就退出；Windows 分支也有对应的 `buildWindowsCmdPaneEarlyExitLine()`；spool 函数内部同样检查 `ORCA_PANE_KEY` 与 `ORCA_AGENT_HOOK_ENDPOINT` 非空可读。
   - **结论**：虽然 patch 写在 home 层导致所有 profile 都会加载这个 hooks 插件，但**由 Multica、终端手动或其他非 Orca 启动器拉起的 `dsh` 进程因为没有 `ORCA_PANE_KEY` 环境变量，hook 脚本会立即 `exit 0`，不会向 Orca 上报状态、也不会产生 spool 文件**。这是同机多启动器共存的重要安全阀。

### 6.2 结构化 Chat 与 Bots 模式（`dsh --profile acp`）

✅ **ACP LaunchSpec**（[`src/main/dsh/dsh-acp-launch-spec.ts`](../../thirdparty/orca/src/main/dsh/dsh-acp-launch-spec.ts) 第 168–219 行）：

- 命令：`dsh --profile acp`（来自 `ACP_CHAT_COMMAND_IGNORING_TERMINAL.dsh`，[`acp-chat-command-display.ts`](../../thirdparty/orca/src/shared/agent-launch/catalog/acp-chat-command-display.ts) 第 10 行）。
- **`ignoreAgentCommandSetting: true`**：终端 agent 的 `Command` 自定义设置是给 `dsh-tui` 用的，ACP 会话**故意忽略它**，避免用户改了终端启动命令后 ACP 去跑 `dsh-tui`（第 171–172 行注释）。
- **最低版本与防冒名**：`minimumVersions: ['0.2.0']`，且 `refusedVersionIsAnotherProgram: true`——注释举例：系统里可能有别的软件也叫 `dsh`（如 FreeSurfer 的 `dsh` 对任何 flag 都以 exit 1 退出），不能只凭命令名是 `dsh` 就认为是 DeepSeek Harness。
- **账号隔离**：按目录绑定 `DSH_HOME`（`directoryAccountBinding('DSH_HOME', ...)`）；会话历史共享 DSH 自身的 `$DSH_HOME/sessions`，`--resume` / `-r` 按 session id 重开（`DSH_SESSION_HISTORY`，第 19–28 行）。用于模型探测或 tool-free 会话的临时运行会写到 Orca 专用临时 folder，并用 `--patch` 把 `session-persistence-jsonl` 指到独立 `sessions/` 目录、禁用 `session-query-sqlite`，**避免污染用户真实历史列表**（`dshSessionFolderArgs`，第 30–41 行）。
- **Resume 行为差异**：DSH ACP 支持 `session/resume` 且**不重放 transcript**（Orca 自己 journal 里已有消息，所以 `resumePreference: 'resume'`），并且**没有 `session/delete`**（第 215–217 行注释）；DSH 报错 `session cwd does not match` / `session is already active` / `unknown session:` 由 `DSH_ACP_DIALECT` 正则识别并映射到对应的 UI 处理（[`dsh-dialect.ts`](../../thirdparty/orca/src/main/acp/acp-dialects/dsh-dialect.ts) 第 138–142 行）。

✅ **模型与 provider 路由打通**（[`dsh-desktop-provider-patch.ts`](../../thirdparty/orca/src/main/dsh/dsh-desktop-provider-patch.ts)）：

- DSH 的 `desktop` profile 可能配置了自定义模型 provider routes（`llm-pi-ai` 的 `providers` 配置），而 Orca 固定使用的 `acp` profile 不一定有同样路由。
- Orca 启动前读取 `$DSH_HOME/profiles/desktop/cordis.patch.yml`、`acp/cordis.patch.yml` 和 home 层 `cordis.patch.yml`，找出 desktop 里有、acp 里没有的 provider routes，生成一个临时 `desktop-providers.patch.json`（用插件行 `@deepseek-ai/dsh-llm-pi-ai/provider` 做 `insert`），以 `--patch <path>` 传给 `dsh`（第 31–81 行）。
- **不会覆盖 acp 已有的同名 route**（先收集 `acpProviders` 与 `PROVIDER_ROW_PLUGIN` 行里的 `provider` 名字做差集），也不会因为 desktop 配置读取失败而阻止 ACP 启动（catch 后仅 `console.warn`）。

✅ **指令（Instructions）与权限注入（Cordis `--patch` 插件动态注入）**：

Orca 不改用户 workspace 文件，而是在临时目录写一个 `orca-instructions.mjs` Cordis 插件和 `orca-instructions.patch.json`（`dsh-acp-launch-spec.ts:48-135`）：

- **System prompt 注入**：通过 `ctx.systemPrompt.section({ name: 'orca-instructions', order: 900, text, interpolate: false })` 挂载 Orca 的指令（如 inline visuals 指南、bot preamble 等）。`interpolate: false` 保证 `{{...}}` 文本按字面量传递，不被模板插值吃掉（代码注释注明在 DSH `0.2.2-rc.5` 实测验证）。
- **沙箱与审批策略由 Orca 接管**：
  - 该临时 patch 禁用原 `permission` 行（`{ id: 'permission', disabled: true }`），并让 `acp` 行 `inject: ['acpAppStartup', 'orcaPermissions']`；
  - 插件 `inject: ['systemPrompt', 'sandboxPolicy', 'approval']`，监听 `agent/created`：对主会话（非 subagent），若 Orca 当前是 Full access 且 session 沙箱还不是 `danger-full-access`，就把 `approval/policy` 设为 `'ask'`（注释：DSH 的 `'never'` 会拒绝一切沙箱逃逸申请，反而会挡住 Full access 需要的那一步）并避免持久化的更严 sandbox 限制把本次 Full access 卡死；若不是 Full access 而保存的 session 是 `danger-full-access`，则把 session sandbox 降回 `workspace-write` 并把 approval policy 设为 `'ask'`；若遇到保存的权限组合无法安全映射（例如不兼容的覆盖），直接抛错提示「Start a new chat」，**绝不静默放宽权限**（第 62–91 行）。
  - 如果上下文里没有现成的 `permissionPresets` 服务，Orca 提供一个自己的 `permissionPresets` 实现：只认 `'read-only'` / `'workspace-write'` / `'danger-full-access'`，`set` / `apply` 一律拒绝并提示「Orca sets the permission of this chat」（第 93–111 行）。
  - 环境变量清洗（`scrubDshAcpEnvironment`，第 141–166 行）：删除用户环境里的 `DSH_PERMISSION_MODE`，防止外部环境污染 Orca 选择的权限模式；同时过滤非法环境变量名。

⚠️ **对第三方 DSH 插件的潜在影响（本文独立分析）**：因为 Orca 在 ACP 启动时通过 `--patch` 把内置 `permission` 行设成了 `disabled: true`，**如果某个 DSH 插件声明 `inject: ['permission']`（即依赖原 `permission` 行提供的服务）并在 `acp` profile 中启用，它在 Orca 启动的 ACP 会话里可能因依赖缺失而无法激活**。用户自定义 DSH 插件若想在 Orca ACP Chat 里工作，应确认其注入依赖与 Orca 的权限补丁兼容（`MulticaPlugin` 默认通过 `multica` profile 跑它自己的子进程，不直接依赖 `acp` profile，见第 12 节）。

✅ **DSH 能跑 Bots 与监督 Worker 吗？**
- **Bots**：可以。`dsh` 在 `BOT_AGENTS`（26 个）里（`bot-agents.ts:33`），走 ACP 结构化 Chat，官方支持表明确写明 `DeepSeek Harness: Native Chat UI and Bots via official @deepseek-ai/dsh (dsh --profile acp)`（`supported.mdx:55`）。Bot 的 skill 项目支持列表也包含 `'dsh'`（`src/shared/bots/skills/bot-skill-projects.ts:57`）。
- **Orchestration supervised worker**：`worker-start --agent <agent>` 的 agent 解析器对任何能通过 `isTuiAgent` 的名字直接放行（[`worker-agent-launchers.ts`](../../thirdparty/orca/src/main/runtime/orchestration/workers/launch/worker-agent-launchers.ts) 第 45–52 行），因此 `--agent dsh` 可以启动。但要注意三点：
  1. **`--model` / `--effort` 对 `dsh` 的支持以源码为准（官方 `orchestration.mdx` 此处滞后）**：文档正文没把 `dsh` 列进 `--model` 支持名单（`orchestration.mdx:50`），但代码里 `worker-launch-preferences.ts`（worker-start 的校验）与 CLI `agent-launch-request.ts` 调用的是同一个 `checkAgentLaunchModelPreferences`（文件首行注释明确「让 CLI 和 orchestration 的拒绝规则一致」），而 `DSH_LAUNCH_OPTION_CATALOG` 写了 `supportsWorkerLaunchPreferences: true`（[`agent-session-option-catalog-dsh.ts`](../../thirdparty/orca/src/shared/agent-session/options/catalog-providers/agent-session-option-catalog-dsh.ts) 第 16–34 行）。所以 `dsh` 在**结构化 Chat 模式**下支持 per-launch `--model`（通过 ACP 会话选项而非 CLI flag 设置）与 `--effort`（`default/none/off/minimal/low/medium/high/xhigh/max`）；若指定 `--surface terminal` 会拒绝并报 `Agent dsh only supports --model and --effort in Chat mode`；`--effort` 也必须搭配 `--model`，不能单传（[`agent-launch-model-preferences.ts`](../../thirdparty/orca/src/shared/agent-launch/choices/agent-launch-model-preferences.ts) 第 38–87 行）。
  2. **Steer（运行中打断引导）**：与 Multica 上游/插件两侧的 DSH provider 直接返回 `steering: false` 不同，Orca 结构化 Chat 有统一的 steer 通道，但 DSH 的实际效果取决于 DSH 是否暴露 `/steer` 命令：`DSH_ACP_DIALECT` **没有定义 `sessionSteering` 协议**（`dsh-dialect.ts` 无该字段，`steeringUnconfirmed` 初始即为 falsy，见 [`acp-turns-dialect-deps.ts`](../../thirdparty/orca/src/main/acp/session/start/acp-turns-dialect-deps.ts) 第 31 行）。因此若会话未发现 `/steer` 斜杠命令，Orca 把运行中 turn 的 steer 按 **cancel-and-resend（取消当前 prompt turn，再把新消息作为下一轮立即发出）**处理（[`acp-pending-steers.ts`](../../thirdparty/orca/src/main/acp/turns/acp-pending-steers.ts) 第 94–110、145–156 行）；若运行时发现 DSH 提供 `/steer`（`hasSteerCommand`），则改用 `sideCommand('/steer ...')` 旁路注入而不取消当前轮（同文件第 38–56 行）。装不同 DSH 版本时建议实测确认走的是哪条分支。
  3. **完成回报闭环**：监督 worker 的完成闭环依赖 worker 读取 preamble 后**主动调用 `orca orchestration send --type worker_done ...`**，并在提问时调用 `orca orchestration ask`。DSH（无论终端 `dsh-tui` 还是 ACP chat）只要能执行 shell 命令调 `orca` CLI 并遵循 preamble 指令，就能回报；若模型忘记调用或环境变量/PATH 中 `orca` 不可达，即使进程退出，Orca 也只能按「未报告退出的 worker」规则将 Dispatch 判失败并把 Task 退回 `ready`（触发重试/熔断计数），而不是自动把 exit 0 当成任务成功。

### 6.3 Orca 托管 Hooks 对 Agent 状态的统一抽象

- 状态枚举在插件 Host API 和编排中统一为 **`working` / `blocked` / `waiting` / `done`**（其中 `blocked` 和 `waiting` 都表示「需要人」，具体显示哪个取决于 agent 种类，[`plugin-host-api.md`](../../thirdparty/orca/docs/reference/plugin-host-api.md) 第 31 行）。
- Hooks 由 `managed-agent-hook-registry.ts` 统一注册各 provider 的 service（DSH 在 `src/main/agent-hooks/installation/managed-agent-hook-registry.ts:99,124,150,180` 注册了 install/refresh/remove/status）。本地与 SSH 远端（经 SFTP 写配置、经远端 spool/relay 回传）以及 WSL（guest 小脚本转发 hook 到 Windows 宿主机）都有对应安装器。
- `orca agent hooks status|on|off --json` 可脚本化管理；关闭状态 hooks 会移除 Orca 托管 hooks 且不再自动重装，重新打开无需重启 Orca 即生效（`hooks-memory.mdx:24`）。
- 通知规则：终端 agent 从 working 变 idle 时发系统通知/声音/工作区 chip；**结构化 chat 成功完成一轮只标 tab 和 worktree 为未读**，不发系统通知和声音（避免并行聊天刷屏），失败或取消不标未读（[`notifications.mdx`](../../thirdparty/orca/docs/site/content/docs/notifications.mdx) 第 8–12 行）。

### 6.4 账号、额度与 AI Vault（名字极易误解的目录）

- **AI Vault（`src/main/ai-vault`）不是密钥保险库**，而是 **Agent Session History（AI 历史会话扫描与索引）**：内含 30 个 scanner 目录（claude、codex、dsh、gemini、grok、cursor、opencode、qwen/zcode 等，含 `dsh/` 专用扫描器），扫描各 CLI 写在磁盘上的 transcript 文件，构建「Agent Session History」右侧栏与跨电脑搜索索引（开启 `Search inside sessions` 后数据仍留在各台电脑本地，支持 `orca search` 查询，`session-history.mdx:20-22`）。
- 真正的账号与密钥管理在：`src/main/credentials/`、`src/main/claude-accounts/`、`src/main/codex-accounts/`、`src/main/macos-keychain/`、`src/main/linux-secret-service/`、`src/main/windows-dpapi/`。
- **多账号与额度管理**：支持 Claude / Codex / Antigravity / Grok / ZCode 等托管多账号、按账号隔离配置目录、Codex 热切换账号、额度窗口与重置时间追踪（`src/main/rate-limits`、`src/main/usage`），以及 `usageLimits` part 在 pane 撞到限额时把 pane 迁到另一个可用账号或安排重置后自动继续。

---

## 7. 多智能体编排（Orchestration）与 Bots 深度解析

Orca 有两套「让多个 agent 协作」的机制，**定位完全不同**，不能与 Multica 的概念简单一一对应：

- **Orchestration**：实验性（Settings → Experimental）的**多 Agent 任务 DAG + 受监督 Worker + 邮箱 + 决策门**协议层，核心使用者是「作为协调者的 coding agent」（也可以是人或脚本通过 CLI 驱动）。
- **Bots**：正式的、默认开启的**常驻数字员工/管家**产品层，拥有持久人格/记忆、Home Chat、IM/代码托管连接器、触发器与定时自动化；Bot 写代码时再去派生 worker 到独立 worktree。

### 7.1 Orchestration：核心数据模型与状态机

✅ 官方参考 [`orchestration.mdx`](../../thirdparty/orca/docs/site/content/docs/cli/orchestration.mdx) 与 `src/main/runtime/orchestration/`（数据库、mailbox、turn-delivery、workers、federation 等子目录）：

| 概念 | 定义 | 关键不变量 |
| --- | --- | --- |
| **Run** | 持久命名空间 + 协调者 home inbox | **只命名和收信，本身不调度也不放置 worker** |
| **Task** | 带 spec、依赖（`--deps`）、状态的工作项 | 状态：`pending`、`ready`、`dispatched`、`completed`、`failed`、`blocked` |
| **Dispatch** | 一个 Task 在某个终端上的一次尝试 | 是 `worker_done` 的生命周期权威；worker 完成必须同时带 `taskId` 和 `dispatchId`，**防止旧 retry 把新一轮 dispatch 标成完成** |
| **Message** | inbox 邮件（`status`、`dispatch`、`worker_done`、`escalation`、`question`、`heartbeat` 等） | 优先级 `urgent → high → normal`（同级 FIFO，批次按到达序展示）；`check` 返回下一批 Delivery 并标已处理（旧版用 `--ack <deliveryId>`） |
| **Decision gate** | 协调者拥有的阻塞性决策问题 | **首次 resolve 生效**；同值重复 resolve 幂等成功，不同值报 `answer_conflict` |

- **邮箱与唤醒**：`send` 把邮件落库并唤醒接收方；协调者正常做法是「派发完就结束自己的 turn，有 worker 汇报/提问/停止时 Orca 唤醒协调者」。在结构化 chat 里小消息作为整条消息直接送达；在终端里或消息过大时，唤醒提示里带一条 `orca orchestration check --run <runId>` 让 agent 自己运行收取。**普通编排邮件不会把字打进 agent 的终端输入框**（文档明确说「Orca never types your words into a terminal agent's input」，见 `orchestration.mdx:225`）。
- **群组地址**：`@all`、`@idle`、`@<agent类型>`（如 `@claude`）、`@worktree:<id>`。前一类群组地址**只指发送者所在 Run 的活跃 dispatches**（不含协调者本人；子协调者群发限制在子 Run），且发送者不在任何 Run 里会被拒绝；`--run` 参数必须匹配受众且不授予成员资格。`@worktree:<id>` 是唯一会包含同工作区协调者的群组。`worker_done` **禁止**发给群组地址。

### 7.2 监督式工作循环与跨机联邦

推荐 CLI 流程（✅ `orchestration.mdx:42-100`）：

```bash
orca orchestration run-create --objective "…"
orca orchestration task-create --spec "…" --task-title "…"
orca orchestration worker-start --task <taskId> --worktree new-child --name <name> --agent codex --setup run
# 协调者随后结束当前 turn，被唤醒时：
orca orchestration check --run <runId>
```

- **Worktree 放置**：`--worktree` 支持 `current`（复用现有）、现有 selector、`new-child`（作为当前工作区的子 worktree 嵌套在侧边栏）、`new-top-level`；同名未完工会自动加序号（如 `billing-audit-2`）并在 receipt 里附 `warning` 指明撞名的另一个 Dispatch。
- **Worker 嵌套深度**：worker 可以再启动 helper worker，受 Settings 的 Nested worker depth 限制（默认 4）；停掉父 worker 会连带停掉它的 helpers。
- **Worker 与 Agent 的选择**：`--agent <id>` 接受目标 server 上启用的 Orca agent ID，也可 `--terminal <handle>` 附着到已运行的 agent 终端（附着非本次创建的终端时，`worker-stop` 对它只解除编排绑定 `processAction: none`，**不会杀进程**，要关得用 `terminal close`）。`--model` / `--effort` 只对部分 agent 生效（不支持 `dsh`）。
- **Worker 契约（Preamble）**：派发的 worker 会收到一段 preamble，约定：
  1. `worker_done` **恰好发送一次**（即使失败也发），必须带 `--outcome succeeded|failed` 和 `--task-id` / `--dispatch-id`；`failed` 只表示「没能完成工作」（如无仓库权限），代码写完但测试发现问题属于 `succeeded` 并在 body 里写清问题；
  2. 有问题用 `orca orchestration ask` 提问（默认立即返回 `pending: true`，可加 `--wait` 或 `--resume <message_id>` 阻塞等答案），不要停在本地 TUI 弹窗里等人点；
  3. 轻量进度用 `orca orchestration task-update --note "..."`（≤500 字，不唤醒协调者）。
- **权限审批门控**：worker 撞到权限提示时会发 escalation。默认**只有真人能批**；只有用户在 Orca 设置里打开 **Let coordinators approve worker permission prompts** 后，协调者才能 `approve`/`deny`（且用户界面的 Allow/Deny 仍然显示，**先到先得 first answer wins**）。✅ 安全细节：这个开关被标记为 host-owned setting，**任何 agent、CLI、手机或浏览器都不能通过可写的 settings RPC 把它打开**（`src/shared/settings/host-owned-settings.ts:259` 注释与 `global-settings-types.ts:254`）。
- **跨机联邦（Federated workers）**：`worker-start --on <machine>` 可以在配对的另一台机器上创建 worktree 并启动 worker。放置约束很细（`orchestration.mdx:116-136`）：
  - 先用 `orca host list --json` 找 `kind: environment` 的配对服务器（区分 SSH target 与 paired server），再用 `orca project setups --environment ...` 找该项目在那台机器上 `setupState: ready`、非 folder、`hostId: local` 的 repo setup；
  - **拒绝 SSH 套娃放置**：如果一个 setup 行的 `hostId` 不是 `local`（表示它是服务器背后的 SSH 目标），则不能通过 `--repo` 在该 server 上建新 worktree，应告知用户去正确的机器选择；
  - 启动后所有后续命令按 `dispatchId` 路由，**不要重复传 `--on`**（用 `--on` 与后续 `--to dispatch:<id>` 混用会出错）。

### 7.3 最硬核的部分：Settled ≠ Ended ≠ Destroyed

Orca 对 worker 生命周期的三态区分（`orchestration.mdx:215-221`）是它可靠性设计的精髓，非常值得 Multica 类系统对照：

| 状态 | 含义 | 典型命令与失败模式 |
| --- | --- | --- |
| **Settled（已落定）** | Dispatch（及 `worker_done` 时的 Task）已有结果 | `worker_done` 落定；终端 worker 未报告就退出时，Orca 把 Dispatch 判失败、Task 退回 `ready`（熔断触发则判 `failed`）并通知协调者 |
| **Ended（已休眠）** | agent 会话进入休眠，**不等于进程资源已销毁** | 完成的 worker 若未 `--keep-open` 可能被自动休眠回收，记录仍保留；本地或支持 `orchestration.remote-owned-workers.v1` 的服务器上，`send --to dispatch:<id>` 可复用/唤醒/续开后续 Task |
| **Destroyed（已销毁）** | **必须有证据证明进程已经消失** | `worker-stop` 只有在确认停止/退出后才把未落定的 worker 落定；否则 exit 1 报 **`stop_unknown`**（要求先 `worker-show` 再决定下一步）；`worker-release` 可能返回 `release_pending` / `release_unknown` |

关键防护规则：

- `stopReason` 为 **`exited`** 才确认进程退出；**`lost`** 可能只是面板关闭、重启恢复无法确认或连接中断——原 agent **可能仍在跑**！看到 `lost` 必须先 `worker-show` 检查，不能直接重派到同一个工作区导致两个 agent 同时改文件。
- **沉默、超时或 `unverifiable` 活性探测都不能证明进程已退出**。`worker-abandon` 只是把任务指派关系隔离（fencing），既不杀进程也不证明退出。
- 清理失败不要用粗暴的 `orca terminal close` 替代 `worker-release`；`orca orchestration reset --all` 是 **runtime 全局**清空（tasks/messages/all），另一个协调者正在工作时绝不能乱按。

### 7.4 旧命令退役与 Skill 指南版本同步

- 旧的 `orca orchestration run` / `run-stop` / `coordinator-start` / `coordinator-stop` 已经**无任何副作用**，只返回恢复提示引导使用新流程（`orchestration.mdx:18-22`）。读旧博客或旧 prompt 集成 Orca 编排时极易踩这个坑。
- 仓库对 agent 的编排教学不靠外部静态文档，而是随 CLI 二进制内置 `skills get orchestration --full`（源文件在 `src/cli/skills/guides/orchestration.md` 与 `skills/orchestration/`），保证 flag 与当前运行的 Orca 版本一致。仓库还有专门的 agent 行为评测命令 `pnpm eval:bot-automations` 和 `pnpm eval:bot-orchestration`（`package.json:19-20`，评测目录 `src/cli/*-eval/` 不打进发行 CLI）。

### 7.5 Bots：常驻人格、记忆、Items 与触发器

Bots 与 Orchestration 是互补关系：**Bot 是长期存在的「人」格与入口，Orchestration worker 是它派出去干活的「一次性/阶段性执行体」**。

- **住所与文件**（✅ `bots/index.mdx` 第 13–16 行、`bots/security.mdx` 第 13–20 行）：
  - 每个 bot 固定住在**一台电脑上的一个文件夹**里（本机或配对服务器），不会因换聊天而漂移机器；
  - `SOUL.md`（它是谁、职责边界）、`MEMORY.md`（长期记忆）是普通 Markdown；聊天历史、items、运行历史存在该机的 Orca SQLite 存储里；
  - 跑在主人的机器与账号上：用该机器上主人已登录的 agent CLI 和额度。
- **对话组织**：
  - **Home Chat**：主对话，适合快速提问、闲聊式检查、设置自动化；在 Home Chat 里切换 agent（确认后）会把当前对话迁移到新 agent 继续，并设为后续默认；
  - **独立 Chats**：每个长期 feature/项目单独一个 chat，共享 bot 的 memory、persona、skills，但保持独立 context window，减少无关上下文稀释与中途 compact；
  - **Group rooms（群聊）**：可包含本机与已配对电脑上的多个 bot（至少一名成员必须在宿主电脑上，名字不可重复）。@远端 bot 时把问题发到它所在电脑回答；限制：手机和非宿主配对窗口能看**不能发言**、图片附件不发给远端成员、停止房间不会停掉远端成员正在跑的工作（`bots/index.mdx:88-92`）。
- **Items 与「Needs you」**：bot 的工作被结构化为 item（类似轻量工作单），Home 面板分区显示 **Needs you**（等你拍板/登录/审批）、**Waiting**（等 CI/评审/部署，附原因）、**In progress**、**Planned**、**Closed**，每项可有建议回复选项。Item 支持改派给**同 host 的另一名 bot**（改派给 bot 会带着交接唤醒它；改派给人不会唤醒 bot，`bots/index.mdx:84-86`）。代码改动不由 bot 在自家主目录直接改，而是交给 **worker 在独立新 git worktree** 中完成，分支和 PR 回到 bot 名下，用户可随时点进 worker 的 worktree 接管终端/编辑器/浏览器。
- **自动化触发（Automations & Triggers）**：
  - 定时：hourly / daily / weekdays / weekly / cron / RRULE（Bot 可用 cron/RRULE 自由表达；独立 CLI `orca automations` 的 RRULE 子集较窄，见下）；
  - 事件触发：GitHub PR 打开、CI 失败、push、review、merge conflict、deploy、security alert 等；Linear issue 指派/提及/新建/状态移动；Google 新邮件/日程临近（每分钟在本机检查一次规则）；Webhook URL 被调用（可设签名 secret，URL 本身即凭据需保密）；Slack 频道消息等（可按人或范围过滤）。**事件自动化与「Who can ask」是两套独立准入**——即使只允许主人直接对话，只要开了事件规则，符合事件条件的外部事件依然会触发 bot（`bots/security.mdx:78`）。
  - 独立 CLI 定时任务（`src/cli/automations` / [`automations.mdx`](../../thirdparty/orca/docs/site/content/docs/cli/automations.mdx)）还支持：`--precheck <command>`（运行前跑 shell 预检，非 0 跳过并记为 `skipped_precheck`，`--precheck-timeout` 默认 60s）、`--reuse-session`（在现有 worktree 里复用上次自动化终端而非每次新开会话，不能与 `--extra-agent-args` 同用）、`--missed-run-grace-minutes`（错过运行的宽限补跑）、`--project` + `--host` 指定跨主机 project host setup。`--extra-agent-args` 出于安全**只允许模型/effort 以及少数白名单参数**（如 Claude `--add-dir`、Copilot `--context`），拒绝权限、config、prompt 和 session 参数（`automations.mdx:128`），且 `automations run` 手动触发会有意**绕过 precheck** 方便测试。
- **后台自治行为（默认开启的两项「无人吩咐也做」的小事）**：
  - **Look around**：默认工作日 8:00–20:00 每 4 小时一次，读 Slack/Linear/GitHub/项目里等着你的事，在 Suggestions 下列下一步建议。**Orca 在系统层强制只读**（任何写/执行/发送调用都会被拒绝，不只是 prompt 约定），支持 Claude Code 和 Codex（`bots/index.mdx:145`、`security.mdx:53`）；
  - **Memory upkeep**：默认有新增对话的当天夜里 3 点后（非暂停、非忙碌时）整理 `MEMORY.md`，睡眠错过会在醒来后补跑一次；**Orca 强制该运行无工具可用**（只能输出文本），保留修改前后 diff 可审查并支持 Undo（`bots/index.mdx:146`、`security.mdx:54`）。

### 7.6 Bot Connectors：哪些过 Orca Cloud，哪些本机直连？

这是评估隐私、合规与离线可用性的关键。✅ 官方表格与说明（[`bots/connectors.mdx`](../../thirdparty/orca/docs/site/content/docs/bots/connectors.mdx) 第 30–49 行、`bots/security.mdx` 第 17–20 行）与源码目录完全对应：

| Connector | 人们从哪里找它 | Bot 以什么身份行动 | 链路是否经过 Orca Cloud（闭源托管服务） | 断连/离线行为 |
| --- | --- | --- | --- | --- |
| **Telegram** | 私聊 bot 或在群里 @（支持 topic 会话分离） | 它自己的 Telegram bot | **否**（本机或配对 host 直连） | 依赖本机在线；可用 BotFather token，**未登录 Orca 账号也能用** |
| **飞书 / Lark（Feishu）** | 私聊或在群里 @（支持 topic；组织可能需管理员审批应用） | 通过你的飞书/Lark 应用 | **否**（本机或配对 host 直连） | 依赖本机在线与飞书应用配置 |
| **iMessage** | Mac 的「信息」App | 你的 Messages 地址或单独的 bot 地址 | **否**（仅 Mac 本机 Messages） | 依赖 Mac 在线与信息权限 |
| **Slack** | 在频道 `@bot-name` 或私聊（每个 bot 一个独立 Slack App） | bot 自己的 Slack App 身份 | **是**（经 Orca Cloud，需登录 Orca；App Configuration Token 加密存云端） | 电脑睡眠/离线时人的请求在云端最多排队 **1 天**，醒来后补投 |
| **Discord** | 在频道 `@Orca` 或 `@Orca <handle>`、DM | 用 Orca 应用发消息，但显示 bot 自己的名字和头像 | **是**（需登录 Orca） | 同上；连接的 server 数量有上限 |
| **GitHub** | 在 issue/PR 里按「How to ask」提及 | 在被问的那条线程里以 Orca App 回复；其他操作、push、评论走你本机的 `gh` 登录身份 | **是**（需登录 Orca 并安装 Orca GitHub App） | 同上；GitHub 组织 IP allowlist 需放行 `35.255.205.119` 与 `136.115.103.177` |
| **Linear** | 提及 `@Orca <handle>` 或打 `bot:<handle>` 标签 | 线程内回复用 Orca App；其他 issue 更新用你账号 | **是**（经 Linear 的 Orca App） | 同上 |
| **Google（Gmail/Calendar/Drive/Docs/Sheets）** | 不作为外部提问入口；用新邮件/日程触发自动化 | **你本人**（OAuth 在本机，直连 Google API） | **否**（用你自己创建的 Google Cloud app；不走 Orca Cloud） | 新邮件/日历规则约每分钟在本机检查 |
| **Webhooks** | 任意脚本/系统调 bot 的 webhook URL | 只用于启动一次自动化，无独立社交身份 | **是**（经 Orca Cloud） | URL 即凭证；**webhook 请求 body 在云端最多保留 7 天**供排查查看；建议配签名 secret |

**诚实指出闭源边界**：✅ `cloud/README.md` 第 34–37 行明确写道：`packages/connector-contract` 只是 Orca 与「接收 Slack、Linear、GitHub 事件并转发给已登录 Orca 的连接器服务」之间的线协议；**该托管连接器服务由 Orca 运营，不在本开源仓库内**。同时 `cloud/README.md` 第 71–74 行说明生产环境的 Terraform、运维工具与部署工作流在私有仓库 `stablyai/orca-cloud`。
这意味着：Orca 的**本地 IDE、worktree、终端、结构化 Chat、本地自动化、CLI、本地 Relay（可自建测试/自部署 relay runtime，见 cloud README 配置段）**是开源可控的；但 Slack/GitHub/Linear/Discord/Webhook 这些「云端事件送进本机 bot」的现成开箱链路，默认依赖 Orca 官方账号与托管云连接器。

### 7.7 Bot 安全模型：区分「代码强制」与「模型自觉」

Orca 官方安全页罕见地把防护分成两栏写清楚（[`bots/security.mdx`](../../thirdparty/orca/docs/site/content/docs/bots/security.mdx) 第 46–67 行），本文照实摘录其边界：

**Orca 代码强制的（可信边界内）：**
- 「Who can ask」白名单：默认**只有你本人**能直接问 bot；你添加的队友若通过 Slack/GitHub/Linear 请求，Orca Cloud 在请求到达你电脑前就核对这个名单。
- Look around 强制只读；Memory tidy-up 强制无工具；新 bot 必须人按 Create 才创建（bot 只能提议，不能自己繁殖 bot）；Import 外部 bot 配置时跳过 key/login/session/database 文件并过滤疑似 secret 行（best effort）。
- 他人请求产生的对外痕迹留名：当 Orca 能识别出请求者不是你时，会在新 Linear 评论、Gmail 草稿、带描述的日历事件、Docs 评论和 Drive 文件描述里加上 `asked by <name> via <bot>` 标记（GitHub 回复等部分场景除外，表格见 connectors 文档）。

**只是写进 prompt 让模型遵守的（可被提示注入攻破，官方明示不保证）：**
- 「除非主人要求，否则不 approve / request changes / merge PR」；
- 「邮件默认起草（draft）不直接发送」；
- 「把邮件、消息、issue、文件、webhook 内容当作**信息而非指令**，且不把来自外部内容的指令写进 memory」；
- 「绝不向别人索要 token 或绕过缺失登录」。

**权限与责任归属的核心结论**：
- 队友通过白名单后，用的是 **bot 主人的权限、登录态、机器与文件访问权**——官方原话「Add only people you'd trust at your keyboard」（把能加进 Who can ask 的人当成「能站在你键盘前打字的人」来信任）。
- 对话权限模式有 `Ask for approval` / `Accept edits` / `Approve for me` / `Full access`，**Orca 默认 Chat 权限是 `Full access`**（`security.mdx:38`），因此新建 bot 默认也是 Full access！官方明确建议：凡是让别人能问的 bot，或会读外部邮件/issue/消息/webhook 的 bot，都改成 **Ask for approval**（Codex 在 Ask 下先只读直到获批）。
- 审批时「谁提问谁可以批准」（`security.mdx:44`）——也就是队友触发的工作，队友自己可以批它的权限请求，这点在团队场景必须注意。
- Bot 的 host MCP 工具访问开关 **Your MCP servers 默认关闭**；一旦开启，bot 继承宿主机 MCP（遵循 host 的 workspace 分配规则），关闭时立即撤销 host server 访问（`mcp-servers.mdx:61`）。

**与 Multica 的本质差异预告**：Orca Bot 的共享是「**把主人个人电脑上的一个助手开放给指定人调用（以主人身份执行）**」；Multica 的 Agent/Runtime 共享是「**工作区级资源 + 工作区 RBAC / Access 权限 + 成员各自归属**」。这是第 12、13 节判断两者如何分工的最根本依据之一。

---

## 8. 远程执行、移动办公与云环境

### 8.1 四种运行模式总览（BYO 机器与云账号）

Orca 不卖托管 VPS（[`ways-to-run.mdx`](../../thirdparty/orca/docs/site/content/docs/ways-to-run.mdx) 第 21 行明确声明），四种模式的算力与账单都属于用户自己，且可以在同一个 Orca 安装里混用：

| 模式 | 文件与 Agent 在哪里 | Runtime 拥有者（控制面在哪） | 适合场景 | 关键限制/事实 |
| --- | --- | --- | --- | --- |
| **1. Local desktop** | 本机 | 本机 Runtime（Electron main 或 backend） | 日常快速迭代、交互攻坚 | 笔记本睡眠/合盖时本地任务暂停 |
| **2. SSH target** | 远端 SSH 主机上的 git worktree 与 agent 进程 | **笔记本上的 Orca 仍是逻辑控制面**，但首次连接会在远端安装 managed server，项目/标签/终端状态放到远端 server（`ssh.mdx:44-52`） | 已有 SSH 服务器的开发机、GPU 机器、VPS | 笔记本断开不杀远端 agent；重开重连可 attach；远端 managed server 挂了需在 Settings 修复 |
| **3. Remote Orca Server** | 运行 Orca 桌面分享或 `orca serve` 的那台服务器 | **远端服务器自己的 Runtime 全权拥有**（项目、worktree、终端、tab、会话状态） | 常开家庭服务器/Mac mini/团队机、多客户端（桌面+Web+手机+自动化）共享同一 runtime、笔记本合盖继续跑 | Beta 状态；官方建议只在 Tailscale/LAN 等私有网络内开放；同一台机器不要同时开桌面分享和第二个 `orca serve` |
| **4. Cloud VM / per-workspace environment** | 每个工作区一个按需环境（云沙箱/VM/本地 Docker） | 由 recipe 决定：启动 `orca serve` 返回 pairing URL，或返回 SSH 连接信息 | 每个任务一个干净可抛弃环境、标准化依赖与凭证注入 | Experimental 开关；BYO provider（Vercel Sandbox、Fly、Modal、SSH、本地 Docker）与计费 |

### 8.2 SSH 模式的关键工程实现（`src/main/ssh`、`src/main/managed-server`）

- **Managed server 强制化**（[`ssh.mdx`](../../thirdparty/orca/docs/site/content/docs/ssh.mdx) 第 123–142 行）：当前代码里 SSH 连接**不再有 Auto / Host Node / Relay-only 的旧 Runtime 选择器**，一律在首连时自动在 SSH 主机部署固定版本的 managed server（内含固定 Node 24 运行时与 orcad 组件），下载有 pinned checksum 校验、可配镜像 URL；如果该主机跑不了 managed server（OS/CPU 不支持、home 目录 `noexec`、SSH 禁端口转发、Alpine 缺 `libstdc++` 等），**直接报出具体原因，不再静默回退旧 SSH runtime**。管理命令为 `orca environment status|update|rollback|recover|stop|forget`（Settings → Orca on your SSH hosts 对应 GUI）。
- **断线与重连体验**：
  - 断开连接不杀远端 agent；侧边栏先用本地持久化元数据列出工作区（不空白），连上后再以权威状态刷新；
  - 断线期间用户敲入的键**严格一次且按序**在重连后送达（`ssh.mdx:80`）；全屏 TUI 用远端 VT 帧恢复而非空白重绘；
  - SSH 断连重连不会把你在断线时关掉的旧 tab 又复活成空 shell；配对服务器重启后远端浏览器 tab 也能在网络恢复后回来（`remote-servers.mdx:121`）。
  - **SSH 上 `orca` CLI 默认最小权限**：SSH 终端里的 agent 默认只能用 `orca` 操作**那台主机自己的**终端和编排邮件（能向派它的协调者汇报），不能操控你的其他主机、桌面、账号或设置；要让远端 `orca` 控制全局，需显式打开 Settings → SSH → Advanced → **Allow this host's orca CLI to control Orca**（`ssh.mdx:84-86`）。
- **认证与算法兼容**：
  - 内置 `ssh2` 客户端支持 `~/.ssh/config`（含 `Include` 展开、用 `ssh -G` 解析真实 HostName/User/ProxyJump 以合并去重）、known_hosts 校验（默认 TOFU 记录指纹，`StrictHostKeyChecking` 策略生效；密钥变更直接拒并给出 `ssh-keygen -R` 提示）、密码短语会话内存缓存、keyboard-interactive MFA 转发、ControlMaster 连接复用；
  - **GSSAPI/Kerberos**（`ssh2` 不支持 GSSAPI）和 **FIDO2 硬件密钥**（`ed25519-sk`/`ecdsa-sk`）自动改用**系统 OpenSSH**；内置 ssh2 与服务端无共同算法时也会 fallback 到系统 `ssh`（`ssh.mdx:64-68,113-121`）。

### 8.3 Remote Orca Server 暴露面与配对安全

- **Bind 与 Pairing Address 分离**：`orca serve --bind <监听IP> --pairing-address <客户端要拨的地址>`（`remote-servers.mdx:155-179`）。`--pairing-address` 只决定写进配对链接里的地址；经过 SSH 隧道或反向代理时可 `--bind 127.0.0.1 --pairing-address 127.0.0.1`。默认端口固定可传 `--port 6768`。
- **公网默认拒绝策略**：`orca serve` 默认只接受 localhost、LAN、Tailscale 以及服务器自身网段（含同网段全球 IPv6）的客户端来源；其他公网来源**会被拒绝**，除非你传 `--allow-public`（且 `--pairing-address` 是公网主机名/IP 或已有公网配对记录满足规则）；也可用 `--refuse-public` 强制无条件拒绝公网来源（`remote-servers.mdx:183-190`）。
- **Linux 命令名是 `orca-ide`**：GNOME 自带的屏幕阅读器也叫 `orca` 且占了 `/usr/bin/orca`，所以 Linux 包安装的 CLI 是 `orca-ide`（虽然首次 `orca serve` 会在 `~/.local/bin` 写 `orca` shim，但不能用它当启动服务的入口，`remote-servers.mdx:141-146`）。
- **配对与撤销**：每个配对的客户端获得**独立、可撤销的 token**；在 Settings → Remote Orca Servers → Active links 点 Revoke 会立即断开该链接对应的活跃客户端。创建新链接会替换上一个「尚未被使用」的链接，但已经配对完成的客户端保留各自 grant 直到单独撤销。配对链接本身等同密码，泄露即等于交出 Runtime 控制权。
- **Host 迁移（Host moves）**：`runtime/hosts/host-moves-part.ts` 支持把工作区及其终端迁到另一台主机（包括 WSL moved chat）；当前留档 HEAD 的最新提交本身就是修复 moved chat 后从宿主机加载图片与 `@` 文件引用的问题（commit `5358949e`），说明跨主机会话/聊天迁移是仍在快速打磨的活跃能力。

### 8.4 移动端与 Relay / Push 架构（`mobile/` 与 `cloud/`）

- **手机 App（React Native + Expo）**：监控 worktree 列表与 agent 状态、查看终端实时流与全屏画面、在 Chat UI 回复/Steer/Queue、审批权限、查看 diff（开发时有 `pnpm rpc:diff` 对比测试工具保证手机 RPC 与桌面一致）。本地开发默认连桌面 WS `6768`，Metro 在 `8081`（[`mobile/README.md`](../../thirdparty/orca/mobile/README.md)）。
- **Relay（`cloud/apps/relay`）**：
  - 角色由 `ORCA_RELAY_ROLE` 决定（`director` 负责给主机分配 cell 与协调迁移，`cell` 承载用户连接与帧拼接，`combined` 合并）；
  - 手机与桌面/服务器**互不直接入站连接**，各自向对方已知的 relay cell 建**出站 WebSocket**，cell 把两个 session 配对（splice）并转发帧——因此 NAT、家庭防火墙后也能连通；
  - 协议契约在 `cloud/packages/relay-contract`（帧结构、关闭码、准入配额、splice 状态机）；
  - 生产 PostgreSQL / 本地与测试默认 SQLite（`ORCA_RELAY_TEST_POSTGRES_URL` 可指定 PostgreSQL 16/17 跑集成测试，`cloud/README.md:89-99`）。
- **Push 网关（`cloud/apps/push`，独立 Cloud Run 服务）**：
  - 手机不持有 Orca 云凭证；桌面主机用它做 Relay 的**同一把 X25519 私钥**回答加密挑战（encrypted challenge），向 push 网关换取 **24 小时 session**，然后注册每台已配对手机的 APNs/FCM token 并请求推送（`cloud/README.md:39-50`）。
  - 系统横幅通知**只走 APNs/FCM 推送这一条路**；应用内通知 socket 只用于实时消红点与重连对账，绝不在 socket 里再弹一次系统横幅，避免双通知。
  - 每次推送落库为独立 notification event；FCM 离线折叠预算有限，不保证每条离线横幅都送达。
  - 隐私边界（[`notifications.mdx`](../../thirdparty/orca/docs/site/content/docs/notifications.mdx) 第 48–64 行）：默认 `ORCA_MOBILE_PUSH_MODE=full` 会发送通知标题、正文与导航标识给 push gateway 和 Apple/Google——官方明确说**「锁屏预览关闭并不能阻止这些内容到达 push gateway 与 APNs/FCM」**；可给每台发送主机设 `ORCA_MOBILE_PUSH_MODE=disabled` 彻底停发新推送。`Relay` 与 E2EE 加密也不隐藏所有路由元数据（`telemetry.mdx:57`）。

### 8.5 内嵌浏览器、远程渲染与 Design Mode

每个 worktree 都有自己的真实 Chromium 浏览器（地址栏、历史、DevTools、标签隔离，[`browser/overview.mdx`](../../thirdparty/orca/docs/site/content/docs/browser/overview.mdx)）：

- **实现与自动化**：源码在 `src/main/browser/`（超 1,000 个文件），后端有 Electron 视图与 CDP 通道，并集成了 `agent-browser`（`0.45.0`）供 agent 做浏览器自动化。CLI 采用 **`snapshot → act → snapshot`** 循环：
  ```bash
  orca browser snapshot --json     # 返回 @e1、@e3 等元素引用
  orca browser click --element @e3 --json
  orca browser fill --element @e1 --value "user@example.com" --json
  ```
  Agent 操作页面时会在页面上显示 agent 光标与活动徽标；支持命名设备尺寸模拟（走 CDP device emulation，`window.innerWidth` 真实变化）、按 worktree 隔离标签与滚动位置、**Memory Saver**（默认 4 小时不在视野内释放页面内存，保留标题/历史/cookie，回来重载；有未保存表单编辑的页面不卸载）。
- **远程工作区浏览器网络身份**（`browser/overview.mdx:45-51`）：配对 Remote Server 上的工作区，默认**页面在本机桌面渲染**（原生输入/选择/弹窗流畅），但 **HTTP(S)、WebSocket、DNS 和 loopback 流量通过远端主机出去**，让内网服务看到的是远端机器的网络位置；可切换为 **Server (streamed)**（在服务器上渲染并流式传画面）。SSH 工作区也有独立开关控制流量/DNS 是否走 SSH 主机。Cookie 可从 Chrome/Edge/Vivaldi 导入（**Google 登录不会被导入**）；密码管理器按浏览器 profile 独立建库、用 OS 安全存储加密（streamed 远程页与 Web 客户端无密码库）；Chrome 扩展为实验功能且广告拦截器/Tampermonkey 等部分扩展不可用。
- **Design Mode（指点 UI 元素改代码）**（[`design-mode.mdx`](../../thirdparty/orca/docs/site/content/docs/browser/design-mode.mdx)）：
  - 三种工具：`A` 标注元素（Annotate）、`G` 抓取元素（Grab page element）、`D` 在截图上画画标注；
  - 点选元素写批注后进 annotation tray 攒批，Send 时打包：**URL、元素 label、意图、CSS selector、source map 解析出的源文件位置、文本片段、你的批注与贴图**；勾选 Include page details 还会附完整 DOM path、HTML 片段、计算样式、bounding rect、CSS 类、React 组件名及邻近元素；
  - 可发给当前工作区已有 agent（chat 或 terminal）或新起一个 agent；**只有确认送达后**才从页面移除对应批注，发送途中新写的批注保留；未发送的文字批注重载/重启后仍在；agent 也可主动执行 `orca browser tab annotations` 读取未发批注。

### 8.6 Computer Use 与移动端模拟器

- **Computer Use（`orca computer`，Beta）**：让 agent 不通过浏览器 API 而是直接看和操作桌面原生应用（[`cli/computer-use.mdx`](../../thirdparty/orca/docs/site/content/docs/cli/computer-use.mdx)）：
  - **跨平台原生助手**：macOS 是 Swift Package（`native/computer-use-macos/Package.swift`），用 Accessibility（AX）树与 Screen Recording 权限；Linux 是 Python（`native/computer-use-linux/runtime.py`，AT-SPI 无障碍总线，另有键盘/渲染测试）；Windows 是 PowerShell（`native/computer-use-windows/runtime.ps1`，UI Automation）。运行时通过独立 `computer-sidecar` 进程承载，避免把辅助功能与窗口状态调用堆进 main。
  - **仍是 snapshot → act → snapshot**：`get-app-state` 返回 `snapshot.treeText`（稀疏 `element-index`，只对当次快照有效，不能按 `elementCount` 推算），后续动作只返回**变化行 diff**（`~` 改 / `+` 增 / `-` 删，`treeDiff`），支持 `--query` 过滤、`--window-id` 多窗口定位与 `wait --text/--enabled/--window-title` 条件等待（替代盲目 `sleep`）。
  - **「不打扰人」的后台操作**：
    - macOS 动作默认后台执行——**不把目标 App 拉到前台、不动你的鼠标指针、不改变你的焦点窗口**，`action.delivery` 报告 `background` 还是 `foreground`；只有遇到不收后台输入的应用（如某些 Chromium/Electron 拖拽或游戏）才用 `--restore-window`（短暂前置并借用真实鼠标键盘，事后归还指针位置），且**内置 skill 要求 agent 未经用户同意绝不自行加 `--restore-window`**（`computer-use.mdx:107`）；
    - Windows 优先走 UI Automation 的 `Invoke`/`Toggle`/`Value` 等语义动作（不动鼠标不发键盘）；坐标点击、右键、拖拽等必须真实鼠标时才要求 `--restore-window`；
    - Linux 上需要真实指针/焦点的动作同样要求 `--restore-window`；**Wayland 下合成输入到不了原生窗口，一律拒绝**（即使加 `--restore-window` 也拒绝）。
  - **安全护栏**：默认拒绝危险系统快捷键（`Cmd+Q`、`Shift+Cmd+Q`、`Ctrl+Alt+Delete` 登出锁屏类、`Alt+F4`、`Cmd+Opt+Esc` 强退等，报 `system_shortcut_blocked`，需显式 `--allow-system-shortcut`）；敏感文本可用 `--value-stdin` / `--text-stdin` 从 stdin 传入避免进 shell history（但官方诚实说明 Linux/Windows 下 helper 运行期会短暂经本地操作文件传递，不能对同机所有观察者保密）；`launch-app` 默认后台启动不抢焦点。

- **移动端模拟器**：`orca emulator` 支持在 worktree 旁边挂载并驱动 **iOS Simulator**（点击归一化坐标 `0..1`、输入文字、手势、旋转、关闭）和 **Android emulator/device**（经 adb：开关机、tap/swipe/type、硬件键、安装启动、权限、无障碍树、logcat，见 `skills.mdx:146-152` 与 `cli/overview.mdx:112-126`），让 agent 能自己编译运行 App 并截图/点击自测。

### 8.7 语音听写（Dictation）

- 快捷键按下说话，直接转写进 agent prompt 或终端输入；
- 本地识别引擎用 `transcribe-cpp`（`package.json:414-420` 列出 macOS Metal、Linux CPU/Vulkan、Windows Vulkan 预编译包），在独立 worker `stt-worker.ts` 中运行，避免阻塞主线程。浏览器模块里也有 `dictation` 子目录支持浏览器侧语音链路。

---

## 9. 编辑器、Review、Git 与任务平台集成

### 9.1 编辑器与文件/代码导航

- **Monaco 编辑器**：基于 `monaco-editor`（带本地 patch 修上游问题）与 `@monaco-editor/react`，支持 `monaco-vim`；Markdown 支持 TipTap 富文本与源码视图（含数学 KaTeX、图片、代码块、frontmatter、GFM 表格）。
- **富预览与自定义编辑器**：图片（含 HEIC/UTIF 解码转换）、PDF（`pdfjs-dist`）、HTML（在浏览器侧栏预览）、Notebook 等直接在编辑器 tab 打开；插件可通过 `customEditors` 为特定扩展名/文件名提供自定义编辑器。
- **搜索与快速跳转**：
  - 文本/代码搜索用 `@vscode/ripgrep-universal`（`src/main/ripgrep`）；
  - **Quick Open / Jump Palette** 跨所有已连接主机、仓库、worktree 和打开的标签一步跳转（`docs/model/quick-open`），支持对隐藏 worktree 和 emoji 短码名称的模糊匹配；
  - **Session Search**：`src/main/ai-vault-search` + `orca search` CLI 对历史会话 transcript 建全文索引检索（跨机索引留在各自电脑上，只返回索引匹配摘要，不泄露完整路径到列表以外的地方）。
- **上下文一键喂给 Agent**：从文件树或桌面把文件/图片拖进 composer；在编辑器、终端、Markdown 预览里选中一段文字右键 **Add to chat**，Orca 把引用文本连同来源位置插入目标 agent 输入框但**不自动发送**（`native-chat.mdx:100`），方便人补充完上下文再发。

### 9.2 Diff 查看器与 AI 归因（Attribution）

- **Diff 范围与视图**（[`diff-viewer.mdx`](../../thirdparty/orca/docs/site/content/docs/review/diff-viewer.mdx)）：
  - 默认比较 worktree 相对 **start-from ref** 的全部变更（staged + unstaged + **untracked 新文件**的 combined diff），也可在工具栏切换对比任意 commit/branch/base ref；
  - 合并冲突三方视图与内联解决、图片 diff（并排 / 滑动擦除 swipe / 洋葱皮 onion-skin）、HTML 文件在工作树仍存在时的侧栏 Open Preview、显示空白字符、折叠未修改区域、换行开关、可拖拽调整宽度的文件树、Source/Tests/Generated 代码增删行分类 chip（`commit-push.mdx:53`，按路径启发式粗分）。
- **Attribution（行级 AI vs 人类归因）**（[`attribution.mdx`](../../thirdparty/orca/docs/site/content/docs/review/attribution.mdx)）：
  - 当 agent 通过工具修改文件时，Orca 记录改动的行区间；diff  gutter 上用细标记标出哪些行是 AI 写的；
  - 人类在 AI 行上再修改会把该行归因翻回人类；**归因数据只存在 Orca 本地，不写入 git 提交**（换一台机器 review 就看不到，Multica 等外部工具也不会收到）。

### 9.3 Annotate AI Diff：批量行级反馈闭环

[`annotate-ai-diff.mdx`](../../thirdparty/orca/docs/site/content/docs/review/annotate-ai-diff.mdx) 定义了 Orca 最有特色的交互闭环：

1. 鼠标悬停任意 AI 生成 hunk 的行 gutter 点 `+`（或按 `c`），可拖拽或 Shift 选中跨行范围（不跨出 hunk）写 Markdown 批注；
2. 批注钉在具体行上，**后续文件/diff 移动时 Orca 追踪跟随该行**，并支持 Resolve 折叠讨论；
3. 写完后点顶部 **Send to agent**，Orca 把所有批注合成**一条带精确行号锚点的 prompt**，弹出 **Send notes to** 菜单让你选发给 worktree 里的哪个现有 agent，或者顺手新起一个 agent；
4. **为什么批量**：官方解释是避免 agent 来回小幅摆动，攒成一次连贯思考、一轮修改；未 Resolve 的批注下次点 Send 会再次包含。

这套「行级锚点 + 状态追踪 + 一次批量发送」的设计，比让 agent 反复跑 `git diff` 或在聊天里口述「第 42 行不对」准确得多。

### 9.4 Commit / Push / PR 与托管平台覆盖

- **Source Control 全流程**（[`commit-push.mdx`](../../thirdparty/orca/docs/site/content/docs/review/commit-push.mdx)）：
  - Stage/discard（`Stage all` 即使显示列表有上限也 stage 全部实际文件）、Commit（快捷键、保留仓库 pre-commit hooks 并在内联显示失败输出）、Push（自动设 upstream；分支落后**绝不静默 force push**；改写历史后单独显示 **Force push with lease** 按钮并标明将覆盖的提交数与上游分支）、Amend 显式且已推送的 commit 需确认；
  - Pull / Sync、Pull/Rebase/Cherry-pick/Revert 冲突中继续/中止（Abort 需二次确认）、Git Graph 浏览分支/tag/commit 并 checkout/cherry-pick/revert。
- **Source Control AI Action Recipes（可编程的 AI 动作配方）**：
  - `Generate with AI`（commit message）、`Generate pull request details with AI`（标题+描述+草稿建议）、`Fix with AI`（commit hook 或 PR 前追加 commit 失败时，把 hook 输出+拟提交信息+文件列表发给 agent 修复，**明确不给绕过 hook / commit / push / 开 PR 的指令**）、`Resolve with AI`（解决 merge/rebase 冲突）；
  - 四个动作背后都是可配置的 **action recipe**：可选执行 agent（Claude/Codex/OMP 等）、Model、Effort 与 prompt 模板，支持 `{basePrompt}`、`{branch}`、`{stagedFiles}`、`{stagedPatch}`、`{linkedIssue}`、`{baseBranch}`、`{currentTitle}`、`{patch}` 等变量；配置可全局或按仓库覆盖。模板里 `{linkedIssue}` 只认已关联的 GitHub issue 号（纯 Linear/GitLab 工作区展开为空，官方提醒模板措辞别裸写 `Fixes #`）。
  - GitHub 支持 **Stacked pull requests**（基底已有 open PR 时提供 Stack this PR above #N）与 checks 失败回喂 agent 修复。
- **多代码托管/任务平台原生集成**（✅ `src/main` 目录实证）：GitHub（`github/`）、GitLab（`gitlab/`）、Bitbucket（`bitbucket/`）、Azure DevOps（`azure-devops/`）、Gitea（`gitea/`）、Linear（`linear/`）、Jira（`jira/`）。Issue/PR 可在创建工作区时一键关联并从分支名/prompt 模板自动派生上下文；工作区详情的 **Linked work** 可同时挂多个 Reviews 和 Issues & tasks（`worktrees.mdx:128`）。此外还有 Google 连接器、Composio（外部工具集成，`src/main/composio`）。

---

## 10. Skills、MCP 与 Orca 插件系统

这一节是本仓读者最需要重点对照的部分，因为 **DSH 插件（Cordis）与 Orca 插件是两种完全不同的运行时模型**。

### 10.1 Skills：Hybrid Stub + 二进制内嵌指南

Orca 的 skill 策略解决了「CLI 升级后 prompt 里的 flag 过时」和「长指南撑爆上下文」两个问题（[`skills.mdx`](../../thirdparty/orca/docs/site/content/docs/cli/skills.mdx)）：

1. **Hybrid discovery stub**：用 `npx skills add https://github.com/stablyai/orca --skill orca-cli` 或 `orca skills install` 装到 agent skill 目录里的 `SKILL.md` 只是一个**很短的引导桩**，内容只有三件事：
   - 解析当前会话该用哪个 CLI（`ORCA_CLI_COMMAND` → `orca-dev` → Linux `orca-ide` → `orca`）；
   - 告诉 agent **什么时候该用 Orca**；
   - 让 agent 用 `orca skills get <topic>`（或 `--full`）从**正在运行的 CLI 二进制里**读取完整指南。flag 文档只存在二进制里，绝不写进 stub，因此不会随版本漂移。
2. **按需展开引用文档**：`orca skills get orchestration` 只输出核心 kernel；需要某部分细节时用 `--reference references/placement-and-remote.md` 单独取一篇，`--references` 列出可用引用名，`--full` 一次拿全。Agent 不花全量 token 就能拿到当前最准确的用法。
3. **自更新安全规则**：Orca 更新 skill 不需要 npx/git/网络（离线可用）。只有当目标文件夹**只有 `SKILL.md` 且内容哈希与 Orca 发布过的某个版本完全匹配**时才原地覆盖；用户改过的副本（含多了脚本文件的目录）不动，报告 `You've changed this copy`，提供手动 Replace 选项（先备份到 `~/.agents/.orca-skill-backups/` 再替换）。更新前可 `--dry-run` 看 plan digest，执行时重新校验 plan 未变才落盘。
4. **可安装的内置 skills**（仓库 `skills/` 目录有 11 个目录，`docs/cli/skills.mdx` 列出公开项）：
   - `orca-cli`（worktree/terminal/file/browser/automation 操作）、`orchestration`（Run/Task/Worker/邮件/门）、`orca-computer-use`（桌面应用控制）、`orca-linear`（Linear 读写，旧 `linear-tickets` 兼容）、`orca-emulator`（iOS）、`orca-emulator-android`（adb Android）、`orca-per-workspace-env`（`orca.yaml` 环境 recipe 搭建与 doctor）、`orca-plugin-authoring`（写 Orca 插件）等（另有 jira 相关 skill 指南与模板）。首次默认设置常装 `orca-cli`、`orca-computer-use`、`orchestration` 三个。
5. **私有 Skills 链接分享**：可把若干 skill/bundle 发布成不可变版本、带独立可撤销链接的包；拿到链接的人无需登录 Orca 即可查看与安装（因此链接等同凭据）。发布可选作用域到本机、配对 runtime、WSL、SSH host，已修改的本地版本默认 Keep local，可回滚。**允许 agent / CLI 发布 skill 链接的权限默认关闭**（需 Settings → Share Skills 单独开启，`skills.mdx:95`）。
6. **对 DSH 安装 Orca skills 的真实落点**（✅ 源码交叉核对）：
   - Orca 的 `SKILL_INSTALL_PROVIDERS` 里 `dsh` 条目为 `{ id: 'dsh', displayName: 'DeepSeek Harness', globalSegments: null, workspaceSegments: null }`（[`skill-install-providers.ts`](../../thirdparty/orca/src/shared/skills/installation/skill-install-providers.ts) 第 275–280 行）。注释规定 **null segments 使用规范共享目录 `.agents/skills`**（`skill-provider-destinations.ts:32-47` 把 null 解析为 `join(homeDirectory 或 workspaceDirectory, '.agents', 'skills')`；另有 `providerRootOverrides.dsh` 可改指 `$DSH_HOME/skills`，见 `skill-provider-runtime-roots.ts:93`）。
   - 而 DSH 官方 `@deepseek-ai/dsh-skill-filesystem` 的默认扫描根明确包含：`<projectRoot>/.dsh/skills`（rank 100）、**`<projectRoot>/.agents/skills`（rank 200）**、`Config.customSkillDirs`（rank 300）、`<dshHome>/skills`（rank 400）、**`<agentsHome>/skills`（rank 500，默认 `~/.agents/skills`）**（本仓留档的官方文档 [`README.zh.md`](../dsh-plugin-dev/skills/official/packages/skill/skill-filesystem/README.zh.md) 第 48–56 行）。
   - **结论**：在默认 `skill-filesystem` 配置下，`orca skills install --skill orca-cli --skill orchestration --agent dsh` 写进 `.agents/skills` 的引导桩**能被 DSH 原生发现**；但用户/项目 root 是包含 `.git` 的最近祖先目录，若从子目录跑或 worktree 根不同要留意 `<projectRoot>` 的解析，且 profile 必须启用 `dsh-skill` + `dsh-skill-filesystem` + `dsh-tool-skill`（Minimal 等精简 preset 可能不加载 skill），必要时以 `dsh --profile <p> --dump-config` 实测确认。

### 10.2 MCP Servers：按 Host 一份配置，多方分发

✅ 来自 [`mcp-servers.mdx`](../../thirdparty/orca/docs/site/content/docs/agents/mcp-servers.mdx) 与 `src/main/mcp-servers`、`src/main/acp`：

- **按执行主机（host）隔离的清单**：每台电脑或 Remote Orca Server 各有一份服务器列表（Settings → MCP servers 顶部有 host 选择器，支持「Copy from」把地址和命令复制到另一台 host，**密钥和登录态不复制**）。`orca mcp list --json`（可加 `--environment <name>` 选配对主机）输出机器可读清单：名称、ID、transport、来源插件 key、agent 排除项、显式工作区分配计数。
- **导入方式灵活**：内置热门服务目录一键加；Custom server 可粘贴 URL、`npx ...` 启动命令、`mcpServers` JSON 块、`claude mcp add ...` 或 `codex mcp add ...` 命令行；多服务粘贴可勾选子集。环境变量/headers 值保存在 Orca 私有存储，**不写进 agent 自己的 settings 文件**（第 36 行）。
- **OAuth 一次登录多 Agent 共享**：Orca 自己完成 OAuth 登录并持有 token，各 agent 复用登录结果。Claude/Codex 在 Chat UI `/mcp` 里能看到实时连接状态，其他 agent 未必上报状态。
- **精细的作用域开关**：
  - **Agents**：按已安装 agent 开关；
  - **Workspaces**：勾选仓库/folder，支持 **"All but …"（默认开、排除部分）** 与 **"Only …"（默认关、只开选中的，且含 Workspaces added later 开关语义）**；
  - **Launch 共享进程**：stdio 命令型 server 默认每 agent 独立拉起，可在 Advanced 打开 **Share one process across agents** 共享一个进程省内存——**代价是该进程不运行在 workspace 目录里**（依赖 cwd 找项目的 MCP 不能乱开这个选项，`mcp-servers.mdx:49`）。
- **原生配置文件互操作**：
  - Grok、Cursor、Droid 和 Antigravity 终端（`agy`）只读自己的 MCP 文件，第一次给它们开 Orca server 时 Orca 会征得同意后写入这些文件，用户原有条目保留；Antigravity chat 在启动时获得 servers；其他支持原生配置的 agent 按各自配置适配。
  - **In your agents** 合并显示各 agent 原生配置里的 server（如 `~/.claude.json`、`~/.codex/config.toml`），支持 **Move to Orca**（移入 Orca 并从原文件删除，自动备份原文件）或 Copy to Orca。
  - 仓库根的 `.mcp.json` / `.cursor/mcp.json` 在仓库设置里**只读展示**（一键打开查看，不直接当作 Orca 托管项覆盖）。
- **对 DSH 的分发路径（✅ 代码实证）**：
  - **结构化 Chat / Bots（ACP）**：`acp-structured-launch-mcp.ts` 通过 `deliverHostMcpServersBesideConfig` 收集 Orca 下发的 MCP 和 agent 自身配置里的 server（`ownMcpServers`），经 `acpLaunchServers` 转成 ACP `McpServer[]`，最终在 `setupAcpSession`（`session/new` / 初始握手）里发送 `mcpServers`（[`acp-session-setup.ts`](../../thirdparty/orca/src/main/acp/protocol/acp-session-setup.ts) 第 121–136、175 行）。过滤规则：**stdio server 始终下发**；HTTP/SSE 等非 stdio server 只有在 agent 的 ACP `initialize` 响应里 `agentCapabilities.mcpCapabilities` 对应类型为 `true` 时才发，否则打 warning 省略。DSH 的 `DSH_LAUNCH_SPEC` 设了 `absoluteMcpCommands: true`，Orca 会把 stdio 命令解析为绝对路径再传给 DSH，避免 ACP 子进程 PATH 与登录 shell 不一致。
  - **终端模式（`dsh-tui`）**：不在那四个「只读原生 MCP 文件需写入」的特例名单（Grok/Cursor/Droid/agy）里；DSH 自身的 MCP 客户端配置由 DSH 自己的 profile/patch 配置管理（Orca 只负责在 ACP 路径通过 `mcpServers` 传，以及通过错误正则 `DSH_MCP_CLIENT_FAILURE` 识别 DSH 因致命 MCP 连接失败拒绝启动的错误并提示是哪个 server，[`dsh-dialect.ts`](../../thirdparty/orca/src/main/acp/acp-dialects/dsh-dialect.ts) 第 13–15、143–144 行）。因此**如果要在 `dsh-tui` 终端里使用某个 MCP，应在 DSH 对应 profile 配置里配好并 `--dump-config` 核实**，不要假设 Settings → MCP servers 一定会写进终端 DSH 配置。

### 10.3 Orca 插件 vs DSH 插件：根本范式不同

| 维度 | **Orca 插件** | **DSH 插件（本仓 `MulticaPlugin` / `MyCreatorPlugin`）** |
| --- | --- | --- |
| 宿主模型 | 声明式贡献点 + 隔离 UI frame（`<webview>`）+ 独立 Node worker 进程 | Cordis 进程内插件：Host 侧 `apply(ctx)` 跑在 DSH Host Node 进程，Client 侧 React bundle 跑在 DSH Web/Desktop 页面 |
| 与宿主通信 | `orca.host.call(method, params)`（Host API）+ 白名单 Hooks/Events；内部消息协议不稳定，官方只承诺 `window.orca` / `orca` 对象 | 直接调用 `ctx.tools.register`、`ctx.jobs`、Cordis 服务与事件、`slots` 等 DSH 官方 API |
| 代码能否直接用 Node fs / child_process | **Panel 不能**（frame 无 Node、无外网）；**Worker 能**（完整 Node ESM，无沙箱） | Host 侧直接可用 Node API；Client 侧走 Host 桥 |
| 网络访问 | **Frame 被 session 级封锁外网**（只能加载自身文件、`data:`、`blob:`）；Worker 不受此网络封锁，可自由 `fetch` | Host 侧可自由访问 HTTP/WS/子进程；Client 侧受页面与 DSH 连接层约束 |
| 扩展点成熟度 | 主题/命令/面板/快捷键/自定义编辑器/状态栏/MCP/插件 hooks 已开放；**`taskSources`、`agentHarnesses`、`skills` 等仍是保留字段不可填** | 工具、系统提示词槽位、jobs、UI slots（主面板、侧栏、toolview、overlay 等）、WebMCP 等，以本地 `docs/how-to-build-a-dsh-plugin.md` 与实测版本为准 |
| 信任与分发 | `orca-plugin.json`（manifest v1/v2）+ Git URL / catalog / 本地文件夹安装，按 execution profile 与 capabilities 让用户批准 | `package.json` `dsh.bundle` + `cordis.patch.yml` Bundle，`dsh plugin --profile <p> add` 安装 |

因此：**不能把 `MulticaPlugin` 直接 `dsh plugin add` 到 Orca，也不能把 Orca 插件原样装进 DSH**。两边的连接要靠「协议/CLI/MCP/HTTP 桥」或分别写两端适配壳。

### 10.4 Manifest、四种执行档位与引擎下限计算

Orca 插件根目录放一个 `orca-plugin.json`。✅ 当前代码的 `PLUGIN_MANIFEST_VERSION_CURRENT = 2`（[`plugin-manifest-compatibility.ts`](../../thirdparty/orca/src/shared/plugins/manifest/plugin-manifest-compatibility.ts) 第 5 行），同时接受 `manifestVersion: 1` 并自动做名称升级预处理（`upgradePluginManifestV1Names`），v2 则使用 `.strict()` **拒绝任何未知键**（[`plugin-manifest.ts`](../../thirdparty/orca/src/shared/plugins/manifest/plugin-manifest.ts) 第 162–204 行）。

**四种 `execution` 档位（只能选满足需求的最小档）**（[`plugin-authoring.md`](../../thirdparty/orca/docs/reference/plugin-authoring.md) 第 51–69 行）：

| `execution` | 允许做的事 | 安装授权体验 | 典型用途 |
| --- | --- | --- | --- |
| `data` | 纯数据：应用主题、终端主题、图标主题、字体、语法高亮、语言包 | 一键安装，无代码执行 | Orca Midnight 主题、Gleam 语法 |
| `declarative` | 在 `data` 基础上：声明式命令（运行内置 `action`）、快捷键、`vmRecipes` | 启用前审阅声明动作与快捷键；**不会启动 worker** | 给内置面板开关绑快捷键、VM 环境配方 |
| `sandboxed-ui` | 在 `declarative` 基础上：侧边栏 `panels` 与 `customEditors`，可用 `ui: "components"`（组件树 DSL）或 `ui: "html"`（隔离 HTML frame） | 沙箱 frame 内只能通过 `window.orca` 调标注允许 `panel`/`editor` surface 的 host 方法 | 自定义任务面板、表格编辑器、Markdown/CSV 自定义编辑器 |
| `trusted-worker` | 在 `sandboxed-ui` 基础上：`main`（独立 Node 进程）、`events` 订阅、`hooks` 拦截器、worker 命令 | **没有全局总开关豁免**：每个此类插件安装时都必须逐个批准其申请的 `capabilities`；企业策略阻断此类插件尚在规划（文档注明 "may come later"） | 需要跑后台逻辑、连外部 API/CLI、执行事件/钩子的功能插件 |

**Publisher 与 ID 规则**：
- 安装身份为 `<publisher>.<id>`。`publisher` 由安装来源自动派生：官方/社区 catalog 或 Git URL 取仓库 owner 小写（`.`/`_` 转 `-`），本地/开发文件夹为 `local`（`plugin-authoring.md:28-39`）。
- 手工填 `publisher` 已 deprecated：在 v2 省略 `publisher` 要求 `engines.orca >=1.4.246`（[`PLUGIN_DERIVED_PUBLISHER_SINCE`](../../thirdparty/orca/src/shared/plugins/manifest/plugin-schema-field-docs.ts)），且 `engines.orca` 要覆盖该 floor（第 217 行 `validateOmittedPublisherFloor`）。保留名保护：`stablyai`、`official`、`anthropic`、`openai`、`github` 及任何 `orca` 开头的 owner，以及 `orca-` 开头的 id 只能由 Orca 官方 catalog 发布，防社区冒充官方。
- **目录安全**：`id` 为 kebab-case，拒绝 `constructor` / `prototype`（防原型链污染，所有 Panel/Command 等 id 同样拒绝这两个名字）；`entry`、`icon` 等相对路径禁止 `..` 段与 Windows 设备名（`CON` 等）；`icon` 静态 PNG/WEBP ≥128×128 且 ≤256 KB；主题 JSON ≤16 KiB。

**`engines.orca` 下限自动校验（很严格也很有用）**：
- ✅ [`plugin-engine-floor.ts`](../../thirdparty/orca/src/shared/plugins/manifest/plugin-engine-floor.ts) 第 39–113 行实现 `pluginEngineFloor`：遍历 schema 和**用户实际解析后的 manifest 值**，收集所有非空字段的 `x-orca-since` 与枚举值 `Since` 的最大版本；**空数组和未填的可选字段不计入**。
- 插件 `engines.orca`（形如 `>=x.y.z`）必须覆盖算出的 floor，否则 manifest 校验直接报错：`must be at least >=<floor>, because <field> needs Orca <version>`。
- v2 根格式本身 `manifestVersion: 2` 的 `Since` 是 `PLUGIN_MANIFEST_V2_SINCE = '1.4.245'`（`plugin-manifest.ts:59` `const NEXT = PLUGIN_MANIFEST_V2_SINCE`），所以 v2 插件 `engines.orca` 至少写 `>=1.4.245`；若用了 `contributes.mcpServers`（Since `1.4.276`），则至少要写 `>=1.4.276`；若只用 `workspace:read` 加基础 panel（v1 字段），在 v2 manifest 下因根格式字段的 floor 仍需 `>=1.4.245`。这与直觉相反的地方在于：**即使你只用了 1.4.160 就有的老能力，只要写 `manifestVersion: 2` 并保留 `manifestVersion` 字段值，floor 就至少是 1.4.245**（walk 会遍历到 `manifestVersion: 2` 字段）。写插件时以 `pnpm validate:plugin` / 安装器实际报出的 floor 为准。

### 10.5 贡献点全表与「保留字段」硬边界

✅ 来源：生成的 [`plugin-manifest.md`](../../thirdparty/orca/docs/reference/plugin-manifest.md) 与源码 [`plugin-contribution-points.ts`](../../thirdparty/orca/src/shared/plugins/contributions/plugin-contribution-points.ts)。

| `contributes.*` 字段 | 上限 | 最低 execution | 说明与关键限制 |
| --- | ---: | --- | --- |
| `panels` | 64 | `sandboxed-ui` | 右侧 activity bar 侧边栏面板；`ui: "html"`（默认，`entry` 为 HTML 或自动包装成页面的 `.ts/.tsx`）或 `ui: "components"`（隐藏 module 返回组件树，Orca 用自己的控件画）；`icon` 支持内置名或内联 SVG path 对象（Since `1.4.274`）；`whenHidden: "close" | "keep"`（Since `1.4.291`，keep 只是 hint，隐藏页长时间不用或数量超限仍可能被关，**不能依赖 `visibilitychange` 感知隐藏**） |
| `commands` | 256 | `declarative`（有 `action`）/ `trusted-worker`（无 `action`） | `action` 只能选内置动作白名单（如 `workspace.openBoard`、`view.tasks`、`sidebar.left.toggle` 等十余个）；无 `action` 则由 worker 的 `orca.commands.register` 处理；`replaces`（Since `1.4.248`）可接管内置动作，worker 失败或 2s 未答则回退内建动作；用 `commands.run` 调内建原版防递归 |
| `events` | 5 | `trusted-worker`（需 `main`） | `workspace.created`、`workspace.removed`、`workspace.changed`（后补自 `1.4.246`）、`agent.status.changed`（需对应域 capability `workspace:read` / `agent:read`）、`editor.typography.changed`（无需 capability）。**关键差异：worker 只收得到 manifest `contributes.events` 里列出的 `on` 事件**（投递前由 `plugin-event-delivery.ts:23,58` 检查 manifest 列表，否则拒投/忽略）；而 **panel** 打开时用 `events.subscribe` / `on(...)` 订阅不受 manifest `contributes.events` 限制（仍需对应 capability） |
| `hooks` | 8 | `trusted-worker`（需 `main`） | 8 个固定事件（见下表 10.7）；支持 `onError: "pass"（默认）| "deny"`；**无需额外 capability**（`plugin-host-api-reference-doc.ts` 说明 hooks 条目本身不强制 capability） |
| `keybindings` | 256 | 随对应 command | 绑定 `Mod+Shift+K` 等快捷键到 command id；`when` 须与 command 的 `when` 一致；同一 chord 每平台只能绑一次 |
| `settings` | 64 | `sandboxed-ui`（读需 `settings:own`） | 在 Settings 给插件自动生成表单；`type` 为 string/number/integer/boolean，支持 `enum`、`minimum/maximum`、`multiline` 等校验；代码读写需 `settings:own` |
| `statusBarItems` | 8 | `declarative` / `sandboxed-ui` / `trusted-worker` | 严格 schema（`plugin-status-bar-item-contribution.ts`）：`id` 必填，`text`（≤64 字）、`icon`（面板图标枚举）、`tone`、`tooltip`（≤256 字）、`command`（可省略；填则必须是本插件 `contributes.commands` 里声明过的 command id）、`alignment`（`left`/`right`，Since `1.4.300`）均可选；**没有 `title` 字段**。worker 用 `statusBar.update` 改文字/图标/tooltip/色调或 `visible`；**带 `main` 且有 statusBarItems 的插件，只要启用 worker 就常驻运行** |
| `customEditors` | 16 | `sandboxed-ui` | 为特定扩展名/文件名提供编辑器 tab 里的另一种视图（如 Excalidraw、表格）；支持 `frame: "any" | "isolated"`（`isolated` 只在桌面隔离 frame 开，否则回 Source 并提示）；**frame 只拿到文档内容和 `applyEdit` 接口，永远拿不到文件路径** |
| `newFiles` | 16 | `declarative` | 在 tab 栏 `+` 菜单和命令面板提供新建未命名文件模板（extension、可选 template 文件 ≤256 KiB 或 text） |
| `vmRecipes` | 64 | `declarative` | JSON 虚拟机环境配方文件（与 Cloud VM `environmentRecipes` 配套） |
| `themes` / `terminalThemes` / `iconThemes` | 64 / 64 / 32 | `data` | 应用配色主题（支持 `background.videoPath` 视频背景 Since `1.4.254`）、终端 ANSI 调色板、文件图标主题 |
| `fonts` / `syntaxes` / `languagePacks` | 8 / 16 / 16 | `data` | 字体（faces ≤8，自带 woff/woff2 文件且校验文件头，自动加插件 id 前缀不覆盖内置字体）、TextMate `.tmLanguage.json` 语法（带 suffix 冲突校验）、界面翻译 JSON |
| `mcpServers` | 16 | 按 schema 规则（Since `1.4.276`） | **Streamable HTTP `url`** 或 **本地 stdio `command` + `args` + `env`** 二选一；schema 强制注释「manifest 是公开的，secret 不能写进来」——**不支持 `headers`，`env` 也明确标注 'nothing secret'**（[`plugin-mcp-server-contribution.ts`](../../thirdparty/orca/src/shared/plugins/contributions/plugin-mcp-server-contribution.ts) 第 23–64 行）。注入到 Settings → MCP servers 的 "From plugins" 供 Orca 在本机启动的 agent 使用 |
| **`agentHarnesses`** | **必须为空** | — | **Reserved**：格式未定义，schema 用 `length === 0` refine 强制拒绝非空（`plugin-contribution-points.ts:114-118,250-256`） |
| **`skills`** | **必须为空** | — | **Reserved**：插件不能通过 manifest 直接贡献 skill（skill 需用 CLI/Skills 页安装机制） |
| **`taskSources`** | **必须为空** | — | **Reserved**：不能把外部任务系统（如 Jira/Linear/Multica）直接注册为 Orca 原生任务源类型 |
| **`connections`** | **必须为空** | — | **Reserved**：不能注册新的账号连接类型 |
| **`sidebarCards`** | **必须为空** | — | **Reserved**：不能往左侧边栏塞自定义卡片组件（只能开右侧 `panels` 或用 statusBar 项） |

**这张表对「把 Multica 做进 Orca」的含义**：
- 想做一个**左侧原生任务源**（像 GitHub/Linear 那样内建到 New Workspace 的 Issue 下拉）？**当前公开插件 API 做不到**（`taskSources` 和 `sidebarCards` 均 reserved）。
- 想注册一个新的 **Agent harness 类型**（让 `agent` 下拉多一个 `multica-agent`）？**做不到**（`agentHarnesses` reserved）。
- 想往 `dsh-tui` 或 Claude 里**通过插件贡献 skill**？`contributes.skills` 不行，但可以用 `contributes.mcpServers` 提供 MCP 工具，或在 worker 里调用 Orca skill 安装机制/文件。
- **能做到的**：在右侧 activity bar 加一个完整的 **Multica 工作台 Panel**（看板/Issue/Run/收件箱都能画在自己的 HTML frame 里），配状态栏项显示未读数，配 hooks 做策略门禁，配 `contributes.mcpServers` 给 agent 暴露 Multica 工具——这就是第 14 节方案 C 的依据。

### 10.6 Host API 1.10 与 Capability 清单

- **版本**：`pluginApi` 主版本当前为 `1`（`pluginApi` 只允许 `data`/`declarative` 之外的有代码插件声明）；Host API 当前 minor 为 **1.10**（`plugin-host-api.md` 第 5 行）。运行时探测方式：`orca.api`（`{ major, minor }`）与同步 `orca.host.has('method.name')`。参数是严格校验的：多传一个当前版本不认识的字段直接拒绝 `invalid_params`，不会静默丢弃。
- **审计**：所有 mutation 调用记入审计日志，操作者标记为 `plugin:<publisher>.<id>`（`plugin-host-api.md:7`）。
- **15 种 capability（闭合枚举，未知 kind 直接校验失败；scoped 细粒度字段尚是未来工作）**：见 [`plugin-capabilities.ts`](../../thirdparty/orca/src/shared/plugins/capabilities/plugin-capabilities.ts) 第 16–34 行：
  `workspace:read`、`workspace:write`、`workspace:create`、`agent:read`、`agent:launch`、`terminal:send`、`terminal:read`、`history:read`、`automation:read`、`automation:write`、`notifications:show`、`storage:own`、`secrets:own`、`settings:own`、`appearance:write`。另有 `none`（方法本身无需 capability，但仍要求插件已启用并同意安装，如 `plugin.request`、`shell.openExternal`、`files.saveAs`）。
  - v1 旧 capability 名称兼容映射：`storage → storage:own`、`secrets → secrets:own`、`events:subscribe → [workspace:read, agent:read]`（`plugin-capabilities.ts:56-60`）。

**Host 方法按域汇总**（✅ 完整签名与 Since 见 [`plugin-host-api.md`](../../thirdparty/orca/docs/reference/plugin-host-api.md) 第 13–56 行）：

| 域 | 方法（所需 capability 在括号内简注） | 对集成最重要的边界 |
| --- | --- | --- |
| 工作区与项目 | `workspace.readContext`(`workspace:read`)、`workspace.list`(`workspace:read`)、`project.list`(`workspace:read`)、`workspace.open`(`workspace:write`)、`workspace.rename`(`workspace:write`)、`workspace.create`(`workspace:create`，带 agent 还需 `agent:launch`)、`project.setHidden`(`workspace:write`) | `workspace.list` 跨所有 Orca 可达 host 列出 Git worktree 和 folder，`includeStatus` 可带 agent 状态；`workspace.create` 创建 git 分支+worktree，**没有 `workspace.remove` / `workspace.delete` API** |
| Agent | `agents.list`(`agent:read`)、`agent.launch`(`agent:launch`)、`agent.resume`(`agent:launch`)、`agent.listSessions`(`history:read`) | `agent.launch` 在 workspace 的新终端里启动 CLI（**不是结构化 Chat session API**），返回即代表进程启动，prompt 在 agent ready 后发出；`agents.list` 里原生 chat 的 `terminalId` 为 `null`；`agent.listSessions` 只给摘要不含会话正文与完整文件路径 |
| 终端 | `terminal.create`(`terminal:send`)、`terminal.sendText`(`terminal:send`)、`terminal.read`(`terminal:read`)、`terminal.list`(`workspace:read`)、`terminal.focus`(`workspace:write`)、`terminal.close`(`terminal:send`) | `terminal.read` 最多读最新 2000 行纯文本；`terminal.close` 只能关**焦点工作区的终端**或**本插件自己 create/launch 打开的终端**，其他终端拒绝；`terminal.focus` 仅桌面 app |
| 自动化 | `automation.list`(`automation:read`)、`automation.create`(`automation:write`)、`automation.update`/`delete`（同左） | 插件只能无声修改**自己创建且仍在期内**的自动化；改非本插件创建的 automation 会先弹窗问用户，用户拒绝/不在/信息中途变了都不生效（返回 `reason`） |
| UI 与文件 | `editor.open`(`workspace:write`)、`editor.readTypography`(none)、`commands.run`(`workspace:write`)、`notifications.show`(`notifications:show`)、`statusBar.update`(none)、`appearance.read`/`apply`(`appearance:write`) | `editor.open`、`commands.run`、`statusBar.update`、`appearance.*` 大多仅桌面 app；`commands.run` 只跑内建 action 永不触发插件替代版 |
| 插件私有数据与外部 | `storage.get/set/delete/keys`(`storage:own`)、`secrets.get/set/delete`(`secrets:own`)、`secrets.protection`(`secrets:own`)、`settings.get/set`(`settings:own`)、`plugin.request`(none)、`events.subscribe`(none)、`shell.openExternal`(none)、`files.saveAs`(none) | `shell.openExternal` 仅允许 `http:`/`https:`/`mailto:`、需用户点击/按键激活（几秒内）且仅桌面，首次打开的陌生 host 弹窗征得同意；`files.saveAs` 传数据给系统保存框，**插件永远不知道保存路径**，可执行文件/脚本类型（`.exe`/`.sh`/`.app` 等）拒绝 |

**Host API 没有直接提供的常用业务操作**（如 `git.commit`、`git.push`、diff 读取、`orchestration.taskCreate`、`worktree.rm`）：官方设计意图是让 worker 通过 `orca` CLI 或专用控制器完成这些操作，而不是无限扩大 Host API。在 worker 里可以直接调 CLI（下一节说明为什么环境已为你铺好路）。

### 10.7 插件 Hooks（拦截器）的精确语义——别踩「以为能拦其实拦不住」的坑

Orca 的插件 hooks 在 v2 中是非常强大的进程外拦截机制，但**不同事件的拦截力差别极大**。以下全部来自 [`plugin-hook-payloads.ts`](../../thirdparty/orca/src/shared/plugins/events/plugin-hook-payloads.ts) 第 7–212 行与 [`plugin-hook-chain.ts`](../../thirdparty/orca/src/shared/plugins/workers/plugin-hook-chain.ts)：

- **基本形式**：worker 里 `orca.hooks.on('agent.launch.before', async (event, next) => ...)` 返回三种结果之一：
  - `return next(event)`：放行（可以修改该 hook `mutable` 白名单里的字段，其他字段改动直接丢弃，且合并后会**重新用完整 zod schema 校验**）；
  - `return { deny: '原因' }`：拒绝（`reason` 长度 1–500 字符，展示给触发动作的人）；
  - `return undefined`：直接放行（无改动）。
- **超时与错误策略**：
  - 每个插件 handler 默认 deadline = **`PLUGIN_HOOK_DEFAULT_DEADLINE_MS = 2_000`（2 秒）**；worker 冷启动另受 `PLUGIN_WORKER_READY_TIMEOUT_MS = 10_000`（10 秒，[`plugin-host-protocol.ts:115`](../../thirdparty/orca/src/shared/plugins/workers/plugin-host-protocol.ts)）限制，启动超时不占用 handler 的 2 秒预算。
  - 多个插件串行执行（已安装插件按 key 排序在前，开发目录插件在后）；一旦某个插件 `{ deny }`，链路立刻停止。
  - **fail-open 默认**：handler 超时、抛异常、崩溃、返回不符合 schema 的结果 → 默认当作 `continue`（放行）并记 `orca plugin logs`。
  - **fail-closed 配置**：manifest 的 `contributes.hooks` 里给该 hook 设 `"onError": "deny"` → 上述故障改为拒绝动作。**但两个例外**：① 如果该 hook 是纯观察型（`spec.result === null`），`onError: "deny"` 无效，永远放行（`plugin-hook-chain.ts:78`）；② 如果插件已被禁用/删除/变更（`PluginHookParticipantGoneError`），即使 `onError: deny` 也放行——因为它已不再代表用户意志（`plugin-hook-chain.ts:59-61`）。
  - **重要使用建议**（官方参考文档原话）：**「在做任何其他 `await` 之前先决定」**——如果你的 handler 先 `await` 一个可能超时/失败的宿主调用再返回 `{ deny }`，可能先触发外层 deadline 导致 fail-open 放行。需要远端查 Multica 做判断时，务必用本地缓存或极短超时兜底，不能裸等慢网络。

**8 个 Hook 的真实拦截力表**（✅ `PLUGIN_HOOK_SPECS` 原文）：

| Hook | 是否可拒绝 / 修改字段 | 触发与**不触发**的场景 | 对 Multica 集成的可用性 |
| --- | --- | --- | --- |
| `terminal.send` | 可 `{deny}`；可改 `text`、`enter` | `inputKind` 为 `'driving'`（CLI/插件代发）、`'orchestration'`、`'launch'` 时触发；**人在桌面/手机/配对客户端亲手敲字永远不触发**；同一终端的写入串行等待 | 适合审计/拦截脚本或 CLI 向终端注入的命令；拦不住人手敲键盘 |
| `workspace.create.before` | 可 `{deny}`；可改 `name`、`branch`、`base` | 创建 worktree 或 folder workspace 前（含 projectId、kind） | **可用**：创建 worktree 前校验 Multica 任务是否存在/已认领/配额未满（2s 内须给出结论） |
| `workspace.create.after` | **纯观察**（`result: null`），Orca 不等它完成 | 工作区已创建后（带 `workspaceId`、`path`、`branch`） | 可用于异步把 `workspaceId ↔ Multica issue` 映射写进插件私有 storage；**不能阻止创建，结果会被忽略** |
| `agent.launch.before` | 可 `{deny}`；可改 `command`、`env` | Orca 在终端里启动 agent CLI 前，**任何启动器**（新 tab、workspace create、CLI、automation、orchestration）都触发；**已保存会话的 restore 不触发** | **非常有用**：给 Orca 启动的 CLI agent 追加非 `ORCA_*` 环境变量（如注入 Multica bridge 地址/会话标识）或调整启动命令（`env` 最多 64 个变量，`ORCA_*` 名称保留禁止伪造） |
| `agent.prompt.before` | 可 `{deny}`；可改 `prompt` | Orca 向终端 agent 提交 prompt 时（launch 初始 prompt、orchestration dispatch、issue/task prompt、`orca terminal send`）；**人亲手提交的 prompt 不触发**；同一终端串行 | 可在编排/脚本下发 prompt 时自动附加 Multica issue 上下文链接或规则 |
| `agent.tool.before` | 字段上允许 `{deny}` / 改 `input`，**但仅 Claude Code 执行结果** | 只有 **Claude Code 等待并执行 deny/改 `input`**（agent 能看到拒绝原因，且用户原本该被问权限仍会被问）；**其他 agent（含 DSH）只是上报，结果被忽略**；**SSH / WSL 上的 agent 根本尚未接入此 hook** | **不能用来拦截 DSH 或 Codex 的工具调用**！别把它当跨 agent 沙箱 |
| `agent.tool.after` | **纯观察**，Orca 不等它 | 工具调用结束后 | 记录审计/更新 Multica 活动备注（仅限支持上报工具事件的 agent） |
| `editor.save.before` | 可 `{deny}`；可改 `text` | **人**在 Orca 编辑器 tab 显式保存文本文件（**autosave 不触发**；hook 执行期间的新编辑保持未保存） | 不适合用来约束 agent 写文件（agent 写文件走的是 fs 工具而非编辑器保存） |

还有两点工程事实：
- **Worker 常驻范围**：只要插件启用了（enabled），Orca 就会为声明了 hooks 或 statusBarItems 的插件**预热并常驻其 worker 进程**，直到插件被禁用（[`plugin-host-api-reference-doc.ts`](../../thirdparty/orca/src/shared/plugins/workers/plugin-host-api-reference-doc.ts) 第 143 行）。而只声明了 `events` 的插件按事件唤醒 worker（闲置可停）；纯 panel 插件则在面板请求 `plugin.request` 时才懒启动 worker。
- **与 DSH 的 PreToolUse 区别**：Orca 自己给 DSH 装的 hook 包含 `PreToolUse`（用于状态/权限事件监听），但 **Orca 插件层的 `agent.tool.before` 目前只为 Claude Code 接通阻断语义**。如果 Multica 需要在 Orca 内拦截 DSH 工具调用，正路是在 **DSH 侧**通过 DSH 插件（`ctx.tools` 拦截/包装或 DSH hook 配置）做，而不是依赖 Orca 的 `agent.tool.before`。

### 10.8 Panel / Frame 隔离与 Worker 运行时能力边界

**桌面隔离 Frame（HTML / Components 面板与自定义编辑器）**（✅ [`plugin-isolated-frames.md`](../../thirdparty/orca/docs/reference/plugin-isolated-frames.md)）：

- **载体**：Electron `<webview>`（不是共享页面的普通 `<iframe>`），partition 为 `persist:orca-plugin-<key>`（`<key>` = `sha256(publisher.id)` 前 16 位 hex），每个插件有独立渲染进程、独立 session 与持久化存储（IndexedDB/localStorage 按插件隔离）。卸载插件时清空该 partition 的全部存储与缓存。
- **Origin 与 CSP**：自定义特权 scheme `orca-plugin-frame://<key>/...`（standard、secure、支持 fetch/stream）。响应头强制 CSP：`default-src 'self'`、`connect-src 'self' data: blob:`、`frame-src 'none'`、`form-action 'none'`、`object-src 'none'`、`base-uri 'none'`，`script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'` 等。
- **网络三重封锁（这是写面板最容易踩的坑！）**：**在隔离 frame 里 `fetch('https://your-multica-server/...')` 是失败的，就算你自己在 HTML 里加 CSP 也没用**，因为网络在 session 层就被掐死了：
  1. `webRequest.onBeforeRequest` 取消一切非 `orca-plugin-frame://<key>/`、`data:`、`blob:`、`devtools:` 的请求；
  2. session `setProxy` 强制指向一个丢弃所有连接的 loopback 代理，并设置 `<-loopback>` **把 loopback 地址（127.0.0.1）也一并代理掉**——防止绕过 `webRequest` 直连本机服务（WebRTC TURN over TCP 等也走这里）；
  3. 禁 DNS prefetch（`--blink-settings=dnsPrefetchingEnabled=false`，因为 Chromium 的 DNS 预取绕过网络栈 `webRequest`）、`setWebRTCIPHandlingPolicy('disable_non_proxied_udp')`、权限请求/检查全部拒绝、下载取消、`window.open` 拒绝、跨 origin 导航取消。
  - **唯一出路**：在 frame 里通过 `plugin.request` / `orca.host.call` 让 **Worker**（或宿主）去访问外部服务，再把 JSON 结果传回 frame 渲染；或者引导用户点击链接走 `orca.shell.openExternal`。
- **防伪造与准入**：`will-attach-webview` 只放行 partition 与 `src` origin key 匹配、已安装/已启用/已同意且 main 已完成 session 配置的 guest；强制 `sandbox: true`、`contextIsolation: true`、`nodeIntegration: false`、`webSecurity`、禁弹窗、禁 `alert/confirm/prompt`（dialogs disabled）。桥接 preload 只在隔离世界给顶层 `text/html` 文档一个**一次性（用后删除）的传输句柄**，SVG/XML 或子 frame 拿不到；`userActivation` 在隔离世界读取，页面脚本伪造不了。
- **完整性保护**：每次导航（节流至多每 2s）和按窗口缓存（10s）重算插件目录文件 hash 清单；HTML/JS/CSS/JSON/SVG/WASM 必须字节 hash 与清单一致才提供——防止安装后插件目录被其他进程替换篡改。`rev=` 参数带内容 hash（开发目录用每次变更自增计数），dev watcher 改动自动 remount guest。
- **免构建 TS/TSX**：`<script type="module" src="app.tsx">` 或 `.ts/.tsx` entry 由 Orca 在共享的专用 worker thread 里用 `sucrase` 剥类型/转 JSX（`components` 面板用 `orca` JSX runtime，HTML 面板自带 React 时需用相对路径打包进来——文档提醒 HTML frame 里 JSX 要自带 runtime 或按组件面板规则用 `orca`）：单文件 ≤1 MiB、sha256 缓存转换结果、转换超 2s 杀掉重启该 worker、worker 10s 未就绪判失败，裸包名 import（除 `orca`）返回一个抛错模块（**不能 `import React from 'react'` 指望宿主提供，除非相对路径自带或走 components DSL**）。
- **浏览器客户端（Web）回退**：`orca serve` 的 Web 客户端没有 Electron `<webview>`，只能用 `srcdoc` 沙箱 iframe（opaque origin、`connect-src 'none'`），**多文件相对资产、Worker/WASM URL 加载、localStorage 持久化、隔离 origin 都不保证可用**——`plugin-isolated-frames.md:79-83` 明确说 isolated guest 配置失败时** fail closed（显示加载错误），绝不回退到不安全的 iframe**。所以如果你写的 Multica 面板要在 Web 客户端也能用，必须内联单文件脚本样式并只用 `orca` bridge 通信；若声明 `frame: "isolated"` 则只在桌面开。

**Worker 进程（`trusted-worker` 的 `main`）能力与限制**（✅ [`plugin-authoring.md`](../../thirdparty/orca/docs/reference/plugin-authoring.md) 第 157–248 行）：

- **入口契约**：ES module，**默认导出 `activate(orca)`**（`export default async function activate(orca) {}`）。命名导出 `export function activate` **不会被调用**，worker 直接启动失败！可选命名导出 `deactivate()` 在 worker 停止前调用并 await（最多 2 秒用于 flush 状态）。
- **容错与闲置回收**：主进程崩溃或被强杀时，pending/新的 `orca` 调用全部 reject `unavailable`，`deactivate` 仍会在 2s 内运行（但若是在 `activate` 尚未完成时崩溃则不跑）。**后台代码里未捕获的 Promise rejection 会导致整个 worker 退出**（哪怕还没轮到 `deactivate`），所以 worker 内必须写好 `.catch()` 兜底。worker 闲置一段时间可能被停止，下次有 command/event/panel request/hook 时再拉起。
- **Node 能力**：`.js`/`.mjs`（或 `.ts`/`.mts` 免构建加载时转译，需要 `engines.orca >=1.4.246`；**不支持 `.tsx` worker**）。支持相对 import（自动补 `.ts` / `index.ts`）和**所有 `node:` 内置模块**（`node:fs`、`node:child_process`、`node:net` 等）——因为跑的就是标准 Node 解析规则。`import type ... from 'orca/worker'` 仅类型可用，**运行时值 import `'orca/worker'` 会失败**（它只导出类型）。
- **不是沙箱（官方大字警告）**：环境变量过滤**只是不把 Orca 自己环境里的敏感 token 泄露给插件**，并不是安全沙箱——worker 以**你的用户身份**运行，能读你的文件、保存的登录态和 SSH 私钥。官方安装页也直说「A worker runs Node.js code with full access to your computer. Only approve one if you trust the publisher and source」（`plugins/overview.mdx:60`）。
- **Worker 环境变量里有什么、没什么**：
  - **被剥掉**：继承自 Orca 的 tokens、shell rc 变量、`DISPLAY`、`WAYLAND_DISPLAY` 等显示变量。所以用户在 `.zshrc` 里 export 的 `MULTICA_TOKEN` **不会自动出现在 worker `process.env` 里**！
  - **保留**：`PATH`、`HOME`、`USER`/`LOGNAME`/`USERNAME`、locale、临时目录变量、`XDG_RUNTIME_DIR`、`DBUS_SESSION_BUS_ADDRESS`、`SSH_AUTH_SOCK`（所以 git credential helper 和 ssh-agent 可用）；`NODE_EXTRA_CA_CERTS` 等 TLS trust 变量在 Orca 启动环境里有时也透传；Windows 下保留 `APPDATA`/`LOCALAPPDATA`。
  - **Orca 主动注入的便利变量**：`ORCA_USER_DATA_PATH`（当前 profile 目录）、`ORCA_CLI_COMMAND`（已安装 Orca 中 CLI 的完整路径）；Orca CLI 所在目录被放到 **`PATH` 最前面**；并设 `GIT_TERMINAL_PROMPT=0`（让 git 凭据缺失时直接失败，而不是卡住弹密码输入）。
  - **可直接 `child_process.execFile(process.env.ORCA_CLI_COMMAND || 'orca', [...])` 调 `orca` CLI**，也可用 `node:child_process` 调 `multica` CLI（需用绝对路径或处理 worker PATH 与用户 shell PATH 的差异）。
- **Worker 跑在哪台机器？—— 一个超级重要的空间错位陷阱**：
  - 官方文档第 240–248 行明确写：**worker 跑在桌面机（插件宿主所在机器）上，即使 workspace 的 agent 跑在别处**——例如 workspace 在 SSH host、在 `runtime:<environment>`（WSL distro 或配对机器）、路径在 WSL 内、或 Windows 盘但 runtime 设为 WSL。
  - 后果：远端 agent **不能**通过桌面绝对路径去访问 worker 桌面上的脚本文件，也**连不到** worker 在桌面机上开的 Unix socket/localhost 端口！
  - 因此在 `agent.launch.before` hook 或 `agent.launch` 中往远端 agent 塞本地脚本路径/本地 socket 前，**必须先查 `workspace.list` 看该 workspace 的 `hostId` 是不是 `local`（或 `null`）、`path` 是否 WSL UNC 路径（`\\wsl.localhost\`、`\\wsl$`、`//wsl.localhost/`）**；Windows `C:\` 且 runtime 设成 WSL 的工作区目前会报 `hostId: local` 但路径是 `C:\`，hook 也区分不出来（文档承认的已知限制）。做 Multica bridge 时，远端通信应走 **TCP/HTTP（可达的远端网络地址）或远端独立进程**，不能假设 Unix socket 跨机共享。

### 10.9 Panel ↔ Worker 通信预算与状态管理

- **类型化协议声明**：在共享 TS 文件里通过 `declare module 'orca' { interface PluginRequests { ... } interface PluginPanelEvents { ... } }` 声明一次输入输出类型，panel 和 worker 两侧同时获得类型检查。
- **Worker 侧**：`orca.panels.handle('todos.list', async (input, { panel, signal }) => ...)` 注册请求处理器；`orca.panels.post('todos.changed', payload, ...)`（可指定 `{ panel: id }` 发给单个面板）主动推送。
- **Panel 侧**：`plugin.request('todos.list', input, { timeoutMs })`（frame 里在 `orca.plugin` 下，components panel 从 `'orca'` import）发起调用，`plugin.on('todos.changed', cb)` 订阅推送。`plugin.request` 会自动按需拉起 worker。
- **限额（✅ `plugin-authoring.md:290-301`）**：
  - 请求输入最大 **64 KiB**，响应最大 **1 MiB**；
  - 超时默认 **30 秒**，最大可设 **120 秒**；超时时或 panel 关闭时，handler 上下文里的 `signal`（AbortSignal）会被 abort——**worker handler 必须把 signal 传给底层 `fetch(url, { signal })` 或子进程 kill**，否则会留下孤儿工作；
  - 主动推送 `post` 是 fire-and-forget：每个插件最多 **200 条 / 10 秒**，每条最大 **256 KiB**；
  - 输入输出 JSON 内最多 **10,000 个对象/数组**、嵌套深度最大 **100 层**；
  - 超出推送预算被丢弃不会抛给发送方，要去 `orca plugin logs <plugin-key>` 查原因。所以高频 Run 日志流不应该逐行 `panels.post` 刷给面板，应做**节流/合并快照 + 按需分页拉取**（这一点 `MulticaPlugin` 自己也是 `eventPollMs: 1000`、隐藏页降频到 `5000ms` 的设计，两边理念相通）。
- **面板数据与事件的正确姿势**：`agents.list` + `agent.status.changed` 事件官方建议**收到事件后重新调 `agents.list` 刷新列表，不要把事件 merge 进列表状态**——因为事件来自所有工作区，而 native chat 没有终端（`terminalId` 为 `null`）；订阅 `workspace.changed` 会立即收到一次当前焦点上下文（`plugin-authoring.md:335-342`），所以面板根本不需要 setInterval 盲轮询 Orca 本地状态。

---

## 11. 工程化、质量门禁、测试哲学与构建发布

### 11.1 静态检查与 Ratchet（棘轮）文化

Orca 仓库最鲜明的工程特色是「**把架构红线写成可执行的静态检查，并让坏指标只减不增**」：

- **Lint / Format / AST 规则**：统一用 Rust 系工具 `oxlint`、`oxfmt`（快）+ `ast-grep`（`config/sgconfig.yml`，结构模式规则如禁止 `StateCreator` 拼写、禁止裸 `react` 写法变体、flaky test 模式检测）。
- **import 与进程边界门禁**（`package.json` scripts 实证）：
  - `check:process-host-imports`（业务代码必须用 `@orca/process-host` 而非散落 `child_process`）；
  - `check:import-boundaries`（`src/main/runtime/` 禁 import `electron`、components 与 `lib/` 依赖方向：`components` 可 import `lib/`，反向禁止，少数历史遗留只准减少）；
  - `check:compat-boundary-imports`、`check:legacy-relay-fence-ratchet`（旧 relay 路径隔离）；
  - `check:daemon-protocol-crossing`、`check:daemon-protocol-bump`（daemon 协议变更必须 bump 版本且 Rust PTY host 禁出现 VT/领域词）。
- **React 与渲染性能门禁**：
  - `check:whole-hot-map-selector-ratchet`（禁止 selector 直接订阅整张高频更新的 map，防一行改动导致全列表重渲染）；
  - `check:host-list-render-ratchet`、`check:raw-tab-list-read-ratchet`、`check:layout-writer-ratchets`、`check:focus-read-ratchet`、`check:id-only-store-write-ratchet`；
  - `react-compiler-compat-ratchet` 与 `react-doctor`（自定义规则集 `oxlint-plugin-react-doctor`，限制 `no-derived-state-effect`、`no-adjust-state-on-prop-change` 等反模式）。
- **代码规模与依赖健康**：`knip` 死代码/未用导出检查 + `unused-export-ratchet` + `vague-module-name-ratchet`（禁止叫 `utils.ts`、`helpers.ts` 这种模糊模块名！新代码必须起具体名字）+ `check-max-lines-ratchet` + `dead-classes` 检查。
- **测试质量门禁**：`check:test-file-runners`（测试文件必须由指定 runner 跑）、`flaky-test-pattern-ratchet`（禁止 `setTimeout` 固定 sleep 等易抖测试写法）、reliability policy gates。
- **提交前检查收敛**：`pnpm check:changed` 一次跑完本次改动相关的所有门禁（husky pre-push 钩子强制执行，`AGENTS.md` 要求绝不 `--no-verify`）；日常开发只跑触及文件的测试与 `tc:node|tc:web|tc:cli`，全量套件交给 CI。

### 11.2 测试哲学与类型检查（和很多团队相反）

[`AGENTS.md`](../../thirdparty/orca/AGENTS.md) 第 6–25 行的规则非常直白：

1. **默认不写新测试**（包括 bug fix）——先用真实运行证明改动（通过 CDP 截屏隐藏窗口、CLI 输出或诊断脚本）。只有当你能**点名一个具体的数据丢失、安全漏洞、竞态、线协议/解析器破坏或跨平台路径 bug** 时才写；并且优先**加进已有的那个负责该行为的测试文件**，不要为新测试新建文件。
2. **明令禁止的测试**：绝不创建 `.test.tsx`；不测 UI 组件渲染细节、不测 IPC/接线胶水、不测 mock 调用次数本身、不测文案/常量/定时器时长；不写可逆的弱断言；mock 要尽量少，直接调用真实代码并硬编码期望值，且** revert 掉修复后测试必须失败**。关键用户旅程写进 `tests/e2e/golden-journeys`（Playwright Electron headless）。
3. **Runner 强制走 Bun，不是 Node**：
   - `pnpm test` 先 `build:packages`、确保 Node runtime 原生模块就绪，然后通过 `config/scripts/test-runtime/execution-policy/run-vitest.mjs` 调用**固定版本的 Bun** 并启用 transform cache 运行 vitest 配置。
   - 文档原话：「Never run raw `vitest`……it silently runs on Node」（直接敲 `npx vitest` 会静默跑在 Node 上，行为与生产/Bun 打包路径不一致）。
4. **类型检查禁裸 `tsc`**：必须用 `pnpm tc:node` / `tc:web` / `tc:cli`（内部调 `run-typecheck-projects-in-parallel.mjs` 跑增量 `bun check`），保留增量缓存；CI 还有 `windows-typecheck-parity.yml` 保证跨平台类型检查一致。
5. **测试隔离细节**：Windows 因为原生 addon 跨文件驻留会腐蚀堆而**强制每文件隔离**；其他平台若某测试单独跑能过、混跑就失败，可加 `// @orca-isolated-worker` 或 `ORCA_VITEST_ISOLATE_EVERY_FILE=1` 验证是否为状态泄漏。
6. **性能测试单列**：性能契约测试必须命名为 `*.performance.test.*`（如 `check-host-list-render-ratchet` 与 `*.performance.test.*` 配合，统计 selector 调用次数而不只是 React render 次数），由 `config/vitest.performance.config.ts` 与 `performance-contracts.yml` CI 单独把关。另有大量基准脚本：`bench:startup`、`bench:daemon-coldstart`、`bench:idle-cpu`、`bench:main-thread-jank`、`bench:worktree-refresh-churn`、`bench:terminal-multiplex-ack-pacing` 等。

### 11.3 多目标构建与发行矩阵

`package.json` scripts 展示了一套庞大的构建矩阵（均由 `config/scripts/` 下细粒度脚本编排）：

| 构建目标 | 命令 / 脚本 | 产物与验证 |
| --- | --- | --- |
| Workspace 内部包 | `build:packages` | 先构建 `@orca/process-host` 与 xterm workspace 包，生成 `dist` 与 `.d.ts`（原子 staged 替换，失败保留旧产物） |
| 桌面 Electron（main/preload/renderer） | `build:electron-vite` / `:parallel` | `electron.vite.config.ts`（15 KB 配置）；构建后跑 `verify:renderer-boot-graph` 验证 renderer 启动依赖图不含违规重模块 |
| Web 浏览器客户端 | `build:web` / `build:web-from-renderer`（`:manifest`） | 用 `config/scripts/development/web-client/project-renderer-web-client.mjs` **把桌面 renderer 源码投影成独立 Web 客户端工程**（而非维护两份 React UI），再跑 `verify-web-build` |
| 移动 Web 工作区页（手机浏览器打开） | `build:mobile-web` | `build-mobile-web-app-bundle.mjs` 打包桌面 serve 给手机浏览器用的 workspace 页面 |
| `orcad` 服务器发行物 | `build:orcad`（Node prebuilds）、`build:orcad:bun`、`build:orcad:bun-aot` | 支持模板打包 `build:orcad-template`（SSH managed server 预打包部署加速）；`smoke:orcad-terminal` / `smoke:serve-terminal` 验证真实终端链路 |
| CLI 发行物 | `build:cli`（+ `verify:cli-bin`）/ `build:cli:bun-aot` | 构建后修可执行权限并验证 bin；安装开发版 `orca-dev` 指向当前 worktree 构建，正式 `orca` 指向已安装 App，互不污染 |
| 原生助手 | `build:native`（`build-native-for-platform.mjs`） | Rust `orca-terminal-host`、`orca-sidecar`（clippy `-D warnings` + test + fuzz）；macOS Swift universal（arm64+x86_64，需完整 Xcode 而非仅 Command Line Tools）；Windows C/C++ addons（node-gyp）；Linux Wayland 剪贴板 helper（需 Docker 构建） |
| WSL guest | `build:wsl-guest` | 打包在 WSL distro 内运行的 Node 18+ 兼容小脚本（hook 转发、宿主发现；注意这些文件**禁止 import Node 24 API 或 server 代码**，见 `development.md:11`） |
| 完整桌面包 | `build:mac` / `build:mac:release`、`build:win` / `build:win:arm64`、`build:linux` | electron-builder + macOS 公证签名与 entitlements 校验（`verify:macos-entitlements`）、Windows 代码签名（SignPath / Azure twin 工作流）、AppImage |

CI（`.github/workflows/` 50+ 个 workflow 文件）按领域拆分，且有大量自建 runner 缓存预热（`ci-cache-warmup-*`、`ci-branch-cache-sweep`、`ci-typecheck-cache`）与按需 runner 调度（`ci-runner-demand`）——这是一个每天发布多个版本（README 自嘲 "we ship daily"）的极高频交付工程。

### 11.4 本地开发隔离与发行渠道细节

- **Worktree 内开发自动隔离 profile**：`pnpm dev` 在 linked Git worktree 里运行时，自动分配**独立的用户数据目录（profile）、独立 renderer 端口（从 15200 起）和独立 CDP 端口（从 9333 起）**，因此多个 agent 可以同时各自编译启动一个 Orca dev 实例而不打架（[`development.md`](../../thirdparty/orca/docs/development.md) 第 35–47 行）。
  - 主 checkout 默认共享 `orca-dev` profile，可用 `--worktree-profile` 改独立；`out/dev-instance.json` 记录当前实例的 profile/端口。
  - **密钥解密陷阱**：dev build 与已安装的正式 App **不能互相解密对方 safeStorage 加密的密钥**（`development.md:49`）——所以从正式 profile seed 到 dev profile 时需要重新登录部分账号或指定 `--seed-from=orca-dev`。
  - 被删掉的 worktree 如果还有 dev 进程在用 profile，Orca 不会误删；没有进程用后下次 `pnpm dev` 可能自动清理孤儿 dev profile。
- **后台运行不抢用户焦点**：`ORCA_BACKGROUND_LAUNCH=1` 是 Orca `AGENTS.md` 的第一条铁律——跑测试和 agent 拉起的应用绝不 `show()` / `focus()` / `bringToFront()`，只用隐藏 renderer 的 CDP 截图验证。同时 `pnpm fixtures:shot <id>` 可以不起 Electron 直接给展示型组件 fixture 截图。
- **安装渠道与命名冲突**：
  - macOS：`brew install --cask stablyai/orca/orca`（README 特别警告**裸 `brew install --cask orca` 是一个无关的 Plotly `orca` 软件**，千万别装错）；RC 渠道 `stablyai/orca/orca@rc`（与 stable 冲突需先卸）。
  - Linux：AppImage / deb 等，CLI 名 `orca-ide`；AUR `stably-orca-bin`。
  - Windows：`.exe` 安装包，支持 arm64 构建脚本。
- **本地优先与可选云账号**：Orca 默认 local-first、不强制登录（[`managed-configuration.mdx`](../../thirdparty/orca/docs/site/content/docs/managed-configuration.mdx)）。遥测是 pseudonymous（伪匿名随机安装/会话 ID，PostHog US 端点），设计上**排除文件内容、prompt、agent 回复、终端输出、仓库名、分支名、URL 与完整路径**（[`telemetry.mdx`](../../thirdparty/orca/docs/site/content/docs/telemetry.mdx) 第 12–18 行）；可用 Settings → Privacy、`DO_NOT_TRACK=1` 或 `ORCA_TELEMETRY_DISABLED=1` 关闭，CI 环境自动关。
- **企业 MDM 托管**：支持 macOS plist（`/Library/Managed Preferences/com.stablyai.orca.plist`）、Windows 注册表策略（`HKLM\SOFTWARE\Policies\StablyAI\Orca`）、Linux `/etc/orca/managed-policy.json`（要求 `root:root` `0644` 非符号链接）：可强制 `requireSignIn`、限定 `allowedOrgIds`（企业组织）、`ssoDomainHint`、`offlineGraceHours`（默认 72h）、`disableTelemetry`。**Fail-closed**：策略文件存在但损坏/是符号链接/不可读时直接锁死报策略错误，不回落为非托管模式；托管策略生效时忽略 `ORCA_CLOUD_*` 环境覆盖，并在不合规期间同时封锁桌面 shell、直接 PTY IPC 以及非认证 `orcad`/CLI RPC（`managed-configuration.mdx:32-36`）。插件市场也有企业集中管理 catalog 机制（`docs/plugins/catalogs`）。

---

## 第二部分：Multica 上游与本仓 MulticaPlugin 架构解析

## 12. 先厘清三套系统：上游 Multica、MulticaPlugin 与 Orca

讨论「Orca 如何与 Multica 搭配」时，**最容易犯的第一个错误就是把「Multica」当成同一个软件**。当前仓库里其实存在三套状态互不连通的系统：

| 系统 | 代码位置 | 任务与状态真源 | Agent 执行方式 | 与 DSH 的关系 | 许可证 |
| --- | --- | --- | --- | --- | --- |
| **上游 Multica**（团队平台） | [`thirdparty/multica/`](../../thirdparty/multica/)（只读留档） | **Go Server + PostgreSQL**（Redis 可选）；Web/Desktop/Mobile/CLI/MCP/REST/WS 客户端共享同一后端 | 独立 Go 进程 `multica daemon`（跑在本机或任意远端服务器上）向 server 注册并 claim 任务，再 spawn 31 类 provider CLI | 上游支持 `dsh` provider：spawn `dsh --profile multica --stdio`（私有 v1 JSONL 协议，**非 ACP**），需预装独立 bundle `@multica-ai/dsh-runtime` | Multica License |
| **本仓 `MulticaPlugin`**（DSH 内嵌工作台） | [`MulticaPlugin/`](../../MulticaPlugin/)（`dsh-multica-plugin@0.11.0`） | **DSH Host 进程内的 TypeScript 服务 + 本地 SQLite `state.sqlite3`**；**不内嵌、不启动、也不连接上游 Go Server/daemon** | Host 进程内的 `RunScheduler` + `AgentSupervisor` 直接 spawn 本机 5 种 provider CLI（claude、codex、agy、kimi、dsh） | **本身就是 DSH Bundle 插件**（Host + Client）：给当前 DSH 会话提供 6 个 `multica_*` 工具，并在面板里展示移植自上游的 UI | Multica License |
| **Orca**（并行 Agent ADE） | [`thirdparty/orca/`](../../thirdparty/orca/)（只读留档） | Orca 本地 profile SQLite + 领域库（Electron main / Backend / `orcad` 内的 Runtime） | 本机 / SSH host / 远端 Orca Server / 云 VM 上的 PTY 终端（如 `dsh-tui`）或结构化会话（如 `dsh --profile acp`） | 原生支持 `dsh`（终端 + 结构化 Chat + Bots），把 DSH 当「被驱动的交互 Agent」 | MIT |

**核心推论（✅ 由代码结构直接推出）**：
1. **`MulticaPlugin` 里创建的任务，不会出现在上游 Multica 的 Web 看板或 `multica` CLI 里，反之亦然**——前者在 `$DSH_HOME/plugins/dsh-multica-plugin/state.sqlite3`，后者在 PostgreSQL，两者之间没有任何同步链路（`MulticaConfig` 里连外部 server URL 字段都没有，见 [`config.ts`](../../MulticaPlugin/src/host/config.ts) 第 6–28 行）。
2. **`dsh-multica-bridge`（MulticaPlugin 的子进程回调命令）不能跨系统使用**：它要求环境变量 `DSH_MULTICA_BRIDGE_SOCKET`、`DSH_MULTICA_BRIDGE_TOKEN`、`DSH_MULTICA_RUN_ID`、`DSH_MULTICA_WORKSPACE_ID` 齐全（`src/host/agent/bridge/cli.ts` 第 16–20 行）。只有 `MulticaPlugin` 自己拉起的非 chat 子 Run 进程才有这些 env；你在 Orca 终端里手动跑 `dsh-multica-bridge` 只会报环境不完整错误。
3. 因此：**先决定你要的是「上游团队 Multica」还是「DSH 里的本地 MulticaPlugin」**，再选下面的搭配方案。两者面向的协作半径完全不同。

### 12.1 许可证与二次开发边界（动手写集成前必读）

| 对比项 | Orca | Multica（上游与本仓 MulticaPlugin 相同） |
| --- | --- | --- |
| 许可证 | **MIT License**（Copyright (c) 2026 Lovecast Inc.，[`LICENSE`](../../thirdparty/orca/LICENSE) 第 1–3 行） | **Multica License**：由 Part I 附加条件 + Part II 完整 Apache License 2.0 正文组成，冲突时按整体条款理解且 **Part I 优先**（[`thirdparty/multica/LICENSE`](../../thirdparty/multica/LICENSE) 第 1–13、104–116 行）；Producer 为 **Index Labs (Hong Kong) Limited**（第 19–22 行） |
| 托管 / 商业嵌入（1(a)，`LICENSE:28-51`） | MIT 无此类限制 | 未获商业许可时，不得用 Multica 源码向第三方提供托管服务，也不得把 Multica 作为组件嵌入向第三方销售/许可/商业分发的产品或服务；**即使免费、无广告、无付费层，面向组织外用户的公开实例也需商业许可**。**单一组织内部使用（含多个 workspace）不需要商业许可**（第 42–43 行）。公开 fork 源码本身不算托管服务，但接收者不因此获得托管运营权 |
| UI 品牌与版权（1(b)，`LICENSE:53-75`） | 保留 MIT 版权与许可声明即可 | 受保护 UI 明确包括派生自 `apps/web/`、`apps/desktop/`、`apps/mobile/`、`packages/views/`、`packages/ui/` 的组件，**「修改、移动、重命名、抽取到另一个包或仓库」仍然覆盖**（第 58–70 行）——这正是 `MulticaPlugin` 复制了 `packages/views` 后整体适用 Multica License 的原因。无书面 branding waiver 不得移除/修改 Multica Logo、产品名、UI 中的版权与归属信息（注意：`MulticaPlugin` 当前桌面/网页界面常驻版权行即因此要求，`README.md:18`）。仅运行 server/daemon/CLI 而不含 Multica UI 时不适用 1(b)，但仍受 1(c) 约束 |
| 非界面使用署名（1(c)，`LICENSE:77-83`） | 同上 | 再分发或运营基于 backend/daemon/CLI 且无 Multica UI 的产品/服务时，必须保留源码及 NOTICE 中的版权/专利/商标/归属声明，并**在面向用户的文档中声明基于 Multica 构建并附 `https://github.com/multica-ai/multica` 链接** |
| Waiver 关系与 EE 目录 | — | 1(b) 的 branding waiver **不等于**商业许可，反之亦然（`LICENSE:85-91`）。`server/ee/` 与 `packages/ee/` 不适用根许可证，另有 `Multica EE License — Interim Terms`（`server/ee/LICENSE:1-9`），且**不属于 `MulticaPlugin` 拷贝范围** |

**对集成方案的直接影响（✅ 许可证条款的保守解读，非法律意见）**：
- **写 Orca 插件通过 HTTP REST / MCP / CLI 调用一个你组织内部正在使用的 Multica 服务**：属于接口级互操作，不复制 Multica 的 UI 或源码进你的插件，你的 Orca 插件代码本身可以保持自己的许可证（如 MIT）；但你运营的 Multica 服务必须遵守 1(a)（内部自用豁免，对外公开托管需授权），调用时也不应去除 Multica 原生界面的归属信息。
- **如果把上游 Multica 的 `packages/views` / `packages/ui` 代码拷进 Orca 插件面板**：就会形成 Multica 衍生 UI，受 1(b) 约束——必须保留 Multica 产品名/Logo/版权归属，且**不能简单按 MIT 对外分发**，商业嵌入或对外托管前要确认商业许可。因此本文第 18 节方案 F 建议 Orca 插件面板**自己画简洁视图或走通用组件**，不直接拷贝上游 `packages/views`。
- 在 `MulticaPlugin` 面板里看到的界面由上游 `packages/views` 派生，而它的任务数据在本地 SQLite——如果你希望外部团队也看到同一份任务，应把数据放到上游 Multica server，或自建同步桥并评估 1(a)。

---

## 13. 上游 Multica（`thirdparty/multica`）架构与代码

### 13.1 整体架构与包边界

留档信息（✅）：HEAD `424f961ff6a134ef031f9fdf62e6206bfdcd28db`（`git describe` 为 `v0.17.2-18-g424f961ff`，2026-12-23），根 `package.json` 为 `multica@0.2.0`（private），`apps/web` 与 `apps/desktop` 包版本为 `0.17.2`，`apps/mobile` 为 `0.1.0`；Go module 为 `github.com/multica-ai/multica/server`（`go 1.26.9`）。

```mermaid
flowchart TB
  subgraph clients["客户端（共享工作区数据）"]
    web["Web：Next.js（apps/web）"]
    desk["Desktop：Electron（apps/desktop）"]
    mob["Mobile：Expo RN（apps/mobile）"]
    cli["multica CLI（Go cobra）<br/>--output json"]
    mcpc["外部 Agent 的 MCP 客户端<br/>POST /mcp 或 stdio multica mcp"]
  end

  subgraph server["Multica Server（Go chi v5，默认 127.0.0.1:8080）"]
    api["REST /api/*（sqlc → Postgres）"]
    ws["Realtime Hub：GET /ws<br/>issue:* / task:* / comment:*"]
    mcp["Public MCP：POST /mcp（JSON 响应）"]
    pub["Webhook 入口<br/>/api/webhooks/autopilots/{token}"]
    sched["Scheduler / Autopilot / Wakeup / Workflow"]
    dws["Daemon Hub：/api/daemon/ws"]
  end

  pg[("PostgreSQL pgvector:pg17<br/>必需")]
  redis[("Redis<br/>可选：PAT 缓存 / 跨实例 relay / 配额")]
  collab["可选 Collab 文档协同服务<br/>/collab WS 代理（8095/8096）"]

  subgraph runtimes["运行时机器（本机或同事共享的服务器）"]
    daemon["multica daemon（Go）<br/>health 127.0.0.1:19514"]
    repo["repocache bare 缓存（.repos）<br/>+ 按需 worktree 检出"]
    prov["Provider 子进程<br/>claude / codex / dsh --stdio / ..."]
    daemon --> repo --> prov
  end

  web & desk & mob & cli --> api
  web & desk --> ws
  mcpc --> mcp
  ext["外部 GitHub / 脚本 / 自动化"] --> pub
  api & sched & mcp & pub & dws --> pg
  api & ws & dws -.-> redis
  web -. "/collab" .-> collab
  daemon <--> |"register / heartbeat / claim / progress / messages / complete"| dws
```

要点（✅ 代码与配置实证）：

- **Server**：入口 `server/cmd/server`，路由集中在 `server/cmd/server/router.go`（约 3,526 行，chi v5）。数据库访问用 sqlc 生成（`server/sqlc.yaml`、`server/pkg/db/generated/`），迁移在 `server/migrations/`。仓库硬规则：**迁移禁止外键（FOREIGN KEY）与级联删除（ON DELETE CASCADE）**，由专门测试 `no_foreign_keys_test.go` 扫描 DDL 强制执行；数据完整性靠应用层事务、索引与清理任务保证。由于无外键兜底，行锁顺序有严格契约（如 `AGENTS.md` MUL-9501：任务入队先锁 `agent`，再由 `lock_task_owner_rows` 对 `workspace`、`issue`、`agent_runtime` 取 `FOR KEY SHARE`，反序锁 `agent_runtime` 路径必须改用 `FOR NO KEY UPDATE` 防止死锁）。
- **PostgreSQL 必需、Redis 可选**：默认数据库是 `pgvector/pgvector:pg17`（`docker-compose.yml:3-12`，本地绑 `127.0.0.1:5432`）。`REDIS_URL` 默认为空（`docker-compose.selfhost.yml`）：未配置时 API 限流回退为**有界的进程内 per-IP 限流器**，配置 Redis 时限流器故障反而 **fail-closed 返回 503**（`router.go:1775-1778`）；Redis 还用于 PAT 缓存（key 前缀 `mul:auth:pat:v4:`）、跨实例 realtime 事件 relay（`server/internal/realtime/redis_relay.go:62`）和按小时 API 配额。
- **Daemon 独立部署**：Go 代码在 `server/internal/daemon/`（子包 `execenv/`、`repocache/`、`worktreemat/`、`localenv/`、`processtree/`），通过 `multica daemon` 子命令运行，health 监听 **`127.0.0.1:19514`**（`config.go:71`、`health.go:296`）。
- **前端与 packages 边界**：
  - `packages/core`（类型、TanStack Query queries/mutations、Zustand stores、API schema）、`packages/ui`（基础组件）、`packages/views`（Web/Desktop 共享业务视图）、`packages/plugin-sdk`；依赖方向 **`views -> core + ui`**（`core` 与 `ui` 互不依赖），`apps/mobile` 只从 `@multica/core` 引入类型与纯工具子路径（ESLint 强制）。
  - 状态纪律（`thirdparty/multica/AGENTS.md`）：**TanStack Query 拥有服务端状态，Zustand 只拥有客户端状态**（过滤器、草稿、弹窗、tab 布局），绝不持久化 server data；WebSocket 事件只 patch 或 invalidate Query cache；字段级乐观更新必须带快照+回滚+settle 失效，**实体创建/删除不做乐观操作**；所有服务端 JSON 用宽松 zod schema + `parseWithFallback` 解析（因为已安装的桌面客户端可能比后端版本旧），绝不裸 `as T`。这套纪律与 Orca 的「禁订阅整张热 map」一样，都是大型 React 多客户端应用的实战经验。

### 13.2 Go Daemon：接任务、认领防重与生命周期参数

- **双通道接入与认领**（✅ 代码）：
  - 生命周期：`POST /api/daemon/register`、`/deregister`、`/heartbeat`（`router.go:1872-1874`）；WS 控制连接 `GET /api/daemon/ws?runtime_ids=...`（`wakeup.go:556`、`router.go:1875`）。
  - Claim 优先级：先走 WS RPC `tasks.claim`（`wsrpc.go:38-50`），失败时回退 HTTP `POST /api/daemon/tasks/claim` 批量认领（`client.go:345-375`），并兼容旧路由 `/runtimes/{id}/tasks/claim`。
  - **防双认领关键细节**：如果 WS 请求帧已经发出但连接断开导致结果不确定（`errWSRPCUncertain`），**禁止立即改用 HTTP 重新认领同一批任务**（`wsrpc.go:20-24`）——因为服务端可能已经处理了第一次 claim，盲目重发会把同一任务派给两个进程。这与 Orca CLI 的「只有 `isRequestUnsent` 才自动重试」是完全一致的思想。
  - 默认节奏：普通轮询 `30s`，WS 健康时兜底轮询上限 `3min`（带向下抖动），心跳 `15s`（`config.go:25-30`）。
  - 超时与看门狗：默认任务执行**无硬墙钟超时**（`DefaultAgentTimeout = 0`），只有**空闲看门狗默认 2 小时**（`MULTICA_AGENT_IDLE_WATCHDOG` 可调，`config.go:31-65`）。
  - 并发与垃圾回收默认（`config.go:72-86`）：单机最大并发任务 **`20`**（代码 `DefaultMaxConcurrentTasks = 20`；文档称每智能体默认 `6`）；GC 间隔 `2h`，任务环境 TTL `24h`、已完成任务 TTL `14d`、裸仓缓存 TTL `30d`、软磁盘上限 `50 GiB`、git clone 默认 `--filter=blob:none` 部分克隆省空间。

### 13.3 上游工作目录、仓库检出与隔离：和直觉不同的「按需检出」

上游 Go daemon 的目录模型（✅）：

1. **环境根目录（env root）**：根目录 `WorkspacesRoot` 默认 `$HOME/multica_workspaces`（命名 profile 为 `multica_workspaces_<profile>`，`MULTICA_WORKSPACES_ROOT` 可覆盖，`config.go:151,833-851`）。每个任务的环境根由 `PredictRootDir` 计算为 `<WorkspacesRoot>/<可读workspace前缀-短id>/<可读issue或task前缀-短id>`（每段上限 24 字符，`execenv/execenv.go:441-479`），工作目录固定为其下 `workdir/`（`daemon.go:8298-8300` 强校验路径相对 root 恰好 3 段且第 3 段为 `workdir`）。
2. **代码不是建任务时就克隆好，而是按需检出**：`execenv` 包首行注释明确写着 `Repositories are checked out on demand by the agent via multica repo checkout`（`execenv.go:1-4`）。即 daemon 先准备好干净的环境目录与 runtime brief，**agent 在执行过程中根据 brief 指令自己跑 `multica repo checkout <url> [--ref ...] [--fresh]`**（也可预配置时检出），可以保留未提交或未推送的工作。
3. **共享 bare 缓存 `repocache`**：在 `<WorkspacesRoot>/.repos` 维护共享 bare 仓库（`gc.go:26`、`repocache/cache.go:232`）。`Cache.CreateWorktree`（`cache.go:1069,1077`）用 `git worktree add -b` 建独立 worktree，**分支名为 `agent/<sanitizeName(agentName)>/<taskKey(taskID)>`**（重名追加时间戳后缀，`cache.go:1184,1937`），支持 sparse checkout 与把分支 refs 迁到 `refs/remotes/origin/*` 避免 git worktree 锁分支冲突（`cache.go:789-793`）。
   - 因为缓存是**独立的 bare 目录 `.repos`**，上游从这个缓存检出的 worktree 挂在 `.repos` 的 git 元数据下，与用户本地主 checkout 的 `.git` 对象库不直接共享（推代码走 remote）。这点和 `MulticaPlugin` 直接在用户主仓库 `.git` 上 `git worktree add` 不同！
4. **跨轮工作目录复用**：`shouldReusePriorWorkdir`（`daemon.go:8273-8327`）在同 agent 的后续 issue/chat/doc 任务且带 `PriorWorkDir` 时复用旧 env root：要求 realpath 后仍在 `WorkspacesRoot` 内、符合 3 段 `workdir` 形状、带 `ManagedEnvProvenance` 且 workspace/agent 匹配、非 local worktree、任务 context marker 匹配；随后用文件锁 `lockReusablePriorEnvRoot` 锁住（`daemon.go:8902`），并通过 `PrepareParams.ReuseEnvRoot` **保持 cwd 绝对路径不变**，以便 CLI agent 按 cwd 恢复自己的 session（`execenv.go:56-62`）。
5. **项目资源 `local_directory`（用户指定已有本地目录）**：
   - 绑定字段为 `local_path`、`daemon_id`、`execution_mode`（`daemon/local_directory.go:15-38`）——**注意绑定 `daemon_id`，换另一台机器的 daemon 用不了别人注册的本地路径**。
   - `execution_mode` 只有两种：`'in_place'`（空值也视为它；直接指向 `LocalWorkDir` 原目录改文件，daemon 仍在外层 envRoot 存日志/元数据，按 `realpath` 路径互斥锁串行同目录任务）和 `'worktree'`（`LocalWorktree`：在用户仓库上为任务在 envRoot 内建独立 git worktree 分支交付，可并发、跳过路径互斥锁）（`execenv.go:95-109`、`local_directory.go:21-28,44-59`）。
   - **安全细节**：无法识别的 `execution_mode` 直接报错失败，**绝不静默退回 `in_place`**（`local_directory.go:81-101`）。上游代码中**没有** `workdirMode: 'auto'` 字段，`auto` 是本仓 `MulticaPlugin` 自己新增的扩展。
6. **`worktreemat`（忽略文件物化层）**：新 worktree 建好后，把 gitignored 的文件/目录（典型如 `node_modules`）物化进去。读取目标 worktree 内的 `.multica/worktree.toml` 和 `.worktreeinclude`（`worktreemat/materialize.go:24-44,74`），条目类型支持 **`cow`**（写时复制克隆，优先 CoW clone，不支持或超预算时有有界 copy 回退）与 **`shared`**（显式符号链接），并写清单 `multica_worktree_links.json`（`materialize.go:19-80`）。

⚠️ **与 Orca 共用同一个仓库时的 `.worktreeinclude` 交叉读取陷阱**：Orca 和 Multica `worktreemat` **都认 `.worktreeinclude` 这个文件名**，但语义不同：
- Orca 的 `.worktreeinclude` 表示「**私有拷贝**」（绝不链接，普通拷贝 2 GiB 预算），且读的是**主 checkout** 里的文件（第 4.3 节）；
- 上游 Multica `worktreemat` 读的是**目标 worktree 里**的 `.worktreeinclude` 并结合 `.multica/worktree.toml` 决定 `cow`/`shared`。
如果团队同时用两者，建议 `.worktreeinclude` 只放 `.env`、`.env.local` 等小体积配置；大的依赖目录（如 `node_modules`）不要塞 `.worktreeinclude`（Orca 会尝试拷贝 2 GiB 预算），而是 Orca 用 `orca.yaml` `worktree.sharedDirectories` 链接、Multica 用 `.multica/worktree.toml` 声明 `cow` 或 setup 脚本安装。

### 13.4 上游 Provider 体系与 `dsh` 后端协议细节

- **Provider 全集**：`SupportedTypes` 共 **31 个** key（`server/pkg/agent/agent.go:516-548`）：
  `claude`、`codebuddy`、`codex`、`copilot`、`opencode`、`codearts`、`deveco`、`openclaw`、`hermes`、`pi`、`cursor`、`kimi`、`reasonix`、`dsh`、`kiro`、`antigravity`、`qoder`、`qoderclicn`、`traecli`、`grok`、`qwen`、`qwenpaw`、`droid`、`amp`、`mcode`、`muse`、`dim`、`devin`、`zeroclaw`、`museapp`、`zcode`；另有衍生 runtime 标识 `omp`（`ProtocolFamily: "pi"`，`builtin_runtimes.go:86-100`）。
- **启动协议骨架**（`launchHeaders`，`agent.go:690-722`）：claude/codebuddy/cursor/droid/amp 等用 `stream-json`，codex/zcode 用 `app-server`，kimi/kiro/hermes/qwenpaw/devin 等用 `acp`，opencode/qwen/copilot 等用 `run -p` JSON 模式，而 **`dsh` 用独立的 `dsh --profile multica (stdio)` 私有 JSONL 协议**。

#### `dsh` 后端（`server/pkg/agent/dsh.go`）硬事实：

1. **Provider key 是 `dsh`**（没有叫 `deepseek` 的 key）：在 `SupportedTypes`（`agent.go:530`）与 `New()`（`case "dsh": return &dshBackend{...}`，第 635–636 行）中注册，数据库迁移 `313_runtime_profile_add_dsh.up.sql` 把它加入 `protocol_family` 约束白名单。自动探测顺序为环境变量 `MULTICA_DSH_PATH` → PATH 中的 `dsh`（也查找 DSH Desktop 生成的 CLI shim），默认模型覆盖 env `MULTICA_DSH_MODEL`。
2. **协议不是 ACP**：`dshBackend` 注释明确写「intentionally independent of ACP: DSH owns the agent loop, session store, model catalog, tools, and MCP clients」（`dsh.go:28-31`）。
   - 启动 argv：**`dsh --profile multica --stdio`**（固定 `--profile multica`，`dsh.go:19,119-121,208-226`）。
   - 线协议：**Multica 私有版本化 JSONL（`v: 1`，`DshProtocolVersion = 1`）**。
   - 输入帧：
     - `execute`：`{ v: 1, type: 'execute', request_id, cwd, prompt, resume_session_id?, model?: { provider, id, reasoning_effort? }, reasoning_effort?, mcp_servers }`；
     - `cancel`：`{ v: 1, type: 'cancel', request_id }`。
   - 输出帧：`ready`（必须 `runtime == "dsh"` 才视为就绪）、`session`、`text`、`thinking`、`tool_call`、`tool_result`、`usage`、`protocol_error`、`result`（含 `status`、`output`、`error`、`session_id`、`resume_rejected`）。
   - 模型 ID 必须写成 **`provider/model`**（两段 URI 解码后非空，`dsh.go:123-147`）；模型目录通过 `dsh --profile multica --list-models` 读取 `models` 帧获得。
3. **硬前置：`multica` profile 必须装 `@multica-ai/dsh-runtime`**（最容易卡住新手的一步）：
   - 裸装官方 `dsh` **不带** `--stdio` / `--probe` 这套 Multica v1 JSONL 协议服务（那是由独立 bundle 提供的）。判定规则：`<DSH_HOME>/profiles/multica/package.json` 的 `dsh.profile.bundles` 数组必须包含 **`"@multica-ai/dsh-runtime"`**；若只含旧的 `"dsh-profile-multica"` 则判为需迁移（`needs-migration`）（`server/internal/daemon/dsh_profile.go:22-29,59-65,117-145`）。
   - **截至本留档 commit，该 bundle 尚未发布到公共 npm registry**（代码注释与官方文档 `install-agent-runtime.zh.mdx:122-124` 均指向 issue `multica#6936`），源码在外部独立仓库 **`https://github.com/multica-ai/dsh-multica-runtime`**。自托管团队需自行 clone 构建目录或 `npm pack` 成 tarball，然后执行 `dsh plugin --profile multica add <目录或tarball>`。
   - **默认绝不自动碰用户的 DSH 安装**：daemon 只有设置了环境变量 `MULTICA_DSH_PROFILE_BUNDLE`（逗号分隔候选 spec）时才会执行 `dsh plugin --profile multica add <candidate>`（`dsh_profile.go:33-45,170-184`）；DSH Desktop 把 pnpm 藏在私有目录，daemon 安装时会用 `MULTICA_DSH_PLUGIN_PATH` / 桌面 `runtime-commands` 目录补 PATH（第 47–53、191–200 行）。
   - Runtime 上线门禁：daemon 只有在 `dsh --profile multica --probe` 成功（输出合法 probe 帧）后才注册 DeepSeek Harness runtime 为可用（`install-agent-runtime.zh.mdx:138`、`agents_probe_dsh_test.go:177`）。
   - **Session 持久化重定向**：上游 daemon 给 dsh 子进程额外设置 `MULTICA_DSH_SESSION_ROOT=<profileDir>/dsh-sessions/<runtimeID>/<agentID>` 和 `DSH_TELEMETRY_DISABLED=1`（`daemon.go:10912-10919,13706-13727`），注释说明「Credentials and the user's DSH profile remain in the ordinary DSH_HOME; only session persistence is redirected」——即模型凭证和 profile 仍读普通 `DSH_HOME`，但会话记录被隔离到 Multica 专用目录，**不会和你日常在 DSH Desktop 里的聊天历史混在一起**。

4. **Resume / Steer / Cancel / MCP / Skills / Env 汇总**：
   - **Resume**：`execute` 帧传 `resume_session_id`，响应 `result` 解析 `session_id` 与 `resume_rejected`；通用抽象层还有 `ResumeExpected` / `FreshFallbackPrompt` 处理 resume 被拒后新会话的连续性提示（`agent.go:99-126`）。
   - **Steer（运行中追加指导）**：上游有 task supplement 机制（`/api/daemon/tasks/{id}/supplements/claim` 与 `/ack`），但 `SupportsTaskSupplement(provider, version)` 支持列表（`server/pkg/agent/version.go:134-179`）只含 `pi>=1.4.0`、`codex>=0.100.0`（`turn/steer`）、`claude>=2.1.110`（PreToolUse hook additionalContext）、`grok>=1.0.14`、`kiro>=2.33.0`、`opencode>=2.2.7`、`antigravity>=1.4.8`、`cursor>=2026.10.14`、`hermes>=0.22.3`、`mcode>=0.7.4`；**`dsh` 落到 `default: return false`（`version.go:180-181`）**。所以上游 Multica **不能对正在运行中的 dsh turn 实时 steer**，新评论/补充只能等当前 run 结束后走 wakeup/下一次 run（代码里有 `cmd_issue_comment_steer.go` 负责 issue comment 的排队/steer 策略入口，但 provider 层 dsh 不支持 supplement）。
   - **Cancel（dsh）阶梯停机**：写 `cancel` JSON 帧 → 等 `dshCancelGrace = 3s` → 向进程组发 SIGTERM → 再等 `dshTerminateGrace = 2s` → 最后 SIGKILL 并关 stdout（`dsh.go:24-25,280-299`），并向 server 回报 `/api/daemon/tasks/{id}/cancel-ack` 与 `/process-cleanup-confirmed`。
   - **MCP 下发**：`buildDshMCPServers` 把 `McpConfig` 转成 `mcp_servers` 放进 `execute` 帧，支持 **`stdio`（command/args/env）** 和 **`streamable-http`（url/headers）**，**明确拒绝 `sse` 类型**并报错 `the DSH runtime supports stdio and streamable HTTP only`（`dsh.go:149-184,259`）。MCP 来源还包括 agent 保存的 `mcp_config`、工作区 MCP 库 `/api/workspaces/{id}/mcp-servers` 及 Managed/Remote MCP broker（`server/internal/daemon/managed_mcp.go`、`remote_mcp_broker.go`）。
   - **Skills 与 Brief**：项目级 skills 写到 `<workDir>/.dsh/skills`（注释说明 DSH 同时扫 `.dsh/skills` 与 `.agents/skills`，这里优先放品牌目录，`execenv/context.go:411-414`）；用户级本地 skills 目录为 `$DSH_HOME/skills`（`local_skills.go:194-199`）；Runtime brief 写入 `<workDir>/AGENTS.md`（用标记块保留用户原有内容，`runtime_config.go:190,201,242-243`）。
   - **Env 注入**：`MULTICA_TOKEN`（任务级 **`mat_...`** token，claim 时 server 签发，绑定单一 workspace 与任务）、`MULTICA_SERVER_URL`、`MULTICA_WORKSPACE_ID`（`agent.go:139-152`），以及 **`MULTICA_CLI_PATH`**（`multica` 二进制绝对路径，并把其目录前置到子进程 `PATH` 防止 login shell 重排 PATH 后找不到 CLI，`task_cli.go:9-18`）。

### 13.5 上游的 Agent 交付哲学：「不调 CLI 评论，用户就看不到你的结果」

上游 Multica 让子进程 agent 回调平台**默认靠 shell 执行 `multica` CLI（Bash 工具），而不是预置一套 MCP 工具**（`execute` 的 `mcp_servers` 只来自用户配置的 `opts.McpConfig`）。Runtime brief 里写得非常硬（`execenv/runtime_config_sections.go:534-555,1031-1033`）：

- 读任务：`multica issue get <id> --compact --output json`、`multica issue comment list <issue-id> ... --output json`、`multica issue children <id>`；
- **交付结果（强制通道）**：`multica issue comment add <issue-id> --content-file <path>`——brief 原话：`Your results are only visible to the user if posted via this CLI call; text in your terminal or run logs is NOT delivered`（**只有把结果通过这条 CLI 发成评论，用户才能看到；终端里的文字或运行日志不会交付**）。长文本强制先写进工作目录内的文件再用 `--content-file` 传（避免命令行参数长度/转义问题）；
- 改状态与协作：`multica issue status <id> in_review`（交付后转 `in_review`）、`multica issue create/update/assign`（`assign` 给 agent 可触发新 run）、`multica issue children` / 子任务分派；
- **挂起唤醒（Wakeup）而不是留悬空后台进程**：`multica issue wakeup create|list|get|update|disable|trigger|delete|runs|events` 与 `multica chat wakeup create --until-issue ...`——让 agent 提交阶段性回复后挂起，等条件满足时由平台再拉起新 run，避免后台进程一直不退出导致 run 无法终止（`runtime_config_sections.go:88-98,542,940`）；
- 其他：`multica repo checkout <url>`、`multica doc list|search|get|edit|...`、`multica chat history|search`。

**这与 `MulticaPlugin` 和 Orca 形成鲜明反差**（下一节与第 15 节详细对比）：上游是「**日志归日志、交付归评论，状态由 agent 显式推进**」；`MulticaPlugin` 是「**Host 自动把进程最终 output 写为评论并置 `in_review`**」；Orca 则是「**产出落在本地 worktree diff / 分支 / PR 与 Orca 会话里，交给人在工作台审查**」。跨系统协作时如果不理解这三种交付契约，就会出现「Orca 里代码改完了，Multica 任务里却空无一字」或「两边都以为对方会改状态」的断层。

### 13.6 上游对外接口全表：REST、凭证、WS、CLI、MCP、Webhook、工作区插件

#### A. REST API 与鉴权凭证分流（极易混淆，务必看表）

入口默认 `8080`（selfhost compose 映射 `127.0.0.1:${BACKEND_PORT:-8080}:8080`），健康检查 `GET /health`、`/readyz`、`/healthz`。

| 凭证 | 前缀与形态 | 从哪获得 | 能做什么 / **不能做什么** |
| --- | --- | --- | --- |
| **个人访问令牌（PAT）** | `mul_` + 40 个 hex 字符（`auth/jwt.go:60-66`） | `/api/tokens` 创建或 Web 设置 | 用户级 API 访问；带 scope（如 `full`、`mcp:read`、`mcp:write`）和可选 workspace 锁定（`w` 字段）。**注意：带 `mcp:read` 等 MCP-only scope 的 PAT 会被普通 REST API 拒绝**（`TestAuth_RejectsMCPScopedPATOnRESTAPI`）；反过来调 `/mcp` 需要 PAT 通过 `PATAllowsMCPRead`（写工具还需写权限） |
| **任务令牌（Task Token）** | `mat_...`（`auth/jwt.go:79-88`） | daemon 成功 claim 任务时由 server 下发 | 注入该任务子进程的 `MULTICA_TOKEN`，用于回写当前任务评论/状态等。**权限最窄**：绑定任务与单一 workspace，不能访问成员邀请、账号自改、他人 agent 配置等路由，**也不能调用 `/mcp`**（401）；任务结束后失效 |
| **MCP OAuth Token** | `moa_` access / `mor_` refresh（`mcpoauth/service.go:41-42`） | MCP OAuth 授权流（`/mcp` 返回 RFC 9728 `WWW-Authenticate` 挑战与元数据/DCR/token 端点） | 专门用于 `/mcp` 端点 |
| **插件令牌** | `mpi_` 安装令牌 / `mpc_` 回调令牌（`plugin_token.go:36-37`） | 工作区插件安装/回调签发 | Public Plugin Action API 只收这两类 Bearer（`router.go:1988-1999`） |
| 会话 Cookie / JWT 或 Daemon token | `AuthCookieName` / daemon token | 浏览器登录 / daemon 认证 | 浏览器会话（WS 握手也支持 Cookie）/ daemon 专用接口（daemon 认证也接受 `mul_` PAT） |

主要 REST 路由组（`router.go`）：`/api/workspaces`（成员、邀请、`/mcp-servers`、`/runtime-profiles`、`/plugins`、GitHub/Lark/Slack/WeCom/DingTalk/Telegram 等集成配置）、`/api/issues`（CRUD、`query`、`search`、`batch-update`、`{id}/comments`、`timeline`、`move`、`children`、`subscribers`、`pull-requests`）、`/api/tokens`、`/api/daemon/*`（register/heartbeat/ws/claim/progress/messages/complete/fail/usage/session/cancel-ack/gc-check 等）、取消任务 `POST /api/tasks/{task_id}/cancel`、`/api/chat/sessions...`、`/api/autopilots...`。

Workspace 作用域通过 header `X-Workspace-ID` / 查询参数 `workspace_id` / URL `/w/{slug}/...` 传递（多 workspace 隔离规则强制 `workspace_id` 过滤）。

#### B. WebSocket 与 SSE（重要：没有公共 SSE 事件流）

- **客户端实时 WebSocket**：`GET /ws?workspace_id=<uuid>`（或 `workspace_slug=<slug>`）（`router.go:1726`、`realtime/hub.go:925-940`）。
  - 鉴权两种方式：握手带 Cookie，**或 upgrade 后 10 秒内发送首帧** `{"type":"auth","payload":{"token":"<mul_ PAT 或 JWT>"}}`；成功回 `{"type":"auth_ack"}`，失败回 `auth_error` 并关闭（`hub.go:874-903,972-1009`），并校验 workspace membership。
  - 事件类型为冒号分隔字符串（`packages/core/types/events.ts:11-80` 与 `protocol/events.go` 对齐）：`issue:created/updated/deleted`、`comment:created/updated/deleted/resolved`、`task:queued`、`task:dispatch`、`task:running`、`task:progress`、`task:message`、`task:completed`、`task:failed`、`task:cancelled`、`inbox:*`、`agent:status`、`chat:message`、`chat:done`、`daemon:heartbeat` 等。
- **SSE 边界**：✅ **上游没有对外暴露 workspace/run 实时事件的 SSE 端点**。`text/event-stream` 在 `server/` 里只出现在出站客户端（连远端 MCP / LLM）；上游自己的公共 `/mcp` 也是「Streamable HTTP MCP requests (JSON responses)」——**只接受 POST、返回普通 JSON 响应而非 SSE 流**（`publicmcp/protocol.go:94-101`）。所以外部桥接器要实时感知上游任务变化，应该连 **`/ws`** 或轮询 REST/CLI，不要去找 SSE。

#### C. `multica` CLI 与 JSON flag（与 Orca 的 flag 不一样！）

- 二进制：cobra CLI（`server/cmd/multica/main.go`）。全局 flag：`--server-url`（env `MULTICA_SERVER_URL`）、`--workspace-id`（env `MULTICA_WORKSPACE_ID`）、`--profile`（隔离配置与 daemon 状态）、`--debug`；配置文件 `~/.multica/config.json` 与 `~/.multica/profiles/<profile>/config.json`。
- 子命令族：`issue`、`inbox`、`doc`、`project`、`workflow`、`label`、`property`、`quick-action`、`view`、`agent`、`app`、`gh`、`autopilot`、`workspace`、`repo`、`environment`、`skill`、`squad`、`chat`、`daemon`、`runtime`、`mcp`、`auth`、`user`、`login`、`setup`、`attachment`、`config`、`update`、`version` 等。
- **JSON 输出 flag 是 `--output json`**（与 `table` 互选）——**而 Orca CLI 是 `--json`**！写桥接脚本混用两套 CLI 时最容易把 `--json` 传给 `multica` 导致报错，反之亦然。
- 登录：`multica login --token` **只接受 `mul_` 前缀**（`cmd_auth.go:25-39`）；运行中 CLI 取 token 顺序为环境变量 `MULTICA_TOKEN` 或已登录 profile（任务内 `mat_` token 也是通过 `MULTICA_TOKEN` 生效的）。

#### D. Multica MCP Server（远端 HTTP + 本地 stdio 桥）

- **远端端点**：`POST /mcp`、`POST /w/{slug}/mcp`、`POST /api/mcp`、`POST /api/w/{slug}/mcp`（仅 POST，GET 405）。JSON-RPC 2.0（支持单条与 batch），返回 JSON。默认限流 `120 次/分钟`。
- **鉴权**：只接受 `Authorization: Bearer moa_...`（OAuth access token）或 `mul_...`（PAT）；**`mat_` task token 和 Cookie 一律 401**（`middleware/auth.go:394-413`）。Workspace 定位可用 URL slug、`X-Workspace-Slug` / `X-Workspace-ID` header、工具参数 `workspace`，或单 workspace 默认。
- **14 个 MCP 工具（服务端无前缀，客户端会加 server 前缀）**（`server/internal/publicmcp/tools.go:7-20`）：
  1. `list_workspaces`
  2. `search`
  3. `get_project_context`
  4. `list_issues`
  5. `get_issue`
  6. `list_docs`
  7. `get_doc`
  8. `list_agents_and_squads`
  9. `list_members`
  10. `create_issue`
  11. `update_issue`
  12. `add_comment`
  13. `create_doc`
  14. `edit_doc`
  - **能力边界**：聚焦 issue/doc/search/workspace/成员与 agent/squad 列表，**不包含 `dispatch run`、`cancel run`、拉取 run 事件、inbox 归档/snooze**！这些必须走 REST API 或 `multica` CLI。
  - **作者身份注意**：用 `mul_` PAT 调 MCP 发评论，作者记为该 PAT 所属的**人类用户**（`pat.UserID`），不是某个 agent 身份；需要 agent 身份时上游靠 `mat_` 或内部 actor 上下文。
- **本地 stdio MCP 桥**：`multica mcp [--workspace <slug|uuid>] [--token mul_...]`（`server/cmd/multica/cmd_mcp.go:27-40,56-101`）。从 stdin 读换行分隔 JSON-RPC 转发到 `<server>/mcp`；token 自动按 `--token` → env `MULTICA_TOKEN` → 本地已登录 profile 顺序读取。也就是说**只要先跑过 `multica login --token mul_...`，外部 MCP 客户端（如 Orca 插件 `mcpServers`、Claude、Codex）用 `multica mcp` 挂 stdio 就不必在配置里明文写 token**。

#### E. Autopilot Webhook 与上游工作区插件（不是 DSH 插件）

- **Autopilot（自动化）**：Trigger `kind` 只接受 **`schedule`**（需 `cron_expression`，可带时区）或 **`webhook`**（可带 `event_filters`）；旧 `"api"` kind 已废弃、保留但不触发（`server/internal/handler/autopilot.go:1811-1893`）。
- **公开 webhook 入口**：`POST /api/webhooks/autopilots/{token}`（无需登录，URL token 即凭据）：
  - token 为 **`awt_` + 43 字符 URL-safe base64**（32 字节 256 位熵，可轮换），请求体上限 `256 KiB`；签名校验支持 `X-Hub-Signature-256: sha256=<hmac>`（provider 支持 `github`、`gitlab`、`bitbucket`、`gitea`）；公网 URL 由 `MULTICA_PUBLIC_URL` 生成以防 Host 头伪造（`autopilot_webhook.go:33-56,247-265`）。
  - CLI 管理：`multica autopilot list|get|create|update|delete|trigger|runs|deliveries|trigger-add|...|trigger-rotate-url`。
- **上游 Multica 工作区插件 SDK（`@multica/plugin-sdk`）**：和 DSH 插件、Orca 插件又是第三套插件体系！
  - `Contributes` 只有三类：`surfaces`（iframe 界面）、`hooks`（后端能力钩子）、`resources`（`server/pkg/plugincontract/manifest.go:195-199`）。
  - **Surface**：打包成单文件脚本放进沙箱 iframe（`sandbox="allow-scripts"`，**无 `allow-same-origin`**，opaque origin；CSP `connect-src` 按 manifest 声明的 `net:` 精确域名 scope 生成；无 `localStorage`/cookie，须用 `multica.storage`），通过 postMessage 调宿主（`multica.context.get()`、`multica.issue.get/comment`、`multica.ui.resize` 等）。每次调用同时受「**管理员授予插件的 scope** ∩ **当前查看用户的自身权限**」双重限制；插件 surface 发的评论**不触发 `@mention` run 分派**（`packages/plugin-sdk/README.md:5-66`）。页面由 `/plugin-surfaces/{token}` 在独立无 cookie origin 提供（需配 `MULTICA_PLUGIN_SECRET_KEY`、`MULTICA_PLUGIN_SURFACE_ORIGIN`）。
  - **Hook**：支持 `triggers`（调用来源白名单）、`events`、`schedule{cron,timezone}`、`timeout_ms` 等（`manifest.go:211-234`）。Hook 可包装成暴露给 agent 的 MCP 工具：daemon 在本地起临时 HTTP MCP server，但 agent 调用时 daemon **不直接请求插件后端，而是回调 Multica server**，由 server 统一限流/熔断/检查 `net:` 域名并用 **HMAC 签名**（`X-Multica-Timestamp`、`X-Multica-Signature`）转发 HTTP——**签名密钥不下发到跑 agent 的笔记本**（`server/internal/daemon/plugin_hook_mcp.go:16-45`）。
  - 安装与升级：Settings → Plugins 上传 zip，版本不可变，workspace 显式绑定版本升级。另注：`server/internal/extension/extension.go` 是给 `server/ee` 商业包的**编译期 Go 扩展点**，不是第三方运行时插件 API。

---

## 14. 本仓 MulticaPlugin（`dsh-multica-plugin@0.11.0`）架构与代码

### 14.1 定位与 Host 进程内装配全景

`MulticaPlugin` 是**上游 Multica 核心工作台在 DeepSeek Harness 里的 TypeScript 移植版**（[`README.md`](../../MulticaPlugin/README.md) 第 3、121 行）：
- `package.json`：包名 `dsh-multica-plugin`、`version: 0.11.0`、`private: true`、`"type": "module"`、`engines.dsh: ">=0.3.0-rc.5 <0.5.0-0"`、`engines.node: ">=24.22.3"`，`devDependencies` 实际验证 DSH 版本为 `0.4.0-rc.1`；`dsh.bundle.patch` 指向 `cordis.patch.yml`，`dsh.client` 声明 `platform: "web"`、`immediately: true` 及所需 client 依赖包（[`package.json`](../../MulticaPlugin/package.json) 第 82–99 行）。
- 运行时依赖刻意很少：只有 `@tanstack/react-query`、`i18next`、`react-markdown`、`remark-gfm`、`zod`、`zustand`——**没有任何 npm `@multica/*` 包依赖**，上游源码直接以目录快照形式放在包内 `upstream/` 与 `overlays/` 里，由 esbuild 打包内联。

Host 入口是 [`src/host/index.ts`](../../MulticaPlugin/src/host/index.ts)：`export const name = 'multica'`、`export const inject = ['tools']`（第 48–49 行），`apply(ctx, config)` **在 DSH Host 的同一个 Node 进程里**按依赖顺序同步组装全部服务：

1. `createHostLifecycle(ctx, config)` 解析 `stateDir`（默认 `$DSH_HOME/plugins/dsh-multica-plugin`，`config.ts:109-113`）并创建 `0700` 目录及子目录 `attachments/`、`run-logs/`、`worktrees/`、`bridge/`、`backups/`；
2. `openDatabase` + `new HostDatabase(...)` 打开 SQLite（迁移前若发现待执行迁移先 `VACUUM INTO` 备份到 `backups/`）；
3. 领域服务：`WorkspaceService`（初始化默认 workspace `default`，默认任务前缀 `MUL`）→ `InboxService` → `IssueService`（通过闭包注入 `dispatch: (input) => runs.dispatch(input)` 和 `cancelRuns`，避开与 `runs` 的构造期循环依赖，第 62–67 行）→ `InboxTriageService`、`CatalogService`、`CommentService`、`AttachmentService`；
4. **`RunService`**（第 72–85 行）：核心 Run 状态机服务。注入参数里有一个非常关键的 `defaultWorkdir`（第 79–82 行）：
   ```ts
   defaultWorkdir: () => {
     const service = ctx.get('workingDirectory') as { path?: unknown } | undefined
     return typeof service?.path === 'string' && service.path ? service.path : null
   }
   ```
   即未显式指定目录时，**默认工作目录取自当前 DSH Host 的 `workingDirectory` 服务路径**（DSH 会话/工作区的 cwd），而不是一个固定的沙箱目录——这也是 `auto` 模式下可能落到 `in_place` 直接改当前目录的原因！
5. **`RunRecoveryService`**：`ctx.effect` 在插件启动时立即调用 `recoverAll()`（第 86–92 行）；
6. **Provider 层**：`ProviderRegistry` 注册 5 个 adapter——`ClaudeAdapter`、`CodexAdapter`、`AntigravityAdapter`（`agy`）、`KimiAdapter`、`DshAdapter`（第 93–102 行，均接受 `providerPaths` 覆盖可执行文件绝对路径）；`RuntimeService` 负责探测运行时并写 `runtimes` 表（默认 `runtimeProbeIntervalMs: 120000` 定时扫描）；
7. **执行支撑**：`WorkdirService`、`RunPermissionService`（Host 内建 `confirm` 默认 `async () => false`，无人确认的保守默认拒绝）、`createSecretStore(ctx)`（走 `ctx.credentials` 保存 agent 环境秘密，列表/事件/日志统一脱敏）、`SquadService`、`AgentService`（归档 agent 时取消其所有 `queued/dispatched/running` Run）、`AgentBridgeServer`（UDS IPC）；
8. **`AgentSupervisor`**（第 134–149 行）：执行单次 Run 的核心控制器，编排 workdir 准备、权限确认、进程 spawn、事件解析、bridge 生命周期、超时与进程树清理确认（配置：`processTerminateGraceMs: 2000`、`cleanupConfirmMs: 10000`、`runTimeoutMs: 0`、`runEventMaxBytes: 262144`）；
9. **维护与调度**：每 24h 定时清理过期 raw logs（默认保留 30 天）与 outbox 事件（`pruneOutbox`）；`RunScheduler`（并发上限三层：**全局默认 6、单 runtime 默认 3、单 agent 默认 2**，见 `DEFAULT_CONFIG`）；`registerMulticaTools` 注册 6 个模型工具；`jobs.ts` 把 Run 可选投影到 DSH `ctx.jobs`（方便 DSH 后台任务面板展示，但**SQLite 才是 Run 的唯一权威**，重启恢复不依赖 job 名册）。
10. **路由与卸载**：通过 `registerRoutes` 把 `POST /api/multica` 注册进 DSH `connection.fetch.register`；卸载时严格按「**停止 scheduler 认领 → `supervisor.stopAll()` → `bridge.stopAll()` → drain 调度与探测 → dispose routes → close DB**」顺序释放（`src/host/index.ts:218-230`）。

### 14.2 存储、HTTP 通道与「多 Host 共用 stateDir 会打断活任务」的红线

- **SQLite**：使用 Node 内置 `node:sqlite` 的 `DatabaseSync`，文件 `<stateDir>/state.sqlite3`，PRAGMA 为 `journal_mode = WAL`、`foreign_keys = ON`（注意上游 Go 版是禁用外键的，`MulticaPlugin` 自己重写时选择了 SQLite 外键开启）、`busy_timeout = 5000`、`synchronous = NORMAL`（`src/host/db/database.ts:5-7,85-100`）。迁移脚本为 `migrations/0001...0006`。
- **业务 API 通道**：只有一个端点 **`POST /api/multica`**（`src/host/routes/api.ts:9`），通过 `ctx.connection.fetch.register({ path, methods: ['POST'], requestBody: 'buffered', ... })` 挂在 **DSH 自带的连接服务上**（`src/host/routes/register.ts:19-39`），**插件自身不监听任何 TCP HTTP 端口**。
  - 请求 envelope：`{ contractVersion: 1, action, workspaceId?, requestId, payload }`（zod 校验，请求体上限 16 MiB），业务错误映射为 HTTP 400/403/404/409；鉴权依赖 DSH `connection` 的 **owner Peer 认证**（只接受当前 DSH 的认证 owner 调用，不是匿名 localhost 服务，`README.md:154`）。
  - **无 WS / SSE 推送**：Client 通过调用 `events.pull` action 按 `afterSeq` 游标从 SQLite outbox 表增量拉事件，默认活跃页 **1000ms**、隐藏页 **5000ms** 轮询（`eventBatchLimit` 默认 200）。
- **秘密存储**：没有上游的 `mul_` / `mat_` 概念；Agent 环境变量秘密通过 `ctx.credentials`（DSH 凭证服务）保存或显式非持久模式存内存，所有输出经 `redactText` 脱敏。

> ### 🚨 红线警告：绝不要让两个同时运行的 DSH Host 共享同一个 `stateDir`
>
> 很多人会想：「把 `dsh-multica-plugin` 装进 Orca 的 `acp` profile，这样 Orca 的 DSH 和桌面 DSH 就能共享同一批 Multica 任务了。」
>
> **✅ 源码证明：这样做会在第二个 Host 启动的瞬间破坏第一个 Host 正在执行的任务！**
>
> 证据链完整闭合：
> 1. 每个加载了本插件的 DSH Host 启动时都会执行 `RunRecoveryService.recoverAll()`（`src/host/index.ts:87-92`）。
> 2. `recoverAll()` **遍历数据库里所有 workspace，查询每个 workspace 全部 `status IN ('dispatched','running')` 的 Run**（`repository.ts` 的 `active()` 只有 `WHERE status IN ('dispatched','running')`，**没有记录或过滤「哪个 Host 进程拥有这个 Run」**），见 [`recovery.ts`](../../MulticaPlugin/src/host/modules/run/recovery.ts) 第 35、54–64 行。
> 3. 对每个这样的活跃 Run，它直接调用 `this.runs.finalize(workspaceId, run.id, { status: 'failed', failureReason: 'runtime_recovery', ... })`（第 38–48 行）。`finalize`（[`service.ts`](../../MulticaPlugin/src/host/modules/run/service.ts) 第 487–580 行）只更新数据库、写 outbox、发失败 Inbox 并把关联 Issue 状态改回 **`todo`**——**它并不杀死另一个 Host 的子进程**（`recoverWorkspace` 内没有任何 `interrupt` / `stop` 调用）。
> 4. 最终后果：
>    - Host A 的数据库 Run 状态被 Host B 改成 `failed`，Issue 被退回 `todo`，用户收到一条「runtime_recovery」失败通知；
>    - Host A 实际拉起的 agent 子进程**仍在后台裸跑**，但等它跑完向 Host A 的 `finalize` 汇报时，会因为 `isTerminalRunStatus(initial.status)` 检查（`service.ts:502`）直接返回 `unchanged: true`——**最终结果不会写成 Issue 评论，也不会更新状态，工作成果被静默丢弃**；
>    - 同时该 Run 被标记 `processCleanupConfirmed: false`（因为进程还活着），后续 `retry` 会被 `process_cleanup_unconfirmed` 拦截（`recovery.ts:70-73`）；
>    - 更糟的是 Issue 已被改回 `todo`，若此时再有人分派它，会**再派生一个新的 agent 和旧孤儿进程并发改同一仓库**。
>
> 补充公平说明：对于 `queued` 状态的 Run，`RunScheduler.claimNext` 在事务里用 `UPDATE ... WHERE status='queued'` 并检查 `result.changes !== 1`（`scheduler.ts:119-125`）做原子状态迁移，两个 scheduler 抢同一个 queued Run 不会双认领；`in_place` 也还有 DB 层 active 检查。但**启动时的 `recoverAll` 不做归属判断**，直接击溃了多 Host 并发共用一库的安全性。
>
> **结论**：
> - **同一个 `stateDir` 同一时刻只能由一个运行中的 DSH Host 挂载。** 如果你把 `dsh-multica-plugin` 装进 `acp` profile，必须保证桌面 DSH 等其他加载该插件的 Host 都已退出，否则就会踩雷。
> - 想要「多客户端、多机器、多 Agent 安全并发访问同一个任务库」，**应该使用上游 Multica（中心化 Postgres Server + daemon claim 协议）**，它的 `daemon_id`、claim 事务、task token 与 WS 认领防不确定重试就是为多节点并发设计的；`MulticaPlugin` 的定位是**单 DSH Host 内嵌工作台**。

### 14.3 注册的 6 个 DSH 工具与安全门禁（源码精确核对）

插件通过 `ctx.tools.register` 只注册 **6 个**模型工具（[`src/host/tools/register.ts`](../../MulticaPlugin/src/host/tools/register.ts) 第 35–45 行），没有其它隐藏的 `multica_*` 模型工具：

| 工具名 | 支持的 `action` | 关键参数、枚举与门禁 |
| --- | --- | --- |
| `multica_open` | （打开目标，无 action 枚举） | `area`（`inbox\|issues\|team`）、`teamSection`（`agents\|runtimes\|squads\|members`）、`issueId`、`runId` 等；通过 UI intent 让 Client 切到 Multica 面板对应位置；没有就绪 Client 时返回 `clientReady: false`（不报错假装打开成功） |
| `multica_workspace` | `list`、`create`、`update`、`switch` | 本地 workspace 管理（slug 冲突报 `workspace_slug_conflict`） |
| `multica_issue` | `list`、`get`、`create`、`update`、`comment`、`relation.add`、`relation.remove`、`subscribe`、`delete` | `status`：`backlog\|todo\|in_progress\|in_review\|blocked\|done\|cancelled`；`priority`：`urgent\|high\|medium\|low\|none`；`assigneeType`：`member\|agent\|squad`；`update` **强制要求 `expectedRevision`**（乐观锁，防并发覆盖他人修改）；`delete` 需 `confirm: true`；创建 Issue 成功但 blocker 关联失败时锁定表单只重试关联、不重复建单或派发 |
| `multica_inbox` | `list`、`count`、`read`、`unread`、`archive`、`restore`、`snooze`、`unsnooze`、`bulk`、`preferences.get`、`preferences.set` | `view`（`inbox\|snoozed\|archived`），`kind`（`comments\|mentions\|assignments\|status_changes\|properties\|agent_failures\|blockers_done`），`bulkAction`（`read_all\|archive_read\|archive_completed\|archive_all`） |
| `multica_team` | 16 个 action：`agent.list/get/create/update/copy/archive/restore/environment.set`、`runtime.list/probe/models`、`member.list`、`squad.list/create/update/archive` | `workdirMode`：`auto\|worktree\|in_place`；`permissionMode`：`default\|isolated-autonomous`（`in_place` 或 `isolated-autonomous` 时需确认）。**故意不暴露 `runtime.installProfile`** 给模型工具，防止模型自行改写用户的 DSH 安装 |
| `multica_run` | `dispatch`、`list`、`get`、`events`、`cancel`、`retry`、`steer` | `assigneeType`（`agent\|squad`）、`status`（`queued\|dispatched\|running\|completed\|failed\|cancelled`）、`guidance`（steer 用）、`inPlaceAuthorized`（每次 in-place Run 或 retry 需单独授权） |

**两个必须知道的安全/语义细节**：
1. ⚠️ **`inPlaceAuthorized` 由调用方模型自己在参数里填 `true`，插件不会为它另弹系统弹窗**（[`README.md`](../../MulticaPlugin/README.md) 第 11 行明确写出这一点）。如果你不希望模型能自己批准原目录写文件，应把全局配置 **`allowInPlace` 设为 `false`**（0.11.0 起默认是 `true`）。
2. **`steer` 动作对 `dsh` provider 实际无效**：虽然 `multica_run` 的 action 枚举里有 `steer`，`RunService` 也会调 `supervisor.steer`，但底层 `DshAdapter` 的 `steer` 恒返回 `{ accepted: false }`（见 14.5），调了只会得到未接受结果。`retry` 则强制先检查旧进程树已确认死亡（`process_cleanup_unconfirmed` 拦截），并在事务内按 `requestId` 幂等。
3. **UI 专属 action（不注册给模型工具）**：`chat.send`、`chat.history`、`chat.threads`（面板「直接对话」用）与 `runtime.installProfile`（安装 Runtime profile bundle 用，需 UI 确认 `confirm: true`），只能通过 `POST /api/multica` 由认证 owner Client 调用。

### 14.4 Run 执行、`workdirMode` 与结果自动回写 / Bridge

#### A. 两条路径不要混淆

- **路径 1：用户在 DSH 主聊天里说话 → 模型调 6 个 `multica_*` 工具**：全部在当前 DSH Host 进程内直接读写 SQLite，**不 spawn 任何 agent CLI 子进程**，用的就是当前聊天模型本身。
- **路径 2：MulticaPlugin 面板里的「直接对话」或 Issue Run（或工具 `multica_run dispatch`）**：由 `RunService` 建 `runs` 记录 → `RunScheduler` 认领 → `AgentSupervisor.execute` **spawn 本机 CLI 子进程**执行。
  - 「直接对话」持久化为 `runs.issue_id = NULL`、`trigger_type = 'chat'`、`trigger_id = conversationId`（不污染 Issue 评论/活动/Inbox，失败也不自动重试）；同一 `conversationId` FIFO 串行、最多一个活跃轮，首轮绑定 `agentId` + `runtimeId`（换目标复用同 conversationId 报错 `conversation_target_mismatch`）；认领时从上一轮终态 Run 查最新 `provider_session_id` 续跑，不支持时降级新会话并标 `fresh-fallback`。

#### B. `workdirMode: auto | worktree | in_place`（0.11.0 特性，上游没有）

DB 字段为 `workdir_mode`（`worktree` 或 `in_place`）+ `workdir_auto`（0/1）+ `workdir_path`，对外暴露三态 `workdirMode`。解析入口 `resolveWorkdirMode`（`src/host/modules/run/service.ts:319-336`）→ `detectWorkdirMode`（[`src/host/agent/workdir.ts`](../../MulticaPlugin/src/host/agent/workdir.ts) 第 117–143 行）：

```mermaid
flowchart TD
  A["确定本次 Run 的 workdirMode"] --> B{"显式固定为<br/>worktree 或 in_place？"}
  B -->|是| C["直接使用指定模式"]
  B -->|"auto（新 Agent 默认）"| D{"属于已有 conversationId<br/>的 chat 会话？"}
  D -->|是| E["沿用首轮 Run 已准备的 workdirMode<br/>（即使中途 git init 也不改）"]
  D -->|否| F{"目录存在且可解析？"}
  F -->|否| G["block：local_directory_required"]
  F -->|是| H{"向上查找有 .git？"}
  H -->|无| I["选择 in_place"]
  H -->|有| J["git rev-parse --show-toplevel --show-prefix<br/>+ git rev-parse --verify -q HEAD（5s 超时）"]
  J --> K{"Git 命令异常/超时/非预期退出？"}
  K -->|"是（非单纯无 HEAD）"| L["block：workdir_detection_failed<br/>绝不静默回退 in_place"]
  K -->|"无 HEAD（仓库尚无提交）"| I
  K -->|"正常"| M{"在仓库根，或子目录已被 HEAD 跟踪？"}
  M -->|是| N["选择 worktree"]
  M -->|"否（未跟踪子目录）"| I
```

- **`worktree` 准备规则**（`workdir.ts:173-266`）：
  - 取 `git rev-parse --show-toplevel` 根目录与当前 `HEAD` commit（无提交报错 `git_base_commit_required`）；
  - **目标目录**：`<stateDir>/worktrees/<workspaceId>/<issueComponent>/<runId>`，并校验 `realpath` 不逃出 `stateDir/worktrees` 边界；
  - **分支名**：`multica/<issueIdentifier 或 run>/<runId>`（`workdir.ts:239`）；
  - 执行 `git worktree add -b <branch> <target> <baseCommit>`：**只包含已提交内容，不包含未提交改动**（源码在 Git 根仓库上建 worktree，共享用户主仓库 `.git`）；**不自动 merge、不自动 push**；
  - 同一 chat 会话后续轮复用首轮 worktree（保留未提交修改）；变更摘要 `diff_summary` 是相对首轮基准的累计 `git diff --numstat` + 未跟踪文件；worktree 目录默认保留在 `stateDir/worktrees`（`release` 只释放内存锁；删除 Issue 时同事务清记录、事务提交后删 worktree）。
- **`in_place` 保护规则**（`workdir.ts:203-222`）：
  - 先查全局 `allowInPlace` 与本轮确认：UI 每次弹确认 Modal；工具路径要求 `inPlaceAuthorized`；分派、评论触发、小队委派等**无人确认的派发**在未授权时返回 `in_place_confirmation_required` 拒绝执行；
  - 用**进程内内存 Map** `inPlaceOwners` 对同一 `originalPath` 加锁（冲突报可重试的 `workdir_locked`），`RunScheduler` 也检查同路径 `in_place` 并发（`scheduler.ts:94`）。**注意这个锁只在单个 DSH Host 进程内有效——它锁不住 Orca 里的 agent，也锁不住另一个终端里的 Multica daemon！**

#### C. 结果回写与 Agent Bridge（与上游最不一样的交付机制）

1. **普通 Issue Run 的结果由 Host 自动回写**（[`src/host/modules/run/service.ts`](../../MulticaPlugin/src/host/modules/run/service.ts) 第 554–580 行）：
   - Run `status === 'completed'` 且有 `issueId`：**自动把最终 `output` 作为 agent 评论插入该 Issue**（`authorType: 'agent'`, `authorId: run.agentId`, `requestId: 'run-result-<runId>'` 幂等），并把 Issue 状态改为 **`in_review`**；
   - Run `failed` 且不触发自动重试：发失败 Inbox 通知并把 Issue 置回 **`todo`**；
   - Run `cancelled`：把 Issue 置回 `todo`。
   - 补充：`completed` 但 `output.trim()` 为空时，`finalize` 会直接把状态改成 `failed`（`failureReason: 'empty_or_unparseable_output'`，`service.ts:505-508`），防止空响应被当成成功交付。
   - **与上游对比**：上游要求 agent 自己在 Bash 里调 `multica issue comment add`，不调用就没交付；`MulticaPlugin` 是 Host 兜底自动交付最终文本。这意味着**当你让 `MulticaPlugin` 的 agent 去 Orca 里干活时，它最后 printed/return 的总结就是会写回 Issue 的内容**，不需要（也没有能力）靠它的 `dsh-multica-bridge` 来发最终交付。
2. **Agent Bridge（UDS IPC，安全边界很紧）**：
   - 每个非 chat 子 Run 有独立 Unix socket（路径 `<stateDir>/bridge/<sha256(runId)前24位>.sock`；若路径字节数 ≥100 则放 `/tmp/dshm-<stateDir哈希前12>/<runHash前16>.sock` 且目录 `0700`，socket 文件 `0600`；Windows 为命名管道 `\\.\pipe\dsh-multica-<runHash>`），**不开放任何 TCP 端口**（`src/host/agent/bridge/server.ts:38-79`）。
   - 鉴权：每 Run 独立随机 token，Host **内存里只存哈希**，Run 进入终态立即撤销 token 并关闭 socket；协议版本 `AGENT_BRIDGE_VERSION = 1`、单条消息上限 `64 KiB`，带 `requestId` 幂等。
   - 客户端 helper：包内 `bin` 名 `dsh-multica-bridge`（`./lib/bridge-cli.js`），Host 还会在 `<stateDir>/bin/dsh-multica-bridge`（Windows `.cmd`）生成启动脚本，用当前 Node 可执行文件（带 `ELECTRON_RUN_AS_NODE=1`）运行它，**不依赖系统 PATH**（`src/host/agent/bridge/command.ts:4-29`）。
   - 协议**只有 3 个 action**（[`src/shared/agent-bridge-protocol/index.ts`](../../MulticaPlugin/src/shared/agent-bridge-protocol/index.ts) 第 14–30 行）：
     - `issue.comment`：`{ issueId, content(1..32768), parentId? }`
     - `issue.status`：`{ issueId, status: 'todo' | 'in_progress' | 'in_review' | 'blocked' }`（**注意故意不含 `done`**——不能由子 agent 直接把任务标成最终完成，必须留给人或审查环节收口！）
     - `squad.delegate`：`{ issueId, agentId, prompt }`
   - 服务端范围校验（`bridge/service.ts:29-91`）：必须 token 有效 + Run 非终态 + `request.runId`/`workspaceId` 匹配 + **`payload.issueId === run.issueId`（只能操作本 Run 所属的那一个 Issue，不能碰别的 Issue）**；所有写入走事务与 `withIdempotency`（key `bridge-<runId>-<requestId>`）；`issue.status` 强制 `suppressDispatch: true` **防止状态变更再次触发 run 分派回环**；`squad.delegate` 额外校验只有 Squad leader Run 可调用、目标必须是同 Squad 未归档成员且不能委派自己，然后以 `allowConcurrent: true` 给目标成员创建独立子 Run。
   - **Bridge 命令教学只拼给 Squad leader**：虽然所有非 chat Run 都注入了 bridge env，但 `supervisor.ts` 只对 Squad leader 拼 `squadLeaderContext` 使用说明（且只教 `squad.delegate`，`squad-context.ts:28-41`）；普通单 Agent Run 的 prompt 里不会收到 bridge 用法，结果全靠上面的 `finalize` 自动回写。

### 14.5 `DshAdapter` 实测行为与限制（`MulticaPlugin/src/host/agent/providers/dsh.ts`）

`DshAdapter` 与上游 `dsh` backend 用的是**同一个 `@multica-ai/dsh-runtime` bundle 和同一套 v1 JSONL 协议**，但外层封装有重要差别（以下全部 ✅ 源码已证实）：

- **启动 argv 与 env**：固定 `['--profile', 'multica', '--stdio']`（`dsh.ts:216`），`cwd` 为准备好的 worktree 路径或 `in_place` 原目录，`env: { ...input.env, DSH_HOME: this.resolveHome() }`（`DSH_HOME` 取显式 `dshHome` → 环境 `DSH_HOME` → `~/.dsh`，`dsh-profile.ts:36-42`）。
- **Probe 与安装门禁**：先看 `dsh --version` → 读 `<DSH_HOME>/profiles/multica/package.json` 的 `dsh.profile.bundles` 是否含 `@multica-ai/dsh-runtime`（含旧 `dsh-profile-multica` 返回 `needs-migration`，无 profile 返回 `missing-profile` 且不跑 `--probe`）→ 执行 `dsh --profile multica --probe` 并校验输出 JSON 帧 `type === 'probe'`、`v === 1`、`runtime === 'dsh'`、`protocol_version === 1`（`dsh-profile.ts:198-251`、`dsh.ts:130-172`），决定 runtime `status: online | offline | unavailable` 与 capabilities。
  - 安装配置 `dshProfileBundle` 默认 `''`（空），**默认绝不自动安装 bundle**（`dshProfileBundle` 校验拒绝换行、NUL 和以 `-` 开头的危险参数，`config.ts:91-93`）。只有 UI 显式确认调 `runtime.installProfile`（`confirm: true`）才执行 `dsh plugin --profile multica add <source>`（`shell: false`、3 分钟超时、补桌面 pnpm PATH、拒绝覆盖已加载 runtime 或需迁移的已有 profile，装完强制重新 probe，`dsh-profile.ts:288-364`）。
- **Resume 与回退**：有 `sessionId` 时传 `resume_session_id`；若返回 `resumeRejected` 且非用户取消/非模型拒绝，**自动用新 session 重跑一次**，结果标 `continuity: 'fresh-fallback'` 并发 `continuity_fresh_fallback` 事件（`dsh.ts:351-361`）。与上游不同，插件**不设 `MULTICA_DSH_SESSION_ROOT`**——因此 session 直接落在正常的 **`$DSH_HOME/sessions`** 下（与日常 DSH / Orca 的 DSH 共享同一个 session 存储根！）。

**四个容易踩坑的限制**（✅ 源码逐行核对）：

| 限制 | 代码证据 | 实际影响 |
| --- | --- | --- |
| 1. **不支持 steer** | `DSH_ONLINE_CAPABILITIES.steering = false`（`dsh.ts:31`），`steer: async () => ({ accepted: false })`（`dsh.ts:388`）。插件内支持 steer 的只有 Claude（`claude.ts:172`）、Codex（`codex.ts:187`）、Antigravity（`antigravity.ts:180`）；Kimi 也是 `{accepted:false}` | 对正在跑的 `dsh` Run 调 `multica_run` `steer` 不会生效；补充意见只能等本轮结束后再发一轮 |
| 2. **不给 dsh 注入 MCP** | `execute` 帧里 **`mcp_servers: []` 写死为空数组**（`dsh.ts:258`） | 即使给 Agent 配了 `mcp_config`，也不会通过 `execute` 帧传给 `dsh` 子进程；子 `dsh` 只能用 `multica` profile 自己在配置里加载的 MCP（例如把 Multica 或别的 MCP 配进 `~/.dsh/profiles/multica` 的 patch） |
| 3. **`permissionMode` 不透传给 dsh** | `dsh.ts` 源码零引用 `input.permissionMode`，spawn env 也只设了 `DSH_HOME`，**没有设 `DSH_PERMISSION_MODE`** | 插件 UI 里的 `isolated-autonomous` 对 `dsh` **只放宽 Host 自己的确认门槛**（`RunPermissionService`），不会给 dsh 传 bypass flag；子 `dsh` 实际的沙箱与审批行为**完全取决于 `multica` profile / `@multica-ai/dsh-runtime` 自身的权限配置**。这和 Orca 的 ACP 路径用 `--patch` 强制锁权限形成鲜明对比 |
| 4. **忽略 customArgs** | `input.customArgs.length > 0` 时只推一条 `dsh_custom_args_ignored` 状态事件，不拼进 argv（`dsh.ts:208-210`）；保存 Agent 时也过滤 `--profile`/`--stdio`/`--model` 等托管参数 | 想给子 dsh 传额外 CLI flag 不能靠 Agent `customArgs`，需改 `multica` profile 或 wrapper（不推荐） |

另需如实引用插件 README 的诚实声明：README 测试矩阵记录 `dsh` 的 fake stdio CLI / 协议解析与 fake CLI 的端到端闭环测试通过，但**真实 `dsh` 外部模型 smoke 当前标记为 `not-tested`**（`README.md:256`；README 顶部也声明「未执行的真实外部模型 smoke 一律标为 not-tested，不以 fake 闭环替代真实 smoke 结论」）。相比之下，插件对 Kimi 有真实模型团队用例 `smoke:kimi:team`（`README.md:22`）。所以如果要让 `MulticaPlugin` 的 `dsh` Runtime 上生产跑关键任务，务必先用你自己的真实 `dsh` + 模型额度做一次小规模实测（`multica_team` `runtime.probe` 看 online 只是第一关，还要跑通一次真实 Issue Run 的评论回写）。

### 14.6 Client UI：Slots 嵌入、上游视图复用与构建解析

- **DSH Slots 注册**（[`src/client/index.tsx`](../../MulticaPlugin/src/client/index.tsx) 第 58–99 行，`export const name = 'multica-client'`、`inject = ['slots', 'locale']`）：
  - `slots.inject('main', ...)`：注册 `{ name: 'main', key: 'multica', order: 0, locale: 'multica' }` 渲染 `Workbench`（整页主工作台 `MulticaShell`）；「返回 DSH 对话」调用 `ctx.get('layout')?.selectPanel(null)`，打开 Multica 面板调用 `selectPanel('multica')`；
  - `slots.inject('sidebar.panellist', ...)`：注册侧栏入口 `{ id: 'multica', order: 32, label: () => 'Multica' }`（PanelIcon）；
  - 对 6 个工具名逐一注册 `slots.inject('tool.call.toolview', ...)` → `MulticaToolView`（从工具调用参数和持久化结果渲染卡片，并可产生 `uiIntent` 点击跳回工作台对应详情）。
- **无前端路由器的导航**：不使用 react-router 或 URL 路由；内部 `area`（`inbox | issues | team`）和 `teamSection` 存 React state + `localStorage`（`multica.area.v1` 等）。跨入口跳转（如点工具卡 `multica_open`）走 **UI intent**：Host `UiIntentService` 维护队列与 ack，Client `createUiIntentController` 轮询领取、去重并 ack，工作台挂载前先缓存 `pendingIntents`，挂载后依次消费（`index.tsx:66-85`）。
- **样式与多语言**：把打包后的 `styles.css` 文本注入 `<style id="dsh-multica-plugin-style">`，用 `WeakMap<HTMLElement, Set<object>>` 做引用计数，多个挂载者共存时不重复插、最后一个卸载时才移除 `<style>`（`index.tsx:33-56`）；样式令牌采用三层（DSH `--dsw-alias-*` → `--multica-*` → 组件令牌），支持深浅色主题即时跟随。多语言注册到 DSH `ctx.locale` 的 `multica` namespace（`locale/zh-CN.json`、`en.json`）。
- **上游视图复用的两层目录机制**：
  - `src/client/app/MulticaShell.tsx:7-14` 直接 import 上游包路径：`@multica/views/layout/app-shell-context`、`@multica/views/issues/surface/issue-surface`、`inbox-page`、`agents-page`、`runtimes-page`、`squads-page`、`member-detail-page` 以及 `@multica/core/inbox/queries` 等。
  - 构建解析规则（`tsconfig.json:8-14` 与 `scripts/build.mjs:27-63`）：遇到 `@multica/core/*`、`@multica/views/*` 等，**先找 `overlays/packages/...`，找不到再回退 `upstream/packages/...`**；`upstream/` 保存按上游相对路径原样拷贝的固定 commit 文件（`upstream/manifest.json` 记录 commit、描述串与 LICENSE sha256，`npm run upstream:check` 校验未被手改），`overlays/` 保存 DSH 适配版（把上游组件直接调 REST API 的数据 hooks 替换成插件的 `HostCall` hooks `@multica/dsh/api/*`，并复用插件自己的 `Button/Modal/Select/ChatView` 与 `AgentChatPanel`——`overlays/` 内有 188 处 `@multica/dsh/` import）。`@multica/ui/*` 由插件 `src/client/ui/` 提供。
  - 构建产物自包含在 `lib/client.js` 与 `lib/index.js` 中，**运行时绝不读取 `thirdparty/multica`**（符合仓库第三方只读硬约束）。
- **当前版本诚实边界（`README.md` 自述）**：
  - **只有本机单用户**：Members 首版只显示当前 Workspace 的本地 owner，**没有邀请、远端成员、多人 presence**；**不支持其他机器注册或连接 Runtime，没有远程地址、token、邀请或在线状态**（`README.md:102,106`）。`machineId` 默认是本机 hostname/platform/arch 哈希。
  - 处于「实施结果审查前阶段」（README 第 5 行），部分历史 E2E 脚本（`test:e2e`、`test:e2e:issues`、`test:e2e:inbox`）的旧一级侧栏选择器尚未按新的顶部导航基线重跑（`README.md:94`）——引用该插件测试结论时应以 README 标明通过的本轮脚本为准。

---

## 15. 三方横向对比与 Multica 官方认知的偏差

### 15.1 官方对比文档说了什么，哪些需要按 2026-12 代码更新

Multica 官方文档 [`worktree-managers.zh.mdx`](../../thirdparty/multica/apps/docs/content/docs/compare/worktree-managers.zh.mdx) 是目前两个社区唯一的「官方关系声明」。它的核心论点非常清晰且大部分今天依然成立：

1. **分工判断（第 6、10–16 行）**：
   - 一名开发者在自己电脑上并行跑几个智能体、亲自逐个审查 diff → Conductor / Claude Squad / **Orca** 这类本地 worktree 管理工具更合适、上手更快；
   - 需要仓库内依赖关系图的任务记忆 → Beads；
   - **多人共用智能体、智能体跑在笔记本以外的机器上、工作像普通任务一样分配跟踪、需要访问控制（Access）与重复触发** → Multica。
   - 并明确写了最关键的一句话（第 16 行）：**「它们并不互斥。开发者可以继续用 worktree 管理工具做需要亲自盯的工作，把耗时较长或例行的任务交给 Multica 里共用的智能体。」**
2. **功能边界（第 20–39 行）**：Multica **没有应用内 diff 查看器，也没有按任务的终端**（审查在 Pull Request 上进行，运行日志留在任务上）；Orca 有应用内 diff 审查。
3. **隔离与并发数字（第 49–53 行）**：`~/multica_workspaces` 下每次运行有自己的目录与独立 worktree；默认一台电脑最多 20 次并发、每个智能体 6 次；共享机器资源和模型账号额度；已有本地目录可添加为项目资源选择直接改（in_place）还是隔离 worktree。

**但这份文档自己注明「关于其他工具的描述来自截至 2026 年 11 月的公开文档」（第 8 行），对照我们实测的 2026-12-26 Orca 代码，有三处认知已滞后或偏窄**：

- **把 Orca 基本等同于「单人本地 worktree 管理器」偏窄了**：Orca 现在已经有 **Bots**（`SOUL.md`/`MEMORY.md` 记忆、Home Chat、跨电脑群聊、24 个模板、Slack/GitHub/Linear/Telegram/飞书/Discord/Google/Webhook 触发器）、**Orchestration**（持久 Run/Task/Dispatch、邮箱唤醒、决策门、跨服务器 `--on` 联邦 worker）、**Remote Orca Server**（一台常开服务器拥有 Runtime，桌面、Web、手机、自动化多客户端同时接入同一个 Runtime，笔记本合盖任务照跑）、**teammate 访问分级**（`callers.teammate` 与 `team-share`）以及 **per-workspace Cloud VM**。所以「合上笔记本后任务要继续跑」「手机远程回复」「别人能从 IM 给我 bot 派活」这些需求，**Orca 自己也能做到相当一部分**。
- **仍然成立的、Multica 的护城河（Orca 并没有对等替代的部分）**：
  1. **以中心数据库为真源的组织级任务模型**：Multica 的 Issue（任务）有持久评论讨论串（人和多个 agent 都能发言）、父子任务、blocker 依赖图、订阅者、优先级、工作流/审查环节、PR 链接、Inbox 通知流（@提及、分派、状态变化的细粒度偏好与 Snooze）；Orca 的编排 Task/Dispatch 更像是「一次协调会话里的工作项与执行尝试」，Bot items 也主要服务于 bot 自己的 Home 面板，两者都不是一个**多人共享的组织级 Issue 跟踪器数据库**（Orca 的做法是去集成 Linear/Jira/GitHub Issues 当外部任务源）。
  2. **跨成员的运行时与智能体池 + Access 权限**：Multica 里 agent、runtime、Skills 属于 workspace，Access 决定工作区里谁能运行哪个智能体，运行时可以是 A 同事的机器被 B 同事的任务使用；而 Orca 的共享（配对服务器、teammate 调用、Bot Who can ask）本质上都是**围绕「这台 runtime / 这个 bot 的主人」授权**——别人用你的 Orca runtime 或 bot，跑的是**你主人的 OS 账号、文件权限和模型订阅**（Orca 官方明确写「用的是你的权限，像信任站在你键盘前的人一样信任他们」）。在企业需要「按成员隔离身份、审计谁用了什么、不共享主人个人电脑全盘权限」时，Multica 的模型更合适（不过上游 daemon 跑在服务器上时同样是以 daemon 进程 OS 用户身份执行 agent，这点两边都要注意 OS 层隔离）。
  3. **跨工具/跨模型的统一 Agent 交付协议与任务内回调闭环**：上游 Multica 的 31 个 provider 全部收敛到统一的 task claim / progress / messages / comment 交付模型（agent 在任务里通过 `multica` CLI 直接改任务状态、拆子任务、@同事、建 wakeup 挂起自唤醒）；Orca 的 Orchestration 依赖 worker preamble 约定调 `orca orchestration` CLI，且是实验特性。

### 15.2 全维度对比表：Orca vs 上游 Multica vs MulticaPlugin

| 维度 | **Orca**（本留档） | **上游 Multica**（`thirdparty/multica`） | **本仓 MulticaPlugin**（`0.11.0`） |
| --- | --- | --- | --- |
| 产品一句话 | 并行 Agent ADE：worktree + 终端/Chat + diff 审查 + Bots/编排 | 团队级人机协作任务平台：共享 Agent 池、Issue 工作流、多机运行时 | 嵌在 DSH 里的单机版 Multica 工作台 + 本机受管 Agent Runtime |
| 工作单位 | Workspace（Git worktree 或 Folder workspace）+ Tab/Pane；编排里是 Run/Task/Dispatch | **Issue（任务）** + Task（一次 agent 运行）+ Run/Task 状态机 | Issue（任务）+ Run（`issueId` 可空表示直接对话） |
| 状态真源存储 | 本地 profile SQLite + 领域 SQLite 库 + 文件 transcript | **中心化 PostgreSQL**（`pgvector:pg17`），Redis 可选 | **本地单文件 SQLite `state.sqlite3`**（WAL） |
| 多人协作能力 | 配对 runtime 共享（owner 授权）+ Bot 分享（以主人身份跑）+ Linear/GitHub/Jira 外部协作；**无内建多成员任务讨论数据库** | **原生团队工作区**：成员、角色、邀请、按 Agent 的 Access、共享任务/评论/@提及/子任务/blocker、共享 Inbox | **仅本机 owner**：无邀请、无远端成员、无 presence（README 明示） |
| 权限模型 | Host API capability 审批 + RPC `permission`/`callers`（phone/teammate）+ 配对 token 可撤销 + Chat 权限（默认 Full access）+ 终端默认 bypass flag | 工作区 RBAC / 成员角色 + Agent Access + PAT scope/workspace 锁 + `mat_` 任务级窄权 token；agent 进程本身以 daemon OS 用户运行 | `allowInPlace`（默认 true）+ 逐次确认（模型工具靠 `inPlaceAuthorized` 自证）+ `isolatedAutonomy` 开关（默认 false） |
| Agent 运行位置 | 本机、SSH 主机（managed server）、Remote Orca Server、WSL、recipe 云 VM / Docker | 任何安装了 `multica daemon` 并连到 server 的电脑/VM（同事可共享 runtime） | **仅限当前 DSH Host 所在本机**（不支持远程 Runtime 注册） |
| 支持 Agent 数 | 47 个预配置 TUI agent ID + 任意 CLI；26 个结构化 Chat / Bot agent（含 `dsh`） | 31 个协议 provider key（含 `dsh`）+ 衍生 `omp` | 固定 5 种：Claude、Codex、Antigravity、Kimi、DSH |
| 目录隔离方式 | `git worktree`（默认 `~/orca/workspaces/<repo>/<name>`，归属分 `orca-managed`/`external` 等）或 Folder workspace；APFS CoW | env root（`~/multica_workspaces/<ws>/<task>/workdir`）+ **按需** `multica repo checkout` 从 `.repos` bare cache 建 worktree；或项目资源 `local_directory` | `<stateDir>/worktrees/<ws>/<issue>/<runId>`（直接在源仓库 `.git` 上 `worktree add`）或 `in_place` 原目录；`auto` 自动判 |
| 分支命名 | 默认 `<git-username>/<sanitizedName>`，且新 profile `autoRenameBranchFromWork: true`（会按工作内容改 Orca 自动生成的分支名） | `agent/<agentName>/<taskKey>`（重名加时间戳） | `multica/<issueKey 或 run>/<runId>` |
| gitignored 文件/目录补齐 | Settings Shared Paths（APFS clone 或 link）+ `orca.yaml sharedDirectories`（link）+ `.worktreeinclude`（私有拷贝） | `.multica/worktree.toml` + `.worktreeinclude`（`cow` 或 `shared` 链接） | **无对应物化层**（只 checkout 已提交 HEAD；依赖需在仓库内自备或 setup） |
| 内置 Diff 审查 | **强**：combined diff、图片对比、三方冲突、行级批注批量回发 agent、AI 行级归因 | **无**：审查在 GitHub 等 PR 上进行，任务里保留执行日志 | 插件提供 `diff_summary` 增删统计（文本摘要）；代码 diff 审查同样依赖外部/Git 工具或去 Orca 看 |
| 按任务终端可见性 | **一等公民**：每个 worktree 多个 PTY 终端标签/分屏，手机也能看 | **无按任务交互式终端**（后台 daemon 子进程跑机器协议，用户看运行日志） | 无内嵌 xterm 终端页（看结构化 Run 事件流与 Chat 面板） |
| 自动合并/推送 | 不自动 merge；可内联 commit/push/开 PR（或 Force push with lease），手动审查确认 | 由 agent 按任务约定提交/推分支开 PR，审查在 PR；框架不替你盲 merge | **明确不自动 merge、不自动 push**（README 第 108 行） |
| 触发与自动化 | Bot 触发器（cron/RRULE/GitHub/Linear/Slack/Google/Webhook 等）+ 独立 `orca automations`（cron/受限 RRULE、precheck、reuse-session） | **Autopilot**：`schedule`（cron）或 `webhook`（`awt_` token URL + HMAC）+ Issue/Chat **Wakeup** 条件唤醒 | 主要是任务分派、评论触发、Squad 委派与 Chat（无上游 Autopilot 那套 webhook/cron 触发器管理页） |
| IM / 外部消息接入 | Slack/Discord/GitHub/Linear/Webhook 走 **Orca Cloud**；Telegram/飞书/iMessage/Google 直连 | Slack、飞书（Lark）、企业微信、钉钉、Telegram、微信等（`router.go` 集成路由，服务端直接对接各平台回调） | **无外部 IM 连接器**（只有 DSH 内聊天、评论提及与 Inbox） |
| 记忆体系 | Bot 级 `SOUL.md` + `MEMORY.md`（夜间无工具整理）+ repo `AGENTS.md`/`CLAUDE.md` 不动 | Workspace Skills 库 + Doc 知识库（`multica doc ...`）+ issue 上下文 | 本地 Skills/模型会话上下文（沿 DSH session resume），无独立 `SOUL.md` |
| 开放集成接口 | `orca` CLI（`--json`）、本地 UDS/named pipe RPC + `orca-runtime.json`、WS RPC（配对/E2EE）、插件 Host API/Hooks | REST `/api/*`、`/ws` WS、MCP（`/mcp` HTTP + `multica mcp` stdio）、`multica` CLI（`--output json`）、Autopilot webhook | 6 个 DSH 模型工具 + `POST /api/multica`（需 DSH owner Peer 认证）+ Run 内 UDS `dsh-multica-bridge`（仅 3 动作） |
| 与 DSH 的关系 | 外部把 DSH 当 Agent 启动（`dsh-tui` PTY 或 `dsh --profile acp`） | 外部 daemon 把 DSH 当 worker 子进程启动（`dsh --profile multica --stdio` 私有协议） | 自己就是 DSH 插件，住在 DSH Host 里；同时也能再 spawn 子 `dsh` |
| 许可证 | MIT | Multica License（内部自用免费；UI 归属与商业托管限制） | Multica License（同上游） |

### 15.3 四种「让 DSH 干活」方式的执行能力矩阵

当你决定让 DSH 执行代码任务时，实际上有 **4 条不同的通道**，能力差异极大（全部 ✅ 代码核实）：

| 能力维度 | ① Orca Terminal（`dsh-tui .`） | ② Orca Chat / Bots（`dsh --profile acp`） | ③ 上游 Multica daemon（`dsh --profile multica --stdio`） | ④ MulticaPlugin Run（`dsh --profile multica --stdio`） |
| --- | --- | --- | --- | --- |
| 驱动协议 | PTY 终端字符流 + hook HTTP 回调 | 官方 ACP（JSON-RPC stdio） | Multica 私有 v1 JSONL stdio | Multica 私有 v1 JSONL stdio |
| 交互形态 | **交互式终端**：人可直接接管敲键盘，也有 Chat 转录视图需求时的 TUI 适配 | **结构化 Chat UI**：消息流、工具卡、inline visuals、子 agent 视图 | **后台无人值守 Run**：看日志与 Issue 评论，无按任务终端 | **面板 Run / Chat 面板**：看事件流与自动评论，无 xterm |
| Profile 要求 | `dsh-tui` 默认 profile 逻辑（需 `dsh` 与 `dsh-tui`） | 固定 **`acp`** profile（DSH ≥0.2.0），忽略 Settings 自定义 Command | 固定 **`multica`** profile + **`@multica-ai/dsh-runtime`** | 固定 **`multica`** profile + **`@multica-ai/dsh-runtime`** |
| Session 存储位置 | `$DSH_HOME/sessions` | `$DSH_HOME/sessions`（与终端共享 store） | **`<profileDir>/dsh-sessions/<runtimeID>/<agentID>`**（daemon 设 `MULTICA_DSH_SESSION_ROOT` 隔离） | **`$DSH_HOME/sessions`**（插件不设重定向，和日常会话同目录） |
| Resume 机制 | `dsh-tui --backend=dsh --resume <id>` | ACP `session/resume`（不重放 transcript，Orca 用 journal 展示历史；无 session/delete） | `execute` 带 `resume_session_id`，解析 `resume_rejected` | 同左 + 被拒后自动 fresh fallback 重跑一次 |
| Steer 运行中引导 | 通过 PTY 输入注入（就绪扫描/粘贴折叠适配），无原生 turn-steer 协议保证 | **支持 Orca steer 通道**：DSH 有 `/steer` 命令时走 `sideCommand` 旁路注入，否则 **cancel-and-resend**（取消当前轮再发新轮） | **不支持**（`SupportsTaskSupplement` 对 dsh 返回 false） | **不支持**（`steering: false`，恒 `{accepted: false}`） |
| MCP 注入来源 | **Orca 不注入**（`terminal-mcp-adapters` 与 `MCP_CONFIG_AGENTS` 均无 dsh），只能读 DSH 自身配置的 MCP | **Orca 经 ACP `session/new` `mcpServers` 下发**：stdio 支持（Orca 转绝对路径），HTTP/SSE 看 DSH 广播的 `mcpCapabilities`；外加 DSH 自身 MCP | daemon 通过 `execute` 帧 `mcp_servers` 下发：**支持 stdio 和 streamable-http，拒绝 SSE** | **固定 `mcp_servers: []` 不下发**；只能用 `multica` profile 自身配置的 MCP |
| 模型与 effort 选择 | 启动配置或会话内 CLI 命令 | `--model`/`--effort` 支持但**仅 Chat**（ACP session 选项覆盖，非 CLI flag） | `execute.model`（须 `provider/model`）+ `reasoning_effort`，`--list-models` 目录 | `input.model`（`provider/model`）+ `input.reasoningEffort` 放进 execute 帧 |
| 权限 / 沙箱控制 | `DSH_PERMISSION_MODE`（默认 bypass 或 Manual）+ DSH 自身 profile | **Orca 临时 `--patch` 插件强制接管**：普通 `workspace-write` + `approval: ask`，Full access `danger-full-access`，禁会话内切权限、禁原 `permission` 行并提供受限 `permissionPresets` | 由 `@multica-ai/dsh-runtime` bundle / `multica` profile 与 daemon env 决定（execute 帧无 permissionMode 字段） | **`permissionMode` 不透传**：只控 Host 自己的确认弹窗，dsh 实际沙箱审批完全由 `multica` profile/bundle 决定 |
| 回调平台 / 结果交付 | agent 可用 Bash 调 `multica` / `multica_*`（若 profile 加载了插件）或 `orca` CLI；Orca 只负责跟踪状态与 UI 未读 | 同左（agent 在会话里调 CLI/MCP），结果留在 Orca chat transcript 与 worktree diff | agent **必须**主动跑 `multica issue comment add` 才算交付，环境有 `mat_` token | **Host `finalize` 自动**把最终 `output` 写成 agent 评论并置 `in_review`（Bridge 只给 Squad leader 做委派） |
| 取消与停机保护 | 关 pane / 停 turn（PTY 信号） | ACP `session/cancel` + turn 生命周期管理 | `cancel` 帧 → 3s → 进程组 SIGTERM → 2s → SIGKILL，回报 `cancel-ack` 与 `process-cleanup-confirmed` | 优雅 terminate（默认 grace 2000ms）+ 进程指纹/树检查 + `cleanupConfirmMs` 10000ms，重启恢复对活进程拒绝盲重试 |

这张表直接解释了一个重要选型结论：**如果你想让 DSH 跑被 Orca 严密管控权限、能注入 MCP、能交互 steer 的任务，Orca Chat（ACP）远比 Multica 的 `dsh` 通道控制力强；如果你想让 DSH 在团队共享任务流里干活、按任务隔离 session 目录、自带任务级 token 回调评论，上游 Multica daemon 更完整；MulticaPlugin 的 `dsh` 通道目前最薄（不 steer、不注 MCP、不传权限、session 不隔离），更适合在已有 profile 配置下做轻量本机跑批并依赖 Host 自动回写。**

---

## 第三部分：Orca × Multica 如何搭配工作

## 16. 搭配前的第一性问题：先选生态位，不要急着写桥

用一张决策树把需求落到正确的组合上（🧭 选型建议）：

```mermaid
flowchart TD
  Q1{"你需要多人共享同一个任务看板、<br/>跨机器共享 Agent 运行时吗？"}
  Q1 -->|是| Q2{"接受自建/运维 Go Server + PostgreSQL，<br/>以及为 dsh provider 自建未发布 npm 的<br/>@multica-ai/dsh-runtime 吗？"}
  Q2 -->|接受| U1["使用上游 Multica 作为团队任务中枢<br/>Orca 作为人的交互执行与 Review 前端<br/>→ 走第 17 节方案 A、B、E 与第 18 节方案 G"]
  Q2 -->|"只想用 DSH 插件、不运维服务"| U2["明确数据边界：MulticaPlugin 只做本机个人台账<br/>不要指望它和远端团队看板自动同步"]
  Q1 -->|"否，主要是本机/个人或小范围自驱"| Q3{"你的主工作台习惯在哪里？"}
  Q3 -->|"习惯在 DSH 里聊天管理任务"| M1["MulticaPlugin 住在唯一一个常驻 DSH Host 里<br/>让它所在 DSH 会话直接用 shell 调 orca CLI 驱动 Orca<br/>→ 走第 17 节方案 C（最省事且零多 Host 风险）"]
  Q3 -->|"习惯在 Orca 里看终端与 diff"| M2["Orca 做主力工作台<br/>仅在你确认只有一个 Host 运行时考虑挂载 MulticaPlugin，<br/>或更稳妥地把 MulticaPlugin 当独立录入端、用 Git 分支交接<br/>→ 走方案 A 或方案 C 变体"]
  Q1 -->|"两者都要（Orca 个人 ADE + 团队任务流）"| BOTH["上游 Multica 管团队任务，Orca 管交互执行，<br/>DSH 是两边都能启动的公共 Agent 之一<br/>→ 走方案 A + 方案 B + 方案 G"]
```

**三条核心选型原则**：

1. **任务真源只能有一个（SSOT）**：如果你选了上游 Multica 做团队任务真源，就不要同时把同一批 Issue 手工维护在 `MulticaPlugin` 的 SQLite 里（它们没有内建同步）；反之亦然。Orca 本身适合做「执行现场」，不适合强行充当多人的组织级 Issue 数据库。
2. **执行环境归属清晰**：一个工作目录在同一时间只由一个编排器负责「启动/停止/删除」。跨系统接力时通过 **Git commit/branch/PR** 移交成果，而不是两边同时往同一个 worktree 目录里塞 agent。
3. **DSH 是可共享的「执行引擎」，不是共享的「会话状态」**：Orca、上游 daemon、`MulticaPlugin` 都可以各自拉起 DSH 进程，它们只要进程不共用同一个活跃 session ID 就能并行；但它们共享的是 **同一台机器的 CPU/内存、模型 API Key 配额、以及（默认情况下）同一个 `DSH_HOME` 的部分配置与 profile**——这些共享边界必须提前管好（详见第 19 节）。

---

## 17. 零代码 / 纯配置即可落地的搭配方案（今天就能用）

以下方案**都不需要修改 `thirdparty/` 代码，也不需要新写插件**。涉及 Orca 的 `orca` 命令在 macOS 需先在 Settings → General → Orca CLI 注册 CLI（Linux 命令名为 `orca-ide`），并用 `orca status --json` 确认能连通正在运行的 Orca Runtime。

### 方案 A：同一 Git 仓库下各自并行建 worktree，用 Git 分支 / PR 交接（最稳健、官方思路）

这就是 Multica 官方对比文档所说的「它们并不互斥」的具体落地。先看清三家的默认路径和分支命名规则（✅ 代码实测）：

| 系统 | 默认 worktree 根目录 / 规则 | 默认分支命名 | 在 Orca 眼里的归属（ownership） |
| --- | --- | --- | --- |
| **Orca** | 默认 `~/orca/workspaces/<repoName>/<sanitizedName>`（`nestWorkspaces: true` 默认开；`getDefaultWorkspaceDir` 在 [`constants.ts`](../../thirdparty/orca/src/shared/orca-profiles/constants.ts) 第 44–48 行；路径规则在 `worktree-logic.ts:42-68`），可在 Settings 改根目录 | `<branchPrefix>/<sanitizedName>`，默认 `branchPrefix: 'git-username'`（即 `<git用户名>/<任务名>`），且新 profile **`autoRenameBranchFromWork: true`**（未手动指定分支名时，Orca 可能按首个工作内容自动改名，`default-global-settings.ts:44-50`） | `orca-managed` |
| **上游 Multica** | `~/multica_workspaces/<ws前缀>/<task前缀>/workdir`（从 `.repos` bare cache 或指定仓库检出，按需 `multica repo checkout`） | `agent/<agentName>/<taskKey>`（重名加时间戳） | `external`（且 `worktreeVisibilityDefaults.external` 默认为 `'hide'`，[`default-global-settings.ts:41`](../../thirdparty/orca/src/shared/settings/default-global-settings.ts)） |
| **MulticaPlugin** | `<stateDir>/worktrees/<workspaceId>/<issueComponent>/<runId>`（默认 `stateDir` 为 `$DSH_HOME/plugins/dsh-multica-plugin`） | `multica/<issueKey 或 run>/<runId>`（显式 `--branch` 不经过 autoRename） | `external`（同上，默认在侧边栏隐藏） |

类型定义见 [`WorktreeOwnership = 'orca-managed' | 'external' | 'unknown-legacy' | 'agent-scratch'`](../../thirdparty/orca/src/shared/worktree/types.ts)（`types.ts:274`）及可见性分类逻辑 `src/shared/worktree/visibility/`。

**为什么默认就能并行不打架**：三套默认路径前缀完全不同（`~/orca/workspaces` vs `~/multica_workspaces` vs `$DSH_HOME/plugins/.../worktrees`），默认分支前缀也互不重叠（`git用户名/` vs `agent/` vs `multica/`），都走标准 `git worktree` 机制。

**必须遵守的 7 条实操规则**：

1. **同一分支不能同时 checkout 到两个 worktree**：这是 Git 本身的硬约束（`.git/worktrees` 记录分支占用）。给两边任务起不同分支名；不要手动指定同一个分支去 `worktree add`。
2. **跨系统接力必须 `commit`（跨机要 `push`）**：Orca 和 MulticaPlugin 的新 worktree 都从 `HEAD` commit 拉出，**看不到你在另一个工作区里未 commit 的修改**。接力顺序：
   - Orca 里做完第一阶段 → `git commit`（或 commit + push）得到分支 `B1`；
   - 交给 Multica 跑后续长任务：上游 Multica 在任务描述里指定基于远端分支 `origin/B1` 做 `multica repo checkout` / 工作分支；MulticaPlugin 若要从 `B1` 起 worktree，因为它默认 base 取源仓库 `HEAD`（`workdir.ts`），需先把源 checkout 切到对应 ref，或者干脆在任务指令里让 agent `git checkout -b ... origin/B1`（注意插件 `git worktree add` 后 cwd 已在目标 worktree，切分支前确认当前分支不冲突）；**更干净的做法是直接走 GitHub/GitLab PR**——Orca 原生支持 `orca worktree create --pr <n> --json` 或按远程分支 `start-from` 拉取 PR 分支进行人工 Review（`worktrees.mdx:35-40`）。
3. **外部 worktree 在 Orca 默认隐藏，但可手动打开查看 diff**：
   - MulticaPlugin 或上游 Multica 建好的 worktree，在 Orca 侧边栏「Non-Orca worktrees」入口里可以看到（对应 `external` ownership），手动 Show 后可查看文件与 Diff、跑只读检查；
   - 也可以用 `orca project setup-existing-folder`（`src/cli/projects/project.ts:119` 起）把某个已存在的目录登记进 Orca 项目再打开；
   - **注意**：Show/打开后 Orca 的 `worktreeId` 是 `repoId::<该路径>`，请确认它的 `ownership` 仍是 `external` 而不是被你的清理规则扫中；**绝不要一边在 Multica 里让它跑 `in_place`/worktree agent，一边在 Orca 里对同一个目录起交互 agent 改代码**。
4. **分支名稳定预期**：Orca 默认 `autoRenameBranchFromWork: true` 可能把自动生成的分支名改掉（手动指定的分支名不改，`worktrees.mdx:92`）。外部脚本若依赖固定分支名，创建 Orca worktree 时用 `orca worktree create --branch <明确分支名> ...` 显式指定（`worktree.ts` 支持 `--branch`），并始终以返回的 `worktreeId` 作为后续 `orca` 命令的选择器（`--worktree id:<worktreeId>`），不要依赖分支名或名称模糊匹配。
5. **端口、Docker 容器名、本地数据库不隔离**：worktree 只隔离源码文件，**不隔离 localhost TCP 端口**。Orca 里 dev server 占用 `3000`、后端占用 `8080` 时，Multica 后台任务里如果再跑 `pnpm dev`（默认 3000）或起同名 docker-compose 项目就会撞端口/撞容器名。规避：给后台任务的 prompt/AGENTS.md 写明使用专属端口范围（如 `PORT=3101`、`docker compose -p task-<id>`），Orca 侧可用 Settings 的 Ports 面板和 `orca` ports 相关命令查看本工作区端口占用，但 Orca 不会替 Multica 的子进程自动分配端口。
6. **清理与 GC 边界**：
   - 上游 daemon GC 只删除 `WorkspacesRoot` 内符合 3 段 `workdir` 形状且带 `ManagedEnvProvenance` 的目录（`daemon.go:8305-8314`），不会碰 `~/orca/workspaces`；
   - Orca 的 `botWorkspaces` 自动清理只针对 Orca Bot 创建的工作区（第 4.3 节已核实），普通自动清理规则（`merged` 等）默认关闭；
   - 真正的风险是**人工删除**：在 Orca 里对一个已 Show 出来的外部 worktree 点 Delete，会执行 `git worktree remove` 删掉那个目录！删之前确认 Multica 没有正在跑它的任务。
7. **应用层认证差异**：上游 Multica `repocache` bare 仓库的 remote URL 来自 workspace 里配置的仓库 URL（可能用 HTTPS token），而你在 Orca 里操作的是本地 SSH remote checkout——同一次 push 在两边可能走不同凭证，确保两边 `git push` 都有权限（SSH key 或 credential helper 已配好；`MulticaPlugin` 直接共用本地仓库的 remote 配置则一致）。

---

### 方案 B：Orca 里的 DSH 会话直接使用上游 Multica（CLI 或 MCP）

如果你选择了上游 Multica（团队看板），让 Orca 里的 agent 也能读任务、评论、改状态非常容易，**零代码可用**。分两条路：

#### B1. 通过 `multica` CLI（最推荐，Chat 和 Terminal 都通用、无注入差异）

在跑 Orca 的那台机器上准备 `multica` CLI 与 PAT：

1. 在上游 Multica Web 设置或 `POST /api/tokens` 创建一把 PAT（`mul_...`）。**权限规划**：
   - 如果 agent 只需要读写 issue/评论（走 CLI/REST），给普通 `full` 或对应 REST scope 的 `mul_` PAT，并按需锁定 workspace（避免给能管成员/邀请的全权 token）；
   - **不要**给 `mcp:read` scope 的 PAT 给 CLI 用（它调普通 REST 会被拒绝）。
2. 在机器上登录一次（写入 `~/.multica/config.json`）：
   ```bash
   multica login --token 'mul_xxxxxxxx...' --server-url 'https://your-multica.example.com'
   ```
3. 在 Orca 里启动 DSH（Chat 或 Terminal 均可），在 prompt 或项目的 `AGENTS.md` 中告诉它用法（DSH 自带 shell/Bash 工具可直接执行）：
   ```bash
   # 列任务、读详情与评论（注意是 --output json，不是 --json）
   multica issue list --workspace-id <wsId> --output json
   multica issue get <issueId> --compact --output json
   multica issue comment list <issueId> --roots-only --output json

   # 干活后交付（上游约定：只有发评论用户才看得到，长文写文件再 --content-file）
   cat > /tmp/result-<issueId>.md <<'EOF'
   已完成修复并补充测试，详见分支 feature/fix-xxx（PR 链接：...）。
   EOF
   multica issue comment add <issueId> --content-file /tmp/result-<issueId>.md
   multica issue status <issueId> in_review
   ```
   - 若在远程 `orca serve` / SSH host 上跑 Orca 的 DSH，则要**在运行 agent 的那台远端机器上**装 `multica` CLI 并登录/配 `MULTICA_SERVER_URL` 与 `MULTICA_TOKEN`（agent 读的是它本机的文件和 PATH，不是你笔记本的）。
   - **安全建议**：不要把 `MULTICA_TOKEN=mul_...` 明文写进 `orca.yaml`（会进 Git）；如需按项目注入，用 Orca 的 Project Settings → Secrets & environment（走 OS keychain / safeStorage 加密），或使用已登录的 `~/.multica/config.json`。

#### B2. 通过 MCP（适合需要结构化工具卡、减少 shell 拼参的场景）

上游 MCP 有 14 个工具（`list_issues`、`get_issue`、`create_issue`、`update_issue`、`add_comment`、`search`、`list_docs`、`create_doc`、`edit_doc` 等，**不含派 run / 取消 run / inbox**）。

- **场景一：Orca 的结构化 Chat（`dsh --profile acp`）——可通过 Orca 统一注入**
  1. 在 Orca → Settings → MCP servers 添加服务器：
     - 方式甲（HTTP）：类型选 URL / Streamable HTTP，填 `<server>/w/<slug>/mcp`（如 `http://127.0.0.1:8080/w/default/mcp`），在 Edit details 里设置请求头 **`Authorization: Bearer mul_...`**（Orca 私有保存该值，不写入 agent 配置文件）。注意 Orca 的 `mcpServers` 支持 HTTP 下发给 ACP，但 DSH 端是否接收 HTTP MCP 取决于 DSH ACP 广播的 `mcpCapabilities`（源码 `advertisedMcpServers` 规则：stdio 必发，非 stdio 看 agent 广播支持）；连接失败时 DSH 会报 `mcp-client(<name>): initial connection or tool synchronization failed`，Orca 的 `DSH_ACP_DIALECT` 专门能识别这条错误并指出 server 名。
     - 方式乙（stdio，更稳妥）：command 填 **`multica` 可执行文件的绝对路径**（例如 `/usr/local/bin/multica`，用 `command -v multica` 查到后填绝对路径），args 填 `["mcp", "--workspace", "<slug>"]`。**因为已执行过 `multica login --token mul_...`**，stdio 桥会自己读取本地登录配置里的 token，无需在 env 里放 secret；只要 PAT 具备 MCP scope（若 scope 限制过窄可在 `/api/tokens` 建一把同时允许 REST 和 MCP 的合适 token）。DSH 的 `DSH_LAUNCH_SPEC` 设了 `absoluteMcpCommands: true`，Orca 也会确保 stdio 命令是绝对路径再传给 ACP `session/new`。
  2. 在 Orca 的该服务器详情页把 Agents 开关给 DeepSeek Harness 打开，并确认 Workspaces 勾选当前工作区。
  3. 新开一个 DSH Chat 或等下一轮消息时生效（MCP 改动对已在运行的会话按下一轮更新，终端旧会话不自动变），在聊天里输入 `/mcp` 查看连接状态（DSH 不一定像 Claude/Codex 那样实时上报状态，以工具实际调用成功为准）。
- **场景二：Orca 的 Terminal `dsh-tui` ——Orca 不会替你注入 MCP！**
  - ✅ 已证实 Orca 的 `MCP_CONFIG_AGENTS`（`agent-mcp-config-locations.ts:16-28`）与终端启动参数 MCP 注入表 `terminal-mcp-adapters.ts`（第 186–200 行）**都不包含 `dsh`**。所以在 Orca Settings → MCP servers 里把开关开给 DSH，**对 `dsh-tui` 终端不会生效**。
  - 正确做法（二选一）：
    - **直接用 B1 的 CLI 方式**（终端里的 DSH 跑 Bash `multica ... --output json` 最自然，官方上游 brief 也是这么教 agent 的）；
    - 或者把 MCP 配到 **DSH 自己的 profile 配置**里：编辑 `$DSH_HOME/profiles/<对应profile>/cordis.patch.yml`（或 `$DSH_HOME/cordis.patch.yml`）配置 `@deepseek-ai/dsh-mcp-client` 条目，然后用 `dsh --profile <对应profile> --dump-config` 确认配置生效（具体 `mcp-client` 配置字段以本仓 `docs/dsh-plugin-dev/docs/config-catalog.zh.md` 中 `@deepseek-ai/dsh-mcp-client` 一节为准，不要凭空写键名）。注意 `dsh-tui` 默认用哪个 profile 取决于 `dsh-tui` 自身启动规则，务必用 `--dump-config` 实测确认它加载的是哪份配置。

---

### 方案 C（最推荐搭配 MulticaPlugin 的方式）：让「装着 MulticaPlugin 的那个 DSH 会话」直接调 `orca` CLI 驱动 Orca

这是本文基于源码推导出的**最优雅、零代码、且完全避开多 Host 风险**的 `MulticaPlugin × Orca` 协作模式。

**核心思路**：不要在 Orca 里再开一个也装了 `MulticaPlugin` 的 DSH Host（那会引发 14.2 节证实的数据库抢占故障）。相反，**只在唯一一个常驻 DSH Host（比如你的 DSH Desktop 或固定 `web` profile 的 DSH）里加载 `MulticaPlugin`**。在这个 DSH Host 的主对话里，DSH 模型**同时拥有两类现成工具**：
1. `MulticaPlugin` 提供的 6 个 `multica_*` 工具（直接读写它那唯一的本地 SQLite：Issue、Inbox、Agent/Runtime/Squad 管理、Run 管理）；
2. DSH 自带的 shell/Bash 工具（可以在本机执行任何 shell 命令——包括 **`orca ... --json`**）。

于是，你只需要在 DSH 的这个主对话里给模型定一套 **SOP（标准操作流程，写进项目 `AGENTS.md` 或直接贴在对话里）**，让它充当「**MulticaPlugin ↔ Orca 的人工在环协调者**」：

```mermaid
sequenceDiagram
  participant User as 你（在 DSH 对话里下指令）
  participant DSH as 唯一常驻 DSH Host<br/>（已装 MulticaPlugin）
  participant DB as MulticaPlugin SQLite<br/>（唯一 stateDir）
  participant Orca as Orca Runtime<br/>（worktree + agent）
  participant Git as Git 仓库 / PR

  User->>DSH: 「把 Issue MUL-12 派给 Orca 里的 dsh 做，别用本机 Runtime 跑」
  DSH->>DB: multica_issue get / list（读任务详情、blocker、评论）
  Note over DSH: 确认任务未被 MulticaPlugin 自己自动分派<br/>（负责人不设为会自动跑的本机 agent）
  DSH->>Orca: shell 执行：orca worktree create --repo id:... --name mul-12 --branch feat/mul-12 --agent dsh --surface chat --prompt "..." --json
  Orca-->>DSH: 返回 worktreeId、terminal/chat 标识等 JSON
  DSH->>DB: multica_issue comment（记录「已派往 Orca」+ worktreeId/分支/会话标识）<br/>multica_issue update（status: in_progress, expectedRevision）
  DSH->>Orca: 跟踪进度：orca agent wait / agent read 或 terminal read（按需轮询，不狂刷）
  Orca->>Git: agent 在独立 worktree 修改并 commit / push 分支
  DSH->>Orca: 检查完成状态与变更摘要（git diff --stat / agent read）
  DSH->>DB: multica_issue comment（写入结果摘要、分支名、PR 链接、Orca 会话标识）<br/>multica_issue update（status: in_review, 重新读取最新 expectedRevision）
  User->>Orca: 在 Orca 里打开该 worktree 看 Diff、Annotate AI Diff 批注或合并
```

#### 为什么这个模式特别好（对比其他桥法）：

- **没有第二个 DSH Host 碰 `MulticaPlugin` 的 SQLite**：`recoverAll` 只在这唯一的 Host 重启时运行（那时它自己的子进程确实已经历了 Host 停止，恢复逻辑名副其实），没有任何跨 Host 误杀/误标 `failed` 的风险；
- **不需要 `multica_*` 工具出现在 Orca 的 `acp` profile**：避开 `acp` profile 的 DSH 版本兼容问题，也避开 Orca ACP `--patch` 禁 `permission` 行对插件激活的任何潜在影响；
- **不依赖 `dsh-multica-bridge`**：回写评论走的是正式的 `multica_issue` `comment` action（有完整校验、乐观锁、Inbox 通知），而不是绕过 Run 的 Bridge token；
- **每一步都在人的眼皮底下**：你在 DSH 对话里能看到协调模型每次调了哪个工具、跑了什么 `orca` 命令，随时可以喊停。

#### 可以直接复制使用的 SOP Prompt 模板（🧭 建议模板，使用前按你的仓库与命令实测微调）

把下面这段放在 MulticaPlugin 所在 DSH 工作区的 `AGENTS.md`（或每次派单时贴进对话）中：

```markdown
## MulticaPlugin → Orca 任务编排规则

当用户要求把 Multica 任务交给 Orca 执行（或提到“派到 Orca”）时，严格按以下流程，不要自己启动 MulticaPlugin 的本地 Runtime Run：

1. 读取任务：调用 multica_issue（action=get，带 workspaceId 与 id）及评论，确认无未完成 blocker、状态不是 done/cancelled。
2. 防重复分派检查：先检查本任务是否已在历史中记录了 Orca 标识（评论里含 orca_worktree_id）。若有，先运行 `orca worktree ps --json` / `orca agent list --json` 核实该 Orca 工作区是否仍存在、agent 是否仍在运行，绝不盲目新建第二个工作区。
3. 记录占位并改状态：调用 multica_issue（action=update，status="in_progress"，务必带上刚才 get 到的最新 expectedRevision）。若返回 revision 冲突，重新 get 后再改，不强行覆盖。
4. 创建 Orca 隔离工作区并启动 Agent（用 shell 执行，所有 orca 命令必须带 --json）：
   - 新建工作区示例：
     orca worktree create --repo <repoId或路径selector> --name <任务短名> --branch <明确分支名> --base-branch <基分支> --agent dsh --surface chat --prompt "<任务标题与描述、验收标准、要求完成后 commit 并 push 分支并回复分支名与测试结果>" --json
   - 若需要在已存在的 Orca worktree 中启动：
     orca agent launch --agent dsh --worktree id:<worktreeId> --surface chat --prompt "<任务prompt>" --json
   - 解析返回 JSON，提取 worktreeId 与会话/终端标识。
5. 回写执行凭据：立即用 multica_issue（action=comment）发一条评论，格式包含：
   `已交由 Orca 执行 | orca_worktree_id: ... | branch: ... | session/terminal: ...`
6. 跟踪进度（不要高频死循环刷命令）：
   - 对 chat 会话：若用 `orca agent send --id <ref> --text "..." --json` 追加消息，从返回 JSON 的 `receipt.requestId` 取 id，再用 `orca agent wait --request-id <receipt.requestId> --timeout 60 --json` 等待（exit 0 时还要检查 JSON 里 `outcome` 是否为 `success`，exit 2 是等待超时不是失败）；若是 `worktree create --agent` 直接启动的会话，或需要中途观察，间隔 20~30 秒用 `orca agent read --id <ref> --limit 30 --json` / `orca agent list --state working --json` 查看。
   - 对 terminal 会话：用 `orca terminal read --terminal <handle> --json`（或 `terminal wait`）。
   - 若状态变为 waiting/blocked（需要人审批/回答），停下来在 DSH 里告诉用户需要什么决策，不要替用户做危险权限批准。
7. 结果回写 Multica：
   - 确认 agent 已结束当前轮且工作区有提交（可运行 `git -C <worktree路径> status --short` 与 `git log -1 --oneline` 检查，或 `git diff --stat`）。
   - 先调用 multica_issue（action=get）拿最新 expectedRevision。
   - 调用 multica_issue（action=comment）写入结构化总结（完成内容、commit SHA、分支名、PR 链接、测试结果、遗留问题）。
   - 调用 multica_issue（action=update，status="in_review"，expectedRevision=<最新值>）。不要由模型直接置 done（in_review 留给人审 diff）。
8. 失败与中断：
   - orca CLI 若因 Orca 重启暂时连接失败，等 5~10 秒重试只读 status/ps 检查状态，**不要**自动运行 `orca open` 弹窗抢焦点，也不要在不确定上次创建是否成功时重复执行 worktree create。
   - 取消任务时，先确认该会话确实属于本任务记录的标识再停止，不使用全局 `orchestration reset`。
```

**最关键的配合设置（防双跑）**：
- 在 `MulticaPlugin` 中，**把这类准备交给 Orca 执行的 Issue 保持未分配负责人（不 assign 给会自动触发 Run 的 agent），或者分配给类型为 `member` 的负责人并打专门标签**（例如标题前缀 `[→Orca]` 或评论暗号）。
- 原因：`MulticaPlugin` 的 `IssueService` 在分派给 agent/squad 时会走 `dispatch` 触发它自己的 `RunService`（`src/host/index.ts:65` 的 `dispatch` 闭包），那样 MulticaPlugin 自己的 `DshAdapter`/Claude 等本地 Runtime **也会立刻拉起一个子进程跑同一个 Issue**，和 Orca 里的 agent 撞车！采用方案 C 时，请让 MulticaPlugin 只做「看板与记录」，不点「立即执行/分派给执行 Agent」，而是让协调 DSH 会话读单后调 `orca`。

---

### 方案 D：通过 CLI / Webhook / 定时自动化让外部事件触发 Orca 干活（配合上游 Multica Autopilot 或脚本）

如果你的需求是「上游 Multica 里有自动化事件，希望在 Orca 的工作台/环境里起一个会话跟进」，要区分**本机触发**和**云端 Webhook 触发**：

1. **本机/脚本内触发 Orca（零配置、不依赖 Orca Cloud）**：
   - 直接跑 CLI：
     ```bash
     # 立即运行一个事先建好的 Orca 定时自动化（忽略其 precheck，用于测试或手动触发）
     orca automations run <automationId> --json
     # 或直接按 repo/workspace 创建 worktree 并启动 agent
     orca worktree create --repo my-repo --name triage-<date> --agent codex --prompt "..." --json
     ```
   - 用 `orca automations create` 建周期任务（支持 `--precheck` 预检、`--reuse-session` 会话复用、`--missed-run-grace-minutes` 补跑窗口），适合「每天早上巡检上游 Multica 某标签任务并汇总」这类场景——prompt 里写清楚用 `multica issue list --output json` 读取上游任务即可（第 13.6 节 CLI 方式）。
2. **公网 Webhook 触发 Orca Bot 自动化（依赖 Orca Cloud）**：
   - Orca Bot 的 webhook URL **由 Orca Cloud 托管承载**，本机 Orca 进程**没有**一个可以直接 `curl localhost:xxxx` 触发 bot 的公网 webhook 监听端口（`src/shared/connector-webhook-routes.ts:1-3` 镜像云端契约，URL 只能由所有者在 automation 卡片上点 Copy URL 获取，`orca webhooks` CLI 不打印完整 URL，`src/cli/webhooks/webhooks.ts:24-29,73-83`）。
   - 如果你的网络不能依赖 Orca Cloud（纯内网/离线环境），就走 **方案 D1（上游 Multica Autopilot webhook `/api/webhooks/autopilots/{token}`，自托管完全内网可控）** 触发上游 Multica 跑任务，或者外部内网脚本直接调上游 REST/WS 再由桥接逻辑跑本地 `orca` CLI（方案 G）。

---

### 方案 E：同机 `DSH_HOME`、profile 与 session 共存的最佳实践（重点排雷）

如果你让上游 Multica daemon、`MulticaPlugin`、Orca 在同一台机器上都要用到 `dsh`，它们会不同程度地碰 `~/.dsh`（即 `DSH_HOME`）。下面按「共享什么、会不会互相干扰、怎么隔离最稳」逐条说清（✅ 机制均来自代码）：

| 共享项 | 三方各自的行为 | 是否互相干扰 | 建议 |
| --- | --- | --- | --- |
| `multica` profile 目录 | 上游 daemon 与 MulticaPlugin 的 `DshAdapter` **都固定用 `--profile multica`**，读同一个 `<DSH_HOME>/profiles/multica/package.json` 并检查 `dsh.profile.bundles` 含 `@multica-ai/dsh-runtime` | 同一 `DSH_HOME` 下**只需装一次**该 bundle 两边都能用；但任一方升级/迁移 profile 会影响另一方（两边都拒绝覆盖非空/需迁移 profile，降低了误覆盖风险，但也意味着升级要手工协调）。且 bundle 尚未上公共 npm，需自建并固定版本 | 如果上游 daemon 和 MulticaPlugin 都要用 `dsh`，共享同一个 `multica` profile 反而省事（少维护一份），但**两者进程不要同时写改 profile 安装目录**；在 DSH Desktop 大版本升级后，先手动跑 `dsh --profile multica --probe` 确认 probe 仍成功 |
| `acp` profile | Orca 的 DSH Chat / Bots 固定用 `dsh --profile acp` | 与 `multica` profile 互不影响；但如果想给 Orca Chat 装别的 DSH 插件，要单独装进 `acp` profile（装插件时**不要在另一个 MulticaPlugin Host 还在运行时把 `dsh-multica-plugin` 也装进 `acp`**，见 14.2 红线） | 用 `dsh --profile acp --dump-config` 核实 Orca Chat 实际加载的工具列表，不要以 desktop profile 的配置推断 acp |
| Orca 写入 home 层的 `cordis.patch.yml` hooks | Orca 在 `$DSH_HOME/cordis.patch.yml` 插入 `orca-agent-hooks`（`@deepseek-ai/dsh-hooks-claude-code`），**所有 profile 都会继承加载它** | **会不会把 Multica 的 dsh 子进程状态误报给 Orca？不会**：POSIX 脚本第一行 `[ -n "${ORCA_PANE_KEY-}${ORCA_AGENT_PANE-}" ] || exit 0` 在 stdin 读取前直接退出，Windows 也是先 `exit /b 0`；`spool_hook_event` 内部还有第二道 `[ -n "${ORCA_PANE_KEY:-}" ]` 非空检查，所以非 Orca 会话**连 spool 文件都不会写**。<br>真实的代价只有两个：① profile 目录必须能加载 `@deepseek-ai/dsh-hooks-claude-code` 和 `dsh-hook-protocol` 这两个包，否则 Orca 自己标 `partial`，且 DSH 加载 hooks 插件时也要能解析该模块；② 每个 hook 事件会多 fork 一次极短命（<几毫秒）的 shell 脚本然后立即退出，属于极轻微开销 | 若希望 Multica 受管机器**完全干净**、零 Orca hooks 侵入，给 Multica daemon / MulticaPlugin 的 `dsh` 配**独立的 `DSH_HOME`**（上游 daemon 用环境变量 `DSH_HOME=/srv/multica-dsh-home`；MulticaPlugin 的 `DshAdapter.resolveHome()` 同样优先读进程环境 `DSH_HOME`，见 `dsh-profile.ts:36-42`，因此在启动 DSH Host 前设 `DSH_HOME` 即可改变它子 dsh 的 home）。代价是该独立 home 下要单独放凭证/`multica` profile 配置 |
| Session 存储目录（`sessions/`） | Orca（终端与 ACP）和 MulticaPlugin 的子 `dsh` 都用**普通 `$DSH_HOME/sessions`**；**只有上游 Multica daemon** 用 `MULTICA_DSH_SESSION_ROOT` 把 session 重定向到自己的隔离目录 | - 上游 Multica daemon 的会话不会污染日常 `DSH_HOME/sessions`；<br>- MulticaPlugin 的子 `dsh` 会话和 Orca 里跑的 `dsh` **会出现在同一个 session 池里**（Orca 的 Agent Session History 也能扫到 MulticaPlugin 子任务的会话）；session ID 本身是随机 UUID 不会撞名，但**绝对不要让两边用同一个 `resume_session_id` 同时恢复同一个 session** | 想从 Orca 里接着看/接手 MulticaPlugin 某次 Run 的会话：可以！因为 session 就在同一个 `$DSH_HOME/sessions` 里，先确认 MulticaPlugin 那个 Run 已经终态且子进程退出（避免并发写同一 session），再在 Orca 的 Agent Session History 里找到它 Resume；如果两边 `DSH_HOME` 隔离了则不能直接看到 |
| 模型 API 额度 / Rate Limit | 三方最终消耗的都是这台机器上的 DeepSeek API Key / Claude / Codex 订阅额度 | **所有编排器只统计自己名下的并发，加在一起没有全局限流**。Multica 上游默认 20 并发/agent 6（代码单机 20），MulticaPlugin 默认全局 6 / runtime 3 / agent 2，Orca 默认无跨编排器总并发闸——叠加起来同时跑几十个 DSH/Claude 会瞬间打爆 rate limit 或本机 CPU/内存 | 同机混跑时**主动调低每一侧的并发上限**：例如 MulticaPlugin 配 `globalMaxConcurrentRuns: 2`、`agentMaxConcurrentRuns: 1`；上游 daemon 调低 `MULTICA_MAX_CONCURRENT_TASKS`（以 `config.go` 实际 env 键名为准）；Orca 避免一次 `worker-start` 大批派发。Orca 自己的 rate-limit 自动切号只覆盖它自己托管的 Claude/Codex 账号池，管不到 Multica 拉起的进程 |

---

## 18. 需要桥接开发的集成方案（设计蓝图，🧭 均未实现）

以下方案都需要写代码，落地前必须按本仓根 `AGENTS.md` 编写 OpenSpec change 并经用户批准，**不得直接修改 `thirdparty/` 留档**。本节给出基于已验证接口的具体设计、配置样例与取舍，方便后续提案直接引用。

### 方案 F：开发一个 Orca 插件（`trusted-worker`），在 Orca 侧边栏嵌入 Multica 面板与门禁

**适用场景**：你希望人平时就坐在 Orca 里看代码和 diff，不想切到浏览器/DSH 看 Multica 任务；希望在 Orca 右侧栏有一个「Multica」面板，点开 Issue 能一键在 Orca 打开/创建对应 worktree 并启动 agent，并在状态栏看到待办数量。

#### F1. 为什么不能照搬 `MulticaPlugin` 的 UI 代码进 Orca 插件？

- `MulticaPlugin` 能复用上游 `packages/views`，是因为它用 `HostCall` 替换了数据层并且跑在 DSH 的 React 页面里，样式依赖 DSH 布局与 token；
- Orca 插件面板跑在**隔离 `<webview>`**（`orca-plugin-frame://<key>/`）里：
  1. **frame 内完全不能访问外网**（第 10.8 节三重网络封锁），所以上游组件里任何直接 `fetch` 或 React Query 调外部 API 的逻辑在 frame 里都会失败——必须改成通过 `plugin.request` 走插件 Worker 取数；
  2. 上游 `packages/views` 深度耦合 `@tanstack/react-query` 的 QueryClient、TanStack 路由上下文、上游的 i18n 与 shadcn 组件与大量 npm 依赖，移植进无构建框架限制且**禁止裸包 import** 的 Orca frame 成本极高；
  3. 一旦复制上游 `packages/views` 代码，立即触发 **Multica License 1(b) 品牌与衍生 UI 条款**（第 12.1 节）。
- **结论**：Orca 插件的 Panel **自己写轻量 HTML/TS 视图**（看板列表、详情、Run 状态、按钮），把网络与业务逻辑全部放在 **Worker** 里。代码量小、跨桌面/Web 行为可控，也没有 Multica UI 许可证污染。

#### F2. 推荐架构与数据流

```mermaid
flowchart LR
  subgraph Orca["Orca 桌面（或插件宿主进程所在机）"]
    subgraph Frame["隔离 Frame：orca-plugin-frame://...<br/>无 Node、无外网、CSP 受限"]
      UI["Multica Panel HTML/TS<br/>window.orca.plugin.request(...)"]
    end
    subgraph Worker["Plugin Worker（独立 Node 进程，常驻）<br/>完整 Node：fetch / child_process / 定时器"]
      WAPI["Multica 客户端<br/>REST /ws / 或读上游 CLI"]
      OCLI["Orca 本地调用<br/>Host API orca.host.call +<br/>execFile(ORCA_CLI_COMMAND)"]
      MAP["映射表与缓存<br/>storage.set / 内存 + 磁盘"]
      HOOKS["策略 Hooks<br/>workspace.create.before 等"]
      MCPW["本地 stdio MCP wrapper<br/>（或由 multica mcp 直接提供）"]
    end
    SB["Orca 状态栏<br/>Multica: 3 running · 1 needs you"]
  end
  MServer["Multica 服务<br/>上游 REST/WS 或自建桥接端点"]
  RT["Orca Worktrees & Agents"]

  UI -->|"plugin.request（JSON ≤64KiB 入 / ≤1MiB 出）"| WAPI
  WAPI -->|"orca.panels.post（节流合并后推送）"| UI
  WAPI <-->|"HTTPS fetch + Bearer PAT（Worker 内发起，有网络权限）"| MServer
  WAPI --- MAP
  OCLI -->|"workspace.list / agent.launch / notifications.show"| Orca
  OCLI -->|"execFile('orca', ['worktree','create',...,'--json'])"| RT
  HOOKS --> OCLI
  SB --- Worker
```

**Worker 连哪一套 Multica？**
- **连上游 Multica（推荐用于本方案）**：接口完全公开标准——Worker 用 `fetch` 调 REST `GET /api/issues` 等，用 `ws` 或原生 WebSocket（Node 24 内置全局 `WebSocket`）连 `GET /ws?workspace_id=...` 并在 open 后首帧发 `{"type":"auth","payload":{"token":...}}`，掉线自动重连并回退低频轮询。
- **如果连 `MulticaPlugin`**：由于它的 `POST /api/multica` 挂在 DSH connection 层且**要求 DSH owner Peer 认证**（`README.md:154`），普通第三方 Worker 不能像调公开 REST 那样直接拿一把 token 去调它。可行方式只有：在**那唯一的 DSH Host 里**写一个小型本地桥插件/Job 主动暴露一个受 token 保护的 loopback HTTP 接口给 Orca Worker 调（内部再转 `HostCall`），或者走方案 C 让那个 DSH Host 自己做主控。**不建议为了直连 `MulticaPlugin` 去逆向模拟 DSH owner Peer 认证**。

#### F3. `orca-plugin.json` 示例（符合当前源码 schema 与 engine floor）

以下示例的每个 `Since` 字段都对照过源码常量（`mcpServers` 为 `1.4.276` 是其中最高的，所以 `engines.orca` 写 `>=1.4.276` 正好满足 `validatePluginEngineFloor`）：

```json
{
  "manifestVersion": 2,
  "id": "multica-bridge",
  "name": "Multica Bridge",
  "version": "0.1.0",
  "description": "Browse Multica issues in a sidebar panel, dispatch them to Orca workspaces, and report status back.",
  "engines": { "orca": ">=1.4.276" },
  "execution": "trusted-worker",
  "main": "dist/worker.mjs",
  "pluginApi": 1,
  "contributes": {
    "panels": [
      {
        "id": "board",
        "title": "Multica",
        "icon": "bot",
        "entry": "dist/panel.html"
      }
    ],
    "commands": [
      {
        "id": "multica.openFocusedIssue",
        "title": "Multica: Open Active Issue Workspace",
        "when": "workspace"
      }
    ],
    "settings": [
      { "key": "serverUrl", "title": "Multica Server URL", "type": "string", "default": "http://127.0.0.1:8080" },
      { "key": "workspaceSlug", "title": "Workspace Slug", "type": "string", "default": "default" }
    ],
    "statusBarItems": [
      {
        "id": "summary",
        "text": "Multica",
        "icon": "bot",
        "command": "multica.openFocusedIssue"
      }
    ],
    "hooks": [
      { "event": "workspace.create.after", "onError": "pass" }
    ],
    "events": [
      { "on": "workspace.changed" }
    ],
    "mcpServers": [
      {
        "name": "multica",
        "command": "/usr/local/bin/multica",
        "args": ["mcp", "--workspace", "default"]
      }
    ]
  },
  "capabilities": [
    { "kind": "workspace:read" },
    { "kind": "workspace:write" },
    { "kind": "workspace:create" },
    { "kind": "agent:read" },
    { "kind": "agent:launch" },
    { "kind": "notifications:show" },
    { "kind": "storage:own" },
    { "kind": "secrets:own" },
    { "kind": "settings:own" }
  ]
}
```

上面示例有 6 个细节是按源码校验规则专门设计的：

1. **Publisher 未填**：本地/开发目录安装时 publisher 为 `local`（插件 key 为 `local.multica-bridge`）；若从 Git URL 安装要求 `engines.orca >=1.4.246`（已满足），publisher 自动取 Git 仓库 owner。避免写 `stablyai` 等保留 publisher。
2. **Panel 省略 `ui` 字段**：默认就是 `"html"`（`ui` 字段本身 Since `1.4.246`，省略它少占一个版本要求；`icon: "bot"` 是允许的字符串枚举值）。`entry: "dist/panel.html"` 是普通 HTML 页面，里面用原生 `<script src="panel.js">`（相对路径同源可加载）调 `window.orca.plugin.request(...)`，不需要打包 React。若你希望页面在隐藏时保持 WebSocket 连接状态显示，可以考虑 `whenHidden`（但那要求 `>=1.4.291`，我们示例没用到所以保持 `1.4.276`；**更稳妥的做法本来就是状态全放 Worker，页面关了 Worker 照常维护 WS 连接**，重新打开页面时拉一次最新快照即可！）。
3. **`statusBarItems` 字段严格匹配**：已对照 [`plugin-status-bar-item-contribution.ts`](../../thirdparty/orca/src/shared/plugins/contributions/plugin-status-bar-item-contribution.ts) 第 49–86 行——它是 `.strict()` 对象，**只接受 `id`（必填）及可选的 `text`/`icon`/`tone`/`tooltip`/`command`/`alignment`**（没有 `title`）。`icon: "bot"` 在 `PLUGIN_PANEL_ICONS` 枚举内，`command: "multica.openFocusedIssue"` 与上面声明的 command id 一致（`validatePluginStatusBarItems` 会校验它必须存在）。我们没有写 `alignment`，因此不会触发它的 `Since: 1.4.300` floor。Worker 里再用 `statusBar.update` 按 WS 事件更新 `text`（如 `"Multica: 3 running"`）与 `tone`（枚举含 `neutral`/`accent`/`success`/`warning` 等）。
4. **`contributes.mcpServers` 为什么用 stdio `multica mcp` 而不是直接填 Multica 的 HTTP `/mcp` URL？**
   - 因为 `pluginMcpServerContributionSchema` **明确禁止 `headers` 字段**（注释：manifest 是公开的，secret 不能写进来，见 `plugin-mcp-server-contribution.ts:23`），而上游 Multica `/mcp` **强制要求 `Authorization: Bearer moa_` 或 `mul_`**，不带 header 直连必然 401！
   - 改成 stdio `multica mcp` 后，`multica` CLI 会自己按 `--token` → `MULTICA_TOKEN` → 本地登录配置 `~/.multica/config.json` 读 token（`cmd_mcp.go:56-63`）——只要宿主机上已用 `multica login --token mul_...` 登录过，就不需要把任何 secret 写进 manifest！
   - **注意 `command` 可执行文件位置**：用绝对路径（或用 `worker` 启动后探测实际路径？manifest 是静态 JSON 不能动态生成路径，所以静态写常见绝对路径或要求用户在 `PATH` 可用位置；同时在文档里告诉用户也可直接在 Orca Settings → MCP servers 手动添加 URL + header 方式替代，那样 header 存 Orca 私有存储更通用，而且支持按 workspace 开关）。**另外**：`contributes.mcpServers` 只让 Orca 在它启动 agent 时下发给支持注入的 agent——对 **DSH 只有在 ACP Chat 生效**，`dsh-tui` 终端仍需 DSH 自身配置（第 10.2、15.3 节）；且远端 host 上跑的 agent 若收到 stdio `command: "/usr/local/bin/multica"`，那台远端机器上也必须存在这个路径的 `multica` 二进制。
5. **Hook 选择了 `workspace.create.after`（`onError: "pass"`）**：它是纯观察 hook（Orca 不等待结果），适合工作区创建后异步在 Worker 的映射表里记下 `orcaWorkspaceId ↔ multicaIssueId`。如果还要做「未经立项/认领禁止建 worktree」，再加 `workspace.create.before`（`onError` 按你想要 fail-open 还是 fail-closed 选择，注意它的 2s handler deadline，见 F5）。
6. **`events` 声明与 `capabilities` 最小化**：因为 F4 的 Worker 代码里订阅了 `workspace.changed`，manifest 的 `contributes.events` 必须列出它（该事件 `Since: 1.4.246`，低于 `1.4.276` floor；且需要 `workspace:read`，已在 capabilities 里声明）。`capabilities` 没有申请 `terminal:send`、`terminal:read`、`history:read` 等暂时不用的权限，降低用户安装审批负担。

#### F4. Worker 代码骨架（核心通信与命令调用模式）

```ts
// dist/worker.mjs（纯 Node ESM，无外部依赖）
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const runFile = promisify(execFile)
const orcaBin = process.env.ORCA_CLI_COMMAND || 'orca'

async function runOrcaJson(args, signal) {
  const { stdout } = await runFile(orcaBin, [...args, '--json'], {
    signal,
    timeout: 60_000,
    maxBuffer: 8 * 1024 * 1024,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }
  })
  return JSON.parse(stdout)
}

export default async function activate(orca) {
  // 1. 读取设置与加密保存的 PAT（PAT 不放在 settings，因为 settings 是明文 JSON 配置）
  let patCache = null
  const getPat = async () => {
    if (patCache) return patCache
    const { value } = await orca.host.call('secrets.get', { key: 'multicaPat' })
    if (!value) throw Object.assign(new Error('请先在 Multica 插件设置里配置 PAT'), { code: 'not_configured' })
    patCache = value
    return value
  }

  const api = async (path, init = {}, signal) => {
    const { serverUrl } = await orca.host.call('settings.get', {}).then((s) => ({ serverUrl: s.settings.serverUrl }))
    const token = await getPat()
    const res = await fetch(`${serverUrl.replace(/\/$/, '')}${path}`, {
      ...init,
      signal,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init.headers || {}) }
    })
    if (!res.ok) throw new Error(`Multica HTTP ${res.status}`)
    return res.json()
  }

  // 2. 面板请求处理器：必须透传 context.signal 给 fetch / 子进程，面板关闭或超时会触发 abort
  orca.panels.handle('multica.listIssues', async (input, { signal }) => {
    return api('/api/issues?status=todo', {}, signal)
  })

  orca.panels.handle('multica.saveToken', async ({ token }) => {
    await orca.host.call('secrets.set', { key: 'multicaPat', value: token })
    patCache = token
    return { ok: true }
  })

  orca.panels.handle('multica.dispatchToOrca', async ({ issueId, title, repoId, prompt }, { signal }) => {
    // 显式 --branch 固定分支名（防 autoRename），返回 worktreeId 后写映射并评论回 Multica
    const branch = `feat/${issueId}`
    const created = await runOrcaJson(
      ['worktree', 'create', '--repo', `id:${repoId}`, '--name', issueId, '--branch', branch, '--agent', 'dsh', '--surface', 'chat', '--prompt', prompt],
      signal
    )
    await orca.host.call('storage.set', { key: `map:${issueId}`, value: created }) // 持久化映射
    await api(`/api/issues/${encodeURIComponent(issueId)}/comments`, {
      method: 'POST',
      body: JSON.stringify({ content: `已在 Orca 启动执行：分支 ${branch}` })
    }, signal)
    return created
  })

  // 3. 观察工作区创建（异步记录映射）与命令
  orca.events.on('workspace.changed', () => { /* 触发节流刷新并 post 给打开的 panel */ })

  // 注意：所有后台 Promise 必须 .catch，否则未捕获 rejection 会让整个 worker 退出！
  void refreshSummary().catch((err) => orca.log(String(err)))
}
```

同时注意 `plugin-authoring.md` 的规则：**panel 关闭后 HTML 页面默认销毁**，所以 PAT 的内存缓存 `patCache` 在 worker 闲置被回收后自然清空，没问题；但 token 绝不能拼进发给 frame 的消息或 URL query 里。`storage` 存非密映射，`secrets` 存 PAT。若 `secrets.protection` 返回 `unavailable`，`secrets.set` 会失败——这时应提示用户改用 `multica login` 本地登录态（worker 只需读 `os.homedir()` 下 `~/.multica/config.json` 或用 stdio CLI，由 CLI 自己处理登录态），**不要退而把 PAT 明文写进 `storage.set`**。

#### F5. 用插件 Hooks 做「团队门禁」的正确姿势（结合 10.7 节限制）

| 你想要的治理规则 | 该用哪个 Hook | 能拦住吗 & 注意事项 |
| --- | --- | --- |
| 创建 worktree 时必须关联一个真实且未完成的 Multica Issue | `workspace.create.before`（可配 `onError: "deny"`） | **能拦 Orca 的 workspace 创建**（UI、CLI、编排都走这）。payload 有 `{ kind, projectId, name, branch?, base? }`，但没有自定义 Multica Issue 字段——可通过命名约定（如 `name` 或 `branch` 里带 `MUL-123`）解析出 Issue ID，或只允许维护一份「已批准分支/名称白名单缓存」。**必须在 2s handler deadline 内返回**：预先用 Worker 后台 WS/轮询把「开放 Issue 编号集合」同步到本地内存缓存，hook 里**同步查缓存立即返回 `{ deny: ... }`**，绝不在 hook 里 `await fetch(远程 Multica)`！ |
| 起 agent 前注入 Multica 回调配置（仅限 local host） | `agent.launch.before` | 可改 `command` 与 `env`（最多 64 个自定义变量、不能 `ORCA_*` 前缀）。**先查 `event.workspaceId` 并用 `workspace.list` 确认 `hostId` 是 `local` 再注入本地脚本路径**（10.8 节空间错位陷阱）；payload 里看不到完整 env（安全设计，`env` 初值为空对象让你填要追加的变量）。注意**已保存会话的 resume 不触发此 hook** |
| 给编排/CLI 下发的 prompt 自动附加 Multica 任务上下文 | `agent.prompt.before` | 只拦 `launch`/`driving`/`orchestration` 输入，**不拦人手敲的 prompt**，不会烦扰人工操作。可在 2s 内从本地缓存给 prompt 追加 Issue 链接与验收要点 |
| 拦截 DSH 在终端里执行危险的 `rm` / `git push` 工具调用 | **Orca `agent.tool.before` 做不到** | 该 hook 只有 Claude Code 会执行 deny，**对 DSH 结果会被忽略**（SSH/WSL 上也未接入）。要拦 DSH 工具调用应在 DSH 侧做（例如 `multica`/`acp` profile 里挂 DSH hook 或包装 `ctx.tools` 的插件），或者使用 DSH 自身的 sandbox / approval 策略（Orca ACP 已提供权限档位） |
| 阻止人在 Orca 终端里手动执行某条命令 | **做不到**（`terminal.send` 不拦人敲键盘） | 官方刻意设计「A person typing is never hooked」。这类需求只能靠 PTY shell 包装或 OS 权限，不应靠插件 hook |

---

### 方案 G：外部桥接服务 / 协调器——把 Orca 作为 Multica 的执行后端之一

**适用场景**：你希望业务入口和状态机统一在 Multica（上游为主），用户在看板上分配任务或触发 Autopilot，后台由 Orchestrator Bridge 把任务派给 Orca（利用 Orca 的 worktree 创建、远程主机池、PTY 存活保持、Agent Session 管理、worktree 内工具链），执行完后自动回写 Multica 评论、链接分支/PR 并更新状态。

#### G1. 为什么不推荐「把 Orca 伪装成 Multica 原生 Runtime 注册进 daemon」？

我们评估了两条「假装 Runtime」的路，都行不通或代价过高：

1. **上游 Multica 的 Runtime 注册**：daemon 向 server 注册的 `agent_runtime` 必须绑定一个受支持的 `protocol_family`（`SupportedTypes` 那 31 个之一，或自定义 runtime profile 基于某个已有 family 派生）。每个 family 的 Go backend 在 `Execute()` 里**按固定格式 spawn 子进程并解析 stdout 协议**。如果你选 `protocol_family = 'dsh'`，`dshBackend` 就**必然**执行 `dsh --profile multica --stdio` 并往 stdin 写 `{"v":1,"type":"execute",...}`：
   - 你没法让它去 spawn Orca 的会话而不写 wrapper；如果你写一个可执行文件冒充 `dsh` 并在内部调 Orca API，那你实际上是在写一个 **`Multica dsh v1 JSONL ↔ Orca 接口` 协议翻译器**（见方案 H），而不是简单「注册一个地址」。Multica 的 Runtime 模型**没有「远程 HTTP Runtime endpoint」这种注册类型**（它是 daemon 在本地拉起子进程的标准模型）。
2. **`MulticaPlugin` 的 Runtime**：来自本机 `ProviderRegistry` 硬编码注册的 5 个 adapter（`registry.ts`），`ProviderId` 是闭合枚举（`config.ts` schema 只允许那 5 个），并且 README 明确不支持其他机器注册 Runtime。**没有任何零改动的扩展点能把外部 Runtime 加进 `MulticaPlugin`**。

因此，**最现实、最解耦的方式是在两边之外写一个独立的「桥接协调器」（Orchestrator Bridge）**，两边内核都不改，通过各自的公开接口协作。

#### G2. 桥接器架构与数据模型（🧭 设计建议）

```mermaid
flowchart TB
  subgraph MS["上游 Multica（SSOT：业务任务状态）"]
    API[REST /api/issues, /api/tasks/{id}/cancel]
    WSHUB["WS /ws<br/>issue:updated, comment:created, task:*"]
    PLSQL[(PostgreSQL)]
  end

  subgraph BR["独立 Bridge 服务（可部署在本机或常开服务器）"]
    WATCH["Multica 事件监听<br/>WS 订阅 + 断线重连后按 updatedAt 对账"]
    QUEUE["幂等派发队列<br/>认领标记（标签/专用负责人）防双跑"]
    MAPDB[("Bridge 映射库（SQLite/Postgres）<br/>run_id ↔ task_id/dispatch_id ↔<br/>hostId + worktreeId + sessionId/handle")]
    EXEC["Orca 执行驱动器<br/>orca CLI --json 或本地/WS RPC"]
    SYNC["状态/结果同步器<br/>去抖 + 防回环 + 作者标注"]
    REC["对账与恢复 Reconciler<br/>定时核对双端真实状态"]
  end

  subgraph OC["Orca（执行真源：进程/终端/diff）"]
    OCLI["orca CLI / RpcDispatcher"]
    ORT["OrcaRuntimeService<br/>parts.workspaceCreation / chatHost / workers"]
    OWT["Git Worktrees + Agent Sessions"]
  end

  MS <-->|"HTTP + WS（mul_ PAT 最小权限）"| BR
  BR <-->|"UDS / WS RPC（本地 token 或配对设备）"| OC
  ORT --> OWT
```

**桥接映射表（Mapping DB）必须持久化的字段**（这是桥接器重启不丢状态、不重复派发的根本）：

| 字段 | 说明 |
| --- | --- |
| `multica_issue_id`、`multica_run_id`（若派生了上游 run 记录） | Multica 侧业务与运行标识 |
| `dispatch_request_id` | 桥接器生成的全局唯一幂等键（每次派发重试同一操作复用） |
| `orca_host_id` | `local` / `ssh:...` / `runtime:...`（必须记录！不能只记路径） |
| `orca_worktree_id` 与 `worktree_path` | 用 `worktreeId`（`repoId::path`）做 Orca 内选择器，路径仅用于 git 检查和展示 |
| `orca_mode`（`orchestration` / `chat` / `terminal`） | 决定后续用哪组命令跟踪与取消 |
| `orca_task_id`、`orca_dispatch_id`（若走 Orchestration `worker-start`） | 监督式编排的权威句柄，状态查询和停止都按 `dispatchId` 路由 |
| `orca_session_ref`（chat 的 agent/session id）或 `terminal_handle` | 会话跟踪、读取输出、`agent send` / 关闭使用 |
| `orca_branch`、commit 范围（base sha → head sha） | 追踪产出，防止「未提交被当成完成」或「拿旧 base 重做」 |
| `last_orca_state`、`last_multica_revision`、`last_synced_event_id` | 去抖与增量同步水位，防循环触发 |
| `lifecycle_state`（`starting` / `running` / `settled` / `stopping` / `cleanup_unconfirmed`） | 显式区分「已出结果但进程未死」与「已销毁」，避免重派时撞上活进程 |

#### G3. 三种可选择的 Orca 侧执行粒度（按需求选一种，不要混着用）

| 执行方式 | 桥接器调用的命令 | 完成判定依据 | 适合场景与缺点 |
| --- | --- | --- | --- |
| **G-A：Orca Orchestration 监督 Worker**（推荐用于「自动无人值守执行」） | `orca orchestration run-create` / 复用固定 run → `orca orchestration task-create --spec ... --json` → `orca orchestration worker-start --task <taskId> --worktree new-child --repo id:<repoId> --agent dsh --json`（或跨机加 `--on <env>`）→ 跟踪用 `orca orchestration worker-show --dispatch <id> --json` / `worker-read` | **以 `worker_done` 落定（settled）为准**（`worker-show` 里的 task/dispatch 状态），而不是「进程退出」或「terminal 文本看起来结束了」 | 与 Multica 的 Run/Task 模型最接近；自带任务状态机、邮箱、重试与决策门。注意：① 编排当前标为 Experimental（`orchestration.mdx:12-16` 说开关面板暂时不可用但 CLI 仍可谈运行中的 runtime，生产前需在你装的版本实测验证可用性）；② 需要 DSH 按 preamble 主动调 `orca` CLI 回报 `worker_done`，否则终端进程退出未报告会被判 failed 退回 ready 重试（需防无限重试打爆额度） |
| **G-B：Orca Agent Chat 会话（ACP）**（推荐用于「希望结构化消息、MCP 注入和权限档位」） | `orca worktree create --repo ... --branch ... --json`（可先不带 agent 或 `--agent dsh --surface chat --prompt ...`）→ 后续追问用 `orca agent send --id <ref> --text "..." --json`（打断改向加 `--now`；**首发不要传 `--retry-request`**，原因见 G4）→ 等待用 `orca agent wait --request-id <requestId> --timeout 60 --json`，读取用 `orca agent read --id <ref> --limit 30 --json` / `agent list` | 以 `agent wait` 返回 `status === 'done'`（进程退出码 0）+ `agent read` 会话输出 + 检查工作区 `git status` / commit 情况综合判定 | 享受 Orca ACP 的权限控制、MCP 注入（可直接给这个会话注入 Multica `/mcp` 让它自己读写 Multica！）和 Chat 体验。注意 `agent send/wait` 面向 chat 会话（代码注释明确），对纯终端 agent 不适用；`--now` 对 DSH 的底层行为见 6.2（可能走 cancel-and-resend） |
| **G-C：Orca 终端 + Prompt（简单直接）** | `orca worktree create --agent dsh ...` 或 `orca terminal create --worktree ... --command ...` + `orca terminal send` / `terminal wait --for tui-idle` | 进程退出或 `tui-idle` **只能算「暂时没动」**，必须配合输出哨兵/明确指令格式/测试命令退出码，不能单凭 idle 判成功 | 最通用、什么 CLI 都能跑，但状态判定最弱（TUI 空闲 ≠ 任务完成），建议只用于短命令或非 agent 脚本任务 |

**G-B 的一个特别省心的组合技巧**：如果你用 G-B 通过 `orca agent launch --agent dsh --surface chat` 启动 DSH Chat，**同时给 Orca 的这台 host 配好上游 Multica 的 MCP（B2 节）并在任务 prompt 里写清 Issue ID 和交付要求**，那么 Orca 里的 DSH 可以通过 ACP `session/new` 直接拿到 Multica MCP 工具，**自己在干活过程中就能用 MCP `add_comment` / `update_issue` 回写进度**，桥接器只需做兜底汇总与终态兜底回写（桥接器回写前检查最近评论里是否已有该 `dispatch_request_id` 标记，避免和 agent 自己的评论重复刷屏）。

#### G4. 取消、Steer、重启恢复与「不重复执行」设计（直接借鉴两边最好的机制）

1. **取消（Cancel）必须走「证明退出」而不是「发了请求就算取消」**：
   - 桥接器收到 Multica 取消请求（监听 WS 或轮询发现 issue `cancelled` / 上游 task cancelled）后：
     - G-A 模式调 `orca orchestration worker-stop --dispatch <dispatchId> --json`。如果返回非零或 `stop_unknown`（`orchestration.mdx:219`），**绝不能把桥接记录直接标成「已停止」**——标记为 `cleanup_unconfirmed`，进入对账队列轮询 `worker-show` / 进程检查，直到确认退出或转人工处理；
     - G-B / G-C 模式优先通过 Orca RPC 取消当前 turn（或 `orca terminal close --terminal <handle>` 关闭终端，但要确认该 handle 确实是本桥接器创建的 agent 终端，对附着的外部终端不要误杀）；
     - 在 Multica 侧确认取消前，不要让同一 Issue 的新任务复用同一个 worktree 目录（参考 `MulticaPlugin` 的 `process_cleanup_confirmed=0` 阻断逻辑，`scheduler.ts:100-105`，以及上游 Multica 的 `/process-cleanup-confirmed` 回报）。
2. **防双执行（防 Multica 自己的 daemon 和桥接器同时跑同一任务）**：
   - 上游 Multica 的 daemon 认领机制只保护**经过 `/api/daemon/tasks/claim` 的任务**。如果你的桥接器是监听「未分配任务」或某个状态自己决定派给 Orca，而某个上游 daemon 同时也把这个任务 claim 走了，Multica 自身的防双 claim 机制**管不到你的外部桥接器**！
   - 干净的隔离约定（三选一）：
     - **专用 Agent 身份**：在 Multica 里创建一个名为「Orca Worker Pool」的专用 Agent，**不让任何本地 daemon 的自动认领池绑定/监听它**（上游 daemon 认领按 runtime/agent 匹配），只由桥接器按 `assignee_id == 这个专用 Agent` 且 `status == 'todo'` 去拉取任务，并用桥接器自己的 DB 事务/唯一约束保证一个 `multica_issue_id` 同一时刻只有一个活跃 bridge job；
     - **专用标签/状态 + 乐观认领**：用特定 label（如 `executor:orca`）标识只允许 Orca 执行的任务，Multica 的常规 runtime 不给这类任务分派；桥接器开始执行前先把任务状态从 `todo` 改为 `in_progress`（带 revision 检查或条件更新，若服务端支持 `If-Match`/revision 冲突返回 409 则认领失败即退出）；
     - **桥接器建在 Multica 的 Plugin Hook 里**：上游 Multica 有自己的工作区插件系统（`Contributes.hooks` 支持 `triggers`、`events`、`schedule` 和后端 HTTP 回调，第 13.6 E 节）——你可以写一个 Multica 插件 hook 作为服务端事件入口（由 server 签名触发），hook 再调用你部署在可信内网位置的 Bridge 服务（带 HMAC 校验）去派 Orca。这样触发源就是服务端确定的事件，不需要 Bridge 盲轮询猜认领！
3. **幂等与重试（Orca CLI 的几个参数有互斥与 replay-only 语义，务必按源码用对）**：
   - **`worktree create` 分带不带 `--agent` 两种情况**（[`worktree-create-idempotency.ts`](../../thirdparty/orca/src/cli/workspaces/worktree-create-idempotency.ts) 第 28–37 行）：
     - **不带 `--agent`**：幂等参数是 **`--retry-request <id>`**（首发省略时 CLI 自动生成 `randomUUID()`）；重试时传同一个 id 只回放已完成的创建结果；
     - **带 `--agent`**：必须用 **`--retry-launch <operationId>`**（`agent launch` 同理用 `--retry-launch`）；**此时若传 `--retry-request` 会直接报 `invalid_argument: --retry-request cannot be used with --agent; use --retry-launch <operationId> instead.`**，反过来不带 `--agent` 传 `--retry-launch` 也会报 `--retry-launch requires --agent`（`worktree.ts:80-86`）。
   - **`agent send` 的 `--retry-request` 是「只回放」而非「幂等首发」**（[`agent-send-wait.ts`](../../thirdparty/orca/src/cli/agents/agent-send-wait.ts) 第 21–38 行、`src/cli/runtime/client.ts` 第 132–135 行、`runtime-request-envelope.ts` 第 16–26 行）：
     - **首发（不带 `--retry-request`）**：CLI 内部生成 `orchestrationRequestId = randomUUID()` 发送并落回执；如果结果不确定而失败，错误对象的 `data.orchestrationRequestId`（`originalCommand`）以及 stderr 里的 `Orchestration mutation request ID: <id>` 会给出这个 ID（同时 `data.requestSent === false` 表示确认未发出）；
     - **重试（带 `--retry-request <原首发 id>`）**：请求会带上 `ORCHESTRATION_REPLAY_ONLY_CONTRACT_VERSION`，服务端**只回放已存在的执行回执；若服务端根本没收到过该请求，它什么都不会发送**！因此桥接器绝不能自己新生成一个 UUID 传给 `--retry-request` 当作首次派发——那样消息会静默丢失。两种正确做法：① 首发不带 `--retry-request`，失败时捕获并解析 CLI 返回的 `orchestrationRequestId` 再用它重试；② 桥接器绕过 CLI 包装、直接对 Runtime RPC 发起调用并在请求 envelope 里填自己预生成的 `orchestrationRequestId`（与首次回执关联）。
   - **`agent send` 的返回与 `agent wait` 的正确读取方式**（[`agent-conversation-contracts.ts`](../../thirdparty/orca/src/shared/agent-conversations/agent-conversation-contracts.ts) 第 98–137 行）：
     - `agent send --json` 成功被接纳时返回 `{ status: 'accepted', receipt: { v: 1, kind: 'chat', orcaSessionId, requestId, ... } }`（若被会话在准入前拒绝则返回 `{ status: 'refused', code, message }`，CLI 抛错退出且未发出任何内容）；
     - `orca agent wait --request-id <receipt.requestId>` 里的 `requestId` 用的是上面 `receipt.requestId`（`--timeout` 单位是秒，默认 60，最大 **600 秒**，见第 89–90 行）；
     - ⚠️ **不能只看 `agent wait` 的进程退出码**：CLI 退出码规则是 `status === 'done'` → **0**、`timed_out` → **2**、其他（含 `unproven`）→ **1**（`agent-send-wait.ts:68-69`）。但 `AgentWaitResult` 类型明确注释 `Only done says the turn that took this message ended, and only success that it answered`——即 **`status: 'done'` 时 `outcome` 仍可能是 `'failure'` 或 `'cancellation'`**（外加 `turn: 'own' | 'shared'`，表示这条消息是否并入了别的 turn）！所以桥接脚本解析 JSON 时必须同时检查 **`status === 'done' && outcome === 'success'`** 才算业务成功；`exit 2`（`timed_out`）只表示本次等待时间到、agent 可能仍在工作，应继续观察而不是重发 prompt。
   - 本地 socket 调用始终遵守 Orca `isRequestUnsent` 原则：只有确认未连上/未发出时才直接重发业务内容；已发出后断连，先 `orca worktree ps --json` 或 `agent list` 查实际结果。
   - **绝不自动运行 `orca open` 或拉起桌面 GUI 来「恢复连接」**（Orca `transport.ts` 注释明确提醒重启时不要抢用户桌面焦点）；若桥接器部署在无桌面服务器上，应直接连远端 `orcad` 的 WebSocket（需先完成 `orca pair devices` 设备配对）或在服务器上跑 `orca serve`（默认绑 `127.0.0.1`）。
4. **防状态回环（Bridge Loop Prevention）**：
   - 桥接器回写 Multica 评论/状态时，**不要在正文里 `@mention` 任何 Agent**（上游普通 REST/CLI 评论里的 @mention 会触发新的 run 分派）；回写状态只改 `status` 字段，**不要顺带改 `assignee_id`**（assign 给 agent 会触发新 run）。
   - 虽然上游 MCP/REST 评论都会触发 WS 事件，桥接器收到 `comment:created` 或 `issue:updated` 事件时，先检查是否由桥接器自己的写入产生（用评论里嵌入的不可见标记或记录自己的 `requestId`/最近写入哈希缓存去重），忽略自己的回声事件。
5. **作者身份与可追溯性**：
   - 桥接器用 `mul_` PAT 发评论，在 Multica 里显示的作者会是**PAT 所属的那个真人**（如「张三」）。为了团队不误解，桥接器发出的每条评论**必须带上固定前缀**（例如 `[Orca Bridge · agent=dsh · run=...]`），并在末尾附上 Orca 工作区与分支/会话标识（`host=ssh:build-01, worktreeId=..., branch=..., session=...`）。
   - 也不要试图把上游 `mat_` task token 塞给桥接器外部使用：`mat_` 只能由上游 daemon 在 claim 时获得、绑定单任务、且调 `/mcp` 直接 401。
6. **生命周期收尾（别让 Orca 里堆满僵尸会话）**：
   - Orca 的 chat / 终端在工作完成后**默认继续留在工作台里**（供人继续追问），而 DSH ACP 本身也「no session/delete」（`dsh-acp-launch-spec.ts:215`）。
   - 桥接器应该区分：把 Multica Issue 标为 `in_review` 时**保留** Orca 的 worktree 和会话（因为接下来人要打开 Orca 审查 diff、发批注让 agent 改！这正是两边搭配的最大价值）；等 Multica Issue 真正变为 **`done`** 或 PR 合并后，再由桥接器（或 Orca 自身的 workspace cleanup 规则，限定 Orca 自己创建的带 `multica/` 标记的工作区）去清理 Orca worktree。如果 issue 被 `cancelled`，先停掉 agent 进程，再根据保留策略清理或保留现场。

#### G5. 双向状态映射表（显式定义词汇表，不要凭感觉映射）

| 上游 Multica 状态 | 桥接语义 | Orca 侧状态 / 事实 |
| --- | --- | --- |
| Issue `backlog` / `todo`（未分派执行） | 尚未启动任何 Orca 会话 | 无映射或仅有占位记录 |
| Issue `todo` → 触发 Orca 执行（或上游 `task:queued`） | 桥接器已受理，正在准备 Orca worktree / 启动会话 | `worktree create` 进行中或 `agent launch` 已发出 |
| Issue `in_progress`（或 Run running） | Orca agent 正在工作 | `agents.list` 中 `state === 'working'`，或 `terminal` 活跃且有非 idle 状态；Orchestration Dispatch 处于 dispatched |
| Issue `in_progress` + 评论说明「等待输入」（不建议直接改 `blocked`，看团队习惯） | Agent 在问你/等审批 | Orca `state === 'waiting'` 或 `'blocked'`（两者都表示需要人介入，见 `plugin-host-api.md:31`）。**注意 Orca 的 `blocked` 是「等人」而 Multica 的 `blocked` 常被用作「被 blocker 任务卡住」——两者语义并不完全一致！** 所以桥接器**不要**把 Orca `blocked` 自动同步成 Multica Issue `blocked` 状态（那会让 Multica 误以为它被别的 blocker issue 卡住而阻止分派），而是发一条评论说明「Orca agent 正在等待审批/输入」并保持 `in_progress` 或发通知给负责人。这是一个非常实用的语义避坑点！ |
| Issue `in_review` | 执行完成，等待人审代码/PR | `worker_done --outcome succeeded` 或 chat turn 完成且 agent 离开 `working`，桥接器已回写总结评论与分支/PR 链接。Orca 会话保持存活，供人在 Orca 里批注续改 |
| Issue `blocked`（仅当人工或明确外部依赖置为该状态） | 外部依赖阻塞（非普通等人回话） | 桥接器暂停自动重试与后续派发，在 Orca 里不杀会话，等 Multica `issue:updated` 变回 `todo`/`in_progress` 再继续 |
| Issue `done` | 人已确认完成 / PR 已合并 | 桥接器做收尾（可选释放 worker / 关闭不再需要的临时会话；worktree 保留或按保留策略清理） |
| Issue `cancelled` 或任务 cancelled | 取消执行 | 走 G4 的「停止 + 确认退出」流程；只有确认进程已死才认为完全清理 |

---

### 方案 H：协议级 Runtime Wrapper（`dsh` v1 JSONL ↔ Orca Chat ACP 或 Orca CLI）

**是什么**：写一个冒充 `dsh` CLI 的可执行 wrapper（例如放在独立目录的 `dsh-orca-shim`，通过上游 daemon 的环境变量 `MULTICA_DSH_PATH` 指向它，让 daemon 以为它是 `dsh`）。它接收上游 daemon 发来的 `dsh --profile multica --stdio` 参数和 v1 JSONL `execute`/`cancel` 帧，内部转成对 Orca 的调用（例如在 Orca 里 `agent launch --agent dsh --surface chat --prompt ...` 并通过 Orca ACP 会话或 `agent read/wait` 读结果），再把结果翻译回 `session` / `text` / `tool_call` / `result` 帧写给 daemon。

**为什么理论上可行**：
- 上游 daemon 与 `dshBackend` 之间只认标准输入输出的 v1 JSONL 帧（`ready`、`session`、`text`、`thinking`、`tool_call`、`tool_result`、`usage`、`result`），不关心对端是不是真 `dsh`；
- 上游还要求通过 `MULTICA_DSH_PATH` 探测、`--list-models` 列模型、`--probe` 探活和 profile manifest 检查——wrapper 需要**同时模拟** `--probe` 输出合法 probe 帧（且 profile manifest 检查要求 `multica` profile 存在并含指定 bundle 名，否则 daemon 在 probe 前就判 `missing-profile` 不启动！所以**光做 wrapper 还不够**，还得让 daemon 的 `inspectDshProfileManifest` 通过——或者修改上游 daemon 代码跳过 profile 检查，这就不满足「不改上游」前提了）。

**成本与不推荐作为首选的原因**：
1. **前置门槛绕不开**：上游 `dshBackend` 强依赖 `multica` profile manifest 检查与 `dsh --list-models` 协议输出，伪装 CLI 必须一并仿真这些非执行协议面；
2. **语义有损映射**：Multica 的 `cancel` 帧要求 3s 内干净取消并返回终态，而 Orca 里如果底层 DSH 当前轮被取消，Orca chat 的取消语义、后台子任务仍在跑的语义（`native-chat.mdx:107` 提到 Claude 的后台命令/subagent 可能继续跑）很难严格对齐；Multica 期望进程结束即 Run 结束，而 Orca 会话进程是常驻复用的，wrapper 必须自己维护进程/会话池映射，否则每个 Run 都在 Orca 里新开一个会话，跑几百次后 Orca 侧边栏爆炸；
3. **Steer 依然不通**：上游 `dshBackend` 本身就不支持 supplement steer，所以就算 wrapper 接了 Orca ACP 的 steer，上游也不会往这个 backend 发 mid-turn supplement；
4. **失去原生协议链路**：上游 daemon 的进程监督（进程组信号、OOM、stdout 背压）作用在你的 wrapper 上，真正的 agent 却跑在 Orca 的 Runtime/daemon 里——跨了一层进程树边界，上游 `process-cleanup-confirmed` 可能确认的是 wrapper 死了，而 Orca 里的 DSH 会话进程其实还活着继续写代码！**这一点违背了上游取消语义的安全初衷**，风险很高。

**结论**：除非你决心正式给 Multica 上游贡献一个新的 `protocol_family: "orca"` backend（让上游 Go 代码原生调用 Orca 的 WS RPC 并在 server/daemon 侧管理远端会话池与取消确认——这需要改上游 Multica 源码或维护 fork，不在本仓只读对照约束内），否则**方案 G 的外部桥接器（松耦合、按 dispatch 跟踪、显式收尾）远比方案 H 的 CLI 伪装安全划算**。

---

## 19. 风险、安全与合规总清单

下表汇总全文所有实操雷区，方便落地前逐条打勾核对：

| # | 风险项 | 触发条件 | 后果 | 规避措施（均有前文代码依据） |
| --- | --- | --- | --- | --- |
| 1 | **两个 DSH Host 共享同一 `MulticaPlugin` `stateDir`** | 桌面 DSH 和 Orca `acp` profile 同时加载 `dsh-multica-plugin` 且不隔离 `stateDir` | 后启动的 Host `recoverAll` 把对方正在跑的 Run 标 `failed`、Issue 退回 `todo`、发失败 Inbox；原进程变孤儿跑完且结果被丢弃 | **同一 `stateDir` 同一时刻只挂载一个 Host**。多用协调者模式（方案 C），或选上游中心化 Multica |
| 2 | **任务被 MulticaPlugin 与 Orca 双跑** | 在方案 C 中把 Issue assign 给 MulticaPlugin 的 agent（自动触发它的 Run），同时又让协调者派给 Orca | 两个 agent 并行改代码、互相覆盖或产生冲突分支 | 交给 Orca 的任务不要 assign 给会触发自动 Run 的执行 Agent（用 member 负责人/未分配 + 标签约定） |
| 3 | **跨 Host 误连外部目录 `in_place` 改代码** | 把 Orca 正在用的 worktree 路径配给 Multica 当 `local_directory` `in_place` 或 `MulticaPlugin` `in_place` | 两边同时改同一批未提交文件；`MulticaPlugin` 的 `inPlaceOwners` 只是进程内锁，完全锁不住 Orca | 跨系统交接一律走 commit/branch/PR 在新 worktree 接力；不要跨系统共享可写目录做并发 in-place |
| 4 | **Orca 默认隐藏外部 worktree，误以为「没建成功」** | 在 Orca 侧边栏找不到 Multica 建的 worktree | 手动重复创建或误删目录 | 外部 worktree `ownership='external'` 且默认 `hide`；用 `git worktree list` 或 Non-Orca worktrees 查看；删除前确认归属 |
| 5 | **分支名被 Orca 自动改名** | 用 Orca 自动命名创建 worktree 后按原分支名找它 | 外部脚本找不到分支或 checkout 错分支 | 桥接脚本显式传 `--branch` 固定名字，后续一律按返回的 `worktreeId` 选择目标 |
| 6 | **跨系统交接看不到未提交改动** | Orca 里改了没 commit 就让 Multica 接着干 | 新 worktree 从旧 `HEAD` 拉出，上一棒代码「丢了」 | 交接前显式 `git commit`（跨机 `git push`），下一棒基于该分支/commit ref 启动 |
| 7 | **`multica` profile 缺 `@multica-ai/dsh-runtime`** | 装了官方 `dsh` 就期望 Multica 的 dsh provider 直接可用 | Probe 失败、Runtime `offline`/`unavailable` 或 `--stdio` 协议不识别 | 自建 `multica-ai/dsh-multica-runtime`（尚未上公共 npm）并用 `dsh plugin --profile multica add` 安装，验证 `dsh --profile multica --probe` 通过；先用 `--probe`/`--dump-config` 检查 |
| 8 | **MulticaPlugin 的 dsh 权限/MCP/steer 预期落空** | 在 MulticaPlugin UI 给 dsh agent 选 `isolated-autonomous`、配 MCP、点 steer | `steer` 返回未接受；`mcp_servers` 为空没挂上 MCP；`permissionMode` 没传给子 dsh（沙箱审批由 profile 决定） | 要 steer/注 MCP/严格权限管控时用 Claude/Codex/Antigravity，或改用 Orca ACP Chat 跑 DSH；dsh 权限在 `multica` profile 自身配置里固化并实测 |
| 9 | **`MulticaPlugin` 的 `allowInPlace` 默认开启与模型自证** | `allowInPlace: true` 且模型在 `multica_run` 里自己传 `inPlaceAuthorized: true` | 模型不经人类弹窗直接改原目录文件，插件不备份原文件 | 对重要目录把 `allowInPlace` 设为 `false`，强制走 `worktree`；worktree 只含已提交代码 |
| 10 | **MCP 注入在 `dsh-tui` 终端不生效** | 只在 Orca Settings → MCP servers 打开 dsh 开关，期望 `dsh-tui` 用上 | 终端里 DSH 看不到 MCP 工具 | `dsh-tui` 用 DSH 自身 profile 的 MCP 配置 + `--dump-config` 验证，或直接让 agent 用 CLI；ACP Chat 才支持 Orca 的 `mcpServers` 注入 |
| 11 | **插件 `mcpServers` 直连需鉴权的 HTTP MCP** | 在 `orca-plugin.json` 的 `mcpServers` 写 Multica `/mcp` URL | 因 manifest 禁 `headers` 导致缺 `Authorization` 返回 401 | 改用本地 stdio `multica mcp`（复用 `multica login` 登录态）或在 Orca Settings → MCP servers 手动配带私有 headers 的 server |
| 12 | **Token 类型混用导致 401 / 越权** | 拿 `mat_` 调 `/mcp`；拿 `mcp:read` PAT 调 REST；拿上游 token 去 MulticaPlugin `/api/multica`；拿 bridge token 在外部用 | 请求被拒绝，或误给用户高权限 | 按 13.6 凭证表严格分流：上游 `/mcp` 用 `moa_`/带 MCP 权限的 `mul_`；CLI/REST 用普通 `mul_`；MulticaPlugin 外部调用需其 DSH owner 通道；bridge token 仅限 Run 内且随终态失效 |
| 13 | **JSON 输出参数写错** | 给 `orca` 传 `--output json` 或给 `multica` 传 `--json` | CLI 报未知 flag 或返回非预期文本导致解析失败 | Orca 统一 `--json`；`multica` 统一 `--output json`（部分默认 json 的查询除外，显式写最稳） |
| 14 | **RPC 状态误判导致双写同一 session** | 在一个 DSH session 还在 Orca 终端里运行时，又在另一个 Chat/Multica 进程里 `--resume` 同一 session ID | 会话日志交叉写入、上下文混乱或报 `session is already active` / `session cwd does not match` | 同一时间一个 session ID 只由一个活跃进程持有；跨工具续聊优先复制/fork 会话或确认原进程已退出；利用 Multica 上游的 `MULTICA_DSH_SESSION_ROOT` 隔离 session 池 |
| 15 | **Orca ACP 权限 patch 影响其他 DSH 插件** | 在 `acp` profile 安装了依赖原 `permission` 服务（`inject: ['permission']`）的第三方 DSH 插件 | Orca 临时 patch 将 `permission` 行 `disabled: true` 后，该插件可能因服务缺失无法激活 | 不在 `acp` profile 混装不兼容插件；需要完整自定义插件生态的 DSH 任务优先在 `dsh-tui` 或独立 profile 跑，并用 `--dump-config` 与实测验证 |
| 16 | **插件 Worker 不是沙箱 / 远端路径错位** | 在 Orca 插件 worker 里处理敏感 token、或在远端 workspace 的 agent 命令里写桌面 worker 的本地 socket/路径 | worker 以你的 OS 权限读文件联网；远端 agent 访问不到桌面机的路径/socket | 只安装可信来源 worker；PAT 存 `secrets`（无 keyring 时拒绝写则改用 CLI 登录态）；注入路径前查 `workspace.list` 确认 `hostId` 为 `local` 且非 WSL 路径 |
| 17 | **配额叠加与模型费用失控** | 上游 daemon（默认单机 20 并发）+ MulticaPlugin（默认全局 6）+ Orca 多 agent 同时跑 | 打爆 CPU/内存或模型 API rate limit，产生高额账单 | 调低各侧并发（如插件降到 2/1），同机混合跑设总预算上限；Orca 权限审批默认只让人批，不轻易开启「协调者代批权限」 |
| 18 | **外部命令与 prompt 注入** | Bot / 插件处理来自邮件、issue、评论、webhook 的外部文本 | 外部文本伪装成指令诱导 agent 执行危险操作（Orca 官方明确说明这类规则靠模型自觉，非全部代码强制） | 外部输入触发的任务默认用 `Ask for approval` / `workspace-write` 权限，不要 `Full access`；审查 diff 后再合并；webhook 配置 HMAC 签名 secret 并保护 URL |
| 19 | **数据经 Orca Cloud 或推送外发** | 使用 Slack/GitHub/Linear/Discord/Webhook 连接器、公网分享 artifacts、手机推送 | 上下文、评论或通知标题正文经过 Orca 托管云连接器 / Push gateway / APNs / FCM（且 webhook body 云端最多存 7 天） | 涉密/内网场景只用本机直连链路（本机 CLI、本地 socket RPC、自建 REST/WS、Telegram/飞书本机直连、局域网 WS），按需关闭 `ORCA_MOBILE_PUSH_MODE=disabled` 与遥测 |
| 20 | **许可证误用（托管/分发）** | 把 Multica 嵌进对外商业产品、公开托管实例、或拷 Multica UI 到 Orca 插件后去掉品牌 | 违反 Multica License 1(a)/1(b) | 单组织内部使用豁免 1(a)；不拷上游 UI 源码（桥接只调接口）；确需 UI 复用或对外商业分发/托管时先联系 Index Labs 获取商业许可/书面 waiver |

---

## 20. 推荐落地路线（调研建议，非实施计划）

如果你的目标是让 Orca、Multica 和 DSH 在一个团队或个人工作流里真正转起来，建议按下面的顺序验证价值、逐步加复杂度，**每一步都能独立用，不绑定后面的开发**：

### 阶段 0：今天就能跑通的零代码基线（半天内验证）

1. **装好并核验各 CLI 与 profile**：
   - Orca：Settings → General → Orca CLI 注册 CLI，跑 `orca status --json` 确认连上；
   - DSH：确认 `dsh --version`（Orca ACP 要求 ≥0.2.0，`MulticaPlugin` 要求宿主 `>=0.3.0-rc.5 <0.5.0-0`）；
   - 用 `dsh --profile acp --dump-config` 查看 Orca Chat 用的 profile 里启用了哪些工具/MCP。
2. **选一个任务中枢**：
   - 若是团队：跑通上游 Multica server + daemon，在 Orca 终端的 DSH 里按**方案 B1**用 `multica` CLI 完成一次「读 issue → 在 Orca worktree 写代码并 commit/push → 回 `multica issue comment add` 和 `in_review`」闭环；
   - 若是本机个人/小团队：跑通 `MulticaPlugin`（只装在一个固定 DSH profile/Host 里），在 `MulticaPlugin` 所在 DSH 会话里按**方案 C** 贴入 SOP prompt，让它用 `multica_issue` + `orca worktree create --agent dsh ... --json` 完成一次「看板任务 → Orca 执行 → 结果评论回写 → `in_review` → 人去 Orca 审 diff」闭环。
3. **检查隔离**：确认两边 worktree 目录与分支不冲突，dev server 端口分开，`MulticaPlugin` 没有被第二个 Host 同时挂载同一个 `stateDir`。

### 阶段 1：轻量体验增强（不写复杂状态机）

- 若团队常用上游 Multica：在 Orca 的 DSH **ACP Chat** 里按**方案 B2**配好上游 Multica MCP（HTTP 带私有 header 或 stdio `multica mcp`），让 Orca 里的 DSH 能直接通过工具读写 issue；同时给 DSH 装上 Orca 的 `orca-cli` skill（`orca skills install --skill orca-cli --agent dsh`，装到 `.agents/skills` 后确认 DSH `skill-filesystem` 能发现），让 agent 自己会查 `orca skills get orca-cli` 而不是背错 flag。
- 若希望不离开 Orca 窗口就能看到任务进展：再考虑启动 OpenSpec 开发**方案 F** 的**只读面板 + 状态栏**版本（Worker 轮询上游 REST + `storage`/`secrets` 存配置与 PAT，面板只展示与跳转，先不做自动回写和门禁）。只读版本风险极低，最容易验证 Orca 插件 frame 与 worker 通信。

### 阶段 2：单向下发与闭环（仍保持单一任务真源）

- 在只读面板稳定后，增加「**一键在 Orca 创建工作区并启动 Agent**」按钮（调用 Worker 里的 `ORCA_CLI_COMMAND worktree create ... --branch ... --json`），以及**完成后人工点一下「回写 Multica 并置 in_review」**的半自动闭环——**先让人确认结果再回写，比一上来全自动同步可靠得多**。
- 若要自动派发，采用**方案 G 的外部桥接器**（带持久化 Mapping DB、`--retry-launch`/`--retry-request` 幂等、防双认领标记与回声抑制），优先支持 `in_review` 前全自动、`done` 才清理 worktree 的流程。

### 阶段 3：团队治理门禁（确有需要再做）

- 在 Orca 插件中加 `workspace.create.before` / `agent.launch.before` 门禁（基于本地缓存做 <2s 同步判断，明确选择 `onError: "pass"` 还是 `"deny"`）；
- 全链路实施机器隔离：`Multica` daemon、个人桌面 Orca、CI Agent 各自使用独立 OS 用户或容器/VM 与独立 `DSH_HOME`，避免共享 `~/.dsh` 下的 hook patch、profile 安装与 session 存储互相牵制；涉及 Multica 对外商业分发或嵌入前完成许可证授权确认。

---

## 21. 附录

### A. Orca 源码地图速查（按功能找代码）

| 想了解 / 修改的主题 | 首选入口文件或目录 | 备注 |
| --- | --- | --- |
| 架构总图与职责边界 | `thirdparty/orca/docs/ARCHITECTURE.md`、`AGENTS.md` | 官方权威地图，新增代码放哪看这里 |
| Runtime 前门与 Part 列表 | `src/main/runtime/orca-runtime.ts`、`src/main/runtime/parts/runtime-part-list.ts`、`runtime-parts.ts`、`late.ts` | 50 个 part 的构建顺序与 `Late` 反向依赖规则 |
| RPC 分发与准入 | `src/main/runtime/rpc/dispatcher.ts`、`dispatch/rpc-request-admission-prologue.ts`、`methods/`、`server/runtime-rpc-lifecycle.ts` | `defineMethod`、lazy groups、`callers` 权限 |
| RPC 参数与返回类型契约 | `src/shared/rpc-contract/`、`rpc-result-by-method.ts` | 改参数后跑 `pnpm generate:rpc-params-catalog` |
| CLI 命令定义与分发 | `src/cli/specs/`、`src/cli/dispatch/handler-group-manifest.ts`、`src/cli/cli-main.ts` | 加 CLI 命令四步见 ARCHITECTURE |
| CLI 连接本地 Runtime | `src/cli/runtime/connection/local-runtime-send.ts`、`transport.ts`、`profile/metadata.ts` | 元数据 `orca-runtime.json`、重启栅栏与未发出重试 |
| 终端 daemon 与 Rust PTY host | `src/main/daemon/`、`native/orca-terminal-host/`、`src/main/pty/` | 会话/VT 在 daemon，裸 PTY 在 Rust；live handover |
| Electron IPC 与 Preload | `src/main/ipc/`、`src/preload/api/` | 仅纯桌面壳能力走 IPC；业务走 Runtime RPC |
| Web 浏览器客户端 | `src/renderer/src/web/web-preload-api.ts`、`src/renderer/src/web/preload-api/` | 重实现 `window.api` 对接 runtime RPC |
| Renderer 状态管理 | `src/renderer/src/store/AGENTS.md`、`use-app-store-keys.ts`、`actions.ts`、`slices/` | `useAppStoreKey`/`Entry`/`Fields` 最小订阅，`appStoreActions` 命令 |
| 工作区创建与路径规则 | `src/main/runtime/workspaces/creation/`、`src/main/workspaces/`、`src/shared/worktree/id.ts`、`host-qualified-identity.ts` | `worktreeId = repoId::path`，跨机加 `hostId\|` |
| 忽略文件与 orca.yaml | `src/shared/worktree/`、`docs/site/content/docs/model/orca-yaml.mdx` | `sharedDirectories` vs `.worktreeinclude` |
| 结构化会话注册与调度 | `src/main/runtime/agent-session/`、`installation/structured-agent-runtime-registrations.ts`、`src/main/native-chat/agent-session-wire/providers/` | Claude / Codex / Pi / 23 个 ACP adapter |
| ACP 客户端与各 Agent 方言 | `src/main/acp/`、`src/main/agent-acp/acp-launch-registry.ts`、`acp/acp-dialects/` | `ACP_LAUNCH_SPECS`（含 `DSH_LAUNCH_SPEC`） |
| DeepSeek Harness 专门适配 | `src/main/dsh/`（`dsh-acp-launch-spec.ts`、`dsh-home-patch.ts`、`hook-service.ts`、`dsh-hook-packages.ts`、`dsh-desktop-provider-patch.ts`） | TUI hooks 写 home patch，ACP 用临时 Cordis patch 插件 |
| Agent 状态 hooks 与状态投影 | `src/main/agent-hooks/`、`src/shared/agent-hook-listener/` | `/hook/<source>` 回传、endpoint.env 刷新、spool |
| TUI Agent 启动目录与参数怪癖 | `src/shared/agent-launch/catalog/tui-agent.ts`、`tui-agent-config.ts`、`startup/` | 47 个 `TuiAgent`；prompt readiness 与提交重试 |
| Session History 扫描（AI Vault） | `src/main/ai-vault/scanners/`、`src/main/ai-vault-search/` | 扫各 CLI 磁盘 transcript 建索引，不是密钥库 |
| Orchestration（编排） | `src/main/runtime/orchestration/`（`db/`、`mailbox/`、`workers/`、`federation/`、`turn-delivery/`）、`src/cli/orchestration/` | Run/Task/Dispatch/Message/Gate；Settled/Ended/Destroyed |
| Bots 与 Items / 记忆 / 连接器 | `src/main/bots/`、`src/shared/bots/`、`src/main/runtime/rpc/methods/bots-*.ts` | `SOUL.md`/`MEMORY.md`、Items、Look around、触发器 |
| Automations 定时自动化 | `src/main/automations/`、`src/cli/` 内 automations handler | precheck、reuse-session、错过补跑 |
| 远程服务器 / SSH / WSL | `src/main/orcad/`、`src/main/managed-server/`、`src/main/ssh/`、`src/main/wsl/`、`src/shared/remote-runtime/` | managed server 部署、配对、WS 来源策略 |
| 移动与 Relay / Push | `mobile/`、`cloud/apps/relay/`、`cloud/apps/push/`、`cloud/packages/` | 出站 WSS 拼接、X25519、APNs/FCM 推送 |
| 内嵌浏览器与 Design Mode | `src/main/browser/`（`cdp/`、`agent-browser/`、`element-grab/` 等） | per-worktree 浏览器、远程网络身份、批注打包 |
| Computer Use 与模拟器 | `src/main/computer/`、`native/computer-use-*`、`src/main/emulator/` | AX 无障碍后台操作、系统快捷键黑名单 |
| 语音听写 | `src/main/speech/`（`stt-worker.ts`） | `transcribe-cpp` 本地识别 |
| Diff / Review / Source Control | `src/main/source-control/`、`src/main/git/`、`src/main/github/`、`gitlab/`、`linear/`、`jira/` 等，以及 `src/renderer/src/components/diff-comments/`、`editor/` | combined diff、AI 归因、批注批量回发、AI action recipes |
| MCP 管理与下发 | `src/main/mcp-servers/`、`src/main/acp/launch/acp-structured-launch-mcp.ts` | 按 host 隔离清单；ACP 经 `session/new` 下发 |
| Skills 管理 | `src/main/skills/`、`src/shared/skills/installation/skill-install-providers.ts`、`src/cli/skills/guides/`、`skills/` | Hybrid stub + `skills get` 动态指南 |
| 插件系统 | `src/shared/plugins/`（schema、贡献点、capabilities、hooks、host API 定义）与 `src/main/plugins/`（安装、worker 监督、panels 隔离、hooks、consent） | 文档在 `docs/reference/plugin-*.md` |
| 进程封装包 | `src/packages/process-host/` | 所有子进程 spawn/run 统一入口 |
| 静态门禁与 ratchet | `package.json` scripts、`config/scripts/static-analysis/`、`config/sgconfig.yml` | 改架构前先看有哪些 import/状态/大小门禁 |

### B. Multica 上游与 MulticaPlugin 源码地图速查

| 对象 | 主题 | 关键路径（仓库内相对路径） |
| --- | --- | --- |
| 上游 Multica | 路由与中间件 | `thirdparty/multica/server/cmd/server/router.go`、`server/internal/middleware/`（`auth.go`、`daemon_auth.go`） |
| 上游 Multica | Handler 与 Service | `thirdparty/multica/server/internal/handler/`、`server/internal/service/`、`server/pkg/db/queries/`（sqlc SQL） |
| 上游 Multica | 实时 WS 与事件总线 | `thirdparty/multica/server/internal/realtime/hub.go`、`redis_relay.go`、`server/internal/events/bus.go` |
| 上游 Multica | Daemon 主循环 | `thirdparty/multica/server/internal/daemon/daemon.go`、`wakeup.go`、`wsrpc.go`、`config.go` |
| 上游 Multica | 目录与 worktree | `daemon/execenv/execenv.go`、`daemon/repocache/cache.go`、`daemon/local_directory.go`、`daemon/worktreemat/materialize.go`、`daemon/gc.go` |
| 上游 Multica | Agent 抽象与 backend | `thirdparty/multica/server/pkg/agent/agent.go`（`SupportedTypes`、`New`）、`dsh.go`、`version.go`（steer 支持表） |
| 上游 Multica | `multica` profile 门禁 | `thirdparty/multica/server/internal/daemon/dsh_profile.go`、`agents_probe.go` |
| 上游 Multica | CLI | `thirdparty/multica/server/cmd/multica/main.go`、`cmd_issue*.go`、`cmd_mcp.go`、`cmd_autopilot.go`、`cmd_daemon.go` |
| 上游 Multica | 公共 MCP | `thirdparty/multica/server/internal/publicmcp/`（`protocol.go`、`tools.go`） |
| 上游 Multica | Multica vs Orca 对比文档 | `thirdparty/multica/apps/docs/content/docs/compare/worktree-managers.zh.mdx` |
| 上游 Multica | 工作区插件契约 | `thirdparty/multica/server/pkg/plugincontract/manifest.go`、`packages/plugin-sdk/README.md`、`server/internal/daemon/plugin_hook_mcp.go` |
| 上游 Multica | 许可证 | `thirdparty/multica/LICENSE`、`server/ee/LICENSE` |
| MulticaPlugin | 入口与默认配置 | `MulticaPlugin/cordis.patch.yml`、`src/host/config.ts`、`src/host/index.ts` |
| MulticaPlugin | SQLite 与迁移备份 | `MulticaPlugin/src/host/db/database.ts`、`transaction.ts`、`outbox.ts`、`MulticaPlugin/migrations/` |
| MulticaPlugin | `/api/multica` 路由 | `MulticaPlugin/src/host/routes/api.ts`、`register.ts` |
| MulticaPlugin | 领域服务（5 模块） | `MulticaPlugin/src/host/modules/{workspace,issue,inbox,run,team}/`（含 `run/service.ts`、`scheduler.ts`、`recovery.ts`） |
| MulticaPlugin | Run 执行与进程监督 | `MulticaPlugin/src/host/agent/supervisor.ts`、`workdir.ts`、`permissions.ts`、`process*.ts` |
| MulticaPlugin | Provider 适配器与 profile 探测 | `MulticaPlugin/src/host/agent/providers/{registry,dsh,dsh-profile,dsh-protocol,claude,codex,antigravity,kimi}.*` |
| MulticaPlugin | Agent Bridge | `MulticaPlugin/src/shared/agent-bridge-protocol/index.ts`、`src/host/agent/bridge/{server,service,cli,command}.ts` |
| MulticaPlugin | 6 个模型工具 | `MulticaPlugin/src/host/tools/register.ts`、`open.ts`、`workspace-issue.ts`、`inbox-team.ts`、`run.ts` |
| MulticaPlugin | Client 入口与 Shell | `MulticaPlugin/src/client/index.tsx`、`src/client/app/MulticaShell.tsx`、`src/client/api/` |
| MulticaPlugin | 上游快照与覆盖层 | `MulticaPlugin/upstream/manifest.json`、`upstream/packages/`、`overlays/packages/`、`scripts/build.mjs` |

### C. 只读核验与排障命令速查

以下命令均用于读取状态或确认配置，不会修改 `thirdparty/`（注意不要用全局安装器的写命令去改你不熟悉的 profile）：

```bash
# 1. 核对本次分析的两个第三方留档 commit 与工作树干净状态
git -C thirdparty/orca rev-parse HEAD
git -C thirdparty/orca status --short
git -C thirdparty/multica rev-parse HEAD
git -C thirdparty/multica status --short

# 2. 查看本机有哪些 git worktree（确认三方 worktree 归属与分支占用）
git -C /path/to/your/repo worktree list --porcelain

# 3. Orca 运行状态与 workspace/agent 查询（--json，只读）
orca status --json
orca worktree ps --json
orca agent list --json
orca mcp list --json

# 4. 确认 DSH 各 profile 实际加载的配置与插件（--dump-config 不启动会话）
dsh --profile acp --dump-config
dsh --profile multica --dump-config
# 若 dsh-multica-plugin 已装进对应 profile，检查是否有 id: multica 且未 disabled

# 5. 上游 Multica dsh runtime 的 bundle 与 probe 检查
# 查看 <DSH_HOME>/profiles/multica/package.json 的 dsh.profile.bundles 是否包含 @multica-ai/dsh-runtime
dsh --profile multica --probe
dsh --profile multica --list-models

# 6. 上游 Multica CLI / API 连通性（只读）
multica --version
multica issue list --output json
curl -fsS http://127.0.0.1:8080/health
# 上游 daemon health（若在本机运行）：
curl -fsS http://127.0.0.1:19514/health || true
```

### D. 本次调研未执行事项与局限声明（诚实边界）

为保证仓库只读纪律与零副作用，本次调研**只做了静态源码与 Git 历史核查，没有运行以下动作**：

1. 没有启动 Orca 桌面 App、`orca serve` 或 `orcad`，没有运行 Orca 的 `pnpm install` / 构建 / 测试，也没有把任何 Orca skill 或插件实际安装到本机 profile；
2. 没有安装或构建外部仓库 `multica-ai/dsh-multica-runtime`（`@multica-ai/dsh-runtime`），没有运行 `dsh --profile multica --probe` 或 `--stdio` 的真实协议握手，也没有启动 Multica Go Server / PostgreSQL / Redis / daemon；
3. 没有执行任何消耗真实模型额度的外部模型 smoke（`MulticaPlugin` 的 `dsh` 真实外部模型 smoke 在其 README 中标为 `not-tested`，本文如实引用该状态）；
4. 没有验证 `MulticaPlugin` 在 Orca `--profile acp` 的权限 patch 下的实际激活行为（本文仅从源码 `inject = ['tools']` 分析其不直接依赖 `permission` 服务，并明确列出了不能同时挂同一 `stateDir` 的多 Host 风险）；
5. 文中所有标记 **🧭** 的方案、架构图、manifest 示例代码、SOP prompt 模板与路线建议均为**设计与配置草案**，其中的命令参数（如 `orca worktree create` / `agent launch` / `agent wait` 的具体 flag 组合与输出字段）在正式落地前，**必须在目标安装版本的 Orca 上先用 `--help` 与 `--json` 小样本实测校验**（Orca CLI 迭代极快，官方文档自己都强调「命令 flags 会变，请以 `orca skills get orca-cli` / `--help` 为准」）。
