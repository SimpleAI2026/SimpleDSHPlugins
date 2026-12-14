# Tasks

> **状态：待用户批准后实施。** 本清单用于规划检查；勾选仅在批准后的实施会话中进行。当前仓库不得据此提前写 `ComfyUIPlugin` 业务源码或安装 ComfyUI/GPU 重型依赖。

## 1. 工程骨架与 Bundle 清单（批准后）

- [ ] 1.1 在 `ComfyUIPlugin/` 创建 `package.json`（建议名 `dsh-comfyui-plugin`）、`cordis.patch.yml`、`engines.dsh`（`>=0.2.0-0 <0.3.0`）、TypeScript/ESM 构建脚本；peer：`@deepseek-ai/cordis`、`@deepseek-ai/dsh-tools`、`@deepseek-ai/schemastery`
- [ ] 1.2 实现空 `apply` + `Config` schema（`baseUrl` 等，见 design D3），确认非法非 localhost（当 `allowNonLocalhost=false`）在加载期失败
- [ ] 1.3 自定义 profile 安装：`dsh plugin --profile <dev> add ./ComfyUIPlugin`，`dsh --profile <dev> --dump-config` 可见 bundle 层
- [ ] 1.4 更新 `ComfyUIPlugin/README.md`：安装命令、配置项、兼容 DSH/ComfyUI 版本、安全警告

## 2. Comfy 客户端封装

- [ ] 2.1 实现 `comfy-client`：HTTP 调用封装、错误映射、超时、`headers` 透传
- [ ] 2.2 WebSocket 订阅与 `executing/progress` 解析；支持 `AbortSignal`
- [ ] 2.3 单元测试：mock 服务器覆盖成功/校验失败/超时/取消（不依赖真实 GPU）

## 3. 阶段 0 工具（只读探测）

- [ ] 3.1 `comfyui_system_stats`、`comfyui_queue_status`（`defineTool` + `output.schema` + `render`）
- [ ] 3.2 ComfyUI 未启动时返回明确可操作错误；插件不崩溃
- [ ] 3.3 人工：对本机 `:8188` 调用成功（若无 ComfyUI，记录跳过原因，不伪造绿）

## 4. 阶段 1 工具（提交与结果）

- [ ] 4.1 `comfyui_queue_prompt`：接受 API-format JSON；返回 `prompt_id` / 队列信息；校验错误透出 `node_errors`
- [ ] 4.2 `comfyui_wait_prompt`：WS 等待完成；尊重 `exec.signal` 与等待超时
- [ ] 4.3 `comfyui_get_history`、`comfyui_view_asset`、`comfyui_upload_image`、`comfyui_interrupt`
- [ ] 4.4 端到端人工验收：最小 txt2img workflow → 获得输出文件元数据/本地副本路径
- [ ] 4.5 （待核实后）若 DSH 支持，将图像挂到会话附件；否则文档标明路径/URL 策略

## 5. 呈现与体验（阶段 2，可裁剪）

- [ ] 5.1 Host `presentCall` / `presentResult` 纯函数卡片
- [ ] 5.2 评估是否需要 Client `tool.call.toolview`；需要则按官方路径另增 client 半身（参照 design D6）
- [ ] 5.3 桌面 App 插件页安装路径验收（与 CLI profile 分开记录）

## 6. 文档、安全与收尾

- [ ] 6.1 README 写明：默认信任模型、禁止随意暴露无鉴权 ComfyUI、GPL「不捆绑」声明
- [ ] 6.2 锁定测试过的 DSH 与 ComfyUI 版本对
- [ ] 6.3 `openspec validate integrate-comfyui-plugin --strict` 在实施末态仍通过
- [ ] 6.4 用户确认验收后执行 `openspec archive integrate-comfyui-plugin`
- [ ] 6.5 确认未修改 `thirdparty/` 与 `docs/how-to-build-a-dsh-plugin.md`
