# 字节跳动 火山引擎 / 火山方舟（豆包 Seedream、Seedance）与即梦 AI 图片、视频生成 API

- 查阅日期：2026-12-14
- 覆盖能力：图片生成、视频生成（火山方舟）；即梦 AI 图片生成（即梦视频接口页面标注下线中）
- 官方文档入口：<https://ark.volcengine.com/region:cn-beijing/docs/model-list>（火山方舟模型列表）；即梦 AI 文档入口官网地址未在本文中列出

## 1. 官方文档链接

| 内容 | 链接 |
| --- | --- |
| 模型列表 | <https://ark.volcengine.com/region:cn-beijing/docs/model-list> |
| Base URL 及鉴权 | <https://ark.volcengine.com/region:cn-beijing/docs/base-url-and-authentication> |
| 图片生成 API | <https://ark.volcengine.com/region:cn-beijing/docs/image-generation-api> |
| 图片生成教程 | <https://ark.volcengine.com/region:cn-beijing/docs/image-generation-tutorial> |
| Doubao-Seedream-5.5 教程 | <https://ark.volcengine.com/region:cn-beijing/docs/seedream-5-5> |
| 创建视频生成任务 API | <https://ark.volcengine.com/region:cn-beijing/docs/create-video-generation-task-api> |
| 查询视频生成任务 API | <https://ark.volcengine.com/region:cn-beijing/docs/get-video-generation-task-api> |
| 查询视频生成任务列表 / 取消或删除视频生成任务 | 火山方舟文档「视频生成 API」目录下对应页面 |
| Doubao-Seedance-2.0 系列教程 | <https://ark.volcengine.com/region:cn-beijing/docs/seedance-2-0> |
| 即梦 AI 产品简介 | 火山引擎文档「即梦AI」产品概述页 |
| 即梦图片生成 4.6 接口文档 | 火山引擎文档「即梦AI-图像生成」下的图片生成 4.6 接口文档 |
| 即梦图片生成 4.0 接口文档 | 火山引擎文档「即梦AI-图像生成」下的图片生成 4.0 接口文档 |

## 2. 火山方舟

### 2.1 鉴权方式

- 数据面 Base URL：`https://ark.cn-beijing.volces.com/api/v3`。
- API Key 鉴权（推荐，简单）：请求头 `Authorization: Bearer $ARK_API_KEY`。
- 也支持 Access Key 鉴权（企业精细化权限管控）。

### 2.2 模型列表

图片生成（官网「图片生成能力」）：

| 模型 ID | 能力 | 限流 |
| --- | --- | --- |
| `doubao-seedream-5-5-261028` | 交互编辑（多轮连续编辑）、原生 RGBA 透明图片、图层拆分（1 张底图 + 最多 99 个图层）、单图生成（文生图、单图生图、多参考图生图） | 最大 IPM 50 |
| `doubao-seedream-5-0-pro-260628` | 交互编辑（坐标、框选、箭头定位编辑）、图层拆分（1 张底图 + 最多 16 个图层）、单图生成 | 最大 IPM 500 |
| `doubao-seedream-5-0-flash-260915` | 交互编辑、图层拆分（1 张底图 + 最多 16 个图层）、单图生成 | 最大 IPM 500 |
| `doubao-seedream-4-0-260415`（同时支持 `doubao-seedream-4-0-20260415`） | 组图生成（文生组图、单图生组图、多参考图生组图）、单图生成 | 最大 IPM 500 |

视频生成（官网「视频生成能力」）：

| 模型 ID | 能力 | 输出规格 |
| --- | --- | --- |
| `doubao-seedance-2-5-260628` | 全模态参考生视频（参考、编辑、延长）、首尾帧、首帧、文生视频 | 480p / 720p（8bit），1080p / 4K（10bit）；24 fps；4～30 秒；mp4、mov |
| `doubao-seedance-2-5-flash-261115` | 同上 | 480p / 720p（8bit）；24 fps；4～30 秒；mp4、mov |
| `doubao-seedance-2-0-260128` | 同上 | 480p / 720p / 1080p（8bit），4K（10bit）；24 fps；4～15 秒；mp4 |
| `doubao-seedance-2-0-fast-260128` | 同上 | 480p / 720p；24 fps；4～15 秒；mp4 |
| `doubao-seedance-2-0-mini-260615` | 同上 | 480p / 720p；24 fps；4～15 秒；mp4 |

