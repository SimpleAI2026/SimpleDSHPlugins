# Spec Delta

## Purpose

规定 MotionAnythingPlugin 作为 DSH Bundle 的包装、版本引擎声明与安装边界（CLI profile 与桌面路径）。

## ADDED Requirements

### Requirement: Bundle 清单完整

`MotionAnythingPlugin` 包 MUST 在 `package.json` 声明 `dsh.bundle.patch` 指向 `cordis.patch.yml`，并提供 ESM 入口模块。`cordis.patch.yml` MUST 将插件插入配置树（使用包名解析，而非仅调试用的临时绝对路径）。

#### Scenario: dump-config 可见配置层

- **WHEN** 用户将本地 `./MotionAnythingPlugin` 添加到某 CLI profile 的 bundles
- **THEN** `dsh --profile <name> --dump-config` 输出中出现该 bundle 的配置层标记

#### Scenario: 缺少 dsh.bundle 时不作为完整交付

- **WHEN** 包缺少有效的 `dsh.bundle` / patch 声明
- **THEN** 不得宣称该目录已是可安装 DSH Bundle

### Requirement: 声明兼容的 DSH 引擎范围

包 MUST 声明 `engines.dsh` 范围；建议与仓库其它插件一致使用 `>=0.2.0-0 <0.3.0`（以实施时本机 DSH 版本核实为准）。

#### Scenario: 引擎声明存在

- **WHEN** 检查 `package.json`
- **THEN** 存在 `engines.dsh` 字段且为合法版本范围字符串

### Requirement: 安装路径区分 CLI 与桌面

文档与验收 MUST 区分：CLI 自定义 profile 安装 vs 桌面 App `desktop` profile（Electron 独占，勿用 CLI 强改 desktop）。

#### Scenario: README 写明两条路径

- **WHEN** 用户阅读 `MotionAnythingPlugin/README.md`
- **THEN** 能看到 CLI profile 安装示例，以及桌面「设置 → 插件页」路径说明（或指向设计文档对应章节）

### Requirement: 默认不内嵌上游发行物

Bundle 默认 MUST NOT 把 `thirdparty/motion-anything` 作为运行时依赖打进安装结果；上游副本仅作仓库内只读留档。

#### Scenario: 包文件列表不含上游整树

- **WHEN** 检查插件包发布文件列表（`files` / 打包结果）
- **THEN** 不包含完整 motion-anything 应用树作为默认内容
