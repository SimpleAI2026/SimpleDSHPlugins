# SimpleDSHPlugins — Agent 指南

面向在本仓库工作的人与编码 Agent。简体中文。行为变更以 OpenSpec 为准，不要另建 `plan/`。

## 1. 项目定位与目录边界

SimpleDSHPlugins 是 **DeepSeek Harness（DSH）插件集合仓库**：按 `docs/how-to-build-a-dsh-plugin.md` 的规范，为 DSH 0.2.x 编写可安装 Bundle（`dsh.bundle` + `cordis.patch.yml`）。本仓库不 vendoring DSH 主仓，也不把第三方重型运行时（如 ComfyUI）内嵌进 Electron。

| 路径 | 角色 |
| --- | --- |
| `openspec/` | **唯一活动计划**。`openspec/specs/` 是归档后的行为基线；进行中的变更在 `openspec/changes/<id>/`。 |
| `docs/` | 设计文档与调研（含 `how-to-build-a-dsh-plugin.md`、可行性报告）。可进 Git；**不是**实施任务清单。 |
| `thirdparty/` | 第三方源码**留档/对照**目录。可按用户明确要求 **新增** 留档副本（如 git clone）并更新本目录 `README.md`；**禁止**修改已有对照样例、禁止在留档工作树内改业务代码或打业务补丁。 |
| `ComfyUIPlugin/` | ComfyUI 外部客户端插件目录（仓库根占位；本轮不迁 `packages/`）。 |
| `MotionAnythingPlugin/` | motion-anything 本地服务客户端插件目录（仓库根占位；本轮不迁 `packages/`）。 |
| `SimplePhotoPlugin/` | SimplePhoto Web + WebMCP 嵌入插件（仓库根；submodule `thirdparty/simplephoto` + L2 patches）。 |
| `MyCreatorPlugin/` | 统一创作工作台（图片/视频/游戏/短剧/小说/解说）；包名 `dsh-mycreator-plugin`；借鉴 `thirdparty/dsh-mote-media`、`dsh-game-studio`、`oh-story-dsh`（只读留档）。 |
| `AGENTS.md` / `README.md` | 协作约定与诚实现状说明。 |

插件实现必须以本地文档 `docs/how-to-build-a-dsh-plugin.md`（基线 `dsh 0.2.2-rc.1`）与官方文档为准；**不要自造文档中没有的 DSH API**。

## 2. 本仓库硬约束

1. **不修改** `docs/how-to-build-a-dsh-plugin.md`。**不修改** `thirdparty/` 内已有对照样例与「只读留档」上游工作树的业务文件；仅当用户明确要求时，可 **新增** 留档副本并更新 `thirdparty/README.md`。**例外：** `thirdparty/simplephoto` submodule 可通过 `SimplePhotoPlugin` 的 L2 patch 流水线修改（可重放），不得直接改 photocraft 上游工作树。
2. 插件目录现置于仓库根（`ComfyUIPlugin/`、`MotionAnythingPlugin/`、`SimplePhotoPlugin/` 等）；本轮不为 monorepo 迁移改布局。
3. **不另建 `plan/`**；计划与行为变更只走 OpenSpec。
4. 插件交付形态遵循设计文档：`package.json` 的 `dsh.bundle`（指向 `cordis.patch.yml`）、`engines.dsh`、ESM 入口；Host 工具用 `defineTool` + `inject: ['tools']`。
5. **用户批准 OpenSpec change 之前**：不得写插件业务实现源码、不得安装重型依赖、不得把第三方重型运行时 vendor 进插件目录、不得 `git commit` / `push`（仓库初始化与提交由用户另行决定）。
6. ComfyUI **以外部 HTTP/WebSocket 服务客户端**方式集成；motion-anything **以本机本地 HTTP 服务客户端**方式集成；SimplePhoto **以 submodule + L2 patch 的独立 Web + WebMCP/页内桥**方式集成（不把 Chrome 扩展运行时打进 Electron）；禁止把 ComfyUI/motion-anything 完整 Studio 源码打进 DSH Electron 发行物作为默认路径。

## 3. 计划与变更（OpenSpec）

新功能、重构或行为变化一律走 OpenSpec（`proposal → specs → design → tasks`），不新建 `plan/`。`openspec/specs/<capability>/spec.md` 是现状基线（首次落地前可能为空），先查再动手。

本机 CLI：`openspec` **2.2.0**（`~/.local/bin/openspec`）。根配置：`openspec/config.yaml`，schema `spec-driven`。产物用**简体中文**；change-id 用 **kebab-case**（动词开头）；OpenSpec 结构标题与 `SHALL` / `MUST` 保留英文。

### 3.1 初始化与环境

