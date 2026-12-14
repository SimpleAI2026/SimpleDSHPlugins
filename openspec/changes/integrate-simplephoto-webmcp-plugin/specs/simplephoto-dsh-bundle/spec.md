# Spec Delta

## Purpose

规定 `SimplePhotoPlugin` 作为 DSH Bundle 的包装、版本引擎声明、双端（Host/Client）入口与安装边界。

## ADDED Requirements

### Requirement: Bundle 清单完整

`SimplePhotoPlugin` 包 MUST 在 `package.json` 声明 `dsh.bundle.patch` 指向 `cordis.patch.yml`，并提供 ESM Host 入口；若含 Web UI 嵌入，MUST 按官方双端插件约定声明 Client 入口（`dsh.client` 或文档等价字段）。`cordis.patch.yml` MUST 将插件插入配置树（使用包名解析）。

#### Scenario: dump-config 可见配置层

- **WHEN** 用户将本地 `./SimplePhotoPlugin` 添加到某 CLI profile 的 bundles
- **THEN** `dsh --profile <name> --dump-config` 输出中出现该 bundle 的配置层标记

### Requirement: 声明兼容的 DSH 引擎范围

包 MUST 声明 `engines.dsh` 范围；建议与仓库其它插件一致使用 `>=0.2.0-0 <0.3.0`（以实施时本机 DSH 版本核实为准）。

#### Scenario: 引擎声明存在

- **WHEN** 检查 `package.json`
- **THEN** 存在 `engines.dsh` 字段且为合法版本范围字符串

### Requirement: 安装路径区分 CLI 与桌面

文档与验收 MUST 区分：CLI 自定义 profile 安装 vs 桌面 App `desktop` profile（Electron 独占，勿用 CLI 强改 desktop）。

#### Scenario: README 写明两条路径

- **WHEN** 用户阅读 `SimplePhotoPlugin/README.md`
- **THEN** 能看到 CLI profile 安装示例，以及桌面「设置 → 插件页」路径说明（或指向设计文档对应章节）

### Requirement: 默认不内嵌扩展运行时与完整上游树

Bundle 默认 MUST NOT 把 Chrome 扩展运行时、完整 `thirdparty/simplephoto` 源码树或 photocraft 桌面发行物作为默认依赖打进安装结果。运行所需的 Web 静态资源 MAY 以构建产物或受控托管方式提供，但 MUST 在 README 写明体积与来源；submodule 主要服务开发期 patch/构建。

#### Scenario: 包文件列表不含完整 submodule 树作为默认运行时

- **WHEN** 检查插件包发布文件列表（`files` / 打包结果）
- **THEN** 不包含完整 SimplePhoto git 工作树作为默认可选依赖；若附带精简 `dist/web` 资产，须在文档中显式说明
