# Spec Delta

## Purpose

规定 MyCreator 的 MiniMax 驱动如何接入 H3 图片生成、H3 图片编辑与视频 V2 接口，覆盖请求路由、参数映射、逐项结果解析、超时与重试边界，以及旧 Hailuo 模型的兼容路径，避免把新模型塞进旧接口导致静默失败。

## ADDED Requirements

### Requirement: H3 图片生成与编辑的路由

`driver: 'minimax'` 的渠道 MUST 按模型归属选择接口：`MiniMax-H3-Image` 与 `MiniMax-H3-Image-Highspeed` 在无参考图时 MUST 调用 `POST /v1/images/generations`；带参考图时 MUST 调用 `POST /v1/images/edits`，并把参考图转换为 `images: [{ image_url }]`（1 ~ 16 项）。请求体 MUST 包含 `model`、`prompt`、`n`、`response_format: "url"`、`size: "auto"`、`aspect_ratio` 与 `area`；`area` 取模型 `resolution` 枚举（`1K` / `2K` / `4K`）。旧模型（`image-01` 等）MUST 继续走 `POST /v1/image_generation`。

#### Scenario: 无参考图走文生图接口

- **WHEN** 用户在 H3 图片模型下提交 prompt 且没有参考图
- **THEN** 请求发往 `/v1/images/generations`，请求体不含 `images`，`area` 等于界面选择的清晰度

#### Scenario: 有参考图走编辑接口

- **WHEN** 用户选择 H3 图片模型并附带 1 ~ 16 张参考图
- **THEN** 请求发往 `/v1/images/edits`，`images` 数组长度与参考图一致，每项为 `{ "image_url": "<url>" }`

#### Scenario: 参考图超限明确报错

- **WHEN** 参考图超过 16 张
- **THEN** 插件在发请求前返回可读错误，不发出该请求

### Requirement: H3 图片的超时、重试与逐项结果

H3 图片接口无需幂等，插件 MUST 以 `retries: 0` 调用，并 MUST 使用不低于 600 秒的超时。响应 MUST 按 `data[]` 逐项解析：成功项取 `url` 或 `b64_json` 生成产物，失败项只含 `error`，MUST 收集为可见告警；只要有 1 项成功即返回成功任务，全部失败时 MUST 抛出包含上游错误码与信息的错误，MUST NOT 返回空任务。

#### Scenario: 部分图片未通过审核

- **WHEN** 上游 `data` 中一张成功、一张返回 `error.code = 1027`
- **THEN** 任务状态为成功并包含 1 个产物，同时带有该失败项的告警信息

#### Scenario: 全部失败

- **WHEN** `data[]` 全部含 `error`
- **THEN** 调用失败并给出上游错误码，不写入任何产物

### Requirement: H3 视频 V2 创建与查询

`MiniMax-H3`、`MiniMax-H3-Highspeed`、`MiniMax-H3-Lite`、`MiniMax-H3-Max` MUST 使用视频 V2 接口：创建调用 `POST /v2/video_generation`，请求体为 `content` 数组（`{ type: "text", text }` 必填；首帧 / 尾帧为 `{ type: "image_url", image_url: { url }, role: "first_frame" | "last_frame" }`；参考图为 `role: "reference_image"`，最多 9 张），并携带 `resolution`、`duration` 与 `ratio`。查询 MUST 调用 `GET /v2/query/video_generation/{task_id}`，成功后从 `task.content.url` 取下载地址。

#### Scenario: 文生视频

- **WHEN** 用户用 `MiniMax-H3` 提交纯文本 prompt
- **THEN** 请求体 `content` 只含一个 `text` 项，并带有具体 `ratio`（不得为 `adaptive`）

#### Scenario: 首尾帧图生视频

- **WHEN** 用户提供首帧与尾帧图片
- **THEN** `content` 依次包含 `text`、`role=first_frame`、`role=last_frame` 三项，`image_url` 为 `{ url }` 结构

#### Scenario: 查询成功取回视频

- **WHEN** V2 查询返回 `task.status = "succeeded"` 且 `task.content.url` 存在
- **THEN** 任务状态映射为 `succeeded` 并产出 `video/mp4` 产物，无需再调用 `files/retrieve`

#### Scenario: 旧模型保持 V1

- **WHEN** 用户选择 `MiniMax-Hailuo-2.3` 等旧模型
- **THEN** 创建与查询仍走 `/v1/video_generation` 与 `/v1/query/video_generation`，行为不变

### Requirement: H3 模型能力目录约束

模型目录 MUST 暴露 H3 模型及其真实参数约束：`MiniMax-H3` 分辨率 `768P` / `2K`、时长 4 ~ 15 秒；`MiniMax-H3-Highspeed` 与 `MiniMax-H3-Lite` 分辨率 `480P` / `768P`、时长 4 ~ 15 秒；`MiniMax-H3-Max` 分辨率 `480P` / `768P`、时长 5 ~ 15 秒。H3 图片模型 MUST 暴露 `1K` / `2K` / `4K` 三档面积与最多 16 张参考图。

#### Scenario: 轻量模型不提供 2K

- **WHEN** 用户选择 `MiniMax-H3-Max` 或 `MiniMax-H3-Lite`
- **THEN** 清晰度选项只有 `480P` / `768P`，不出现 `2K`

#### Scenario: 极速模型不含 4 秒

- **WHEN** 用户选择 `MiniMax-H3-Max`
- **THEN** 时长选项从 5 秒起，不出现 4 秒
