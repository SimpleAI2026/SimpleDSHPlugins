# Spec Delta

## MODIFIED Requirements

### Requirement: H3 视频 V2 创建与查询

MiniMax 官方 H3 系列 MUST 使用 `POST /v2/video_generation` 与 `GET /v2/query/video_generation/{task_id}`；创建 `content` 含必填文本，图像按 `image_url:{url}` 与 `first_frame`、`last_frame`、`reference_image` 角色编码，普通参考图最多 9 张且不得与首尾帧混用。比例 MUST 按区域、模型和输入场景处理：文生用具体比例，帧驱动跟随图像，参考图模式仅在模型允许时自适应；查询成功从 `task.content.url` 取视频。规则不能继承到秘塔 H3。

#### Scenario: 文生视频
- **WHEN** 用户用官方 `MiniMax-H3` 提交纯文本提示词
- **THEN** `content` 只有文本，比例为模型允许的具体值，不发 `adaptive`

#### Scenario: 首尾帧图生视频
- **WHEN** 用户用官方 H3 提供首帧和尾帧
- **THEN** `content` 依次包含文本、首帧和尾帧，图像字段为 `{url}`，界面比例跟随图片且不允许选择无效具体比例

#### Scenario: 参考图按模型和区域决定自适应
- **WHEN** 用户分别在官方 H3 与不允许参考图自适应的 H3 Lite 中使用普通参考图
- **THEN** 普通 H3 可按其文档使用自适应，Lite 不发送 `adaptive`；每个参考项的角色都是 `reference_image`

#### Scenario: 中国区 Max 不支持单独尾帧
- **WHEN** 用户为官方中国区 `MiniMax-H3-Max` 只选尾帧
- **THEN** 指出该场景不支持，付费创建请求未发送；其他区域或型号按各自显式规则判断

#### Scenario: 查询成功取回视频
- **WHEN** V2 查询返回 `task.status = "succeeded"` 及 `task.content.url`
- **THEN** 返回成功视频产物，无需再调用 `files/retrieve`

#### Scenario: 旧模型保持 V1
- **WHEN** 用户使用满足自身输入约束的 `MiniMax-Hailuo-2.3` 或其他旧模型
- **THEN** 创建和查询仍走原有的 V1 路径，不因复用能力模型而改成 H3 V2
