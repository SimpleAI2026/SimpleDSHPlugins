# Design

## Context

- 可行性调研：`docs/comfyui-plugin-feasibility.md`（结论：**有条件可行**；推荐外部客户端，不内嵌）。
- 插件规范：`docs/how-to-build-a-dsh-plugin.md`（DSH 0.2.x，基线 `dsh 0.2.2-rc.1`）及官方 Tool / Extension cookbook。
- 对照样例（只读）：`thirdparty/dsh-our-free-model` 的 `dsh.bundle` / `cordis.patch.yml` / 可选 `dsh.client`。
- 仓库现状：已有 docs + thirdparty；本 change 规划期仅增加 OpenSpec、AGENTS、调研与 `ComfyUIPlugin` 占位，**不写**业务实现。

## Goals / Non-Goals

**Goals:**

- 定义可落地的 `ComfyUIPlugin` Bundle：配置、Host 工具、打包与安装路径清晰可验收。
- 把 ComfyUI 官方 Server API（`/prompt`、`/ws`、`/history`、`/view`、`/upload/image`、`/queue`、`/interrupt` 等）映射为模型可调用工具。
- 分阶段：阶段 0 连通与只读探测；阶段 1 提交+等待+取图；阶段 2 体验/卡片与体验打磨。

**Non-Goals:**

- 默认发行物内嵌/vendor ComfyUI 或在 Electron 内画完整 Comfy 画布。
- 实现通用「任意节点图可视化编辑器」替代 ComfyUI 前端。
- 修改 `thirdparty/` 或重写 `docs/how-to-build-a-dsh-plugin.md`。
- 在用户批准前编写插件业务源码或安装 GPU/ComfyUI 依赖。

## Decisions

### D1. 目录与包名

```text
ComfyUIPlugin/                 # 本轮根目录（不迁 packages/）
  README.md                    # 已有占位；实施后补全
  package.json                 # name: dsh-comfyui-plugin（建议）；dsh.bundle；engines.dsh
  cordis.patch.yml             # insert 插件 id + config
  src/
    index.ts                   # apply + Config + 注册 tools
    comfy-client.ts            # HTTP/WS 封装
    tools/*.ts                 # 各 defineTool
  # 可选阶段 2：client/ 浏览器半身（仅当证实需要 toolview）
```

说明：设计文档附录的 `packages/` monorepo 作为**未来**迁移选项，写在 AGENTS；本轮保持用户指定的 `ComfyUIPlugin/`。

### D2. 架构：外部服务客户端

- 插件只充当 ComfyUI 的客户端；`baseUrl` 默认 `http://127.0.0.1:8188`。
- 可选 `headers` 以支持反代鉴权；本地默认可为空。
- 不启动、不下载、不打包 ComfyUI Python 运行时（可选「检测未连通时给出安装/启动说明」文案，不算托管）。

### D3. 配置项（Schemastery）

建议字段（实施时可微调名称，语义固定）：

| 字段 | 含义 |
| --- | --- |
| `baseUrl` | ComfyUI HTTP 根，默认 `http://127.0.0.1:8188` |
| `headers` | 额外 HTTP 头（对象）；WS 握手需同步策略 |
| `requestTimeoutMs` | 单次 HTTP 超时 |
| `defaultWaitTimeoutMs` | 等待 workflow 完成的默认上限 |
| `allowNonLocalhost` | 是否允许非回环地址（默认 false，降低误连暴露实例风险） |

非法配置在加载期失败（设计文档：fail loudly）。

### D4. 工具面（模型可见）

| 工具（建议名） | 行为 | ComfyUI API |
| --- | --- | --- |
| `comfyui_system_stats` | 探测服务与设备 | `GET /system_stats` |
| `comfyui_queue_status` | 队列状态 | `GET /queue` 或 `GET /prompt` |
| `comfyui_queue_prompt` | 提交 API-format workflow；可选字段覆写 | `POST /prompt` |
| `comfyui_wait_prompt` | WS 等待完成或超时/取消 | `/ws` + `GET /history/{id}` |
| `comfyui_get_history` | 取历史条目 | `GET /history/{prompt_id}` |
| `comfyui_view_asset` | 按 filename/subfolder/type 取元数据或保存副本 | `GET /view` |
| `comfyui_upload_image` | 上传输入图 | `POST /upload/image` |
| `comfyui_interrupt` | 中断当前执行 | `POST /interrupt` |

