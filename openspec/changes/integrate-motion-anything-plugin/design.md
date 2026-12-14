# Design

## Context

- 可行性调研：`docs/motion-anything-plugin-feasibility.md`（结论：**有条件可行**；推荐本机本地服务客户端，不内嵌）。
- 插件规范：`docs/how-to-build-a-dsh-plugin.md`（DSH 0.2.x，基线 `dsh 0.2.2-rc.1`）。
- 上游留档（只读）：`thirdparty/motion-anything` @ `2b780435564058d5bddf2f06e69122a3ac9c0a4c`（`main`，Apache-2.0）。
- 对照样例（只读）：`thirdparty/dsh-our-free-model`；规划风格对照：`openspec/changes/integrate-comfyui-plugin/`。
- 本 change 规划期增加 OpenSpec、调研、`MotionAnythingPlugin` 占位与 thirdparty 留档登记；**不写**业务实现。

## Goals / Non-Goals

**Goals:**

- 定义可落地的 `MotionAnythingPlugin` Bundle：配置、Host 工具、打包与安装路径清晰可验收。
- 把上游 **已存在** 的本地 HTTP API（`/api/clis`、`/api/projects`、`/api/generate`、`/api/edit`、可选 `/api/video-*`）与 CLI（`list`/`add`）映射为模型可调用工具。
- 分阶段：阶段 0 连通与只读探测；阶段 1 HTML 生成/编辑；阶段 2 视频线与体验打磨。

**Non-Goals:**

- 默认发行物内嵌/vendor motion-anything，或在 Electron 内重嵌完整 Studio。
- 在 DSH 内重实现 8 路引擎调度 / WebCodecs 导出器。
- 修改 `docs/how-to-build-a-dsh-plugin.md`；修改 `thirdparty/dsh-our-free-model`；在 `thirdparty/motion-anything` 内做业务补丁。
- 在用户批准前编写插件业务源码。
- 自造上游源码中不存在的 API。

## Decisions

### D1. 目录与包名

```text
MotionAnythingPlugin/                      # 本轮根目录（与 ComfyUIPlugin 并列，不迁 packages/）
  README.md                    # 已有占位；实施后补全
  package.json                 # name: dsh-motion-anything-plugin（建议）；dsh.bundle；engines.dsh
  cordis.patch.yml             # insert 插件 id + config
  src/
    index.ts                   # apply + Config + 注册 tools
    motion-client.ts           # HTTP JSON 封装
    tools/*.ts                 # 各 defineTool
    # 可选：recipe-cli.ts      # repoPath 旁路调用 motion list/add
```

### D2. 架构：本机服务客户端

- 插件只充当 motion-anything 的客户端；`baseUrl` 建议默认 `http://127.0.0.1:4321`。
- 上游服务默认 `listen(..., '127.0.0.1')`；插件默认 `allowNonLocalhost: false`。
- **不**默认由 DSH 托管长期 Node 子进程；`autoStart` 仅作可选（待用户决策，默认 false）。
- 上游源码留在 `thirdparty/motion-anything` 只读；运行时可另有用户自己的检出路径（`repoPath`）。

### D3. 配置项（Schemastery）

| 字段 | 含义 |
| --- | --- |
| `baseUrl` | HTTP 根，建议默认 `http://127.0.0.1:4321` |
| `repoPath` | 可选，motion-anything 文件系统路径（供 CLI 旁路） |
| `requestTimeoutMs` | 单次 HTTP 超时 |
| `defaultWaitTimeoutMs` | 生成类工具默认等待上限 |
| `allowNonLocalhost` | 是否允许非回环（默认 false） |
| `autoStart` | 是否尝试拉起 serve（默认 false；待核实） |

非法配置在加载期失败。

### D4. 工具面（模型可见）

| 工具（建议名） | 行为 | 上游依据 |
| --- | --- | --- |
| `motion_list_engines` | 探测引擎 | `GET /api/clis` |
| `motion_list_projects` | 列项目 | `GET /api/projects` |
| `motion_generate` | HTML 生成 | `POST /api/generate`（`brief` 必填） |
| `motion_edit` | HTML 编辑 | `POST /api/edit`（`slug`+`instruction`） |
| `motion_list_recipes` | 配方列表 | CLI `motion list`（需 `repoPath`）或只读扫描配方清单 |
| `motion_export_recipe` | 导出便携 skill | CLI `motion add <id>`（需 `repoPath`；写目标工作区而非改 upstream） |
| `motion_video_generate`（阶段 2） | 视频生成 | `POST /api/video-generate` 或 stream 变体 |
| `motion_video_edit`（阶段 2） | 视频编辑 | `POST /api/video-edit*` |

`execute` 必须响应 `exec.signal`；规范值用结构化 JSON；`output.render` 转成模型可读文本。  
**禁止**工具参数接收完整 API key 并写入 DSH 配置。

### D5. 长任务

- 生成/编辑走 HTTP；超时用 `defaultWaitTimeoutMs`；中止用 `AbortSignal`/`exec.signal`。
- 若后续证实需要 `ctx.jobs.start()` 做后台任务，另开任务；首期以工具内等待 + 可取消为主。

### D6. UI

- 阶段 0–1：Host `presentCall` / `presentResult` 即可。
- 完整 Studio 仍在浏览器打开 `baseUrl`；不在 DSH 内复刻编辑器。
- Client `tool.call.toolview` 仅当文档路径核实且确有必要时再做。

### D7. 许可证与归属

- 上游 Apache-2.0；插件 README 链接 `LICENSE`/`ATTRIBUTION.md`。
- 不在留档副本上修改版权文件以外的业务内容。

### D8. 端口口径

- 代码默认 **4321**；README Quickstart 示例 **4399**。配置与文档同时写明；测试锁定一种并记录。

## Risks / Trade-offs

- [上游 API 无版本承诺] → 锁定 SHA；工具做宽容解析；变更记入调研/设计修订。
- [生成依赖外部引擎] → 探测工具先暴露 `installed`；失败信息提示装 CLI 或 BYOK。
- [密钥安全] → 不在 DSH 存 key；不回显完整 key。
- [长任务阻塞会话] → 强制超时与取消；阶段 2 再评估 jobs。
- [WebCodecs 导出不在 Host] → 工具返回项目路径，导出仍在 Studio/浏览器完成。
- [配方数量口径] → 以实测 `recipe.motion.yaml` / `motion list` 为准，不写死营销数字。

## Migration Plan

- 规划期：仅文档与占位（本 change）。
- 批准后：按 `tasks.md` 阶段落地；安装到自定义 profile 验证；桌面路径单独验收。
- 回滚：从 profile 移除 bundle；不影响 upstream 留档。

## Open Questions

1. 是否启用可选 `autoStart`？
2. 阶段 1 是否必须包含 video 工具？
3. 默认端口选 4321 还是 4399？
4. 产物是否挂到 DSH 会话附件（待文档证实）？
