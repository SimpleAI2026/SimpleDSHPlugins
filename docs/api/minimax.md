# MiniMax（海螺）图片与视频生成 API

- 查阅日期：2026-12-14
- 覆盖能力：图片生成、视频生成
- 官方文档入口：<https://platform.minimax.cn/docs>（国内站；原 platform.minimaxi.com 会跳转到此域名）
- 国际站：<https://platform.minimax.io/docs>

## 1. 官方文档链接

| 内容 | 链接 |
| --- | --- |
| 模型列表（国内，FAQ） | <https://platform.minimax.cn/docs/faq/models> |
| 模型介绍（国内） | <https://platform.minimax.cn/docs/guides/models-intro> |
| 创建视频生成任务 V2 | <https://platform.minimax.cn/docs/api-reference/video-generation-v2-create> |
| 查询视频生成任务 V2 | <https://platform.minimax.cn/docs/api-reference/video-generation-v2-query> |
| 旧版文生视频 | <https://platform.minimax.cn/docs/api-reference/video-generation-t2v> |
| 旧版图生视频 | <https://platform.minimax.cn/docs/api-reference/video-generation-i2v> |
| 旧版视频下载（文件检索） | <https://platform.minimax.cn/docs/api-reference/video-generation-download> |
| H3 图片生成（文生图） | <https://platform.minimax.cn/docs/api-reference/image-generation-h3-generations> |
| H3 图片编辑 | <https://platform.minimax.cn/docs/api-reference/image-generation-h3-edits> |
| 旧版文生图 | <https://platform.minimax.cn/docs/api-reference/image-generation-t2i> |
| 快速开始 / 准备 | <https://platform.minimax.cn/docs/guides/quickstart-preparation> |

## 2. 鉴权方式

- 在控制台「接口密钥」创建 API Key（按量付费）。
- 请求头：`Authorization: Bearer YOUR_API_KEY`，`Content-Type: application/json`。
- 接口域名：国内 `https://api.minimax.cn`；国际站 `https://api.minimax.io`。

## 3. 模型列表

### 3.1 视频模型

| 模型 ID | 接口 | 说明（官网） | 状态 |
| --- | --- | --- | --- |
| `MiniMax-H3` | V2 `POST /v2/video_generation` | 新一代开放通用多模态视频模型，支持文生 / 图生 / 首尾帧 / 多模态参考；`768P` / `2K`，4–15 秒 | 当前模型 |
| `MiniMax-H3-Highspeed` | V2 | 兼顾质量与速度；`480P` / `768P`（不支持 2K），4–15 秒 | V2 创建接口列出（国内模型列表页未单独列出） |
| `MiniMax-H3-Lite` | V2 | 轻量版本；`480P` / `768P`，4–15 秒 | 同上 |
| `MiniMax-H3-Max` | V2 | 极速生成版本；`480P` / `768P`，5–15 秒（不支持 4 秒） | 同上 |
| `MiniMax-Hailuo-2.3` | 旧版 `POST /v1/video_generation` | 肢体动作、面部表情、物理表现与指令遵循再度突破 | 模型介绍页归入「历史模型」，旧版接口仍列出 |
| `MiniMax-Hailuo-2.3-Fast` | 旧版图生视频 | 图生视频模型，更快更优惠 | 同上 |
| `MiniMax-Hailuo-02` | 旧版 | 1080p 原生 | 同上 |
| `T2V-01-Director`、`T2V-01` | 旧版文生视频 | 旧版文生视频接口的可用值 | 旧版接口列出 |
| `I2V-01-Director`、`I2V-01-live`、`I2V-01` | 旧版图生视频 | 旧版图生视频 | 旧版接口列出 |
| `S2V-01` | 旧版主体参考生视频 | 主体参考 | 旧版接口列出 |

国际站 V2 接口还列出 `MiniMax-H3-Max-Turbo`、`MiniMax-H3-MG`、`MiniMax-H3-NC`，国内站 V2 接口未列出这几个。

### 3.2 图片模型

| 模型 ID | 接口 | 说明（官网） | 状态 |
| --- | --- | --- | --- |
| `MiniMax-H3-Image` | `POST /v1/images/generations`、`POST /v1/images/edits` | 支持文生图与图片编辑（1～16 张参考图），可按宽高或面积档 + 长宽比指定尺寸，支持流式输出 | 当前模型 |
| `MiniMax-H3-Image-Highspeed` | 同上 | MiniMax-H3-Image 的高速版本，参数与限制相同 | 当前模型（模型介绍页列出） |
| `image-01` | 旧版 `POST /v1/image_generation` | 画面表现细腻，支持文生图、图生图 | 模型介绍页归入「历史模型」，旧版接口仍列出 |
| `image-01-live` | 旧版 | 手绘、卡通等画风增强 | 同上 |

## 4. 视频生成（V2，推荐）