```bash
openspec --version
# 未安装：curl -fsSL https://openspec.dev/cli/install.sh | sh
# 本仓库已 init 后勿重复破坏；其他工具接入用 openspec update
cd /Volumes/my/github/SimpleDSHPlugins
openspec context --json   # 必须指向本仓库；失败则停止写入
```

### 3.2 创建变更（提案阶段只写 openspec/）

```bash
openspec new change <change-id> --description "…" --goal "…"
openspec status --change <change-id> --json
openspec instructions <artifact> --change <change-id> --json   # proposal | specs | design | tasks
```

按依赖顺序写入：`proposal.md` → `specs/<capability>/spec.md` → `design.md` → `tasks.md`。写每个文件前重读其依赖。  
行为设计 **不得** 在 `.openspec.yaml` 设 `skip_specs: true`。纯重构 / 工具 / 文档且无行为变化时才可 `skip_specs: true`，且不要为凑校验编造需求。

每个 Requirement 至少含一个 `#### Scenario:`；delta 使用 `## ADDED Requirements` / `## MODIFIED Requirements` 等 OpenSpec 语法。

### 3.3 校验：未批准前不得实施

```bash
openspec validate <change-id> --strict
openspec validate --all --strict
openspec status --change <change-id> --json
```

**`validate --strict` 通过 ≠ 已批准。** 用户要求先检查 OpenSpec 时，Agent 停在提案阶段：可以改规划与调研文件，**不得**开始实现插件业务源码、不得安装 ComfyUI / CUDA 等重型依赖、不得改 `thirdparty/` 既有文件或留档工作树；仅用户明确要求的新增留档除外。

### 3.4 批准后实施与归档

用户明确批准后，按 `tasks.md` 实施；完成后：

```bash
openspec archive <change-id>
```

delta 合入 `openspec/specs/`。

当前供检查的 change：

- `openspec/changes/integrate-comfyui-plugin/` ← `docs/comfyui-plugin-feasibility.md` / `ComfyUIPlugin/`
- `openspec/changes/integrate-motion-anything-plugin/` ← `docs/motion-anything-plugin-feasibility.md` / `MotionAnythingPlugin/` / 留档 `thirdparty/motion-anything`
- `openspec/changes/integrate-simplephoto-webmcp-plugin/` ← `docs/simplephoto-plugin-feasibility.md` / `SimplePhotoPlugin/` / submodule `thirdparty/simplephoto`
- `openspec/changes/integrate-mycreator-plugin/` ← `MyCreatorPlugin/` / 留档 `thirdparty/dsh-mote-media`、`dsh-game-studio`、`oh-story-dsh`


## 4. 插件开发速查（事实来自 docs，非发明）

- 最小插件：导出 `name` + `apply(ctx)`（Cordis）；工具插件另需 `inject: ['tools']` 与 `ctx.tools.register(defineTool(...))`。
- Bundle：`package.json` → `dsh.bundle.patch` → `cordis.patch.yml`；安装：`dsh plugin --profile <name> add ./ComfyUIPlugin` 或 `./MotionAnythingPlugin` 或 `./SimplePhotoPlugin` 或 `./MyCreatorPlugin`。
- 桌面 App 的 `desktop` profile 由 Electron 独占；CLI 实验请用自定义 profile；装进桌面 App 走设置 → 插件页。
- 长耗时工具响应 `exec.signal`；后台任务用 `ctx.jobs.start()`（见设计文档第 11 节）。
- UI：Host 侧可用纯函数 `presentCall` / `presentResult`；Web Client 专用卡片需 Client 插件注册 `tool.call.toolview`（见官方 Tool authoring / extension cookbook）。**未在文档证实的 slot/API 不要假设。**

本机 DSH CLI（若未进 PATH）：

```bash
DSH="/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh"
"$DSH" -V
```

## 5. 提交前自查

1. `openspec validate <相关 change> --strict`（有活动 change 时）通过，或确认本次不含行为计划改动。
2. 若已有测试：相关测试通过；仅规划阶段不要求虚构测试绿。
3. **确认未改动 `docs/how-to-build-a-dsh-plugin.md`**；未对 `thirdparty/` 既有样例或留档工作树做业务修改；无密钥 / `.env`。
4. 用户批准前：`ComfyUIPlugin/` 与 `MotionAnythingPlugin/` 不应出现业务实现源码（仅 README/占位说明可接受）。
5. 不把「模型说通过了」当成 DSH / 上游服务联调验收；以 `dsh --dump-config`、工具实测与人工 UI 验收为准。

## 6. 明确不做（首期 / 进行中 change）

- 把 ComfyUI 或 motion-anything 完整运行时/Studio 打包进 DSH 插件默认发行物。
- 在用户批准对应 OpenSpec change 之前写插件业务实现。
- 修改 `thirdparty/` 既有对照样例，或在留档上游工作树内打业务补丁。
- 另建 `plan/` 目录替代 OpenSpec。
