# 快手 可灵 Kling 图片与视频生成 API

- 查阅日期：2026-12-14
- 覆盖能力：图片生成、视频生成
- 官方文档入口：<https://klingai.com/document-api/>

## 1. 官方文档链接

| 内容 | 链接 |
| --- | --- |
| 接口鉴权 | <https://klingai.com/document-api/api/get-started/authentication> |
| 快速入门 | 可灵 API 文档「开始使用 > 快速入门」 |
| 视频能力地图 | 可灵 API 文档「能力地图 > 视频」 |
| 图片能力地图 | 可灵 API 文档「能力地图 > 图片」 |
| Kling 4.0 创建任务 / 查询任务 | 可灵 API 文档「视频生成API > Kling 4.0」 |
| Kling Image 4.0 | 可灵 API 文档「图片生成API > Kling Image 4.0」 |

可灵文档站是前端渲染页面，本文依据浏览器渲染后的页面文本整理。

## 2. 鉴权与域名

- 中国 API 端点：`https://api-beijing.klingai.com`（国内接入）。官方说明新系统调用域名已由 `https://api.klingai.com` 变更为 `https://api-beijing.klingai.com`。
- 全球 API 端点：`https://api-singapore.klingai.com`（海外调用）。
- API Key 鉴权（适用于所有模型）：在可灵 AI 控制台新建 API Key，请求头 `Authorization: Bearer YOUR_API_KEY`。
- Access Key / Secret Key（JWT）仅适用于旧版设计标准的 API。
- 可配置 IP 访问白名单。

## 3. 模型列表

### 3.1 视频模型（视频能力地图）

| 模型名称 | 模型 ID | 生成时长 | 分辨率 | 说明 |
| --- | --- | --- | --- | --- |
| Kling 4.0 | `kling-4.0` | 3～30s | 720p、1080p、4K | 30s 原生直出，全能参考，支持 SDR / 10-bit HDR，宽高比含 21:9 |
| Kling 4.0 Flash | `kling-4.0-flash` | 3～20s | 720p | 生成时长大幅缩短 |
| Kling 3.0 Turbo | `kling-3.0-turbo` | 3～15s | 720p、1080p | 性价比更优 |
| Kling 3.0 | `kling-v3` | 3～15s | 720p、1080p、4K | 音画同步，多镜头叙事 |
| Kling 3.0 Omni | `kling-v3-omni` | 3～15s | 720p、1080p、4K | 全能多模态输入 |
| Kling O1 | `kling-video-o1` | 3～10s | 720p、1080p | 大一统视频模型 |
| Kling 2.6 | `kling-v2-6` | 5s、10s | 720p、1080p | 音画同步生成 |
| Kling 2.5 Turbo | `kling-v2-5-turbo` | 5s、10s | 720p、1080p | 性价比 |

另有动作控制（Kling 3.0 和 2.6 适用）、数字人、对口型、多模态视频编辑、视频生音效、文生音效等能力。

### 3.2 图片模型（图片能力地图）

| 模型名称 | 模型 ID | 分辨率 | 输出张数 | 说明 |
| --- | --- | --- | --- | --- |
| Kling Image 4.0 | `kling-4.0` | 2K、4K、8K | 单图 1–9；组图 2–10 / auto | 支持单图、组图、长图（电商详情页 / 网页设计，1K/2K） |
| Kling Image 3.0 | `kling-v3` | 1K、2K | 1–9 | 强化一致性 |
| Kling Image 3.0 Omni | `kling-v3-omni` | 1K、2K、4K | 单图 1–9；组图 2–9 / auto | 系列组图 |
| Kling Image O1 | `kling-image-o1` | 1K、2K | 1–9 | 高特征一致性 |
| Kling Image 2.1 | `kling-v2-1` | 1K、2K | 1–9 | 指令遵循 |

## 4. 视频生成（以 Kling 4.0 为例）

### 4.1 调用方式

| 步骤 | 方法与地址 |
| --- | --- |
| 创建任务（异步） | `POST https://api-beijing.klingai.com/omni-video/kling-4.0` |
| 查询任务（按任务 ID） | `GET https://api-beijing.klingai.com/tasks?task_ids=YOUR_TASK_ID`（也可用 `external_task_ids`） |
| 查询任务列表 | 见 Kling 4.0「查询任务列表」 |

Kling 4.0 Flash 的创建接口为 `/omni-video/kling-4.0-flash`。其他模型的接口路径以各自文档页为准（本次未逐一核对）。

### 4.2 主要请求参数