视频模型在线推理限流（官网）：非 4K 分辨率企业用户最大 RPM 600、并发 10，个人用户最大 RPM 180、并发 3；4K 分辨率限流更低。

官网模型列表中上述图片、视频模型没有标注下线。方舟「模型下线公告」页面本次未能取到，未核对。

### 2.3 图片生成

- 接口：`POST https://ark.cn-beijing.volces.com/api/v3/images/generations`，同步返回。

主要请求参数：

| 参数 | 说明 |
| --- | --- |
| `model` | 必选，模型 ID 或推理接入点 ID |
| `prompt` | 必选，文本提示词 |
| `image` | 可选，参考图（URL 或 Base64），字符串或数组 |
| `size` | 可选，分辨率档位（如 `2K`）或 `宽x高` |
| `output_format` | 可选，输出图片格式（如 `png`） |
| `background` | 可选，背景类型（Seedream 5.5 支持透明背景） |
| `response_format` | 可选，默认 `url`；`url` 链接生成后 24 小时内有效，`b64_json` 返回 Base64 |
| `watermark` | 可选，是否添加水印 |
| `sequential_image_generation` | 仅 Seedream 4.0 支持组图；`auto` 生成组图，`disabled` 生成单图 |
| `stream` | 仅 Seedream 4.0 支持流式 |
| `layer_decomposition` | 图层拆分（Seedream 5.x） |

调用用例（官方图片生成教程示例）：

```bash
curl https://ark.cn-beijing.volces.com/api/v3/images/generations \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ARK_API_KEY" \
  -d '{
    "model": "doubao-seedream-5-5-261028",
    "prompt": "充满活力的特写编辑肖像，模特眼神犀利，头戴雕塑感帽子，色彩拼接丰富……",
    "size": "2K",
    "output_format":"png",
    "watermark": true
  }'
```

图生图在同一接口传 `image`（官方示例）：

```bash
curl https://ark.cn-beijing.volces.com/api/v3/images/generations \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ARK_API_KEY" \
  -d '{
    "model": "doubao-seedream-5-5-261028",
    "prompt": "保持模特姿势和液态服装的流动形状不变。将服装材质从银色金属改为完全透明的清水（或玻璃）。",
    "image": "https://arkdocs.tos-cn-beijing.volces.com/images/image-generation/seedream4_5_imageToimage.png",
    "size": "2K",
    "output_format":"png",
    "watermark": true
  }'
```

返回结果：图片在 `data[]` 中，`data[].url` 为图片地址（24 小时有效）或 `b64_json`。

### 2.4 视频生成

| 步骤 | 方法与地址 |
| --- | --- |
| 创建任务（异步） | `POST https://ark.cn-beijing.volces.com/api/v3/contents/generations/tasks` |
| 查询任务 | `GET https://ark.cn-beijing.volces.com/api/v3/contents/generations/tasks/{id}` |
| 查询任务列表 | `GET https://ark.cn-beijing.volces.com/api/v3/contents/generations/tasks` |
| 取消或删除任务 | 见官方「取消或删除视频生成任务」文档 |

主要请求参数：

| 参数 | 说明 |
| --- | --- |
| `model` | 必选，Seedance 模型 ID |
| `content` | 必选，输入数组：`text`、`image_url`（`role` 可为 `first_frame`、`last_frame`、`reference_image`）、`video_url`、`audio_url`、`draft_task` |
| `omni_reference_task_type` | 全模态参考任务类型：`reference`（参考生视频）、`edit`（视频编辑，需至少一个 `reference_video`）、`extend`（视频延长，`ratio` 须为 `adaptive`） |
| `resolution` | 视频分辨率 |
| `ratio` | 宽高比，默认 `adaptive` |
| `duration` | 视频时长（秒）；`-1` 表示由模型自主选择 |
| `generate_audio` | 默认 `true` |
| `watermark` | 默认 `false` |
| `output_format` | 输出格式 |
| `return_last_frame` | 是否返回尾帧图像 |
| `draft` | 样片模式 |
| `callback_url` | 状态变化回调地址 |
| `execution_expires_after`、`priority`、`tools`（`web_search`） | 任务过期时间、优先级、联网搜索工具 |

