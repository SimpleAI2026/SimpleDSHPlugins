# Spec Delta

## Purpose

规定 ComfyUIPlugin 作为 DSH Bundle 的包装、版本引擎声明与安装边界（CLI profile 与桌面路径）。

## ADDED Requirements

### Requirement: Bundle 清单完整

`ComfyUIPlugin` 包 MUST 在 `package.json` 声明 `dsh.bundle.patch` 指向 `cordis.patch.yml`，并提供 ESM 入口模块。`cordis.patch.yml` MUST 将插件插入配置树（使用包名解析，而非仅调试用的临时绝对路径）。

#### Scenario: dump-config 可见配置层

- **WHEN** 用户将本地 `./ComfyUIPlugin` 添加到某 CLI profile 的 bundles
- **THEN** `dsh --profile <name> --dump-config` 输出中出现该 bundle 的配置层标记

#### Scenario: 缺少 dsh.bundle 时不作为配置层

- **WHEN** 某包未声明 `dsh.bundle` 却被安装为依赖
- **THEN** 它不会作为 DSH 配置层激活（与设计文档行为一致）；ComfyUIPlugin 的交付形态 MUST 声明 `dsh.bundle` 以避免该陷阱

### Requirement: 声明支持的 DSH 版本

包 MUST 声明 `engines.dsh` 范围，覆盖文档目标的 0.2.x 预发布测试需求（例如下界带 `-0`）。安装或启动在不满足引擎范围时 MUST 被拒绝。

#### Scenario: 兼容范围内可安装

- **WHEN** 当前 `dsh` 版本落在 `engines.dsh` 声明范围
- **THEN** 允许将 ComfyUIPlugin 安装到 profile

### Requirement: 首个插件目录约定

在本仓库本阶段，ComfyUIPlugin SHALL 位于仓库根目录 `ComfyUIPlugin/`。文档 MUST 说明未来多插件时可迁至 `packages/`，但迁移不是本 change 的实施前置。

#### Scenario: 仓库布局可发现

- **WHEN** 贡献者打开仓库根目录
- **THEN** 可发现 `ComfyUIPlugin/README.md` 指向 OpenSpec change 与可行性调研，而无需先存在 `packages/` 布局

### Requirement: 只读 thirdparty 与设计文档

实施与文档变更 MUST NOT 修改 `thirdparty/` 现有文件，也 MUST NOT 修改 `docs/how-to-build-a-dsh-plugin.md`。

#### Scenario: 对照样例保持不动

- **WHEN** 实施 ComfyUIPlugin
- **THEN** `thirdparty/dsh-our-free-model` 等现有文件内容保持不变，仅可作为只读参考