### 4.1 调用方式

| 步骤 | 方法与地址 | 说明 |
| --- | --- | --- |
| 创建任务 | `POST https://api.minimax.cn/v2/video_generation` | 异步接口，成功后返回 `task_id` |
| 查询任务 | `GET https://api.minimax.cn/v2/query/video_generation/{task_id}` | 轮询状态，成功后从 `task.content.url` 取视频 |
| 任务列表 / 取消或删除 / 再生成 | 见官方 V2 文档 | 另有任务列表、取消/删除、H3-Context-IR、视频再生成接口 |

### 4.2 主要请求参数

| 参数 | 必选 | 说明 |
| --- | --- | --- |
| `model` | 是 | `MiniMax-H3`、`MiniMax-H3-Highspeed`、`MiniMax-H3-Lite`、`MiniMax-H3-Max` |
| `content` | 是 | 多模态输入数组。元素 `type` 为 `text` / `image_url` / `video_url` / `audio_url`；图片可用 `role`：`first_frame`、`last_frame`、`reference_image`；视频 `reference_video`；音频 `reference_audio`。每次请求必须包含一个非空 `text` 项 |
| `resolution` | 是 | `480P` / `768P` / `2K`，按模型不同（仅 MiniMax-H3 支持 2K） |
| `duration` | 是 | 整数秒，4～15（MiniMax-H3-Max 为 5～15） |
| `ratio` | 视情况 | 默认 `adaptive`；可用 `21:9`、`16:9`、`4:3`、`1:1`、`3:4`、`9:16`。文生视频必填且不能为 `adaptive`；图生视频宽高比由输入图片决定 |
| `generate_audio` | 否 | 默认 `true` 输出有声视频，`false` 输出无声视频 |
| `callback_url` | 否 | 任务状态回调地址 |

输入组合：

- 文生视频：仅一个 `text`。
- 图生视频：`text` + 首帧 / 尾帧 / 首尾帧图片。
- 多模态参考：`text` + 参考图（≤9）、参考视频（≤3）、参考音频（≤3）。
- 图生视频（首尾帧）与多模态参考互斥，不能混用。

输入限制（官网）：请求体总大小 ≤ 64 MB，大文件用公网 URL；图片 JPG/PNG/WEBP/HEIC/HEIF，单文件 ≤ 30 MB；参考视频 MP4/MOV ≤ 50 MB，单段 2～15 秒；参考音频 WAV/MP3 ≤ 15 MB。

### 4.3 调用用例（官方示例改写，密钥为占位符）

```bash
# 文生视频
curl -X POST 'https://api.minimax.cn/v2/video_generation' \
  -H 'Authorization: Bearer YOUR_API_KEY' \
  -H 'Content-Type: application/json' \
  -d '{
    "model": "MiniMax-H3",
    "content": [
      {"type": "text", "text": "一只小纸船缓缓漂过平静的池塘，阳光洒在水面上。"}
    ],
    "resolution": "768P",
    "duration": 6,
    "ratio": "16:9"
  }'
```

```bash
# 图生视频（首帧）
curl -X POST 'https://api.minimax.cn/v2/video_generation' \
  -H 'Authorization: Bearer YOUR_API_KEY' \
  -H 'Content-Type: application/json' \
  -d '{
    "model": "MiniMax-H3",
    "content": [
      {"type": "text", "text": "镜头缓慢推进，画面中的角色转身微笑"},
      {"type": "image_url", "image_url": {"url": "https://example.com/first.png"}, "role": "first_frame"}
    ],
    "resolution": "2K",
    "duration": 5
  }'
```

```bash
# 查询任务
curl -X GET 'https://api.minimax.cn/v2/query/video_generation/YOUR_TASK_ID' \
  -H 'Authorization: Bearer YOUR_API_KEY'
```

### 4.4 返回结果

创建成功返回 `task_id`。查询成功响应（官方示例）：

```json
{
  "task": {
    "id": "424010985738629",
    "model": "MiniMax-H3",
    "status": "succeeded",
    "content": { "url": "https://your-cdn.example.com/h3-generated-2k-output.mp4" },
    "resolution": "2K",
    "duration": 5,
    "ratio": "16:9"
  }
}
```

- 状态：`queued`（排队中）、`running`（运行中）、`succeeded`（成功）、`failed`（失败）、`cancelled`（已取消）。
- 只支持查询最近 7 天内的任务。
- 视频下载链接有时效，请及时下载或转存；过期后可重新查询获取。具体时效官网未写明小时数。

## 5. 视频生成（旧版 V1）

| 步骤 | 方法与地址 |
| --- | --- |
| 创建任务 | `POST https://api.minimax.cn/v1/video_generation`（文生视频、图生视频、首尾帧、主体参考分别传不同参数） |
| 查询任务 | `GET https://api.minimax.cn/v1/query/video_generation?task_id=YOUR_TASK_ID` |
| 下载视频 | `GET https://api.minimax.cn/v1/files/retrieve?file_id=YOUR_FILE_ID`，返回 `download_url`，有效期 1 小时 |

