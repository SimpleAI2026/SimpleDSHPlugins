# ComfyUI → DeepSeek Harness 插件可行性调研

> 日期：2026-12-06（Asia/Shanghai）  
> 范围：在 SimpleDSHPlugins 中创建 `ComfyUIPlugin`，以 DSH 插件形式调用 ComfyUI。  
> 本文件是**调研**，不是实施任务清单；实施计划见 `openspec/changes/integrate-comfyui-plugin/`。

## 结论（先读）

**有条件可行。**

推荐把 ComfyUI 当作 **独立的本地/远程推理服务**，在 DSH 里做 **Host 客户端插件**：用 `defineTool` 暴露队列、工作流提交、进度/历史、上传与取图等能力；可选再加 Host 展示卡片或（若需要专用 Web 行）Client `tool.call.toolview`。  
**不推荐**把 ComfyUI 进程/源码默认内嵌进 DeepSeek Harness Electron 应用。

条件概要：用户本机或远端已有可访问的 ComfyUI（默认 `http://127.0.0.1:8188`）；接受「原生 Server API 无内置鉴权、跨版本兼容性无强保证、长任务需取消/超时设计、GPU/模型由 ComfyUI 侧负责」等边界。

---

## 1. 事实（有来源）

### 1.1 DeepSeek Harness / 本仓库文档

