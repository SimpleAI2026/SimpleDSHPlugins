# 生数科技 Vidu 图片与视频生成 API

- 查阅日期：2026-12-14
- 覆盖能力：图片生成、视频生成
- 官方文档入口：<https://platform.vidu.cn/docs>（国内文档）；国际文档：<https://platform.vidu.com/docs>

## 1. 官方文档链接

| 内容 | 链接 |
| --- | --- |
| 模型地图（国内） | <https://platform.vidu.cn/docs/model-map> |
| 介绍（国内） | <https://platform.vidu.cn/docs/introduction> |
| Q4 Preview 图生视频 | <https://platform.vidu.cn/docs/api-reference/video-models/vidu-q4-preview/image-to-video> |
| Q4 Preview 文生视频页 | <https://platform.vidu.cn/docs/api-reference/video-models/vidu-q4-preview/text-to-video> |
| Q3 文生视频 | <https://platform.vidu.cn/docs/api-reference/video-models/vidu-q3/text-to-video> |
| Q3 参考生视频 | <https://platform.vidu.cn/docs/api-reference/video-models/vidu-q3/reference-to-video> |
| 图像生成 | <https://platform.vidu.cn/docs/api-reference/image-generation> |
| 查询任务 | <https://platform.vidu.cn/docs/api-reference/task-management/task-detail> |

## 2. 鉴权方式

- 国内接口域名：`https://api.vidu.cn`；国际：`https://api.vidu.com`。
- 请求头：`Authorization: Token {your api key}`（注意前缀是 `Token`，不是 `Bearer`），`Content-Type: application/json`。

## 3. 模型列表（国内模型地图）

### 3.1 视频模型

| 模型 ID | 清晰度 | 时长 | 图生 | 参考生 | 首尾帧 | 文生 |
| --- | --- | --- | --- | --- | --- | --- |
| `viduq4-preview` | 540p、720p、1080p、2K、4K | 3～16s | ✔️ | ✔️ | - | - |
| `viduq3-pro` | 540p、720p、1080p | 1～16s | ✔️ | - | ✔️ | ✔️ |
| `viduq3-mix` | 540p、720p、1080p | 1～16s | - | ✔️ | - | - |
| `viduq3-drama` | 720p、1080p | 3～15s | - | ✔️ | - | - |
| `viduq3-ad` | 720p、1080p | 3～15s | - | ✔️ | - | - |
| `viduq3-turbo` | 540p、720p、1080p | 1～16s | ✔️ | ✔️ | ✔️ | ✔️ |
| `viduq2-pro` | 540p、720p、1080p | 1～10s | ✔️ | ✔️ | ✔️ | - |
| `viduq2` | 540p、720p、1080p | 1～10s | - | ✔️ | - | ✔️ |
| `viduq2-turbo` | 540p、720p、1080p | 1～10s | ✔️ | - | ✔️ | - |
| `viduq1` | 1080p | 5s | ✔️ | ✔️ | ✔️ | ✔️ |
| `viduq1-classic` | 1080p | 5s | ✔️ | - | ✔️ | - |

### 3.2 图片模型

| 模型 ID | 文生图 | 参考生图 | 图片编辑 | 清晰度 | 支持图片数量 |
| --- | --- | --- | --- | --- | --- |
| `viduq2` | ✔️ | ✔️ | ✔️ | 1080p、2K、4K | 0-7 张 |
| `viduq1` | - | ✔️ | - | 1080p | 1-7 张 |

## 4. 视频生成

| 能力 | 方法与地址 |
| --- | --- |
| 文生视频 | `POST https://api.vidu.cn/ent/v2/text2video` |
| 图生视频 | `POST https://api.vidu.cn/ent/v2/img2video` |
| 参考生视频 | `POST https://api.vidu.cn/ent/v2/reference2video` |
| 首尾帧生视频 | `POST https://api.vidu.cn/ent/v2/start-end2video` |
| 查询任务（异步轮询） | `GET https://api.vidu.cn/ent/v2/tasks/{id}/creations` |

以上均为异步接口：创建任务返回任务 `id`，再查询结果；也可在创建时设置 `callback_url` 接收状态回调。

主要参数：`model`（必填）、`prompt`、`images`（图片 URL 数组）、`duration`、`seed`、`resolution`、`aspect_ratio`、`audio`、`callback_url` 等，不同模型和能力的参数不同。

调用用例（官方 Q4 Preview 图生视频示例）：

```bash
curl -X POST -H "Authorization: Token {your_api_key}" -H "Content-Type: application/json" -d '
{
    "model": "viduq4-preview",
    "images": ["https://prod-ss-images.s3.cn-northwest-1.amazonaws.com.cn/vidu-maas/template/image2video.png"],
    "prompt": "The astronaut waved and the camera moved up.",
    "duration": 5,
    "seed": 0,
    "resolution": "1080p"
}' https://api.vidu.cn/ent/v2/img2video
```

```bash
# Q3 文生视频
curl -X POST -H "Authorization: Token {your_api_key}" -H "Content-Type: application/json" -d '
{
    "model": "viduq3-pro",
    "prompt": "一只卡通小恐龙在火山岛上跳舞"
}' https://api.vidu.cn/ent/v2/text2video
```

```bash
# 查询任务
curl -X GET -H "Authorization: Token {your_api_key}" https://api.vidu.cn/ent/v2/tasks/{your_id}/creations
```

返回与取回：

- `state`：`created`、`queueing`、`processing`、`success`、`failed`。
- 成功后 `creations[]` 中 `url` 为生成物地址，`cover_url` 为封面，`watermarked_url` 为带水印地址；三者有效期均为 24 小时。

## 5. 图片生成

- 接口：`POST https://api.vidu.cn/ent/v2/reference2image`，异步；查询同上 `GET /ent/v2/tasks/{id}/creations`。
- 不传 `images` 时为文生图（仅 `viduq2`），传参考图时为参考生图 / 图片编辑。
- 参数：`model`（`viduq2`、`viduq1`）、`images`、`prompt`、`seed`、`aspect_ratio`、`resolution`、`payload`、`callback_url`。

```bash
curl -X POST -H "Authorization: Token {your_api_key}" -H "Content-Type: application/json" -d '
{
    "model": "viduq2",
    "images":["your_image_url1","your_image_url2","your_image_url3"],
    "prompt": "your_prompt",
    "seed": 0,
    "aspect_ratio":"16:9",
    "resolution":"2K",
    "payload":""
}' https://api.vidu.cn/ent/v2/reference2image
```

## 6. 官网不一致之处

- 模型地图标注 `viduq4-preview` 不支持文生视频，但文档中存在「Q4 Preview 文生视频」页面；该页面的 curl 示例实际请求的是 `https://api.vidu.cn/ent/v2/img2video`。建议以模型地图为准，Q4 使用图生或参考生视频。
