# Spec Delta

## Purpose

规定面向模型的 ComfyUI 工具：注册方式、队列/工作流/历史/上传/中断能力，以及取消、超时与规范返回值契约。

## ADDED Requirements

### Requirement: 以 defineTool 注册 Host 工具

ComfyUIPlugin SHALL 在 Host 侧使用 DSH 工具机制注册模型可调用工具（`inject: ['tools']` 与 `ctx.tools.register(defineTool(...))`，或以文档等价的 `ctx.tools.register` 契约）。每个工具 MUST 声明 `parameters`、`output.schema` 与 `output.render`；`execute` MUST 只返回规范值。

#### Scenario: 工具出现在可调用集合

- **WHEN** 插件在 ACTIVE 状态且 `tools` 服务可用
- **THEN** 已注册的 ComfyUI 工具出现在工具 schema 集合中，可供模型调用

#### Scenario: 插件卸载后工具消失

- **WHEN** 插件 Fiber 被卸载
- **THEN** 其注册的 ComfyUI 工具不再可调用（依赖 Cordis/DSH 的自动清理）

### Requirement: 提交与查询工作流

系统 SHALL 提供提交 API-format workflow 的工具，映射到 ComfyUI `POST /prompt`，并返回 `prompt_id` 或校验错误信息。系统 SHALL 提供查询历史或等待完成的能力，以取得输出元数据（例如经由 `GET /history/{prompt_id}`）。

#### Scenario: 成功入队

- **WHEN** 模型调用提交工具且 workflow 通过 ComfyUI 校验
- **THEN** 规范值包含 `prompt_id`（及可用的队列位置信息）

#### Scenario: 节点校验失败

- **WHEN** ComfyUI 返回 `node_errors` / 校验失败
- **THEN** 工具以文档化错误形式暴露失败原因，不假装成功完成

### Requirement: 取消与超时

等待 ComfyUI 执行完成的工具 MUST 响应 `exec.signal` 取消，并 MUST 在配置的等待超时到达时结束等待且不留下无说明的挂死状态。

#### Scenario: 用户或运行时取消

- **WHEN** 等待过程中 `exec.signal` 被中止
- **THEN** 工具停止等待并返回/抛出可识别的取消或中止结果

#### Scenario: 等待超时

- **WHEN** 超过 `defaultWaitTimeoutMs`（或调用参数覆盖的超时）仍未完成
- **THEN** 工具结束等待并返回超时错误或带 `prompt_id` 的超时状态，供后续查询历史

### Requirement: 上传、取资产与中断

系统 SHALL 提供上传输入图像（`POST /upload/image`）、按 ComfyUI 文件描述取回资产（`GET /view`）以及中断当前执行（`POST /interrupt`）的工具或等价能力。

#### Scenario: 中断当前任务

- **WHEN** 模型调用中断工具且 ComfyUI 可达
- **THEN** 客户端发出 `POST /interrupt`，并返回成功或上游错误信息

#### Scenario: 取回输出描述

- **WHEN** 历史中包含图像输出描述且模型请求查看/导出
- **THEN** 规范值包含足以定位资产的字段（filename/subfolder/type 或已保存的本地副本路径）