阶段 0 可先实现探测类；阶段 1 打通 submit→wait→view。  
`execute` 必须响应 `exec.signal`；规范值用结构化 JSON（prompt_id、队列位、输出文件描述等），`output.render` 转成模型可读文本。

### D5. 长任务与取消

```mermaid
sequenceDiagram
  participant Agent
  participant Tool as ComfyUIPlugin Tool
  participant CU as ComfyUI
  Agent->>Tool: queue_prompt(workflow)
  Tool->>CU: POST /prompt
  CU-->>Tool: prompt_id
  Tool-->>Agent: prompt_id
  Agent->>Tool: wait_prompt(prompt_id)
  Tool->>CU: WS subscribe
  loop progress
    CU-->>Tool: executing/progress
    Tool-->>Tool: abort if exec.signal
  end
  Tool->>CU: GET /history/id
  Tool-->>Agent: outputs metadata
```

- MVP：`wait_prompt` 在同一次 `execute` 内等待，严格尊重 `signal` 与 `defaultWaitTimeoutMs`。
- 若实测阻塞 Agent 体验不可接受：再按官方 cookbook 评估 `ctx.jobs.start()` / background 模式（**待核实后再写入实现，不在规格中假设未记载 API 细节**）。

### D6. UI 呈现

- **阶段 1**：Host `presentCall` / `presentResult` 纯函数卡片（摘要 prompt_id、状态、输出文件名）。
- **阶段 2（可选）**：若需要 Web Client 专用行，另增 Client 半身并注册 `tool.call.toolview`（对照 `thirdparty` 的 `dsh.client` 声明方式与官方说明）。不假设未文档化的侧栏 API。

### D7. Bundle 与安装

`package.json`（规划字段，批准后创建实体文件）：

```json
{
  "name": "dsh-comfyui-plugin",
  "version": "0.1.0",
  "type": "module",
  "main": "index.js",
  "dsh": { "bundle": { "patch": "./cordis.patch.yml" } },
  "engines": { "dsh": ">=0.2.0-0 <0.3.0" }
}
```

`cordis.patch.yml`：

```yaml
- insert:
    - id: comfyui
      name: dsh-comfyui-plugin
      config:
        baseUrl: http://127.0.0.1:8188
```

安装：

- CLI：`dsh plugin --profile <dev> add ./ComfyUIPlugin` → `--dump-config` 应出现 bundle 层。
- 桌面：设置 → 插件页（`desktop` profile 不由 CLI 独占管理）。

### D8. 测试与验收策略（批准后）

- 单元：URL 校验、`allowNonLocalhost`、workflow JSON 基本校验、超时/取消分支（可用 mock HTTP/WS）。
- 手工：对本机 ComfyUI 跑通最小 txt2img API workflow；DSH Web UI 中模型成功调工具。
- 回归：ComfyUI 未启动时工具返回明确错误码/信息，插件本身不崩溃。

### D9. 阶段划分

| 阶段 | 交付 | 验收 |
| --- | --- | --- |
| **0** | 包骨架、Config、stats/queue 只读工具、bundle 可安装 | dump-config 见层；stats 工具在 ComfyUI 启动时成功 |
| **1** | queue_prompt + wait + history/view/upload/interrupt | 一端到端出图元数据；取消与超时可测 |
| **2** | present* 卡片；可选 Client toolview；非本地安全开关打磨 | UI 回放不崩；文档写明版本矩阵 |

## Risks / Trade-offs

| 风险 | 缓解 |
| --- | --- |
| ComfyUI API 变更 | 集中封装 `comfy-client.ts`；README 锁定测试版本 |
| 无鉴权暴露 | 默认禁止非 localhost；文档警告 |
| 长任务阻塞 | signal + timeout；必要时升级 jobs 模式 |
| 图像进会话能力不明 | MVP 元数据/文件路径；附件能力核实后增强 |
| GPL 误捆绑 | 架构禁止 vendor；法律由用户确认 |
| 桌面 vs CLI 安装差异 | tasks 两条验收路径 |

## Open Questions

1. 工作流模板：仅用户粘贴 API JSON，还是仓库内置少量模板？（建议阶段 1 仅粘贴 + 字段覆写。）
2. 图像是否必须进 DSH 附件流水线，还是路径足够？（待核实 DSH attachments。）
3. 包名最终用 `dsh-comfyui-plugin` 还是 `dsh-comfyui`？
4. 是否需要同时支持 Comfy API v2 / Cloud（建议另开 change）。
