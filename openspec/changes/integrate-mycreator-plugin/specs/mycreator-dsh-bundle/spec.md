# Spec Delta

## Purpose

规定 MyCreatorPlugin 作为 DSH 双端 Bundle 的包装、Client 模块表协议（`__ModuleLoader__.load` + 纯度门禁）、版本引擎声明、Host↔Client 通信路由与安全边界、可写状态隔离、安装边界、构建校验门禁以及 `thirdparty` 留档与发行物的关系。

## ADDED Requirements

### Requirement: 双端 Bundle 清单完整

`MyCreatorPlugin` 包 MUST 在 `package.json` 声明 `"type": "module"`、`"main": "./lib/index.js"`、`"dsh.bundle.patch": "./cordis.patch.yml"`、`"dsh.client"`（`platform: "web"`、`immediately: true`、`inject` 列表）及 `"exports"` 中的 `"."` 与 `"./client"`；`cordis.patch.yml` MUST 使用包名插入配置树并默认配置 MiniMax 官方渠道，不得写死绝对路径。

#### Scenario: dump-config 可见配置层

- **WHEN** 用户构建包并将本地 `./MyCreatorPlugin` 添加到某 CLI profile 的 bundles
- **THEN** `dsh --profile <name> --dump-config` 输出中出现该 bundle 的配置层标记

#### Scenario: 缺少 dsh.bundle 或 ./client 时不作为完整交付

- **WHEN** 包缺少有效的 `dsh.bundle`、`dsh.client` 或 `exports["./client"]` 声明
- **THEN** 不得宣称该目录已是可安装的 `MyCreatorPlugin` 双端 DSH Bundle

### Requirement: Client 模块表协议与平台纯度门禁

`lib/client.js` MUST 编译为单文件浏览器 CJS bundle（`codeSplitting: false`），以 `window.__ModuleLoader__.load({ id, factory })` 包裹并仅外部化 DSH 平台模块表（`react`、`react/jsx-runtime`、`react-dom`、`@deepseek-ai/cordis`、`@deepseek-ai/dsh-client-*`、`lucide-react` 等），严禁内联第二份 React 或值导入其他非白名单 `@deepseek-ai/*` 包；MUST 提供 `check:bundle` 与 `check:build` 校验。

#### Scenario: Client bundle 协议校验通过

- **WHEN** 运行 `npm run build && npm run check:bundle`
- **THEN** `lib/client.js` 含正确 `__ModuleLoader__.load` 包装、通过纯度门禁，且浏览器冷启动无 `loaded without registering` 报错

### Requirement: 声明兼容的 DSH 引擎范围与对齐的 peerDependencies

包 MUST 声明 `engines.dsh` 范围，以本机已核实 DSH CLI 版本（实测 `0.2.2-rc.5`）及仓库约定为准（`>=0.2.0-0 <0.3.0`，遵循 `-0` prerelease 规则）；共享实例的 `@deepseek-ai/*` 包 MUST 镜像声明在 `peerDependencies` 与 `devDependencies`。

#### Scenario: 引擎声明与依赖表存在且合法

- **WHEN** 检查 `package.json`
- **THEN** 存在合法的 `engines.dsh` 范围字符串及对应的 `@deepseek-ai/*` 依赖声明

### Requirement: Host↔Client 通信路由、状态隔离与安全边界

Plugin 业务通信 MUST 优先经 `connection.fetch.register` 挂载 `/api/mycreator`（覆盖媒体、配置、工作区读写、游戏构建/ZIP 导出与心跳/会话图片准备、创建和投递动作）与 `/api/mycreator/asset`（经 `ctx.inject(['connection'], ...)` 兼容延迟加载与 `ctx.effect` 清理）；可选 `ctx.webServer.register` 仅限 `/mycreator/status` 回环探针，MUST 校验证书级回环 Host 与拒绝 `Sec-Fetch-Site: cross-site`；可写状态与提交记录 MUST 隔离至 `$DSH_HOME/plugins/dsh-mycreator-plugin/`（或显式 `stateDir`），绝不写包根目录；资产读取 MUST 校验 `realpathSync` 防穿越并默认禁止开放公网代理（SSRF）。

#### Scenario: 路由卸载无残留且越界路径被拒绝

- **WHEN** 插件卸载或重载，或客户端请求 `/api/mycreator/asset?path=../secret`
- **THEN** 卸载时旧路由清理完毕不报撞名错误，越界路径返回 `403`

#### Scenario: 状态探针拒绝非回环或跨站请求

- **WHEN** 请求 `/mycreator/status` 携带非本地 `Host` 或 `Sec-Fetch-Site: cross-site`
- **THEN** 返回 `403` 拒绝访问

### Requirement: 安装路径区分 CLI 与桌面

文档与验收 MUST 区分：CLI 自定义 profile 安装（`dsh plugin --profile <name> add ...`）vs 桌面 App `desktop` profile（Electron 独占，禁止用 CLI 强改 `desktop`；桌面通过「设置 → 插件」页面安装/启用）。

#### Scenario: README 写明两条路径

- **WHEN** 用户阅读 `MyCreatorPlugin/README.md`
- **THEN** 能看到 CLI 自定义 profile 安装与 `--dump-config` 验证命令，以及桌面「设置 → 插件」路径说明

### Requirement: 默认不内嵌三上游整树与重型运行时

Bundle 发布物（`files`）默认 MUST NOT 把 `thirdparty/dsh-mote-media`、`thirdparty/dsh-game-studio`、`thirdparty/oh-story-dsh` 完整工作树、`playwright-core` 浏览器二进制或 `oh-story-dsh/packages/knowledge` 整树作为阶段运行时依赖打进安装结果。

#### Scenario: 包文件列表不含三上游整树

- **WHEN** 检查插件包发布文件列表（`files` / `npm pack` 预览结果）
- **THEN** 不包含上述三个 `thirdparty/` 目录的完整应用树作为默认内容

### Requirement: 构建一致性、双端契约测试与交付门禁

插件交付 MUST 提供 `npm run verify` 流水线（串行验证 `tsc --noEmit`、`build.mjs --check`、`check:bundle` 与 `node --test test/*.test.mjs`），且测试 MUST 在真实构建产物 `lib/index.js` 与 `lib/client.js` 上验证 Host 与 Client 契约，而非仅测未编译源码或仅依赖静态假设。

#### Scenario: verify 全链路通过

- **WHEN** 在 `MyCreatorPlugin/` 运行 `npm run verify`
- **THEN** 类型检查、产物一致性检查、bundle 纯度门禁与全部 Host/Client 契约单测均通过
