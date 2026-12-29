# SimpleDSHPlugins — Agent 指南

面向在本仓库工作的人与编码 Agent。简体中文。行为变更以 OpenSpec 为准，不要另建 `plan/`。

## 1. 项目定位与目录边界

SimpleDSHPlugins 是 **DeepSeek Harness（DSH）插件集合仓库**：按 `docs/how-to-build-a-dsh-plugin.md` 的规范，为 DSH 编写可安装 Bundle（`dsh.bundle` + `cordis.patch.yml`）。本仓库不 vendoring DSH 主仓，也不把第三方重型运行时（如 ComfyUI）内嵌进 Electron。

| 路径 | 角色 |
| --- | --- |
| `openspec/` | **唯一活动计划**。`openspec/specs/` 是归档后的行为基线；进行中的变更在 `openspec/changes/<id>/`。 |
| `docs/` | 设计文档与调研（含 `how-to-build-a-dsh-plugin.md`、可行性报告）。可进 Git；**不是**实施任务清单。 |
| `libs/` | 插件公共界面源码（非 npm 包），由各插件构建时内联。**改动后须重建使用方插件，产物有变化的按 4.1 升版本**；规则见 `libs/README.md`。 |
| `thirdparty/` | 第三方源码**留档/对照**目录。可按用户明确要求 **新增** 留档副本（如 git clone）并更新本目录 `README.md`；**禁止**修改已有对照样例、禁止在留档工作树内改业务代码或打业务补丁。 |
| `ComfyUIPlugin/` | ComfyUI 外部客户端插件目录（仓库根占位；本轮不迁 `packages/`）。 |
| `MotionAnythingPlugin/` | motion-anything 本地服务客户端插件目录（仓库根占位；本轮不迁 `packages/`）。 |
| `SimplePhotoPlugin/` | SimplePhoto Web + WebMCP 嵌入插件（仓库根；submodule `thirdparty/simplephoto` + L2 patches）。 |
| `MyCreatorPlugin/` | 统一创作工作台（图片/视频/游戏/短剧/小说/解说）；包名 `dsh-mycreator-plugin`；借鉴 `thirdparty/dsh-mote-media`、`dsh-game-studio`、`oh-story-dsh`（只读留档）。 |
| `Star500Plugin/` | 「精选插件」面板（GitHub Stars > 500 的 DSH 插件集合）；包名 `dsh-star500-plugin`；当前正式插件。 |
| `AGENTS.md` / `README.md` | 协作约定与诚实现状说明。 |

插件实现必须以本地文档 `docs/how-to-build-a-dsh-plugin.md`（该文档的 API 快照基线为 `dsh 0.2.2-rc.1`）与官方文档为准；**不要自造文档中没有的 DSH API**。文档快照可能落后于仓库当前发布/验证基线；实际支持范围与依赖版本以各插件 `package.json` 和 DSH 实测为准，并必须按 4.1 在升级时同步所有受影响插件。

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
- `openspec/changes/polish-multica-ui-and-agent-chat/` ← `MulticaPlugin/`（界面间距/布局/边框美化、通用 Chat/Modal 与公共组件复用、智能体与运行时详情直接对话）
- `openspec/changes/polish-multica-select-controls/` ← `MulticaPlugin/`（全部单选下拉原生内核与定制 chevron 收口、密度档位/字号/箭头安全区、各容器与表单对齐）


## 4. 插件开发速查（事实来自 docs，非发明）

- 最小插件：导出 `name` + `apply(ctx)`（Cordis）；工具插件另需 `inject: ['tools']` 与 `ctx.tools.register(defineTool(...))`。
- Bundle：`package.json` → `dsh.bundle.patch` → `cordis.patch.yml`；当前正式插件的安装：`dsh plugin --profile <name> add ./MyCreatorPlugin` 或 `./Star500Plugin`（流程同样适用于后续 `ComfyUIPlugin`、`MotionAnythingPlugin`、`SimplePhotoPlugin`）。
- 桌面 App 的 `desktop` profile 由 Electron 独占；CLI 实验请用自定义 profile；装进桌面 App 走设置 → 插件页。
- 长耗时工具响应 `exec.signal`；后台任务用 `ctx.jobs.start()`（见设计文档第 11 节）。
- UI：Host 侧可用纯函数 `presentCall` / `presentResult`；Web Client 专用卡片需 Client 插件注册 `tool.call.toolview`（见官方 Tool authoring / extension cookbook）。**未在文档证实的 slot/API 不要假设。**

本机 DSH CLI（若未进 PATH）：

```bash
DSH="/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh"
"$DSH" -V
```

### 4.1 发版规则：版本、依赖与 `package.json`

适用于仓库内所有含 `package.json` 且声明 `dsh.bundle` 的插件目录。当前正式插件为 `MyCreatorPlugin/`（`dsh-mycreator-plugin`）与 `Star500Plugin/`（`dsh-star500-plugin`）；以后新增插件同样执行。仓库根没有 `package.json`，依赖安装、lockfile 同步与 `verify` 都必须在对应插件目录内执行，不能用仓库根的 npm 命令代替。每次准备提交/发布前执行以下整体规则，不能只看当前正在改的那个插件。

