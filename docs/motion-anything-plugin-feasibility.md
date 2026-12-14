# motion-anything → DeepSeek Harness 插件可行性调研

> 日期：2026-12-06（Asia/Shanghai）  
> 范围：在 SimpleDSHPlugins 中创建 `MotionAnythingPlugin`，以 DSH 插件形式调用 [nexu-io/motion-anything](https://github.com/nexu-io/motion-anything)。  
> 本文件是**调研**，不是实施任务清单；实施计划见 `openspec/changes/integrate-motion-anything-plugin/`。  
> 留档副本：`thirdparty/motion-anything`（`2b780435564058d5bddf2f06e69122a3ac9c0a4c`，分支 `main`，Apache-2.0）。

## 结论（先读）

**有条件可行。**

推荐把 motion-anything 当作 **本机已启动的本地服务**（`node cli/bin/motion.js serve [port]`，默认绑定 `127.0.0.1`），在 DSH 里做 **Host 客户端插件**：用 `defineTool` 暴露引擎探测、项目列表、HTML/视频生成与编辑、配方/技能只读查询等能力；可选再加 Host 展示卡片。  
**不推荐**把 motion-anything 的完整 Studio UI / CLI 引擎调度器默认内嵌进 DeepSeek Harness Electron，也不推荐在 DSH 插件内重实现其 agent 引擎分发。

条件概要：用户本机具备 Node 18+（上游 `cli/package.json` 写 `>=16`，README Quickstart 写 Node 18+）且能启动 motion-anything；至少配置一个可用引擎（PATH 上的 coding-agent CLI 或 BYOK）；接受「生成质量取决于外部引擎」「长任务需取消/超时」「本地 HTTP API 无独立鉴权层、但默认只监听回环口」「上游 API 为应用内私有约定、跨版本无强兼容保证」等边界。

---

## 1. 事实（有来源）

### 1.1 DeepSeek Harness / 本仓库文档

| 事实 | 来源 |
| --- | --- |
| DSH「一切皆插件」；插件导出 `name` + `apply(ctx)`；工具插件 `inject: ['tools']` + `defineTool` | `docs/how-to-build-a-dsh-plugin.md` §1、§4 |
| Bundle：`package.json` → `dsh.bundle.patch` → `cordis.patch.yml`；`engines.dsh`；安装到 profile | 同上 §8 |
| 长耗时工具响应 `exec.signal`；后台任务可用 `ctx.jobs.start()` | 同上 §11 |
| Host 可用 `presentCall` / `presentResult`；专用 Web 卡片需 Client `tool.call.toolview`（未证实勿假设） | 同上 §4 / cookbook 引用 |
| 本仓库规划只走 OpenSpec；根目录插件占位先例 `ComfyUIPlugin/` | `AGENTS.md`、`openspec/changes/integrate-comfyui-plugin/` |

### 1.2 motion-anything 产品与运行时（来自留档副本）

| 事实 | 来源 |
| --- | --- |
| 定位：local-first、chat-native motion engine；组件动效工作台 + launch video 合成器；导出 JSON/CSS/React/Lottie/MP4/GIF | `thirdparty/motion-anything/README.md` |
| 许可证：**Apache License 2.0**；`cli/package.json` `"license": "Apache-2.0"` | `LICENSE`、`cli/package.json` |
| 零 npm 依赖；无 build step；`app/index.html` 为整站客户端；`cli/bin/motion.js` 为 server + CLI | README Architecture；`cli/bin/motion.js` |
| Quickstart：`node cli/bin/motion.js serve 4399` → `http://localhost:4399` | README Quickstart |
| CLI 帮助默认端口 **4321**（`parseInt(portArg, 10) || 4321`）；与 README 示例 4399 不一致 | `cli/bin/motion.js` `cmdServe`；`cmdHelp` |
| HTTP 服务 **`listen(port, '127.0.0.1')`**，仅回环 | `cli/bin/motion.js` |
| CLI 子命令：`serve`/`studio`、`list`、`add <recipe-id>`、`gallery`、`help` | 同上 |
| 引擎：Claude Code / Codex / Cursor / OpenCode / Grok Build / Hermes / Gemini / Open Design Cloud + BYOK；传输含 stream-json、JSONL、plain、ACP | README Engines；`KNOWN_CLIS` in `cli/bin/motion.js` |
| 配方库：目录 `recipes/`，清单 `recipe.motion.yaml`；本副本 `find` 统计约 **218** 个清单（README 营销数字为 403，含 reference cards 等口径，实施时以仓库实际为准） | `recipes/`、README The library |
| 版本标记：`cli/package.json` `"version": "0.0.1"`；路线图自称 v0.1 | `cli/package.json`、README Roadmap |

### 1.3 本地 HTTP API（事实：源码路由，非对外稳定公开文档）

`cli/bin/motion.js` 的 `handleApi` 在 `/api/*` 下实现应用内 JSON API（**未发现**独立 OpenAPI/稳定版本承诺）。已核对的路由包括：

| 方法 | 路径 | 用途（据源码） |
| --- | --- | --- |
| GET | `/api/clis` | 扫描本机引擎可用性 |
| GET/POST | `/api/byok-config`、`/api/amr-config` | 本地 BYOK/AMR 配置（密钥本地落盘，回显仅 tail） |
| GET | `/api/projects` | 列项目 |
| POST | `/api/generate` | HTML 动效页生成；body 需 `brief`；可选 `cli`/`designSystem`/`motionProfile` |
| POST | `/api/edit` | 按 `slug` + `instruction` 编辑 |
| POST | `/api/video-generate`、`/api/video-generate-stream` | 视频线生成（`brief` 或 `doc`） |
| POST | `/api/video-edit`、`/api/video-edit-stream` | 视频线编辑 |
| POST | `/api/video-project/save`、`/api/project/save` 等 | 项目持久化 |
| GET/POST | `/api/skills*`、`/api/motion-suggest`、`/api/hf-render`、`/api/plugin/import` 等 | 技能、建议、HyperFrames 渲染、插件导入 |

静态资源：非 `/api/` 路径从 `app/` 提供；`/recipes/` 映射到仓库 `recipes/`。

### 1.4 对照（非照搬）

| 对照 | 启示 |
| --- | --- |
| `ComfyUIPlugin` 规划：外部 HTTP 客户端 + Host tools + 不内嵌运行时 | 同构适用于 motion-anything |
| `thirdparty/dsh-our-free-model` | Bundle/`cordis.patch.yml` 形态样例；本插件勿改其文件 |

---

## 2. 推断与建议（非事实）

1. **DSH 插件应做「遥控器」**：调用已运行的 motion-anything，而不是把 Studio 塞进 Electron。  
2. **首期工具面应窄**：优先 `clis` / `projects` / `generate` / `edit` / 配方 `list`（CLI）与结果路径回传；视频线与 stream 端点放阶段 2。  
3. **密钥不应经 DSH 中转存储**：BYOK 继续留在 motion-anything 本地配置；DSH 工具避免接收/回显完整 API key（除非用户明确要求且有保险柜流程——本 change 默认不做）。  
4. **默认 `baseUrl`**：建议 `http://127.0.0.1:4321`（与源码默认一致），README 同时写明可用 `serve 4399`；配置可覆盖。  
5. **进程托管可选、非默认**：可用配置项指向 `repoPath` + `autoStart`，但默认不由 DSH Electron 拉起长生命周期 Node 子进程（生命周期/日志/崩溃边界复杂）。

---

## 3. 推荐架构

```text
DSH (Host plugin: MotionAnythingPlugin)
  defineTool(...)  --HTTP JSON-->  motion-anything serve (127.0.0.1:<port>)
                                      |-- app/ Studio UI（人在浏览器编辑）
                                      |-- cli engines / BYOK（生成执行）
                                      `-- recipes/ + projects 落盘

可选旁路（不经 HTTP）：配置了 repoPath 时，子进程调用
  `node <repoPath>/cli/bin/motion.js list|add <id>`
```

- 包建议名：`dsh-motion-anything-plugin`  
- 目录：仓库根 `MotionAnythingPlugin/`（与 `ComfyUIPlugin/` 并列；本轮不迁 `packages/`）  
- 上游源码只读留档：`thirdparty/motion-anything`；**禁止**在副本里改业务代码或打业务 patch  

---

## 4. 不可行或高风险路径

| 路径 | 原因 |
| --- | --- |
| 把整个 `app/` + `cli/` vendor 进 DSH 默认发行物并在 Electron 内跑完整 Studio | 边界膨胀；引擎子进程/浏览器能力/WebCodecs 导出与 Electron 生命周期纠缠；违背「不内嵌重型运行时」仓库约定 |
| 在 DSH 内重写 motion 引擎与 8 路 CLI 适配 | 工作量与上游漂移风险极高；本 change 明确不做 |
| 假设存在稳定公开 REST「视频生成 SaaS API」 | 源码是本地应用 API；无版本化公开契约；与 nexu 其他仓的 cloud gateway 不是同一物 |
| 默认允许非 localhost `baseUrl` | 上游默认只绑回环；若用户自行改 bind 暴露无鉴权 API，风险高——插件侧仍应默认拒绝非回环 |

---

## 5. 边界与风险

- **许可证**：Apache-2.0，相对友好；仍需保留 NOTICE/ATTRIBUTION 要求（见上游 `ATTRIBUTION.md`）。插件自身建议 Apache-2.0 或与仓库统一，并声明不修改上游副本。  
- **安全**：本地 API 无 token；依赖回环绑定。DSH 插件默认 `allowNonLocalhost: false`。不要把 BYOK key 写入 DSH 配置明文。  
- **长任务**：`/api/generate`、`/api/video-generate*` 会调用外部 CLI/API，耗时可分钟级；必须尊重 `exec.signal`，设超时，失败信息结构化返回。  
- **兼容性**：上游 `0.0.1` / v0.1；路由可能变更。锁定测试过的 commit SHA（当前留档 `2b780435564058d5bddf2f06e69122a3ac9c0a4c`）。  
- **口径差异**：README 配方「403」vs 本副本 `recipe.motion.yaml` 计数约 218；端口 4399 vs 4321——以源码与实测为准，文档两边写明。  
- **导出 MP4**：视频导出大量依赖浏览器 WebCodecs；纯 Host 工具拿到的是项目/文件路径，不等于 DSH 内完成编码。

---

## 6. 待核实项（实施前 / 待用户决策）

1. 本机目标 DSH 版本是否仍为 `0.2.2-rc.1` 一带；`engines.dsh` 范围是否沿用 `>=0.2.0-0 <0.3.0`。  
2. 用户是否希望插件 **可选 autoStart** motion-anything，或始终假设用户自行 `serve`。  
3. 首期是否必须覆盖 **video-*** 工具，还是仅 HTML `generate`/`edit` + 只读探测。  
4. 生成产物如何进入 DSH 会话：仅返回本地路径 / 是否有文档证实的附件挂载 API（**未证实则不做**）。  
5. 是否允许插件读取 `repoPath` 直接跑 `motion list/add`（文件系统权限与工作目录策略）。  
6. 端口默认值：4321（源码）还是跟随 README 示例 4399。  
7. 与 Open Design / HyperFrames 生态的后续关系：本 change 不依赖 cloud gateway。

---

## 7. 与 OpenSpec 的关系

- Change id：`integrate-motion-anything-plugin`  
- 规划产物：`proposal.md` / `specs/*` / `design.md` / `tasks.md`  
- **`validate --strict` 通过 ≠ 批准**；批准前 `MotionAnythingPlugin/` 仅占位文档，无业务实现源码。
