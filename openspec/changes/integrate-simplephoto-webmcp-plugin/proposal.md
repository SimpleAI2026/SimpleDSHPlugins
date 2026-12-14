# Proposal

## Why

用户需要在 DeepSeek Harness 里「左边对话、弹出 SimplePhoto」，并通过 **WebMCP** 操作 SimplePhoto 的 **Web 界面**完成画图。仓库已有可行性调研（`docs/simplephoto-plugin-feasibility.md`）指出：今日 SimplePhoto **没有** WebMCP 工具面，且 DSH 官方 MCP 客户端 **不等于** 浏览器 WebMCP。因此必须按用户指定路径立项：submodule 引入、patch 补 Web/WebMCP、再做 DSH 嵌入与消费端——而不是改回「优先 photocraft-cli MCP」的一期方案。

## What Changes

- 新增 OpenSpec change `integrate-simplephoto-webmcp-plugin`：proposal / delta specs / design / tasks（本轮交付）。
- **批准后**将 SimplePhoto 以 **git submodule** 引入（建议路径 `thirdparty/simplephoto`）；因 `SimpleDSHPlugins` 根目录**当前不是 git 仓库**，加 submodule 的前提是先 **`git init`**（获批前不执行）。
- **批准后**在本仓库维护对 SimplePhoto submodule 的 **可重放 patch 系列**（参考 SimplePhoto 自身对 photocraft 的 `patches/` + `apply-patches.sh`）：引入/固化独立 Web 托管与 **WebMCP `document.modelContext.registerTool`** 画图工具面；**不**在 submodule 工作树直接改业务代码。
- **批准后**新增插件目录 `SimplePhotoPlugin/`（与 `ComfyUIPlugin/`、`MotionAnythingPlugin/` 并列）：Host + Client 双端 Bundle——左边保留会话对话；弹出/停靠 SimplePhoto Web；Host 工具经 WebMCP 消费链路驱动画布。
- 小幅修订 `AGENTS.md` / `thirdparty/README.md`：登记 `SimplePhotoPlugin/`、submodule 与「本仓库对 simplephoto 打 patch」例外规则（与「禁止改既有 motion-anything 留档业务文件」并存）。
- **不修改** `docs/how-to-build-a-dsh-plugin.md`；**不**直接改 `/Volumes/my/github/SimplePhoto` 或其中 `thirdparty/photocraft` 上游工作树；不另建 `plan/`；不 archive。

## Capabilities

### New Capabilities

- `simplephoto-submodule-patches`：以 git submodule 引入 SimplePhoto，以及对本仓库 patch 目录可重复应用到钉死基线的契约。
- `simplephoto-webmcp-drawing`：SimplePhoto 独立 Web（`dist/web`）上的 WebMCP 画图工具面（生产者）及可观测行为。
- `simplephoto-dsh-embed-ui`：DSH 内左对话 + 弹出/停靠 SimplePhoto Web，以及 Host 作为 WebMCP 消费端的桥接工具面。
- `simplephoto-dsh-bundle`：`SimplePhotoPlugin` Bundle 包装、`engines.dsh`、安装与 profile 边界。

### Modified Capabilities

- （无）`openspec/specs/` 尚无已归档基线能力可改。

## Impact

- **仓库形态**：首次需要 git 根仓库 + submodule；与现有「thirdparty 只读 clone 留档」并存，须在 `AGENTS.md` 写清 simplephoto 的 patch 例外。
- **SimplePhoto 产品面**：商店 MV3 扩展保持零权限叙事时，WebMCP **优先落在可 localhost/https 托管的 `dist/web`**，避免为扩展轻易加宽权限；扩展是否同步 WebMCP 为显式后续决策。
- **DSH**：需 Client 槽位/面板嵌入第三方 Web；官方 **无** 一等公民 WebMCP 消费端（handbook `verified_at: 2026-08-29` 写明 webMCP **not verified**）。本方案在插件内自建「同页/同源 iframe + `getTools`/`executeTool`（或文档化的桥）」消费链路，并诚实标注对 Chrome WebMCP / 源策略的依赖。
- **依赖**：SimplePhoto @ 钉死 commit（建议 `4743873fbd055c8f4aaa75011e46422f5e7486f5` / `main`，实施时复核）；其内 photocraft pin `38e8bb8f6e5c67a32ca2e9bb92eb371e75bc1e84`；DSH 0.2.x。
- **非目标**：不把 Chrome 扩展运行时整包打进 Electron；不默认改走 `photocraft-cli mcp` 作为本 change 交付主线；不编造 PhotoCraft/SimplePhoto 不存在的生成 API。
