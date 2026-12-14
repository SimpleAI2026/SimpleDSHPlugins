# Spec Delta

## Purpose

规定 ComfyUIPlugin 作为外部 ComfyUI 服务的客户端：连接、配置与安全边界；默认不得内嵌或捆绑 ComfyUI 运行时。

## ADDED Requirements

### Requirement: 外部服务客户端边界

ComfyUIPlugin SHALL 通过 HTTP 与 WebSocket 调用用户提供的 ComfyUI Server。默认发行与默认运行路径 MUST NOT 将 ComfyUI 源码、Python 运行时或模型权重打包进该 DSH Bundle。

#### Scenario: 默认不捆绑 ComfyUI

- **WHEN** 用户按 README 安装 `ComfyUIPlugin` Bundle
- **THEN** 安装产物中不包含 ComfyUI 上游源码树或嵌入式 ComfyUI 进程二进制作为默认依赖

#### Scenario: 未启动 ComfyUI 时插件仍可加载

- **WHEN** ComfyUI Server 不可达且插件已被 DSH 加载
- **THEN** 插件保持可加载；后续工具调用返回明确连接错误，而不是在 `apply` 阶段使整个 profile 崩溃

### Requirement: 可配置的连接参数

插件 SHALL 导出 Schemastery `Config`，至少包含 ComfyUI 的 `baseUrl`；MAY 包含额外 HTTP `headers`、请求超时与等待超时。非法配置 MUST 在加载期失败并给出可操作错误。

#### Scenario: 使用默认本地地址

- **WHEN** 用户未覆盖 `baseUrl`
- **THEN** 客户端使用 `http://127.0.0.1:8188`（或文档等价默认）访问 ComfyUI

#### Scenario: 非法配置被拒绝

- **WHEN** 配置中的 `baseUrl` 不是合法绝对 URL
- **THEN** 插件加载失败，并提示需修正的配置字段

### Requirement: 非本地地址的安全默认

在默认配置下，插件 MUST 拒绝将 `baseUrl` 指向非回环主机，除非用户显式启用文档化的允许开关（如 `allowNonLocalhost: true`）。

#### Scenario: 默认拒绝远程明文实例

- **WHEN** `allowNonLocalhost` 为 false（默认）且 `baseUrl` 指向非 localhost/回环地址
- **THEN** 加载或调用前失败，并提示安全风险与开关名称

#### Scenario: 用户显式允许远程

- **WHEN** 用户设置 `allowNonLocalhost: true` 且提供可达的远程 `baseUrl`
- **THEN** 客户端允许发起请求（鉴权仍取决于用户配置的 `headers` / 反代）
