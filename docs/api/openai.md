# OpenAI 图片生成 API（GPT Image）

- 查阅日期：2026-12-14
- 覆盖能力：图片生成与编辑。视频：Sora 2 模型与 Videos API 已于 2026-09-24 关闭，官方说明没有一对一替代 API。
- 官方文档入口：<https://developers.openai.com/api/docs/guides/image-generation>

## 1. 官方文档链接

| 内容 | 链接 |
| --- | --- |
| 图片生成指南 | <https://developers.openai.com/api/docs/guides/image-generation> |
| GPT-Image-2.6 Sunburst 模型页 | <https://developers.openai.com/api/docs/models/gpt-image-2.6-sunburst> |
| GPT-Image-2.6 Flare 模型页 | <https://developers.openai.com/api/docs/models/gpt-image-2.6-flare> |
| 视频生成（Sora）指南 | <https://developers.openai.com/api/docs/guides/video-generation> |

## 2. 鉴权方式

- 请求头：`Authorization: Bearer $OPENAI_API_KEY`。
- 使用 GPT Image 模型可能需要先在开发者控制台完成 API 组织验证（Organization Verification）。

## 3. 模型列表

| 模型 ID | 说明 | 状态 |
| --- | --- | --- |
| `gpt-image-2.6-sunburst` | 适合精细视觉创作和图片编辑 | 模型页标注 Latest |
| `gpt-image-2.6-flare` | 适合快速迭代的图片生成与编辑 | 模型页标注 Latest |
| `gpt-image-2.5-sunburst` | 编辑精度优先 | 可用（指南概述中作为示例模型） |
| `gpt-image-2.5-flare` | 快速、高质量的日常图片生成 | 可用 |
| `gpt-image-2`（快照 `gpt-image-2-2026-04-21`） | 上一代 | 模型页标注 Deprecated（已弃用） |
| `gpt-image-2` 之前的 GPT Image 模型 | — | 已关闭 |
| `sora-2`、`sora-2-pro` | 视频生成 | 2026-09-24 关闭 |

> 指南页开头写「使用 `gpt-image-2.5-sunburst` 和 `gpt-image-2.5-flare`」，后文又介绍「GPT-Image-2.6」；模型页显示 2.6 为 Latest。建议新接入使用 2.6。

## 4. 调用方式

| 能力 | 方法与地址 | 同步/异步 |
| --- | --- | --- |
| 生成图片 | `POST https://api.openai.com/v1/images/generations` | 同步，直接返回图片数据 |
| 编辑图片 / 参考图生成 / 蒙版局部编辑 | `POST https://api.openai.com/v1/images/edits` | 同步 |
| 多轮对话式生成与编辑 | Responses API `POST https://api.openai.com/v1/responses`，使用 `image_generation` 工具 | 同步 / 流式 |

## 5. 主要请求参数

| 参数 | 说明 |
| --- | --- |
| `model` | 图片模型 ID |
| `prompt` | 文本提示词 |
| `n` | 生成数量，默认 1 |
| `size` | 推荐 `1024x1024`、`1536x1024`、`1024x1536`，或 `auto`；也支持自定义 `WIDTHxHEIGHT`：宽高为 16 的倍数，宽高比 1:3～3:1，单边 ≤ 3840，总像素 655,360～8,294,400 |
| `quality` | `low`、`medium`、`high`、`xhigh`、`max`、`auto`（默认 `auto`） |
| `complexity` | GPT-Image-2.6 新增：`low` / `medium` / `high`，默认 `high`，控制渲染前的规划程度 |
| `output_format` | `png`（默认）、`jpeg`、`webp`；2.6 还支持 `svg`、`gif` |
| `output_compression` | jpeg/webp 压缩率 0～100 |
| `background` | `transparent`、`opaque`、`auto`；透明背景需 png 或 webp |
| `moderation` | `auto`（默认）或 `low` |
| `safety_identifier` | 面向终端用户的应用建议传入；旧参数 `user` 已弃用 |
| `stream`、`partial_images` | 流式输出与中间图 |
| GIF 专用 | `frame_count`（2～16，默认 9）、`frame_duration_ms`（20～2000，默认 200） |

## 6. 调用用例

```bash
curl -X POST "https://api.openai.com/v1/images/generations" \
    -H "Authorization: Bearer $OPENAI_API_KEY" \
    -H "Content-type: application/json" \
    -d '{
        "model": "gpt-image-2.6-flare",
        "prompt": "A children'\''s book drawing of a veterinarian using a stethoscope to listen to the heartbeat of a baby otter."
    }' | jq -r '.data[0].b64_json' | base64 --decode > otter.png
```

（官方示例使用的是 `gpt-image-2.5-sunburst`，此处替换为 2.6 模型 ID。）

图片编辑（multipart）：

```bash
curl -X POST "https://api.openai.com/v1/images/edits" \
  -H "Authorization: Bearer $OPENAI_API_KEY" \
  -F "model=gpt-image-2.6-sunburst" \
  -F "image[]=@input.png" \
  -F "prompt=把背景换成夜晚的星空"
```

## 7. 返回与取回

- Image API 返回 Base64 编码的图片数据，位于 `data[].b64_json`，解码后保存为文件。
- SVG 输出：解码 `data[0].b64_json` 后以 `.svg` 保存；GIF 输出以 `.gif` 保存。

## 8. 限制与注意事项

- 复杂提示词可能需要最多 2 分钟。
- 精确文字排版、跨图角色一致性和复杂构图仍可能不稳定。
- 所有提示词和生成图片都会按内容政策过滤。
- 视频：Sora 2 与 Videos API 已关闭，指南中的 curl 仅作历史参考。