1. **发布内容变化必须 bump 版本。** 只要本次改动会进入插件发布物（`src/`、`lib/`、`assets/`、`locale/`、`cordis.patch.yml`、`package.json`、构建/资源脚本及其生成物，以及改动 `libs/` 后发生变化的 `lib/`），就在**同一个提交**里递增该插件包的 `version`。不要沿用旧版本号提交发布内容。只改仓库根文档、`AGENTS.md` 或 `openspec/`，且不改变任何插件包内容时，不强制 bump；不要误 bump 本次未改动的插件。
2. **版本号按语义化规则选择。** 当前处于 0.x 预览阶段：修复、资源/缩略图等非 API 修订升 PATCH；新增用户可见能力或兼容的行为扩展升 MINOR；0.x 的破坏性变更也升 MINOR 并在 README/发布说明明确写出，1.0+ 的破坏性变更升 MAJOR。依赖升级如果只是兼容维护按 PATCH，若改变了对外能力或兼容范围则按 MINOR/MAJOR 处理。
3. **同一版本号同步到所有落点。** `<plugin>/package.json` 的 `version`、`<plugin>/package-lock.json` 顶层 `version`、`<plugin>/package-lock.json` 的 `packages[""].version` 必须一致；`docs/dsh-market-submission.md` 等发布说明、投稿草稿中的版本号与提交引用也要同步检查，不能只改 `package.json`。不要把版本只写在 README 里。
4. **更新每个插件的依赖与引擎。** DSH 版本升级或共享依赖调整时，逐一检查所有当前插件的 `engines.dsh`、`engines.node`、`peerDependencies`、`devDependencies`、`dsh.bundle.patch`、`main`、`exports`、`files`、`scripts`：
   - 与宿主共享实例的 `@deepseek-ai/dsh*` 包必须同时出现在 `peerDependencies` 与 `devDependencies`；范围要覆盖目标版本的 prerelease（下界使用 `-0`，见本地文档 8.3）。
   - peer 可用范围与 dev 实际验证版本保持对齐；不 pin 未发布版本，不要只更新 dev 或只更新其中一个插件。
   - 若两个插件共用同一 DSH 基线，不能因为本次功能只在 MyCreator 就漏掉 Star500；逐个判断影响，受影响就分别更新 `package.json`、lockfile 和提交说明。未受影响的插件不要无故 bump。
   - 插件间若存在依赖，依赖方的 `package.json` 版本范围、lockfile 与发布版本也必须一起更新。
5. **依赖、lockfile 与构建产物成对。** 修改 `package.json` 后在插件目录内同步 lockfile（例如 `npm install --package-lock-only` 或等效命令）；源码、依赖、构建配置变化时运行该插件的 `npm run build` 或 `prepare` 并提交重新生成的 `lib/`。每个插件发布前运行自己的 `npm run verify`；`check:build` 报产物过期时不能跳过。
6. **提交前扫描全部插件。** 在仓库根执行以下命令，确认每个插件的 `package.json` 与 lockfile 版本一致、没有漏 bump；再检查 `git diff -- '*/package.json' '*/package-lock.json' docs/dsh-market-submission.md README.md`：

   ```bash
   node --input-type=module -e '
   import { readdirSync, readFileSync } from "node:fs";
   for (const entry of readdirSync(".", { withFileTypes: true })) {
     if (!entry.isDirectory()) continue;
     let pkg; try { pkg = JSON.parse(readFileSync(`${entry.name}/package.json`, "utf8")); } catch { continue; }
     if (!pkg.dsh?.bundle) continue;
     let lock = {}; try { lock = JSON.parse(readFileSync(`${entry.name}/package-lock.json`, "utf8")); } catch {}
     console.log(`${entry.name}\t${pkg.name}\tpackage=${pkg.version}\tlock=${lock.version}\tlockRoot=${lock.packages?.[""]?.version}\tengines.dsh=${pkg.engines?.dsh}`);
   }
   '
   ```

## 5. 提交前自查

1. `openspec validate <相关 change> --strict`（有活动 change 时）通过，或确认本次不含行为计划改动。
2. 若已有测试：相关测试通过；仅规划阶段不要求虚构测试绿。
3. **确认未改动 `docs/how-to-build-a-dsh-plugin.md`**；未对 `thirdparty/` 既有样例或留档工作树做业务修改；无密钥 / `.env`。
4. 用户批准前：`ComfyUIPlugin/` 与 `MotionAnythingPlugin/` 不应出现业务实现源码（仅 README/占位说明可接受）。
5. 不把「模型说通过了」当成 DSH / 上游服务联调验收；以 `dsh --dump-config`、工具实测与人工 UI 验收为准。
6. 若本次改动触及任何插件包：已按 4.1 在同一个提交中更新所有受影响插件的 `package.json` 版本、`package-lock.json` 和发布文档版本引用；并逐一核对 `MyCreatorPlugin` 与 `Star500Plugin`（以及以后新增插件）的 `engines.dsh`、peer/dev 依赖与构建产物，防止只改一个插件导致发布漏项。

## 6. 明确不做（首期 / 进行中 change）

- 把 ComfyUI 或 motion-anything 完整运行时/Studio 打包进 DSH 插件默认发行物。
- 在用户批准对应 OpenSpec change 之前写插件业务实现。
- 修改 `thirdparty/` 既有对照样例，或在留档上游工作树内打业务补丁。
- 另建 `plan/` 目录替代 OpenSpec。