| 事实 | 来源 |
| --- | --- |
| DSH「一切皆插件」；插件导出 `name` + `apply(ctx)`，由 Cordis 加载；卸载自动清理注册 | `docs/how-to-build-a-dsh-plugin.md` §1 |
| 给模型加工具：`inject: ['tools']` + `ctx.tools.register(defineTool(...))`；`execute` 返回 `output.schema` 规范值；长耗时响应 `exec.signal`；后台任务用 `ctx.jobs.start()` | 同上 §4、§11；官方 [Build a tool](https://deepseek-harness.github.io/deepseek-harness/en/develop/basic/tool)、[Tool authoring](https://deepseek-harness.github.io/deepseek-harness/en/reference/cookbook/adding-a-tool) |
| 可配置：导出 Schemastery `Config`；在 patch 里传 `config` | 设计文档 §5 |
| 可分发形态：`package.json` 的 `dsh.bundle.patch` → `cordis.patch.yml` + ESM 入口；`engines.dsh`；`dsh plugin --profile … add` | 设计文档 §8 |
| 桌面 `desktop` profile 由 Electron 独占；CLI 需自定义 profile；桌面安装走设置插件页 | 设计文档 §2.3、§9 |
| Host UI 卡片：`presentCall` / `presentResult` 须为纯函数（回放安全）；Web Client 专用卡片需 Client 插件注册 `tool.call.toolview`，**仅定义 Host presentation 不会自动出现专用 Web 卡** | 官方 Tool authoring「Web Client presentation」 |
| 扩展形态地图：工具、hooks、UI、MCP 等机制对照 | [Extension cookbook](https://deepseek-harness.github.io/deepseek-harness/en/reference/cookbook/extension-cookbook) |
| 文档附录建议 monorepo `packages/<plugin>/`；**用户本轮要求首个插件用根目录 `ComfyUIPlugin/`** | 设计文档 §13；用户指令 |
| 对照样例：`thirdparty/dsh-our-free-model` 含 `dsh.bundle`、`cordis.patch.yml`、可选 `dsh.client` | `thirdparty/dsh-our-free-model/package.json` |

### 1.2 ComfyUI Server API

| 事实 | 来源 |
| --- | --- |
| 默认服务 `http://127.0.0.1:8188`；提交 API 格式 workflow：`POST /prompt`（`prompt` + `client_id`），返回 `prompt_id` / 队列位或校验错误 | [ComfyUI Server Routes](https://docs.comfy.org/development/comfyui-server/comms_routes)、[API examples](https://docs.comfy.org/development/comfyui-server/api-examples) |
| 实时进度：`ws://host:8188/ws?clientId=…`；完成信号常见为 `executing` 且 `node == null` 且匹配 `prompt_id` | 同上 |
| 取结果：`GET /history/{prompt_id}`，再 `GET /view?filename&subfolder&type` 下载图像；另有 `/upload/image`、`/queue`、`/interrupt`、`/object_info`、`/system_stats` 等 | Routes 文档 |
| 自托管原生 Server API：**默认无鉴权**；跨版本**无兼容性保证**。Comfy Cloud / API v2 另有 Bearer 等方案 | [Run workflows overview](https://docs.comfy.org/development/run-workflows/overview)；社区安全综述（暴露实例风险） |
| ComfyUI 许可证：**GPL-3.0** | [Comfy-Org/ComfyUI LICENSE](https://github.com/Comfy-Org/ComfyUI/blob/master/LICENSE) |

### 1.3 既有集成案例（对照，非照搬）

| 案例 | 说明 |
| --- | --- |
| 官方 `websockets_api_example.py` | WS 监听 + `/history` + `/view` 取图，是客户端集成标准模式 |
| `comfyui_LLM_party` 等 | 在 **ComfyUI 图内**接 LLM/MCP/Discord；方向与本项目相反（我们是 DSH→ComfyUI），可借鉴「工具化工作流函数」思路，不作为 DSH 插件模板 |

---

## 2. 推断与建议（非事实）

以下为架构建议，实施前需在目标 DSH 版本上做一次冒烟验证。

1. **MVP 工具集（建议）**：`comfyui_system_stats` / `comfyui_object_info_summary`、`comfyui_queue_prompt`、`comfyui_get_history`、`comfyui_view_image`（或合并为「等待并取结果」）、`comfyui_upload_image`、`comfyui_interrupt`、`comfyui_queue_status`。名称可在设计中微调。
2. **长任务**：同步 `execute` 内 WS 等待 + 尊重 `exec.signal`；超长任务再评估 `ctx.jobs.start()` / `run_in_background`（以当时官方工具参考为准，不臆造字段）。
3. **媒体回传**：规范值先返回 URL/元数据 + 可选本地缓存路径；模型可见 `output.render` 用文本描述；二进制如何变成附件取决于 DSH attachments 能力——**待核实**，MVP 可先文件路径/可访问 URL。
4. **UI**：MVP 仅 Host `presentCall`/`presentResult`（进度摘要、缩略信息）；专用侧栏/富卡片列为阶段 2，且须按 Client 插件路径验证。
5. **鉴权**：配置项预留 `baseUrl`、可选 `headers`（如 `Authorization` / `X-API-Key`）以对接反代；默认本地无鉴权。
6. **许可证**：客户端只调用 HTTP **不分发** ComfyUI 时，通常不触发把插件自身变成 GPL 的「convey」义务（法律结论需用户自行确认）；**若 vendor/捆绑 ComfyUI 源码或改过的 ComfyUI**，GPL 义务显著上升——故默认架构避免捆绑。

---

## 3. 推荐架构

```text
┌─────────────────────────────┐         HTTP/WS          ┌──────────────────┐
│ DeepSeek Harness (Host)     │ ───────────────────────► │ ComfyUI Server   │
│  ComfyUIPlugin (Bundle)     │  /prompt /ws /history…   │ :8188 (或远端)   │
│  - Config: baseUrl, headers │ ◄─────────────────────── │ GPU / models     │
│  - defineTool × N           │   progress + outputs     │ workflows (API)  │
│  - optional present* cards  │                          └──────────────────┘
└─────────────────────────────┘
```

- **包位置**：`ComfyUIPlugin/`（本轮）；未来多插件可迁 `packages/comfyui-plugin/`。
- **包名建议（实施时确认）**：`dsh-comfyui-plugin`（`dsh-` 前缀，与设计文档命名规范一致）。
- **依赖**：`@deepseek-ai/cordis`、`@deepseek-ai/dsh-tools`、`@deepseek-ai/schemastery` 作 peer；HTTP/WS 用 Node 内置或轻量依赖；**不**依赖 ComfyUI Python 包。

---

## 4. 不可行或高风险路径

| 路径 | 为何高风险 / 不可行（默认） |
| --- | --- |
| 把 ComfyUI 打进 Electron 发行物 | 体积、GPU 驱动、GPL 分发、与 DSH 升级耦合；超出「插件」边界 |
| 在 DSH 插件内用子进程长期托管 ComfyUI 作为唯一模式 | 生命周期、日志、崩溃隔离、权限与资源争用复杂；可作为**可选**高级配置，不应作 MVP |
| 假设存在未文档化的「侧栏 Slot」即可做完整 Comfy 画布 | 文档未给出嵌入完整 Comfy 前端的官方扩展点；应视为另开 change |
| 依赖 Comfy Cloud 专有协议作为唯一后端 | 与自托管用户目标不一致；可作为后续可选 adapter |

---

## 5. 边界与风险

- **权限 / 安全**：无鉴权的 ComfyUI 若绑定非本地地址，等同开放任意工作流与自定义节点代码执行面；插件默认应提示仅信任本地或经反代加固的实例。
- **长任务**：单张图可能数分钟；必须可取消，并避免阻塞整个 Agent 循环（策略见设计）。
- **硬件**：VRAM/模型是否就绪由 ComfyUI 侧决定；插件只做探测（`/system_stats`）与清晰错误。
- **版本**：ComfyUI Server API「无跨版本保证」→ 对响应做容错，并在 README 写明测试过的 ComfyUI / DSH 版本对。
- **桌面安装路径**：CLI profile vs Electron 插件页两条路径都要在任务里验收。

---

## 6. 待核实项（实施前）

1. 当前本机 `"$DSH" -V` 与文档基线 `0.2.2-rc.1` 是否一致；`defineTool` / `jobs` API 有无 breaking change。
2. 工具结果中图像能否经官方 attachments / content block 进入会话；若不能，MVP 仅返回路径/URL 是否可接受。
3. `run_in_background` / `ctx.jobs.start()` 在目标版本的推荐长任务模式（以 cookbook 为准）。
4. 用户 ComfyUI 部署形态：仅本机 / 局域网 / Cloud；是否已有反代鉴权。
5. 工作流来源：用户粘贴 API JSON、预置模板库、还是从 `/object_info` 动态拼装（MVP 建议「用户提供 API-format JSON + 有限字段覆写」）。
6. 法律：若未来要捆绑 ComfyUI，GPL-3.0 对所选插件许可证的影响需用户确认。

---

## 7. 与 OpenSpec 的关系

- Change：`integrate-comfyui-plugin`
- 本调研支撑 proposal/design；**批准前不写** `ComfyUIPlugin` 业务源码。
