# Spec Delta

## Purpose

规定 SimplePhoto 以 git submodule 进入本仓库，以及本仓库维护的可重放 patch 如何应用到钉死基线（不直接改 submodule 业务工作树）。

## ADDED Requirements

### Requirement: 以 submodule 引入 SimplePhoto

本仓库 SHALL 在用户批准本 change 后，将 [SimpleAI2026/SimplePhoto](https://github.com/SimpleAI2026/SimplePhoto) 添加为 git submodule，路径建议为 `thirdparty/simplephoto`（或 design 论证的等价路径）。若仓库根尚不是 git 工作树，MUST 先完成 `git init`（及用户认可的初始提交策略）再执行 `git submodule add`。获批前 MUST NOT 执行 `git init` 或 `git submodule add`。

#### Scenario: 批准前不创建 submodule

- **WHEN** 用户尚未批准 `integrate-simplephoto-webmcp-plugin`
- **THEN** 仓库中不存在新增的 `thirdparty/simplephoto` gitlink，且 Agent 不得自行 `git init` / `submodule add`

#### Scenario: 批准后路径与远端可核对

- **WHEN** 用户批准并完成 submodule 添加
- **THEN** `.gitmodules` 登记 `thirdparty/simplephoto`（或文档等价路径）且 URL 指向 SimplePhoto 官方远端；钉死 commit 写入 `thirdparty/README.md` 与插件 README

### Requirement: 补丁可重放且不直接改工作树业务文件

本仓库 SHALL 维护独立的 patch 目录（建议 `SimplePhotoPlugin/patches/` 或 `patches/simplephoto/`）与 `apply-patches.sh`（语义对齐 SimplePhoto 上游 `scripts/apply-patches.sh`）：在钉死 HEAD 上 `git reset --hard` + 按序 `git apply`。定制 MUST 经 patch 进入；MUST NOT 在 submodule 工作树内直接提交业务改动作为默认流程。

#### Scenario: 干净基线上应用成功

- **WHEN** submodule 位于文档钉死 commit 且执行 apply 脚本
- **THEN** 全部 `*.patch` 按文件名顺序应用成功，脚本以非零退出码拒绝错误基线

#### Scenario: 错误基线被拒绝

- **WHEN** submodule HEAD 与钉死 pin 不一致
- **THEN** apply 脚本失败并提示期望 pin，不得静默打在错误基线上

### Requirement: 与 SimplePhoto 内 photocraft patches 分层

本仓库对 SimplePhoto 的 patch MUST 假定 SimplePhoto 自身仍通过其 `patches/` 定制 photocraft；本仓库 patch 只改 SimplePhoto 壳/Web/WebMCP 相关文件（或经论证必须的薄桥），MUST NOT 绕过 SimplePhoto 的 photocraft pin/patch 契约去直接改 `thirdparty/photocraft` 上游工作树作为默认路径。

#### Scenario: 文档写明两层 patch

- **WHEN** 用户阅读 design / 插件 README
- **THEN** 能区分「SimplePhoto→photocraft patches」与「SimpleDSHPlugins→simplephoto patches」两层，以及各自的 apply 入口