`resolution`、`ratio`、`duration`、`watermark` 也可以在文本提示词后以 `--[parameters]` 弱校验方式传入。

调用用例（官方创建任务文档示例）：

```bash
curl -X POST https://ark.cn-beijing.volces.com/api/v3/contents/generations/tasks \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ARK_API_KEY" \
  -d '{
    "model": "doubao-seedance-2-0-260128",
    "content": [
        {
            "type": "text",
            "text": "小猫对着镜头打哈欠"
        }
    ],
    "resolution": "720p",
    "ratio": "16:9",
    "duration": 5,
    "watermark": true
}'
```

```bash
# 查询任务
curl -X GET https://ark.cn-beijing.volces.com/api/v3/contents/generations/tasks/YOUR_TASK_ID \
  -H "Authorization: Bearer $ARK_API_KEY"
```

返回与取回：

- 创建任务返回任务 `id`。
- 查询返回 `status`：`queued`、`running`、`cancelled`、`succeeded`、`failed`、`expired`。
- 成功后 `content.video_url` 为视频地址，有效期 24 小时；Seedance 2.5 系列视频 URL 下载次数上限为 100 次。尾帧图像 URL 同样 24 小时有效。
- 任务 ID 有效期 7 天；2026-10-28 10:00（UTC+8）及之后创建的 Draft 任务 ID 有效期为 14 天。

## 3. 即梦 AI（火山引擎视觉智能）

即梦 AI 的 toB API 通过火山引擎视觉服务提供，与方舟接口不同。

- 接口地址：`https://visual.volcengineapi.com`，POST，`Content-Type: application/json`。
- 提交任务：`POST https://visual.volcengineapi.com?Action=CVSync2AsyncSubmitTask&Version=2022-08-31`
- 查询任务：`POST https://visual.volcengineapi.com?Action=CVSync2AsyncGetResult&Version=2022-08-31`
- 鉴权：火山引擎签名（Header 签名），本服务固定 Region `cn-north-1`、Service `cv`，使用 Access Key / Secret Key。

模型与 `req_key`：

| 能力 | req_key | 说明 |
| --- | --- | --- |
| 即梦图片生成 4.6 | `jimeng_seedream46_cvtob` | 基于 Seedream 4.0 的生图版本，支持 0～14 张输入图 |
| 即梦图片生成 4.0 | `jimeng_t2i_v40` | 图片生成 4.0 |
| 即梦视频生成 3.0 / 3.0 Pro / S2.0 Pro | 官网未在本次核对中取得 | 产品概述页将「即梦-视频生成S2.0 Pro」标注为「陆续下线中」 |

即梦图片 4.6 主要参数：`req_key`（必选）、`prompt`（必选，建议不超过 800 字符）、`image_urls`（0～14 张）、`size` 或 `width`/`height`、`scale`（默认 50）、`force_single`、`min_ratio`/`max_ratio`、回调参数 `callback_url`、`return_url`、`logo_info`、`aigc_meta`。

提交示例（官方，请求需带签名 Header）：

```json
{
    "req_key": "jimeng_seedream46_cvtob",
    "image_urls": [
        "https://xxxx"
    ],
    "prompt": "千军万马"
}
```

返回：提交成功 `code` 为 10000，`data.task_id` 用于查询。查询时 Body 传 `req_key`、`task_id`，可选 `req_json`（如 `{"return_url":true}`）；图片链接有效期 24 小时。

## 4. 注意事项与未核对项

- 方舟的视频生成教程、Seedance 2.5 教程、模型下线公告、模型价格页面本次抓取失败，相关内容以已取到的模型列表与 API 文档为准。
- 此前查阅方舟文档时记录到 Seedance 2.5 / 2.0 开通需要账户余额大于 200 元或购买套餐 / 资源包；模型价格页本次未取到，未再核对。
- 即梦产品概述页的模型清单可能滞后于接口文档（概述页列出 4.0，接口文档已有 4.6）。
