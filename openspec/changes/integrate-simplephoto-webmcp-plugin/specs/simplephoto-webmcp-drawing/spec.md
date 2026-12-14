# Spec Delta

## Purpose

规定 SimplePhoto 独立 Web（`dist/web`）作为 WebMCP **工具生产者**的画图相关工具面：注册方式、第一期粗粒度能力与安全边界。今日上游无此工具面；本能力由本仓库 patch 引入。

## ADDED Requirements

### Requirement: 在独立 Web 上注册 WebMCP 工具

经本仓库 patch 构建/装配后的 SimplePhoto 独立 Web 页 SHALL 在支持 WebMCP 的浏览器环境中，通过 `document.modelContext`（兼容探测 `document.modelContext || navigator.modelContext`）注册画图相关工具。页面 MUST 在异步注册完成前按平台能力调用 `waitForToolsUntil`（若可用）。商店 MV3 扩展页默认 MUST NOT 为 WebMCP 轻易申请破坏零权限叙事的宽权限；第一期目标面是 **`dist/web`（localhost/https 托管）**。

#### Scenario: 支持 WebMCP 的页面可被发现工具

- **WHEN** 用户在启用 WebMCP 的 Chromium 中打开经 patch 构建的 `dist/web` 编辑页
- **THEN** Agent / 同页消费者可通过平台机制或 `getTools` 看到已注册的 SimplePhoto 画图工具名与 JSON Schema

#### Scenario: 不支持 WebMCP 时页面仍可用

- **WHEN** 浏览器不提供 `modelContext`
- **THEN** 编辑器人工 UI 仍可加载；不得因缺少 WebMCP 而白屏崩溃；插件侧返回明确「WebMCP 不可用」错误

### Requirement: 第一期打开与样张工具

第一期 WebMCP 工具面 SHALL 提供打开画布与样张相关粗粒度工具，且仅映射 SimplePhoto Web **已有**能力：`simplephoto_open_canvas`（编辑器就绪）、`simplephoto_list_samples`（列出 `dist/web/samples` / Home 样张）、`simplephoto_open_sample`（打开样张）、`simplephoto_open_image`（打开已授权本地/blob 图像，对应 File→Open / 拖放流）。

#### Scenario: 列出并打开样张

- **WHEN** 消费者调用 `simplephoto_list_samples` 后对返回的某 id 调用 `simplephoto_open_sample`
- **THEN** 画布加载对应样张文档或返回结构化失败原因；不得伪造成功

### Requirement: 第一期导出与预览工具

SHALL 提供 `simplephoto_export_image`：导出当前文档为 Web 已支持格式（如 PNG/JPEG），返回下载/路径元数据。MAY 提供 `simplephoto_render_preview` 返回缩略图；若 Web 无法截取画布，MUST 返回明确「未实现」结构化错误，不得假绿。

#### Scenario: 打开样张后导出

- **WHEN** 画布已有文档且消费者调用 `simplephoto_export_image`
- **THEN** 返回成功标记与文件名/MIME/字节或本机保存位置等元数据；失败时给出可操作错误

### Requirement: 白名单编辑命令工具

MAY 提供 `simplephoto_run_edit`，仅执行文档化白名单内的既有引擎 command id（参数映射到 PhotoCraft 已存在命令）。MUST NOT 宣称支持桌面/`photocraft-cli mcp` 全量命令，除非已在 Web 桥逐条验证。MUST NOT 编造 SimplePhoto 不存在的云端生图接口。未实现桥接时该工具 MUST 不可用或明确报错，不得空转成功。

#### Scenario: 未实现的引擎命令被拒绝

- **WHEN** 消费者对 `simplephoto_run_edit` 传入不在白名单的 command id
- **THEN** 工具拒绝执行并说明仅支持文档化白名单，不得静默 no-op 伪装成功

#### Scenario: 无命令桥时不假实现

- **WHEN** 阶段尚未完成 WASM/egui 命令桥
- **THEN** `simplephoto_run_edit` 返回「桥未就绪/未实现」，Host 工具面不得对模型宣称已支持任意编辑

### Requirement: 工具执行留在页内且可取消

WebMCP 工具的 `execute` MUST 在页面上下文中作用于当前编辑器会话（人机同屏）。若平台传入 `AbortSignal` / 等价取消，执行 MUST 尽快停止。长耗时编辑 MUST 有超时或进度反馈策略（在 design 中具体化）。

#### Scenario: 取消进行中的导出或编辑

- **WHEN** 工具执行中收到取消信号
- **THEN** 返回可识别的取消结果，不得无限阻塞消费者
