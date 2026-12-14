# Spec Delta

## Purpose

规定面向模型的 motion-anything 工具：注册方式、探测/项目/生成编辑/配方查询能力，以及取消、超时与规范返回值契约。

## ADDED Requirements

### Requirement: 以 defineTool 注册 Host 工具

MotionAnythingPlugin SHALL 在 Host 侧使用 DSH 工具机制注册模型可调用工具（`inject: ['tools']` 与 `ctx.tools.register(defineTool(...))`，或以文档等价契约）。每个工具 MUST 声明 `parameters`、`output.schema` 与 `output.render`；`execute` MUST 只返回规范值。

#### Scenario: 工具出现在可调用集合

- **WHEN** 插件在 ACTIVE 状态且 `tools` 服务可用
- **THEN** 已注册的 motion-anything 工具出现在工具 schema 集合中，可供模型调用

#### Scenario: 取消信号被遵守

- **WHEN** 长耗时工具执行中收到 `exec.signal` 中止
- **THEN** 工具停止等待/请求并返回可识别的取消结果或抛出符合 DSH 约定的中止错误，不得无视信号继续阻塞

### Requirement: 阶段化最小工具面

插件 SHALL 至少提供只读探测与项目列举能力；SHALL 提供基于上游已存在路由的 HTML 生成与编辑能力（对应 `/api/generate`、`/api/edit` 语义）。视频线相关工具 MAY 分阶段稍后提供，但若提供 MUST 映射上游已存在的 `/api/video-*` 路由，不得伪造不存在的 API。

#### Scenario: 探测本机引擎

- **WHEN** 模型调用引擎探测工具且服务可达
- **THEN** 返回上游 `/api/clis` 语义下的引擎列表（含是否安装/可用的结构化字段）

#### Scenario: 列出项目

- **WHEN** 模型调用项目列表工具且服务可达
- **THEN** 返回上游 `/api/projects` 语义下的项目集合

#### Scenario: 生成 HTML 动效项目

- **WHEN** 模型调用生成工具并提供非空 `brief`
- **THEN** 客户端向 `/api/generate` 提交请求，并返回包含成功标记与产物路径/标识的规范值；上游错误以结构化错误字段透出

#### Scenario: 编辑已有项目

- **WHEN** 模型调用编辑工具并提供 `slug` 与 `instruction`
- **THEN** 客户端向 `/api/edit` 提交请求，并返回更新结果规范值

### Requirement: 配方只读查询

插件 SHALL 提供配方列表（或等价查询）能力：优先通过配置的 `repoPath` 调用上游 CLI `motion list` 语义，或通过其它不修改上游工作树的只读方式。MUST NOT 为「列表」改写 `thirdparty/motion-anything` 内文件。

#### Scenario: 列出配方

- **WHEN** `repoPath` 指向有效 motion-anything 检出且执行列表工具
- **THEN** 返回配方 id/名称/分类等结构化摘要；工作树保持无业务改动

### Requirement: 超时与错误可操作

工具 MUST 支持请求超时与（对生成类）等待超时配置。服务不可达、HTTP 4xx/5xx、上游返回的 `error` 字段 MUST 映射为模型可读的失败信息。

#### Scenario: 服务未启动

- **WHEN** `baseUrl` 无法连接
- **THEN** 工具失败信息提示用户启动 `node cli/bin/motion.js serve`（或文档等价命令）并检查端口
