# 智谱 BigModel（GLM-Image、CogView、CogVideoX、Vidu）图片与视频生成 API

- 查阅日期：2026-12-14
- 覆盖能力：图片生成、视频生成
- 官方文档入口：<https://docs.bigmodel.cn/>

## 1. 官方文档链接

| 内容 | 链接 |
| --- | --- |
| 模型概览 | <https://docs.bigmodel.cn/cn/guide/start/model-overview> |
| GLM-Image 使用指南 | <https://docs.bigmodel.cn/cn/guide/models/image-generation/glm-image> |
| CogVideoX-3 使用指南 | <https://docs.bigmodel.cn/cn/guide/models/video-generation/cogvideox-3> |
| 图像生成 API（同步） | <https://docs.bigmodel.cn/api-reference/模型-api/图像生成> |
| 图像生成 API（异步） | <https://docs.bigmodel.cn/api-reference/模型-api/图像生成异步> |
| 视频生成 API（异步） | <https://docs.bigmodel.cn/api-reference/模型-api/视频生成异步> |
| 查询异步结果 | <https://docs.bigmodel.cn/api-reference/模型-api/查询异步结果> |

## 2. 鉴权方式

- Base URL：`https://open.bigmodel.cn/api/`。
- 在开放平台 API Keys 页面创建密钥，请求头 `Authorization: Bearer YOUR_API_KEY`。

## 3. 模型列表

### 3.1 图片模型

| 模型 ID | 说明 | 调用方式 |
| --- | --- | --- |
| `glm-image` | 旗舰图像生成模型，文字渲染表现突出，支持多分辨率 | 同步、异步 |
| `cogview-4-250304` | CogView-4 指定版本 | 同步 |
| `cogview-4` | 通用图像生成模型 | 同步 |
| `cogview-3-flash` | 免费模型，适合轻量图像创作 | 同步 |

### 3.2 视频模型（视频生成异步接口的 model 枚举）

| 模型 ID | 能力 |
| --- | --- |
| `cogvideox-3` | 旗舰视频模型，支持文生视频、图生视频、首尾帧，最高 4K，支持音效 |
| `cogvideox-2` | CogVideoX 上一代 |
| `cogvideox-flash` | 免费视频生成模型 |
| `viduq1-text` | Vidu Q1 文生视频 |
| `viduq1-image`、`vidu2-image` | 图生视频 |
| `viduq1-start-end`、`vidu2-start-end` | 首尾帧生视频 |
| `vidu2-reference` | 参考生视频 |

## 4. 图片生成

| 方式 | 方法与地址 |
| --- | --- |
| 同步 | `POST https://open.bigmodel.cn/api/paas/v4/images/generations` |
| 异步（仅 `glm-image`） | `POST https://open.bigmodel.cn/api/paas/v4/async/images/generations` |
| 查询异步结果 | `GET https://open.bigmodel.cn/api/paas/v4/async-result/{id}` |

主要参数：`model`（必选）、`prompt`（必选）、`size`、`quality`（`hd` / `standard`）、`watermark_enabled` 等（以 API 参考为准）。

```bash
curl -X POST 'https://open.bigmodel.cn/api/paas/v4/images/generations' \
  -H 'Authorization: Bearer YOUR_API_KEY' \
  -H 'Content-Type: application/json' \
  -d '{"model": "glm-image", "prompt": "儿童绘本风格，一只小熊猫在竹林里荡秋千"}'
```

返回：同步接口在 `data[].url` 返回图片链接，图片临时链接有效期 30 天。异步接口返回任务 `id` 和 `task_status`，通过查询异步结果接口取回。

## 5. 视频生成

| 步骤 | 方法与地址 |
| --- | --- |
| 创建任务（异步） | `POST https://open.bigmodel.cn/api/paas/v4/videos/generations` |
| 查询结果 | `GET https://open.bigmodel.cn/api/paas/v4/async-result/{id}` |

主要参数（cogvideox-3）：

| 参数 | 说明 |
| --- | --- |
| `model` | 必选 |
| `prompt` | 视频文本描述，最多 512 字符；与 `image_url` 不能同时为空 |
| `image_url` | 图生视频输入；首尾帧时传两张图（第一张首帧、第二张尾帧）。png/jpeg/jpg，≤ 5M |
| `quality` | 输出模式 |
| `with_audio` | 是否生成音效 |
| `size` | 如 `1280x720`、`1920x1080`、`3840x2160` 等，最高 4K |
| `fps` | 30 或 60，默认 30 |

```bash
curl -X POST 'https://open.bigmodel.cn/api/paas/v4/videos/generations' \
  -H 'Authorization: Bearer YOUR_API_KEY' \
  -H 'Content-Type: application/json' \
  -d '{"model": "cogvideox-3", "prompt": "A cat is playing with a ball.", "quality": "quality", "with_audio": true, "size": "1920x1080", "fps": 30}'
```

```bash
curl -X GET 'https://open.bigmodel.cn/api/paas/v4/async-result/YOUR_TASK_ID' \
  -H 'Authorization: Bearer YOUR_API_KEY'
```

返回：创建任务返回 `id` 与 `task_status`。查询结果中 `task_status` 为 `PROCESSING`、`SUCCESS`、`FAIL`；成功后 `video_result[]` 中含视频 `url` 和 `cover_image_url`。

## 6. 注意事项

- 图片和视频的异步任务都通过同一个「查询异步结果」接口查询。
- 模型概览页中的历史模型折叠区未逐项核对下线状态。
