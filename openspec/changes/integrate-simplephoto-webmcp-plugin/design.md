# Design

## Context

- 用户指定架构（本 change **默认设计**，不改回可行性文推荐的「先做 photocraft-cli MCP」）：
  1. git submodule 引入 SimplePhoto
  2. patch 引入/增强 Web（可重放，不直接改 submodule 工作树）
  3. 修改 DeepSeek 插件界面：左边对话，弹出 SimplePhoto
  4. 通过 WebMCP 操作 SimplePhoto 的 web 界面实现画图
- 可行性调研：`docs/simplephoto-plugin-feasibility.md`（2026-12-06）。已确认缺口必须写入前提与风险：
  - SimplePhoto / WASM 编辑页 **当前无** `document.modelContext` WebMCP 工具面
  - DSH `@deepseek-ai/dsh-mcp-client`（stdio / Streamable HTTP）**≠** 浏览器 WebMCP（handbook + discussion #4971；webMCP **not verified**）
  - 商店扩展为零权限 MV3 + WASM；为扩展加 WebMCP/宽权限会冲击上架叙事 → 第一期落在 `dist/web`
- 插件规范：`docs/how-to-build-a-dsh-plugin.md`（只读；基线 dsh 0.2.2-rc.1）。Host：`defineTool` + `presentCall`/`presentResult`；Web UI 卡片靠 Client `tool.call.toolview`；**改布局靠 Client slots**，不是 Host 随意改壳。
- 官方槽位： [Web Client Slots](https://deepseek-harness.github.io/deepseek-harness/en/reference/subsystems/slots)（如 `sidebar.panellist`、会话头 actions 等）。社区 `dsh-htmlui` 的 `dock-right` / `float` 仅作体验参考，**不**默认硬依赖第三方社区包。
- WebMCP：页为生产者（`registerTool`）；浏览器 Agent 或**同页/受控 iframe 内** Agent 用 `getTools`/`executeTool` 消费（Chrome 文档；`navigator.modelContext` 已弃用/移除，用 `document.modelContext`）。
- SimplePhoto 本地：`/Volumes/my/github/SimplePhoto` @ `4743873fbd055c8f4aaa75011e46422f5e7486f5`（`main`）；已有 `dist/web/` 装配脚本与对 photocraft 的 `patches/` + `apply-patches.sh`；photocraft pin `38e8bb8f6e5c67a32ca2e9bb92eb371e75bc1e84`。
- **本仓库根目录当前不是 git 仓库**（`git rev-parse` 失败）。加 submodule 前必须先 `git init`。获批前不执行。
- 规划风格对照：`openspec/changes/integrate-motion-anything-plugin/`（ComfyUI change 未获批，仅格式参考）。

## Goals / Non-Goals

**Goals:**

- 定义可落地的 `SimplePhotoPlugin`：submodule 路径、本仓库 patch 流水线、WebMCP 画图工具面、DSH 左对话+弹出 Web、Host 消费桥、Bundle 安装与分阶段验收。
- 第一期打通「对话旁看见 SimplePhoto Web，并用粗粒度 WebMCP 工具完成打开/编辑白名单/导出」闭环。
- 所有缺口与「尚未官方支持」的能力在文档中诚实标注。

**Non-Goals:**

- 本 change 主线改为 `photocraft-cli mcp` + `dsh-mcp-client`（可作为**可选旁路**写在风险缓解，但不是交付主线）。
- 把 Chrome 扩展运行时、完整 Studio、或 photocraft 桌面发行物默认打进 DSH Electron。
- 在用户批准前：`git init`、`git submodule add`、写插件业务源码、直接改 SimplePhoto/photocraft 工作树、修改 `docs/how-to-build-a-dsh-plugin.md`、archive。
- 编造文生图/云端修图等 SimplePhoto Web 不存在的 API。
- 宣称 DSH 已官方支持 WebMCP。

## Decisions

### D1. 目录与包名

```text
SimpleDSHPlugins/                         # 批准后需先成为 git 仓库
  thirdparty/
    simplephoto/                          # git submodule → SimpleAI2026/SimplePhoto（钉死 commit）
  SimplePhotoPlugin/                      # 与 ComfyUIPlugin / MotionAnythingPlugin 并列
    README.md
    package.json                          # name: dsh-simplephoto-plugin（建议）
    cordis.patch.yml
    patches/                              # 本仓库对 simplephoto 的可重放 patch
      0001-….patch
    scripts/
      apply-patches.sh                    # pin 校验 + reset --hard + git apply
      serve-web.sh                        # 可选：托管构建后的 dist/web
    src/
      index.ts                            # Host apply + Config + defineTool
      webmcp-bridge.ts                    # Host↔Client / 页内执行编排
      tools/*.ts
    client/                               # Client 半身：面板 + iframe + toolview
      index.ts
```

建议 npm 名：`dsh-simplephoto-plugin`。submodule 路径选定 **`thirdparty/simplephoto`**：与现有 `thirdparty/motion-anything` 留档并列，但 **simplephoto 为 submodule + 允许经本仓库 patches 应用**，须在 `AGENTS.md` 写明例外（禁止在未走 patch 的情况下手改工作树）。

### D2. Git 前提与 submodule 流程（批准后）

1. 确认根目录仍非 git → `git init`，按用户策略添加初始文件（勿提交密钥）。
2. `git submodule add git@github.com:SimpleAI2026/SimplePhoto.git thirdparty/simplephoto`
3. `git -C thirdparty/simplephoto checkout <pin>`（建议先钉 `4743873f…`，实施时复核）
4. 更新 `thirdparty/README.md`：URL、pin、许可证、与 motion-anything「只读 clone」的差异说明
5. **永不**在获批前执行上述步骤

### D3. 双层 patch 策略

| 层 | 位置 | 作用对象 | Apply |
| --- | --- | --- | --- |
| L1 | SimplePhoto 仓内 `patches/` | `thirdparty/photocraft` | SimplePhoto `./scripts/apply-patches.sh` |
| L2 | 本仓 `SimplePhotoPlugin/patches/` | `thirdparty/simplephoto` | 本仓 `SimplePhotoPlugin/scripts/apply-patches.sh` |

L2 脚本契约（对齐上游）：

- 读取钉死 `PIN`；`HEAD != PIN` 则失败
- `git reset --hard "$PIN"` + `git clean -fdq`（注意不误删用户无关挂载）
- 按 `patches/*.patch` 字典序 `git apply --check` 再 `git apply`
- submodule 更新后：checkout 新 pin → 重放/刷新每张 patch → 更新 PIN 字符串

L2 第一期 patch 目标（示例命名，实施时拆分）：

1. Web 壳可被嵌入：确保 `dist/web` 在静态托管下可加载；必要时补 CSP/`frame-ancestors`/base URL 文档与最小改动（能不改 CSP 就不改）
2. 注入 WebMCP bootstrap（优先 **不改** photocraft Rust：在装配后的 `index.html` 追加薄 JS，或只改 SimplePhoto 的 `scripts/assemble-web-dist.sh` / extension bridges）
3. JS 桥：把粗粒度工具映射到现有打开样张、File Open、Export 下载、以及（若探针成功）WASM 命令总线白名单

**禁止**：在 `thirdparty/simplephoto` 或深层 `thirdparty/photocraft` 工作树直接改业务文件却不回流 patch。

### D4. UI：「左边对话，弹出 SimplePhoto」

事实约束：

- DSH 内核「一切皆插件」，但**业务插件不能假设可整体替换壳布局**
- Web 展示走 Client：`ctx.slots.inject` / `register`；工具卡片走 `tool.call.toolview`（Web **不**消费 Host `presentCall`）
- Host `presentCall`/`presentResult` 仍为桌面/CLI/其它宿主提供纯函数卡片

实现策略：

1. **对话区**：沿用默认 conversation（视觉上的「左」）
2. **弹出 SimplePhoto**：Client 注册入口（会话头 action 或 sidebar panel 行）→ 打开 **右侧停靠或浮动面板**，内嵌 `<iframe src="{webBaseUrl}">` 加载独立 Web
3. Host 工具 `simplephoto_open_panel`（名可调整）可强制打开同一面板
4. 不默认依赖 `dsh-htmlui`；若实施期官方槽位无法满足停靠，再评估可选依赖或自研最小 dock，并单开任务核实

### D5. WebMCP 串线（生产者 → 消费端）

```text
[用户会话 / 模型]
    → Host defineTool (SimplePhotoPlugin)
        → Host↔Client 桥（RPC / 插件自有通道）
            → Client：受控 iframe 中的 SimplePhoto dist/web
                → document.modelContext.executeTool(…)  # WebMCP 消费
                    → 页内 registerTool.execute → 画布/导出
```

要点：

- **生产者**：L2 patch 后的 SimplePhoto Web
- **消费者**：本插件 Client（同页 Agent 模式），**不是** `dsh-mcp-client`
- **同源优先**：插件 HTTP 静态托管或反向代理 `dist/web` 到 DSH 插件源，降低跨源 `fromOrigins` 复杂度；若必须跨源，显式 allowlist
- Chrome 需启用 WebMCP（版本/flag 以实施时 Chrome 文档为准）；不可用时工具返回可操作错误，编辑器仍可人工使用

### D6. 配置项（Schemastery，建议）

| 字段 | 含义 | 默认建议 |
| --- | --- | --- |
| `webBaseUrl` | SimplePhoto Web 根 URL | `http://127.0.0.1:8787/`（或插件自托管路径） |
| `allowedOrigins` | WebMCP `fromOrigins` / iframe 允许源 | 仅回环与自托管 |
| `autoOpenPanel` | 工具调用时是否自动弹出 | `true` |
| `toolReadyTimeoutMs` | 等待 `registerTool` 完成 | `15000` |
| `requestTimeoutMs` | 单次工具超时 | `60000` |
| `editCommandAllowlist` | `simplephoto_run_edit` 允许的 command id | 实施期探针后写入文档 |

非法 URL / 空 allowlist 与非回环默认策略：加载期或调用期失败并提示。

### D7. Host 工具面（模型可见，映射 WebMCP）

与 WebMCP 表对齐，避免两套语义：

| Host 工具 | 桥到 WebMCP |
| --- | --- |
| `simplephoto_open_panel` | 仅 UI：打开/聚焦面板 |
| `simplephoto_open_canvas` | `simplephoto_open_canvas` |
| `simplephoto_list_samples` | 同名 |
| `simplephoto_open_sample` | 同名 |
| `simplephoto_open_image` | 同名 |
| `simplephoto_export_image` | 同名 |
| `simplephoto_render_preview` | 同名（能力不足则阶段 1 可返回「未实现」结构化错误，不得假绿） |
| `simplephoto_run_edit` | 同名 + allowlist |

每个工具：`parameters`、`output.schema`、`output.render`；长操作尊重 `exec.signal`。

### D8. 与「photocraft-cli MCP」的关系

可行性推荐的 C1 **不**作为本 change 主线。允许在 README「可选旁路」中说明：无 WebMCP/Chrome 时，高级用户可另挂 `dsh-mcp-client` → `photocraft-cli mcp`，但那驱动的是 PhotoCraft CLI/桌面自动化，**不是**弹出的 SimplePhoto Web。避免两套工具同时注册造成模型混淆（默认 profile 只开 WebMCP 桥）。

### D9. 分阶段验收

| 阶段 | 内容 |
| --- | --- |
| 0 | git init + submodule + apply-patches 空/骨架 patch 可重放；插件 Bundle 可安装；打开面板加载未改 Web |
| 1 | WebMCP 注册 + Host 桥：list/open sample、export；左对话+弹出可用 |
| 2 | `run_edit` 白名单、preview、体验卡片（toolview / present*）；桌面 App 路径 |
| 3 | （可选）扩展页 WebMCP 策略评估；submodule 升级演练 |

### D10. 许可与归属

SimplePhoto 为 PhotoCraft 产品壳；上游 PhotoCraft 典型 MIT/Apache-2.0。插件 README MUST 保留 NOTICE/归属；不声称拥有 PhotoCraft。

## Risks / Trade-offs

| 风险 | 缓解 |
| --- | --- |
| 仓库非 git，submodule 无法添加 | 批准后第一步 `git init`；写入 tasks 置顶；获批前不执行 |
| DSH 无官方 WebMCP 消费端 | 插件内自建 Client 同页消费；文档标明 unofficial bridge；跟踪上游 discussion #4971 |
| Chrome WebMCP 仍演进（API 更名等） | 兼容探测；版本钉在 README；CI/手工矩阵 |
| WASM/egui 无稳定 JS 命令桥 → 画图工具只能 open/export | 阶段 1 先交付打开/导出；`run_edit` 以探针结果裁剪白名单；禁止假实现 |
| iframe CSP / 嵌入拒绝 | 优先改装配脚本与托管头；最小 patch；失败则改「系统浏览器打开 + 本地桥」后备并降级说明 |
| 与 AGENTS「thirdparty 禁止业务 patch」冲突 | 批准后修订 AGENTS：仅 `thirdparty/simplephoto` 允许经 `SimplePhotoPlugin/patches` 应用；仍禁止手改与禁止改 motion-anything 留档 |
| 体积与 GPU | 不把扩展 zip 打进 Electron；Web 资产按需本地服务 |
| 双工具面混淆（WebMCP vs photocraft-cli MCP） | 默认 profile 只启用本插件桥 |

## Migration Plan

- 无旧插件可迁。新装：批准 → git init → submodule → patches → 实现 Bundle → 自定义 profile 安装（勿用 CLI 改 `desktop`）。
- 回滚：禁用 bundle；`git submodule deinit` / 移除 gitlink（用户决策）；L2 patch 不推回 SimplePhoto 远端除非用户另开 PR。
- 不 archive，直至 tasks 完成且用户确认。

## Open Questions

1. 面板形态最终选右侧停靠还是浮动窗？（默认：右侧停靠，会话头按钮打开）
2. `webBaseUrl` 由插件内置静态服务还是要求用户先 `./build.sh web` + 外部 serve？（默认：插件可可选拉起静态服务，失败则提示手动 URL）
3. `simplephoto_run_edit` 白名单首批命令 id 列表——依赖阶段 0/1 对 WASM 桥的探针，不能在规划期写死虚构 id。
4. 是否在 SimplePhoto 上游提 PR 回流 WebMCP patch，还是长期仅本仓 L2 维护？（默认：先本仓 L2，回流另议）
5. 本机 DSH 精确版本（rc.1 vs rc.5+）以实施环境为准锁定。
