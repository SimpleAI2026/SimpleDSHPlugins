# Proposal

## Why

用户希望在 DeepSeek Harness 中调用 ComfyUI 的文生图/工作流能力。调研（`docs/comfyui-plugin-feasibility.md`）表明：DSH 已具备 Host 工具插件与 Bundle 分发机制，ComfyUI 提供稳定可用的自托管 HTTP/WebSocket Server API；二者适合以 **外部服务客户端插件** 连接，而不是把 ComfyUI 内嵌进 Electron。  
本 change 只交付 **OpenSpec 规划 + 目录占位 + 可行性调研对齐**，供用户检查；**批准前不写插件业务实现**。

## What Changes

- 新增能力规格：ComfyUI 服务连接与配置、面向模型的工具面、DSH Bundle 包装与安装边界。
- 设计文档约定 `ComfyUIPlugin/` 包结构、客户端架构、工具列表、长任务/取消、分阶段验收，以及明确不做的内嵌路径。
- 可执行 `tasks.md`，全部标记为 **待用户批准后实施**。
- 仓库协作：`AGENTS.md`（OpenSpec 规则）、`docs/comfyui-plugin-feasibility.md`、根目录 `ComfyUIPlugin/README.md` 占位（无业务源码）。
- **不**修改 `thirdparty/` 与 `docs/how-to-build-a-dsh-plugin.md`；**不** vendor ComfyUI；**不**另建 `plan/`。

## Capabilities

### New Capabilities

- `comfyui-service-client`：以可配置的 HTTP/WebSocket 客户端连接外部 ComfyUI；默认不内嵌、不捆绑 ComfyUI 运行时。
- `comfyui-agent-tools`：通过 `defineTool` 向模型暴露队列、提交 workflow、查询历史/进度、上传与取图、中断等能力，并满足取消与错误契约。
- `comfyui-dsh-bundle`：以 DSH Bundle（`dsh.bundle` + `cordis.patch.yml` + `engines.dsh`）形态交付，并说明 CLI profile / 桌面安装路径。

### Modified Capabilities

- （无：仓库尚无 `openspec/specs/` 基线能力。）

## Impact

- 影响范围：`openspec/` 规划、`docs/comfyui-plugin-feasibility.md`、`AGENTS.md`、`ComfyUIPlugin/` 占位说明；实现阶段将在 `ComfyUIPlugin/` 新增 TypeScript/JavaScript 源码与测试，但**不在本 change 批准前落地业务代码**。
- 依赖假设：用户可访问一台 ComfyUI Server；本机可安装/使用 DSH（桌面 App 或 CLI）；Node/pnpm 与设计文档建议版本对齐。
- 风险：ComfyUI API 跨版本无强保证；无鉴权实例的安全风险；长任务与图像回传在 DSH 中的呈现方式待核实；若误选「内嵌 ComfyUI」会触发 GPL 与工程复杂度问题——本提案明确排除该默认路径。