| 参数 | 必选 | 说明 |
| --- | --- | --- |
| `contents` | 是 | 素材数组，必须包含一项 `prompt`。`type` 可为 `prompt`、`first_frame`、`middle_frame`、`last_frame`、`refer_image`、`feature_video`、`base_video`、`element`、`voice`。素材可设 `id`，在提示词中用 `@id` 引用 |
| `settings.audio` | 否 | 默认 `native`（音画同出）；`original` 保留输入视频原声 |
| `settings.resolution` | 否 | `720p` / `1080p`（默认）/ `4k` |
| `settings.dynamic_range` | 否 | 默认 `sdr` |
| `settings.aspect_ratio` | 否 | 默认 `adaptive`；可选 21:9、16:9、1:1、9:16、4:3、3:4 等 |
| `settings.duration` | 否 | 目标时长（秒），Kling 4.0 为 3～30 |
| `settings.watermark_info` | 否 | 水印设置 |

素材限制（官网）：图片 jpg/jpeg/png ≤ 30MB，宽高不小于 300px，宽高比 2:5～5:2，图片数量 ≤ 10；视频 mp4/mov ≤ 300MB，时长 3～30 秒；最多 7 个主体（视频角色主体 ≤ 3）；最多 3 个音色；图片 + 视频 + 主体 + 音色总数 ≤ 15。

### 4.3 调用用例（官方示例）

```bash
curl --request POST \
  'https://api-beijing.klingai.com/omni-video/kling-4.0' \
  --header "Authorization: Bearer ${KLING_API_KEY}" \
  --header 'Content-Type: application/json' \
  --data-raw '{
  "contents": [
    {
      "type": "prompt",
      "text": "参考 @video_1 的运镜轨迹与镜头节奏，主体替换为 @image_1 的汽车，背景替换为 @image_2。"
    },
    {
      "type": "feature_video",
      "url": "https://p2-kling.klingai.com/kcdn/cdn-kcdn112452/kling-tob-release-note/ch12_3_camera_motion_source.mp4",
      "id": "video_1"
    },
    {
      "type": "refer_image",
      "url": "https://p2-kling.klingai.com/kcdn/cdn-kcdn112452/kling-tob-release-note/ch12_3_race_car_ref.png",
      "id": "image_1"
    },
    {
      "type": "refer_image",
      "url": "https://p2-kling.klingai.com/kcdn/cdn-kcdn112452/kling-tob-release-note/ch12_3_neon_arena_ref.png",
      "id": "image_2"
    }
  ],
  "settings": {
    "resolution": "1080p",
    "aspect_ratio": "adaptive"
  }
}'
```

```bash
curl --location 'https://api-beijing.klingai.com/tasks?task_ids=YOUR_TASK_ID' \
  --header 'Content-Type: application/json' \
  --header "Authorization: Bearer ${KLING_API_KEY}"
```

### 4.4 返回与取回

- 任务状态：`submitted`（已提交）、`processing`（处理中）、`succeeded`（成功）、`failed`（失败）。
- 成功后从结果中的 `url` 下载视频；另有 `watermark_url`（含水印）。
- 官网提示：生成的图片 / 视频会在 30 天后被清理，请及时转存。

## 5. 图片生成（以 Kling Image 4.0 为例）

- 创建任务：`POST https://api-beijing.klingai.com/image-generation/kling-4.0`，异步，查询同样使用 `GET /tasks?task_ids=...`。
- `contents`：`prompt`（必含）、`refer_image` 等参考素材。
- `settings`：`result_type`（`single` 单图 / `series` 组图）、`n`（1～9，组图时无效）、`series_amount`（组图数量）、`resolution`（`2k`/`4k`/`8k`）、`aspect_ratio`。

```bash
curl --request POST \
  --url "https://api-beijing.klingai.com/image-generation/kling-4.0" \
  --header "Authorization: Bearer ${KLING_API_KEY}" \
  --header "Content-Type: application/json" \
  --data '{
  "contents": [
    {
      "type": "prompt",
      "text": "以 @dog 中的小狗为参考，生成一张三维动画风格的角色海报，保留毛色和外观特征，暖色灯光，背景简洁。"
    },
    {
      "type": "refer_image",
      "url": "https://p1-kling.klingai.com/kcdn/cdn-kcdn112452/kling-qa-test/dog.png",
      "id": "dog"
    }
  ],
  "settings": {
    "result_type": "single",
    "n": 1,
    "resolution": "2k",
    "aspect_ratio": "1:1"
  }
}'
```

返回：查询任务得到图片 `url`，30 天后清理。

## 6. 注意事项

- 新旧接口标准并存：新接口用 API Key，旧版设计标准的接口用 AK/SK 生成 JWT。
- 除 Kling 4.0 视频与 Kling Image 4.0 外，其余模型的具体接口路径本次没有逐页核对。
