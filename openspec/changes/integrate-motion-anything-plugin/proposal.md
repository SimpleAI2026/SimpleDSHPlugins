# Proposal

## Why

DeepSeek Harness 需要可组合的动效/短视频能力，而 [motion-anything](https://github.com/nexu-io/motion-anything) 已提供 local-first 的 agentic motion Studio（配方库、组件动效、launch video、多引擎）。现在把它做成 DSH 插件，可让模型通过工具调用本机 motion-anything，而无需把 Studio 打进 Electron。

## What Changes

- 新增可行性调研：`docs/motion-anything-plugin-feasibility.md`（结论：有条件可行）。
- 新增插件占位目录：`MotionAnythingPlugin/`（仅 README/占位；**无业务实现**）。
- 新增 OpenSpec change `integrate-motion-anything-plugin`：proposal / delta specs / design / tasks。
- 在 `thirdparty/` **按用户要求**新增只读留档 `motion-anything`（git clone），并更新 `thirdparty/README.md` 登记来源 URL、commit、许可证。
- 小幅修订 `AGENTS.md`：登记 `MotionAnythingPlugin/`；澄清 thirdparty「可新增用户要求的留档，禁止改上游工作树/业务补丁」。
- **不修改** `docs/how-to-build-a-dsh-plugin.md`；**不修改** `thirdparty/dsh-our-free-model`；不另建 `plan/`。

## Capabilities

### New Capabilities

- `motion-anything-service-client`：作为外部本地服务客户端的连接、配置与安全边界（不内嵌 Studio/引擎运行时）。
- `motion-anything-agent-tools`：面向模型的 Host 工具面（探测、项目、生成/编辑、配方查询；取消与超时）。
- `motion-anything-dsh-bundle`：DSH Bundle 包装、`engines.dsh`、安装与 profile 边界。

### Modified Capabilities

- （无）`openspec/specs/` 尚无归档基线行为。

## Impact

- 代码（批准后）：`MotionAnythingPlugin/` 将新增 Bundle 清单与 Host 工具实现；依赖 DSH peer（`@deepseek-ai/cordis`、`@deepseek-ai/dsh-tools`、`@deepseek-ai/schemastery` 等，以实施时文档为准）。
- 运行时：需要用户本机 Node + motion-anything `serve`；生成质量取决于本机引擎/BYOK。
- 上游留档：`thirdparty/motion-anything` @ `2b780435564058d5bddf2f06e69122a3ac9c0a4c`（Apache-2.0）；只读参考。
- 风险：上游 API 为应用内约定、版本 `0.0.1`；长任务与密钥边界需严格遵守 design。
