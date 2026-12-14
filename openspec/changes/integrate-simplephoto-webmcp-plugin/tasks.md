# Tasks

> 用户已批准；以下勾选反映 2026-12-06 Asia/Shanghai 实施状态。  
> **仍禁止**：`git push`、archive、修改 `docs/how-to-build-a-dsh-plugin.md`、手改 submodule/photocraft 上游当默认流程。

## 1. 仓库 Git 前提与 submodule（批准后第一优先级）

- [x] 1.1 确认 `SimpleDSHPlugins` 根目录仍非 git 工作树；执行 `git init` 与 `.gitignore`（**尚未做初始 commit**；submodule add 在无 commit 下已成功）
- [x] 1.2 `git submodule add` SimplePhoto → `thirdparty/simplephoto`；钉死 `4743873fbd055c8f4aaa75011e46422f5e7486f5`
- [x] 1.3 更新 `thirdparty/README.md`：登记 submodule URL、pin、L2 patch 例外
- [x] 1.4 修订 `AGENTS.md`：登记 `SimplePhotoPlugin/` 与 simplephoto L2 patch 例外

## 2. L2 Patch 流水线与 Web/WebMCP 生产者

- [x] 2.1 创建 `SimplePhotoPlugin/scripts/apply-patches.sh`（pin 校验、`reset --hard`、顺序 `git apply`）
- [x] 2.2 新增 patch：`0002-build-web-inject-webmcp.patch`（钉死提交无 `assemble-web-dist.sh`，改为改 `build-web-assets.sh`；插件静态服务亦运行时注入）
- [x] 2.3 新增 patch：`0001-add-webmcp-bridge.patch`（`extension/bridges/webmcp.js` + README）
- [x] 2.4 第一期粗粒度工具已实现于 `webmcp.js` / Host：`open_canvas` / `list_samples` / `open_sample` / `open_image` / `export_image` / `render_preview`；`run_edit` 默认 not-implemented（白名单空）
- [ ] 2.5 手工：在启用 WebMCP 的 Chrome 中打开托管页并 `getTools` 可见工具 — **未完整验收**（已验证：注入 HTML、JS 语法、无 modelContext 时注册失败不白屏的代码路径；未跑带 WebMCP flag 的真浏览器会话）
- [x] 2.6 确认可从 pin 重放 apply-patches（有 whitespace warning，仍 apply 成功）

## 3. DSH 插件骨架与 Bundle

- [x] 3.1 `SimplePhotoPlugin/`：`package.json`、`cordis.patch.yml`、Host ESM、README
- [x] 3.2 Client 入口 `client/index.js`：会话头/侧栏 action + 浮动 iframe 面板（槽位名随 DSH 版本 best-effort）
- [x] 3.3 Schemastery Config：`webBaseUrl`、`allowedOrigins`、超时、`autoOpenPanel`、`autoStartServer`、`editCommandAllowlist`、`allowNonLocalhost`
- [x] 3.4 安装到 `simplephoto-dev` profile；`dump-config` 可见；启动无 `did not activate`（修复 parameters 属性映射后）

## 4. WebMCP 消费桥与 Host 工具

- [x] 4.1 Host↔页内 bridge：`/__dsh_bridge/*` + `BridgeQueue`；页内 poller 调同一 handlers（并注册 WebMCP）
- [x] 4.2 Host `defineTool` 全套；`presentCall`/`presentResult`；尊重 abort（超时路径）
- [x] 4.3 错误分类：`BRIDGE_TIMEOUT` / `PAGE_TOOL_ERROR` / `WEBMCP_UNAVAILABLE` / `ORIGIN_DENIED` / `WEB_NOT_READY`
- [ ] 4.4 端到端：对话中令模型打开样张并导出 — **未完整验收**（bridge 模拟 list_samples 已通；真实 WASM 画布 drop/export 需人工开面板操作）
- [ ] 4.5 （阶段 2）`run_edit` 白名单探针与 toolview 打磨 — **未做**

## 5. 安全、文档与收尾

- [x] 5.1 README：架构、回环、零权限边界、与 photocraft-cli MCP 旁路区别、归属
- [x] 5.2 `verification/versions.txt`：DSH `0.2.2-rc.5`、SimplePhoto pin `4743873f…`
- [x] 5.3 `openspec validate integrate-simplephoto-webmcp-plugin --strict` 通过
- [x] 5.4 未改 `docs/how-to-build-a-dsh-plugin.md`；未手改 photocraft；未把扩展运行时打进 Bundle
- [ ] 5.5 用户确认验收前 **不**执行 `openspec archive`（保持）

## Workflow follow-up

- 请人工：Chrome（WebMCP）打开 `http://127.0.0.1:8787/editor/index.html`，确认 `getTools`；在 DSH `simplephoto-dev` 对话中试 `simplephoto_open_sample` + `simplephoto_export_image`。
- 真实画布编辑白名单与桌面 App 安装路径请人工验收后，再考虑 archive。