主要参数：`model`、`prompt`（最大 2000 字符，Hailuo 系列支持 `[指令]` 运镜语法）、`first_frame_image`、`duration`（默认 6）、`resolution`（`720P`/`768P`/`1080P`，按模型不同）、`callback_url`。任务状态：Preparing、Queueing、Processing、Success、Fail。

```bash
curl -X POST 'https://api.minimax.cn/v1/video_generation' \
  -H 'Authorization: Bearer YOUR_API_KEY' \
  -H 'Content-Type: application/json' \
  -d '{"model": "MiniMax-Hailuo-2.3", "prompt": "一只小猫在草地上追蝴蝶", "duration": 6, "resolution": "1080P"}'
```

## 6. 图片生成（H3-Image，推荐）

### 6.1 调用方式

| 能力 | 方法与地址 | 同步/异步 |
| --- | --- | --- |
| 文生图 | `POST https://api.minimax.cn/v1/images/generations` | 同步返回；`stream: true` 时为 SSE 流式 |
| 图片编辑 | `POST https://api.minimax.cn/v1/images/edits`（1～16 张参考图） | 同步 |

### 6.2 主要请求参数（文生图）

| 参数 | 说明 |
| --- | --- |
| `model` | 必选，`MiniMax-H3-Image` 或 `MiniMax-H3-Image-Highspeed` |
| `prompt` | 必选，最长 32000 个字符 |
| `disable_prompt_enhanced` | 默认 `false`（开启增强）。设为 `true` 时需给出输出比例：`size` 为 `宽x高`，或 `aspect_ratio` 为 `X:Y` |
| `n` | 生成数量 1～10，默认 1 |
| `size` | 默认 `auto`。`宽x高`：面积 655,360～20,000,000 像素，宽高比 1:3～3:1；与 `aspect_ratio`/`area` 不能同时传 |
| `aspect_ratio` | 默认 `auto`；`X:Y`，X、Y 为 1～300 的整数 |
| `area` | `1K` / `2K` / `4K`，默认 `4K`；只在 `size` 不传或为 `auto` 时可用 |
| `output_format` | `png` / `jpeg` / `jpg` / `webp`，默认 `jpeg` |
| `response_format` | `url`（默认，链接有效期 24 小时）或 `b64_json`（不支持流式） |
| `stream` | 默认 `false`；流式仅支持 `response_format` 为 `url` |
| `output_compression` | 0～100，默认 95，仅对 jpeg/webp 生效 |
| `aigc_watermark` | 默认 `false` |

### 6.3 调用用例

```bash
curl -X POST 'https://api.minimax.cn/v1/images/generations' \
  -H 'Authorization: Bearer YOUR_API_KEY' \
  -H 'Content-Type: application/json' \
  -d '{
    "model": "MiniMax-H3-Image",
    "prompt": "一只橘猫蜷在洒满阳光的窗台上打盹，暖色调，胶片质感",
    "aspect_ratio": "16:9",
    "area": "2K",
    "n": 1
  }'
```

### 6.4 返回结果

非流式返回 JSON，图片在 `data[]` 中，含 `url`（或 `b64_json`）、`size`、`output_format`、`revised_prompt`（增强后的提示词）。`url` 有效期 24 小时，请及时下载保存。

## 7. 图片生成（旧版 image-01）

- `POST https://api.minimax.cn/v1/image_generation`，同步。
- 模型：`image-01`、`image-01-live`（`image-01-live` 支持画风设置 `style`）。
- 参数：`prompt`、`aspect_ratio`（如 `1:1` 1024x1024、`16:9`、`9:16` 等）、`width`/`height`（仅 `image-01`）、`response_format`（`url`/`base64`）、`n`、`subject_reference`（图生图参考）。
- 返回 `data.image_urls` 或 `data.image_base64`；url 有效期 24 小时。

```bash
curl -X POST 'https://api.minimax.cn/v1/image_generation' \
  -H 'Authorization: Bearer YOUR_API_KEY' \
  -H 'Content-Type: application/json' \
  -d '{"model": "image-01", "prompt": "儿童绘本风格，一只小兔子在森林里采蘑菇", "aspect_ratio": "1:1", "response_format": "url"}'
```

## 8. 注意事项

- 模型介绍页把 Hailuo 2.3 / 2.3-Fast / 02 和 image-01 / image-01-live 放在「历史模型」折叠区，但 FAQ 模型列表页把它们列在「可用模型」中，旧版接口文档也仍提供；是否已停止新接入，官网未明确说明。
- V2 视频任务只能查询最近 7 天。
- 国内站与国际站的模型列表和域名不同，按账号所在站点选择。
