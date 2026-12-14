# Spec Delta

## Purpose

规定 MotionAnythingPlugin 作为本机 motion-anything 服务的客户端：连接、配置与安全边界；默认不得内嵌或捆绑 motion-anything Studio/引擎运行时。

## ADDED Requirements

### Requirement: 外部本地服务客户端边界

MotionAnythingPlugin SHALL 通过 HTTP JSON 调用用户提供的 motion-anything 本地服务（由上游 `cli/bin/motion.js serve` 提供）。默认发行与默认运行路径 MUST NOT 将 motion-anything 源码树、完整 Studio 或 coding-agent 引擎运行时打包进该 DSH Bundle。

#### Scenario: 默认不捆绑 motion-anything

- **WHEN** 用户按 README 安装 `MotionAnythingPlugin` Bundle
- **THEN** 安装产物中不包含 `thirdparty/motion-anything` 完整源码树或嵌入式 Studio 作为默认依赖

#### Scenario: 未启动服务时插件仍可加载

- **WHEN** motion-anything 服务不可达且插件已被 DSH 加载
- **THEN** 插件保持可加载；后续工具调用返回明确连接错误，而不是在 `apply` 阶段使整个 profile 崩溃

### Requirement: 可配置的连接参数

插件 SHALL 导出 Schemastery `Config`，至少包含 motion-anything 的 `baseUrl`；MAY 包含 `repoPath`、请求/等待超时。非法配置 MUST 在加载期失败并给出可操作错误。

#### Scenario: 使用默认回环地址

- **WHEN** 用户未覆盖 `baseUrl`
- **THEN** 客户端使用文档化的默认回环 URL（建议 `http://127.0.0.1:4321`，与上游 `cmdServe` 默认端口一致，或 README 明确的等价默认）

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
- **THEN** 客户端允许发起请求（上游默认仅监听 127.0.0.1；远程可达性取决于用户自行改动上游，不在本插件默认范围）

### Requirement: 密钥不经插件明文中转

插件默认 MUST NOT 提供用于写入完整 BYOK/API key 的工具参数或配置字段到 DSH 侧持久化。密钥管理 SHALL 留在 motion-anything 本地配置机制（若用户在其 UI/API 中配置）。

#### Scenario: 工具输出不含完整密钥

- **WHEN** 模型调用引擎/配置探测类工具
- **THEN** 返回值可不包含或仅包含密钥尾缀/布尔 `hasKey` 类信息，不得回显完整密钥
