# Google Gemini API 图片与视频生成（Nano Banana、Gemini Omni、Genie）

- 查阅日期：2026-12-14
- 覆盖能力：图片生成与编辑、视频生成与编辑
- 官方文档入口：<https://ai.google.dev/gemini-api/docs>

## 1. 官方文档链接

| 内容 | 链接 |
| --- | --- |
| Nano Banana 图片生成 | <https://ai.google.dev/gemini-api/docs/image-generation> |
| Imagen 页面（已关闭说明） | <https://ai.google.dev/gemini-api/docs/imagen> |
| 视频生成总览 | <https://ai.google.dev/gemini-api/docs/video> |
| Gemini Omni Flash | <https://ai.google.dev/gemini-api/docs/omni> |
| Genie 4 | <https://ai.google.dev/gemini-api/docs/genie> |
| 模型下线时间表 | <https://ai.google.dev/gemini-api/docs/deprecations> |

## 2. 鉴权方式

- 请求头 `x-goog-api-key: $GEMINI_API_KEY`（部分官方示例也用查询参数 `?key=$API_KEY`）。
- REST 示例还带 `Api-Revision: 2026-05-20` 请求头。

## 3. 模型列表

### 3.1 图片模型（Nano Banana）

| 模型 ID | 名称 | 说明 | 状态 |
| --- | --- | --- | --- |
| `gemini-nano-banana-3` | Nano Banana 3 | 最新高效率图片生成与编辑，支持原生透明、图层拆分、物体分割、搜索增强，1K/2K/4K/8K | 可用（2026-12-08 发布） |
| `gemini-nano-banana-2.1` | Nano Banana 2.1 | Nano Banana 2 的更新版，1K/2K/4K | 可用 |
| `gemini-3.1-flash-lite-image` | Nano Banana 2 Lite | 最快、最便宜 | 可用 |
| `gemini-3.1-flash-image` | Nano Banana 2 | 上一代 | 可用，官方建议新项目用 Nano Banana 3 |
| `gemini-3-pro-image` | Nano Banana Pro | 复杂视觉任务、文字渲染 | 可用 |
| `gemini-2.5-flash-image` | Nano Banana | 旧模型 | 计划 2027-03-15 关闭 |
| Imagen 系列（如 `imagen-4.0-generate-001`） | Imagen | 旧图片模型 | 已关闭，官方要求迁移到 Nano Banana |

所有生成图片都带 SynthID 水印。

### 3.2 视频模型

| 模型 ID | 说明 | 状态 |
| --- | --- | --- |
| `gemini-omni-1.2-flash` | Gemini Omni Flash：文生视频、参考图生视频、多轮对话式编辑与延长，3～15 秒，原生音频，最多 6 张参考图 | 当前推荐 |
| `gemini-omni-1.1-flash` | 上一代 | 已弃用，请求会路由到 1.2 |
| `genie-4` | 实时交互世界生成，通过 WebRTC / WebSocket 流式输出，不是普通的成片视频生成 | 可用 |
| `veo-3.1-generate-preview`、`veo-3.1-fast-generate-preview`、`veo-3.1-lite-generate-preview` | Veo 3.1 Preview | Gemini API 中已于 2026-10-22 关闭；官方建议迁移到 Gemini Omni Flash 或 Gemini Enterprise Agent Platform 上的 GA 模型 |

## 4. 图片生成

- 接口：`POST https://generativelanguage.googleapis.com/v1beta/interactions`，同步返回。
- 主要参数：`model`、`input`（字符串，或 `text` / `image` 内容数组，图片编辑时附带参考图）、`response_format`（`type: image`、`aspect_ratio`、`image_size` 如 `1K`/`2K`/`4K`、`mime_type`、`background: transparent`）。

```bash
curl -s -X POST \
  "https://generativelanguage.googleapis.com/v1beta/interactions" \
  -H "x-goog-api-key: $GEMINI_API_KEY" \
  -H "Content-Type: application/json" \
  -H "Api-Revision: 2026-05-20" \
  -d '{
    "model": "gemini-nano-banana-3",
    "input": [
      {"type": "text", "text": "Create a picture of a nano banana dish in a fancy restaurant with a Gemini theme"}
    ]
  }'
```

指定比例与分辨率：

```json
{
  "model": "gemini-nano-banana-3",
  "input": "一只卡通小猫在月球上",
  "response_format": { "type": "image", "aspect_ratio": "16:9", "image_size": "2K" }
}
```

返回与取回：SDK 提供便捷字段 `interaction.output_image.data`（Base64）；直接使用 REST 时需要遍历响应中的 `steps`，在 `model_output` 的内容里找到图片数据。

## 5. 视频生成（Gemini Omni Flash）

- 接口：`POST https://generativelanguage.googleapis.com/v1beta/interactions`（官方 REST 示例）。
- 主要参数：`model`（`gemini-omni-1.2-flash`）、`input`（文本，可附参考图或视频）、`response_format`：`aspect_ratio`（`16:9` 或 `9:16`）、`resolution`（`360p`、`720p` 默认、`1080p` 为放大输出）、`duration`（`3s`～`15s`，默认 `10s`）。多轮编辑使用 `previous_interaction_id` 延续上下文。

```bash
curl -X POST "https://generativelanguage.googleapis.com/v1beta/interactions" \
  -H "x-goog-api-key: $GEMINI_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
   "model": "gemini-omni-1.2-flash",
   "input": "A marble rolling fast on a chain reaction style track, continuous smooth shot."
  }'
```

（官方 REST 示例把密钥放在 `?key=$API_KEY` 查询参数中，此处改为请求头写法。）

返回与取回：SDK 用 `interaction.output_video.data`；REST 响应中视频在 `steps` 数组的 `model_output` 内容里，`type: video`、`mime_type: video/mp4`、`data` 为 Base64，解码后保存为 mp4。

```json
{
  "steps": [
    { "type": "user_input", "content": [{"type": "text", "text": "..."}] },
    {
      "type": "model_output",
      "content": [
        { "type": "video", "mime_type": "video/mp4", "data": "AAAAIGZ0eXBpc29t..." }
      ]
    }
  ],
  "id": "v1_...",
  "status": "completed",
  "model": "gemini-omni-1.2-flash"
}
```

## 6. 注意事项

- Imagen 与 Veo 3.1 Preview 在 Gemini API 中均已关闭，不要再按旧文档调用。
- Genie 4 是实时交互式世界生成，接入方式（WebRTC / WebSocket）与普通视频生成不同。
