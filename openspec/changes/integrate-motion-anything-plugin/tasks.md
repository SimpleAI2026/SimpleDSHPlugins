# Tasks

> **状态：用户已批准，实施进行中/本阶段已落地。** 勾选表示本会话已完成；`6.4 archive` 仍待用户确认整体验收后再执行。

## 1. 工程骨架与 Bundle 清单（批准后）

- [x] 1.1 在 `MotionAnythingPlugin/` 创建 `package.json`（`dsh-motion-anything-plugin`）、`cordis.patch.yml`、`engines.dsh`（`>=0.2.0-0 <0.3.0`）、esbuild 构建脚本；peer：`@deepseek-ai/cordis`、`@deepseek-ai/dsh-tools`、`@deepseek-ai/schemastery`。验证：文件存在且含 `dsh.bundle`。
- [x] 1.2 实现 `apply` + `Config` schema（`baseUrl` 等），非法 URL / 非 localhost / `autoStart=true` 在加载期失败。验证：`npm test` config 套件。
- [x] 1.3 自定义 profile 安装：`dsh plugin --profile motion-dev add ./MotionAnythingPlugin`，`--dump-config` 可见 bundle 层；profile boot 无 `did not activate`。证据：`MotionAnythingPlugin/verification/`。
- [x] 1.4 更新 `MotionAnythingPlugin/README.md`：安装命令、配置项、兼容版本、端口口径、安全警告（含 CLI 与桌面路径）。

## 2. motion-anything 客户端封装

- [x] 2.1 实现 `motion-client`：HTTP JSON、错误映射、超时、回环策略（配置层）。验证：mock 成功/4xx/超时。
- [x] 2.2 支持 `AbortSignal` 取消。验证：单测 abort。
- [x] 2.3 `repoPath` CLI/只读旁路：`listRecipesFromRepo` + `exportRecipe`；拒绝写入 upstream。验证：export 后 `git status --porcelain` 为空。

## 3. 阶段 0 工具（只读探测）

- [x] 3.1 `motion_list_engines`、`motion_list_projects`（`defineTool` + schema + render + present*）。验证：profile 可激活（工具注册无 JsonSchemaError）。
- [x] 3.2 服务未启动时客户端返回可操作 connect 错误；插件加载不依赖服务可达。验证：单测 connect + boot 成功而服务可独立。
- [x] 3.3 对本机 `:4321` `GET /api/clis` / `/api/projects` 成功（见 `verification/live-api-smoke.txt`）。

## 4. 阶段 1 工具（HTML 生成/编辑与配方）

- [x] 4.1 `motion_generate` 映射 `POST /api/generate`；mock 成功形状单测通过。真实 brief 在 8s 内超时（引擎耗时长）— 见 `verification/live-generate-attempt.txt`，未伪造绿。
- [x] 4.2 `motion_edit` 映射 `POST /api/edit`；客户端 abort/timeout 单测覆盖；工具转发 `exec.signal`。
- [x] 4.3 `motion_list_recipes` / `motion_export_recipe`；列表非空；export 到临时目录；upstream 干净。
- [ ] 4.4 端到端人工验收 generate → edit：真实引擎完整跑通仍待人工（本机短超时未完成 generate）。**不要把超时当成通过。**

## 5. 呈现与视频线（阶段 2，可裁剪）

- [x] 5.1 Host `presentCall` / `presentResult` 已挂到各工具（generic card）。
- [ ] 5.2 （待决策，本轮按默认跳过）`motion_video_*` 未实现。
- [ ] 5.3 桌面 App 插件页安装路径验收：未在本机桌面 App 实际安装（仅 README 写明路径）。

## 6. 文档、安全与收尾

- [x] 6.1 README 写明回环默认、密钥不进 DSH、Apache-2.0、端口 4321/4399。
- [x] 6.2 锁定：DSH **0.2.2-rc.5**；motion-anything **2b780435564058d5bddf2f06e69122a3ac9c0a4c**。
- [x] 6.3 `openspec validate integrate-motion-anything-plugin --strict`（实施末态再跑）。
- [ ] 6.4 用户确认验收后执行 `openspec archive integrate-motion-anything-plugin`（**尚未执行**）。
- [x] 6.5 确认未改 `docs/how-to-build-a-dsh-plugin.md`、未改 `thirdparty/dsh-our-free-model`、未对 `thirdparty/motion-anything` 做业务补丁。

## Workflow follow-up

- 真实 generate/edit 长任务与桌面安装请人工验收后，再执行 archive。
