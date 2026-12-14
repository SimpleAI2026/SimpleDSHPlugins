# 秘塔 AI（Metaso）视频与图像生成 API（MiniMax-H3、HappyWan、Seedance、MiniMax-H3-Image）

- 查阅日期：2026-12-14
- 覆盖能力：视频生成（MiniMax-H3、HappyWan、Seedance 2.0 / 2.5）、H3 Context IR 提示词增强、H3 视频 2K 再生成、图片生成与多图参考编辑（MiniMax-H3-Image）、任务查询与下载、兼容协议（火山方舟 Ark / 通用 / OpenAI Videos / MCP）、账户积分查询
- 官方文档入口：<https://metaso.cn/minimax-h3/api-docs>
- 纯文本 Markdown 规范：<https://metaso.cn/minimax-h3/api-docs/llms.txt>

## 1. 官方文档链接

| 内容 | 链接 |
| --- | --- |
| 秘塔 AI 视频与图像生成 API 参考文档（入口） | <https://metaso.cn/minimax-h3/api-docs> |
| 同一文档的纯文本 Markdown 版本（本文依据此版本整理） | <https://metaso.cn/minimax-h3/api-docs/llms.txt> |
| H3 控制台（创建与管理 H3 API Key） | <https://metaso.cn/minimax-h3-console> |
| 生图参数说明（独立页面） | <https://metaso.cn/minimax-h3/image-api-guide> |
| New API 接入教程 | <https://metaso.cn/minimax-h3/new-api-guide> |
| Sub2API 接入教程 | <https://metaso.cn/minimax-h3/sub2api-guide> |
| 官方 ComfyUI 自定义节点 | <https://github.com/meta-sota/ComfyUI-MiniMaxH3-API> |

## 2. 鉴权方式

- Base URL：`https://metaso.cn`，所有开放接口都在 `/api` 路径前缀下。
- 请求头 `Authorization: Bearer $METASO_API_KEY`。API Key 在 H3 控制台（`/minimax-h3-console`）创建和管理。MiniMax-H3、HappyWan、Seedance 与图片生成共用同一个 H3 API Key，同一账号共享余额与并发配额。未携带或无效返回 HTTP 401。
- POST JSON 请求需带 `Content-Type: application/json`；OpenAI 兼容视频接口另外支持 `multipart/form-data`。
- 可选请求头 `Idempotency-Key`（UUID 或 1–256 字符），用于防止重复建单和重复扣费。网络超时后用相同 Key 和原参数重试，会返回同一个 `task_id`。图片生成接口要求严格的 UUID 格式，参数有变化时返回 HTTP 409。
- 如果账号在控制台配置了 IP 白名单，非白名单来源 IP 的请求返回 HTTP 403（`forbidden_error`）。
- JSON 请求体总大小上限 64 MiB。

## 3. 模型列表

可用模型也可以通过 `GET https://metaso.cn/api/minimax/v1/models` 查询（返回 `data[].id`）。

| 模型 ID | 类型 | 分辨率 / 尺寸 | 时长 | 参考素材上限 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `MiniMax-H3` | 视频 | `480p`、`512p`、`768P`、`1080p`、`2K` | 4–30 秒（2K 最长 15 秒） | 图片 ≤ 9、视频 ≤ 3（总 ≤ 15 秒）、音频 ≤ 3（总 ≤ 15 秒） | 支持首尾帧 + 参考图混用、`fast_mode` 优先通道、`generate_audio` 音轨开关（默认 true）、Context IR、768P→2K 再生成；时长超过 15 秒时总价翻倍 |
| `happywan` | 视频 | `480p`、`720p`（默认）、`1080p` | 2–45 秒 | 图片 ≤ 50、视频 ≤ 10（总 ≤ 45 秒）、音频 ≤ 10（总 ≤ 45 秒）、总素材 ≤ 70 | 支持单独尾帧、纯音频参考、`seed`；不支持首尾帧与参考素材混用，不支持 Context IR / `fast_mode` / 再生成 |
| `seedance-2.0-mini` | 视频 | `480p`、`720p` | 4–15 秒 | 图片 ≤ 9、视频 ≤ 3（总 ≤ 15 秒）、音频 ≤ 3（总 ≤ 15 秒） | 轻量版；不支持首尾帧与参考图混用，不支持 Context IR / `fast_mode` / 再生成 |
| `seedance-2.0-fast` | 视频 | `480p`、`720p` | 4–15 秒 | 同上 | 高速档位 |
| `seedance-2.0` | 视频 | `480p`、`720p`、`1080p`、`4k` | 4–15 秒 | 同上 | 支持 4k（小写 k） |
| `seedance-2.5` | 视频 | `480p`、`720p`、`1080p` | 4–30 秒 | 图片 ≤ 30、视频 ≤ 10（总 ≤ 30 秒）、音频 ≤ 10（总 ≤ 30 秒）、总素材 ≤ 50 | 支持 30 秒长视频与纯音频参考 |
| `MiniMax-H3-Image` | 图片 | 默认 `2560x1440`；自定义总像素 655,360–20,000,000，宽高比 1:3–3:1 | 单张静态图 | 参考图 ≤ 3 张 | 输出 jpeg / png / webp，支持 `output_compression`（0–100），默认开启提示词增强 |

分辨率大小写：MiniMax-H3 的 `768P` 和 `2K` 字母大写（`480p`、`512p`、`1080p` 小写）；HappyWan 和 Seedance 的分辨率全部小写。

### 素材输入

- 三种写法：公网 HTTP(S) URL（推荐）、Base64 Data URI（保留 `data:image/png;base64,` 前缀）、当前账号已有文件 ID `mm_file://<file_id>`（例如生图结果的 `task.content.file_id`，不能跨账号引用）。
- 视频接口的 `content[]` 元素：文本 `{"type": "text", "text": "..."}`；图片 `{"type": "image_url", "image_url": {"url": "..."}, "role": "first_frame | last_frame | reference_image"}`；视频 `{"type": "video_url", "video_url": {"url": "..."}, "role": "reference_video"}`（再生成的源视频用 `base_video`）；音频 `{"type": "audio_url", "audio_url": {"url": "..."}, "role": "reference_audio"}`。
- 图片接口的 `images[]` 元素是单层对象 `{"image_url": "..."}`，没有 `type`，也没有 `{ "url" }` 嵌套。
- 多参考模式下，在提示词中按同类出现顺序用「图片1 / 视频1 / 音频1」（或 `@图片1`）引用素材；生图用 `<Picture 1>`、`<Picture 2>`。

## 4. 调用方式总览

所有视频生成、图片生成任务都是异步模式：创建接口返回 `task_id` → 每隔几秒轮询对应查询接口 → `status` 变为 `succeeded` 后读取签名下载链接并及时保存。

| 能力 | 创建 | 查询 / 取回 |
| --- | --- | --- |
| MiniMax-H3 / HappyWan / Seedance 视频生成 | `POST /api/minimax/v2/video_generation` | `GET /api/minimax/v2/query/video_generation/{taskId}` |
| H3 Context IR 提示词增强 | `POST /api/minimax/v2/h3_context_ir` | 同上，成功后读 `task.content.prompt` |
| H3 视频 2K 再生成 | `POST /api/minimax/v2/video_regeneration` | 同上 |
| 任务列表 | — | `GET /api/minimax/v2/query/video_generation` |
| 取消 / 删除任务 | — | `DELETE /api/minimax/v2/video_generation/{taskId}` |
| 下载视频 / 尾帧 | — | `GET /api/minimax/v2/video_generation/{taskId}/content`、`.../{taskId}/last-frame`（使用签名链接） |
| 图片生成 / 多图参考编辑 | `POST /api/minimax/v2/image_generation` | `GET /api/minimax/v2/query/image_generation/{taskId}` |
| 可用模型列表 | — | `GET /api/minimax/v1/models` |

## 5. MiniMax-H3 视频生成

`POST https://metaso.cn/api/minimax/v2/video_generation`

通过多模态 `content` 数组支持文生视频（t2va）、首尾帧图生视频（i2va）、多模态参考生视频（r2va，图片 + 视频 + 音频），以及首尾帧 + 参考图混合生成。

主要参数：

| 参数 | 必填 | 说明 |
| --- | --- | --- |
| `model` | 否 | 默认 `MiniMax-H3`；也可为 `happywan` 或 `seedance-*` |
| `content` | 是 | 多模态对象数组，至少包含一条非空 `text` 项 |
| `content[].role` | 媒体项必填 | `first_frame`、`last_frame` 各自最多 1 张；MiniMax-H3 支持首尾帧与 `reference_image` 混用（总图片 ≤ 9），但首尾帧不可与视频/音频混用 |
| `resolution` | 是 | `480p`、`512p`、`768P`、`1080p`、`2K` |
| `duration` | 是 | 整数秒，4–30（2K 为 4–15） |
| `ratio` | 是 | `adaptive`、`21:9`、`16:9`、`4:3`、`1:1`、`3:4`、`9:16`；纯文生视频不支持 `adaptive`，图生/参考生推荐 `adaptive` |
| `fast_mode` | 否 | 默认 false；仅 MiniMax-H3 支持，true 使用优先通道，按优先通道单价计费 |
| `generate_audio` | 否 | 默认 true；须为严格布尔值。false 时交付无音轨 MP4，不影响计费；无音轨视频不能作为 2K 再生成的 `base_video` |
| `context_ir_enabled` | 否 | 是否启用 Context IR 提示词增强，默认跟随控制台设置 |
| `generate_tail_frame` | 否 | 默认 false；true 时任务完成后额外生成尾帧 JPEG |
| `aigc_watermark` | 否 | 默认 false |
| `callback_url` | 否 | 公网 HTTP(S) 回调地址，仅 `/api/minimax/v2` 视频类接口（`video_generation`、`h3_context_ir`、`video_regeneration`）支持。首次回调 POST `{"challenge": "<随机串>"}`，接收端须原样返回该 JSON 完成握手；之后每次状态变化 POST 与查询接口同结构的 `{"task": {...}}` |

文生视频：

```bash
curl --request POST \
  --url "https://metaso.cn/api/minimax/v2/video_generation" \
  --header "Authorization: Bearer $METASO_API_KEY" \
  --header "Content-Type: application/json" \
  --header "Idempotency-Key: 550e8400-e29b-41d4-a716-446655440000" \
  --data '{
  "model": "MiniMax-H3",
  "content": [
    { "type": "text", "text": "史诗级太空歌剧院线预告：女舰长独自站在巨大观景窗前，最后一支舰队正在集结并跃迁离去。" }
  ],
  "resolution": "2K",
  "duration": 5,
  "ratio": "16:9",
  "fast_mode": false,
  "context_ir_enabled": true
}'
```

多模态参考生视频：

```bash
curl --request POST \
  --url "https://metaso.cn/api/minimax/v2/video_generation" \
  --header "Authorization: Bearer $METASO_API_KEY" \
  --header "Content-Type: application/json" \
  --data '{
  "model": "MiniMax-H3",
  "content": [
    { "type": "text", "text": "图片1中的角色在雨夜街头转身说话，运镜节奏参考视频1，音色参考音频1。" },
    { "type": "image_url", "image_url": { "url": "https://your-cdn.example.com/character.png" }, "role": "reference_image" },
    { "type": "video_url", "video_url": { "url": "https://your-cdn.example.com/motion-ref.mp4" }, "role": "reference_video" },
    { "type": "audio_url", "audio_url": { "url": "https://your-cdn.example.com/voice-ref.mp3" }, "role": "reference_audio" }
  ],
  "resolution": "2K",
  "duration": 5,
  "ratio": "adaptive"
}'
```

首尾帧图生视频：`content` 中放首帧（`role: "first_frame"`）和尾帧（`role: "last_frame"`）两张图片，例如 `"resolution": "768P", "duration": 5, "ratio": "adaptive"`。首尾帧 + 参考图混用时再加一张 `role: "reference_image"`。

创建成功返回：

```json
{ "task_id": "424010985738629" }
```

## 6. H3 Context IR 提示词增强

`POST https://metaso.cn/api/minimax/v2/h3_context_ir`

单独调用 MiniMax-H3 的提示词增强，输出细化后的脚本文本，适合在真正生成视频前先审核或修改扩写后的提示词。

- 参数：`model`（必填，仅 `MiniMax-H3`）、`content`（必填，与视频生成相同）、`duration`（必填，4–30）、`ratio`（必填，纯文生不可传 `adaptive`）、`callback_url`（选填）。
- 不要传 `resolution`，也不能传 `fast_mode=true`。
- 返回 `task_id`；用 `GET /api/minimax/v2/query/video_generation/{taskId}` 轮询，成功后从 `task.content.prompt` 读取增强文本（`task_type` 为 `h3_context_ir`，`modality` 为 `text`）。
- 如果已单独调用过本接口，后续视频生成请求可设置 `context_ir_enabled=false`，避免重复扩写。

```bash
curl --request POST \
  --url "https://metaso.cn/api/minimax/v2/h3_context_ir" \
  --header "Authorization: Bearer $METASO_API_KEY" \
  --header "Content-Type: application/json" \
  --data '{
  "model": "MiniMax-H3",
  "content": [
    { "type": "text", "text": "一只小狐狸在雪夜森林里寻找发光的灯笼，宫崎骏动画质感。" }
  ],
  "duration": 5,
  "ratio": "16:9"
}'
```

## 7. 视频再生成（768P → 2K）

`POST https://metaso.cn/api/minimax/v2/video_regeneration`

把已生成的 MiniMax-H3 768P 视频升级为 2K，保留原动作构图与声音。

| 参数 | 必填 | 说明 |
| --- | --- | --- |
| `model` | 是 | 固定 `MiniMax-H3` |
| `resolution` | 是 | 固定 `2K` |
| `source_task_id` | 与 `content` 二选一 | 源 768P 任务 ID，须属于当前账号、状态为 `succeeded`、在 7 天窗口内且时长 ≤ 15 秒；部分账号需白名单权限 |
| `content` | 与 `source_task_id` 二选一 | 原任务最终提示词（`text`）+ 唯一一条 `role: "base_video"` 的源 768P 视频 + 原任务用到的全部首尾帧/参考素材（保持原 role）。原任务最终提示词建议用 `return_result_prompt=true` 查询获取 |
| `callback_url` | 否 | 异步回调地址 |
| `aigc_watermark` | 否 | 默认 false |

- `source_task_id` 与 `content` 必须且只能提供其一；不支持 `fast_mode=true`。
- 源 `base_video` 规格：必须包含音轨（`generate_audio=false` 生成的无音轨视频不可再生成）；24 fps；宽高均可被 32 整除；像素面积 768×768 至 768×1344；总帧数 107–362（每档递增 17 帧，约 4–15 秒）。
- 返回 `task_id`，用同一视频查询接口轮询，查询结果中 `task.task_type` 为 `regeneration`。

按原任务 ID 再生成：

```bash
curl --request POST \
  --url "https://metaso.cn/api/minimax/v2/video_regeneration" \
  --header "Authorization: Bearer $METASO_API_KEY" \
  --header "Content-Type: application/json" \
  --data '{
  "model": "MiniMax-H3",
  "source_task_id": "424010985738629",
  "resolution": "2K"
}'
```

按源视频再生成（文生）：

```bash
curl --request POST \
  --url "https://metaso.cn/api/minimax/v2/video_regeneration" \
  --header "Authorization: Bearer $METASO_API_KEY" \
  --header "Content-Type: application/json" \
  --data '{
  "model": "MiniMax-H3",
  "content": [
    { "type": "text", "text": "史诗级太空歌剧院线预告：女舰长独自站在巨大观景窗前，最后一支舰队正在集结并跃迁离去。" },
    { "type": "video_url", "video_url": { "url": "https://your-cdn.example.com/h3-t2va-768p.mp4" }, "role": "base_video" }
  ],
  "resolution": "2K"
}'
```

## 8. 任务查询、列表、取消与下载

### 8.1 查询单个任务

`GET https://metaso.cn/api/minimax/v2/query/video_generation/{taskId}`

- 可查询最近 7 天内的视频生成、Context IR、再生成及 Seedance 任务。
- 查询参数 `return_result_prompt=true` 时，额外返回实际执行/扩写后的提示词 `task.result_prompt`（可复用到 2K 再生成）。

```bash
curl --request GET \
  --url "https://metaso.cn/api/minimax/v2/query/video_generation/424010985738629" \
  --header "Authorization: Bearer $METASO_API_KEY"
```

`task.status` 状态：

| 状态 | 终态 | 说明 |
| --- | --- | --- |
| `processing` / `queued` / `running` | 否 | 准备、排队或生成中，建议每 5–10 秒轮询一次 |
| `succeeded` | 是 | 视频任务读 `task.content.url` 下载 MP4；Context IR 任务读 `task.content.prompt` |
| `failed` | 是 | 读 `task.error`（`code` / `message`），已预扣积分会自动退还 |
| `cancelled` | 是 | 任务已主动取消 |

成功返回示例：

```json
{
  "task": {
    "id": "424010985738629",
    "model": "MiniMax-H3",
    "status": "succeeded",
    "content": {
      "url": "https://metaso.cn/api/minimax/v2/video_generation/424010985738629/content?expires=1785212346&signature=..."
    },
    "resolution": "2K",
    "duration": 5,
    "ratio": "16:9",
    "task_type": "generation",
    "modality": "video",
    "usage": { "total_seconds": 5, "input_seconds": 0, "output_seconds": 5, "input_image_count": 1 }
  }
}
```

### 8.2 任务列表与取消

- 列表：`GET https://metaso.cn/api/minimax/v2/query/video_generation?page_num=1&page_size=20`，`page_size` 最大 100；可按 `filter.status`（`queued`、`running`、`succeeded`、`failed`、`cancelled`）、`filter.task_ids`、`filter.model`、`filter.task_type`（`generation`、`regeneration`、`h3_context_ir`）过滤。返回 `items` 与 `total`。
- 取消：`DELETE https://metaso.cn/api/minimax/v2/video_generation/{taskId}`，用于取消排队中或运行中的任务，返回 `task_id`、`action`、`status`（`cancelled` 或 `deleted`）。

### 8.3 下载视频与尾帧

- 直接下载查询结果里的签名链接 `task.content.url`，不需要额外请求头，支持 HTTP Range 断点续传。链接自带 `expires` 和 `signature`，过期后重新查询任务即可获得新链接。
- 创建时传了 `generate_tail_frame=true` 的任务，可把链接路径中的 `/content?` 换成 `/last-frame?`，复用同一组 `expires` / `signature` 下载尾帧 JPEG。

```bash
curl --fail --location '<task.content.url>' --output output.mp4
```

## 9. HappyWan 视频生成

复用 `POST /api/minimax/v2/video_generation` 与 `GET /api/minimax/v2/query/video_generation/{taskId}`，把 `model` 设为 `"happywan"`。官网称其为「阿里云百炼 HappyWan 全能参考视频生成模型」。

主要参数：

| 参数 | 必填 | 说明 |
| --- | --- | --- |
| `model` | 是 | 固定 `happywan` |
| `content` | 是 | 必须包含且仅包含 1 条非空 text 项；可组合首尾帧（支持只传尾帧），或参考图/视频/音频；首尾帧不可与参考素材混用；图片必须显式传 `first_frame`、`last_frame` 或 `reference_image` |
| `resolution` | 否 | `480p`、`720p`（默认）、`1080p`，全部小写 |
| `duration` | 是 | 2–45 整数秒，不支持自动时长 |
| `ratio` | 否 | `adaptive`（默认）、`21:9`、`16:9`、`4:3`、`1:1`、`3:4`、`9:16`；首尾帧模式也可指定固定比例 |
| `aigc_watermark` | 否 | 默认 false |
| `model_parameters.generate_audio` | 否 | 默认 true，false 生成静音视频 |
| `model_parameters.seed` | 否 | 0–2147483647 |
| `model_parameters.output_format` | 否 | 仅 `mp4` |
| `generate_tail_frame`、`callback_url` | 否 | 同 H3 |

素材限制：图片单边 240–8000px、单张 ≤ 30 MiB；参考视频单段 2–45 秒、单边 240–4096px、24–60 FPS、单文件 ≤ 200 MiB；参考音频单段 2–45 秒、单文件 ≤ 15 MiB；长宽比 ≤ 8:1。不支持 `fast_mode`、Context IR 和视频再生成。

```bash
curl --request POST \
  --url "https://metaso.cn/api/minimax/v2/video_generation" \
  --header "Authorization: Bearer $METASO_API_KEY" \
  --header "Content-Type: application/json" \
  --data '{
  "model": "happywan",
  "content": [
    { "type": "text", "text": "晨光中的湖面，一叶扁舟缓缓驶过，水波荡漾，写实电影风格。" }
  ],
  "resolution": "720p",
  "duration": 5,
  "ratio": "16:9",
  "model_parameters": { "generate_audio": true, "seed": 42 }
}'
```

官网给出的 HappyWan 创建成功响应除 `task_id` 外还带 `base_resp`：

```json
{
  "task_id": "2130563439135961088",
  "base_resp": { "status_code": 0, "status_msg": "success" }
}
```

## 10. Seedance 2.0 / 2.5 视频生成

复用 `POST /api/minimax/v2/video_generation` 与 `GET /api/minimax/v2/query/video_generation/{taskId}`，把 `model` 换成对应 Seedance 模型 ID。

主要参数：

| 参数 | 必填 | 说明 |
| --- | --- | --- |
| `model` | 是 | `seedance-2.0-mini`、`seedance-2.0-fast`、`seedance-2.0`、`seedance-2.5` |
| `content` | 是 | 至少 1 条非空 text 项；可组合首尾帧，或参考图/视频/音频；不允许同时传 `first_frame`/`last_frame` 与 `reference_image`；`seedance-2.5` 支持纯音频参考 |
| `resolution` | 是 | `480p`、`720p`、`1080p`、`4k`，全部小写；`4k` 仅 `seedance-2.0` 支持，`1080p` 仅 `seedance-2.0` / `seedance-2.5` 支持 |
| `duration` | 是 | 4–15 整数秒（2.5 为 4–30） |
| `ratio` | 是 | 同 H3；纯文生视频传明确比例 |
| `generate_tail_frame`、`callback_url` | 否 | 同 H3 |

- 不支持 `fast_mode`、Context IR（自动关闭）和视频再生成；`aigc_watermark` 请省略或传 false。
- 有参考视频时按「参考视频计费时长 + 生成时长」合并计费（参考视频总时长不足 ⌈生成时长 × 2/3⌉ 秒时，按 ⌈生成时长 × 2/3⌉ 秒计费），图片和音频不额外收费。

```bash
curl --request POST \
  --url "https://metaso.cn/api/minimax/v2/video_generation" \
  --header "Authorization: Bearer $METASO_API_KEY" \
  --header "Content-Type: application/json" \
  --data '{
  "model": "seedance-2.5",
  "content": [
    { "type": "text", "text": "参考图片1中的纸船外观、视频1中的水面运动和音频1的氛围配乐，生成纸船在暮色中航行的长镜头。" },
    { "type": "image_url", "image_url": { "url": "https://your-cdn.example.com/boat.jpg" }, "role": "reference_image" },
    { "type": "video_url", "video_url": { "url": "https://your-cdn.example.com/water-motion.mp4" }, "role": "reference_video" },
    { "type": "audio_url", "audio_url": { "url": "https://your-cdn.example.com/ambient.mp3" }, "role": "reference_audio" }
  ],
  "resolution": "1080p",
  "duration": 20,
  "ratio": "adaptive"
}'
```

## 11. 图片生成（MiniMax-H3-Image）

### 11.1 创建任务

`POST https://metaso.cn/api/minimax/v2/image_generation`

支持文生图、单图编辑和多图参考编辑（最多 3 张参考图）。

| 参数 | 必填 | 说明 |
| --- | --- | --- |
| `model` | 否 | 默认 `MiniMax-H3-Image`；如传入必须为此值 |
| `prompt` | 是 | 1–2000 字符；多图参考时按 `images` 顺序用 `<Picture 1>`、`<Picture 2>`、`<Picture 3>` 引用 |
| `size` | 否 | 默认 `2560x1440`；`宽x高` 格式，总像素 655,360–20,000,000，宽高比 1:3–3:1 |
| `output_format` | 否 | `jpeg`、`jpg`、`png`、`webp`，默认 jpeg；传 `jpg` 时响应统一返回 `jpeg` |
| `output_compression` | 否 | 默认 95，范围 0–100；只对 jpeg / jpg / webp 生效，png 忽略 |
| `images` | 否 | 最多 3 项，每项 `{"image_url": "公网 URL / Base64 Data URI / mm_file://<file_id>"}`；单张 ≤ 30 MiB，宽高 256–5760 px，宽高比 0.4–2.5 |
| `enhance_prompt` | 否 | 默认 true；false 使用原始提示词 |

- `Idempotency-Key` 要求 UUID 格式，相同 UUID 重试必须保持参数完全一致，否则返回 409。
- 网页与 API 共用免费试用额度与生图并发名额（默认 UID 并发 4）；额度耗尽返回 402（`image_trial_exhausted`），并发满返回 429（`image_concurrency_limit`）。

文生图：

```bash
curl --request POST \
  --url "https://metaso.cn/api/minimax/v2/image_generation" \
  --header "Authorization: Bearer $METASO_API_KEY" \
  --header "Content-Type: application/json" \
  --data '{
  "model": "MiniMax-H3-Image",
  "prompt": "一只黄色纸船漂浮在湖面上，日落暖光，水彩插画。",
  "size": "5472x3072",
  "output_format": "jpeg",
  "output_compression": 95
}'
```

多图参考编辑：

```bash
curl --request POST \
  --url "https://metaso.cn/api/minimax/v2/image_generation" \
  --header "Authorization: Bearer $METASO_API_KEY" \
  --header "Content-Type: application/json" \
  --data '{
  "model": "MiniMax-H3-Image",
  "prompt": "保留 <Picture 1> 中纸船的形状，参考 <Picture 2> 的日落色调，把纸船放在湖面上。",
  "size": "2560x1440",
  "output_format": "webp",
  "output_compression": 95,
  "images": [
    { "image_url": "https://example.com/reference-1.png" },
    { "image_url": "mm_file://424010985738630" }
  ]
}'
```

创建成功返回 `{"task_id": "...", "output_format": "jpeg"}`。

常用尺寸（宽x高）：

| 宽高比 | 1K | 2K | 4K |
| --- | --- | --- | --- |
| 1:1 | 1024x1024 | 2048x2048 | 4096x4096 |
| 16:9 | 1376x768 | 2720x1536 | 5472x3072 |
| 9:16 | 768x1376 | 1536x2720 | 3072x5472 |
| 4:3 | 1184x896 | 2368x1760 | 4736x3552 |
| 3:4 | 896x1184 | 1760x2368 | 3552x4736 |
| 3:2 | 1248x832 | 2496x1664 | 5024x3360 |
| 2:3 | 832x1248 | 1664x2496 | 3360x5024 |
| 21:9 | 1568x672 | 3136x1344 | 6272x2688 |
| 3:1 | 1728x576 | 3552x1184 | 7104x2368 |
| 1:3 | 576x1728 | 1184x3552 | 2368x7104 |

输出面积低于 4,194,304 像素（2048×2048）时，上游默认先用同比例更大画布生成，再等比缩放到目标 `size`。

### 11.2 查询与下载

`GET https://metaso.cn/api/minimax/v2/query/image_generation/{taskId}`

- `task.status`：`queued` / `running` 继续轮询；`succeeded` 读取产物；`failed` 查看 `task.error_message`。
- 成功后：`task.content.url` 为带时效签名的原图下载链接（过期后重新查询刷新），`task.content.filename` 为建议文件名，`task.content.file_id` 可拼成 `mm_file://<file_id>` 直接作为视频生成的首帧或参考图。另返回 `task.enhanced_prompt`（启用增强时）与 `task.seed`。

```bash
curl --request GET \
  --url "https://metaso.cn/api/minimax/v2/query/image_generation/424010985738629" \
  --header "Authorization: Bearer $METASO_API_KEY"

curl --fail --location '<task.content.url>' --output '<task.content.filename>'
```

成功返回示例（节选）：

```json
{
  "task": {
    "id": "424010985738629",
    "model": "MiniMax-H3-Image",
    "status": "succeeded",
    "size": "5472x3072",
    "output_format": "jpeg",
    "content": {
      "file_id": "424010985738630",
      "filename": "MiniMax-H3-424010985738629.jpeg",
      "url": "https://metaso.cn/api/minimax/v1/files/424010985738630/content?expires=1785212346&signature=..."
    },
    "seed": 123456
  }
}
```

## 12. 兼容协议（Ark / 通用 / OpenAI / MCP）

已有火山方舟（Ark）、通用视频接口或 OpenAI Sora（New API / Sub2API）代码时，把 Base URL 指向秘塔并替换为 H3 API Key 即可。均使用 `Authorization: Bearer $METASO_API_KEY`。

| 协议 | 创建 | 查询 / 下载 | 说明 |
| --- | --- | --- | --- |
| 火山方舟 Ark 兼容 | `POST /api/v3/contents/generations/tasks` | `GET /api/v3/contents/generations/tasks/{id}` | 支持 MiniMax-H3、happywan 与全部 seedance-*；`content[]` 最多 71 项，须含且仅含 1 条非空 text；单张图片可省略 role（默认 first_frame），多张图须显式指定 role；创建返回 `{"id"}`，成功后返回 `content.video_url`；happywan / Seedance 额外支持 `seed` / `generate_audio` / `output_format` |
| 通用视频协议 | `POST /api/v1/video/generations` | `GET /api/v1/video/generations/{id}` 与 `/{id}/content` | 支持 MiniMax-H3、happywan 与全部 seedance-*；平铺 JSON：`model`、`prompt`、`duration`/`seconds`、`resolution`/`size`、`ratio`/`aspect_ratio`、`image`、`images[]`、`video_urls[]`、`audio_urls[]`；`images` 等是 URL 字符串数组，`images` 与单图字段 `image` 二选一；成功后返回 `metadata.url` |
| OpenAI Videos 兼容 | `POST /api/openai/v1/videos` | `GET /api/openai/v1/videos/{videoId}` 与 `/{videoId}/content`、`DELETE /{videoId}` | 支持 MiniMax-H3、happywan（尺寸 `480x832` / `832x480` / `720x1280` / `1280x720` / `1080x1920` / `1920x1080`，最多 50 张 `input_reference`）与 seedance-*；JSON 模式用 `input_reference.image_url`，multipart/form-data 模式可直接上传文件字段 `input_reference`；配套 `/api/openai/v1/files` 与 `/api/openai/v1/models`；完成状态为 `completed` |

- 通过某个协议创建的任务，要用同一协议的查询端点轮询。
- 三种兼容协议和 MCP 都不支持 `callback_url`；需要服务端推送时用 `/api/minimax/v2/video_generation`。

Ark 兼容：

```bash
curl --request POST \
  --url "https://metaso.cn/api/v3/contents/generations/tasks" \
  --header "Authorization: Bearer $METASO_API_KEY" \
  --header "Content-Type: application/json" \
  --data '{
  "model": "seedance-2.0",
  "content": [
    { "type": "text", "text": "清晨薄雾中的山谷铁路，一列蒸汽火车缓缓驶过。" },
    { "type": "image_url", "image_url": { "url": "https://your-cdn.example.com/first-frame.jpg" }, "role": "first_frame" }
  ],
  "resolution": "720p",
  "duration": 5,
  "ratio": "adaptive",
  "generate_audio": true
}'
```

通用协议：

```bash
curl --request POST \
  --url "https://metaso.cn/api/v1/video/generations" \
  --header "Authorization: Bearer $METASO_API_KEY" \
  --header "Content-Type: application/json" \
  --data '{
  "model": "MiniMax-H3",
  "prompt": "图片1中的角色在雨夜赛博朋克街头转身，动作参考视频1，音色参考音频1。",
  "duration": 5,
  "resolution": "768P",
  "aspect_ratio": "adaptive",
  "images": ["https://your-cdn.example.com/character.png"],
  "video_urls": ["https://your-cdn.example.com/motion-ref.mp4"],
  "audio_urls": ["https://your-cdn.example.com/voice-ref.mp3"]
}'
```

OpenAI 兼容：

```bash
curl --request POST \
  --url "https://metaso.cn/api/openai/v1/videos" \
  --header "Authorization: Bearer $METASO_API_KEY" \
  --header "Content-Type: application/json" \
  --data '{
  "model": "MiniMax-H3",
  "prompt": "一艘木质帆船驶入晨光微露的港湾，海鸥盘旋，电影感胶片色调。",
  "seconds": "5",
  "size": "1280x720",
  "input_reference": { "image_url": "https://your-cdn.example.com/harbor-first-frame.jpg" }
}'
# 轮询 GET /api/openai/v1/videos/{video_id}，完成后 GET /api/openai/v1/videos/{video_id}/content
```

MCP：`POST https://metaso.cn/api/mcp/video`，JSON-RPC 2.0，支持 `tools/list` 与 `tools/call`。工具包括 `generate_video`、`get_video_task`、`list_video_tasks`、`delete_video_task`、`get_video_credit_balance`，不支持 `callback_url`。

```bash
curl --request POST \
  --url "https://metaso.cn/api/mcp/video" \
  --header "Authorization: Bearer $METASO_API_KEY" \
  --header "Content-Type: application/json" \
  --data '{
  "jsonrpc": "2.0",
  "id": 2,
  "method": "tools/call",
  "params": {
    "name": "generate_video",
    "arguments": {
      "model": "MiniMax-H3",
      "content": [ { "type": "text", "text": "一只金色小猫在阳光窗台伸懒腰，胶片暖光，特写慢镜。" } ],
      "resolution": "768P",
      "duration": 5,
      "ratio": "16:9"
    }
  }
}'
```

## 13. 账户与计费查询

| 方法 | 路径 | 鉴权 | 说明 |
| --- | --- | --- | --- |
| GET | `/api/minimax/v2/credits/balance` | Bearer | 可用积分 `balance` 与赠送积分 `lecture_balance`；同一账号请串行查询，并发可能返回 429 |
| GET | `/api/minimax/v2/credits/transactions?page_num=1&page_size=20` | Bearer | 积分流水，`page_size` 1–100 |
| GET | `/api/minimax/v2/query/video_generation/{taskId}/usage` | Bearer | 单任务输入/输出/Context IR 积分拆分（`credits`、`context_ir`、`total_credits`） |
| GET | `/api/h3/prices` | 无需鉴权 | 实时公开价格表 |
| POST | `/api/minimax/v2/credits/estimate` | 可选登录态 | 提交前按模型、分辨率、时长和参考素材数量预估积分；示例字段：`model`、`taskType`、`resolution`、`outputVideoSeconds`、`inputVideoSeconds`、`inputImageCount`、`fastMode`、`contextIrEnabled` |

## 14. 错误响应

错误统一返回 `{"type": "error", "error": {"type", "code", "message", "http_code"}, "request_id"}`，排查问题时保留 `request_id`。

| HTTP | `error.type` | 常见原因 | 处理 |
| --- | --- | --- | --- |
| 400 | `bad_request_error` | 参数缺失、分辨率/时长超范围、URL 非法、首尾帧与音视频混用 | 修正参数，不要直接重试 |
| 401 | `authorized_error` | API Key 缺失或无效，或签名下载链接过期 | 检查 Key；下载链接过期重新查询任务 |
| 402 | `insufficient_balance_error` | 积分不足（1008）或生图免费额度耗尽（`image_trial_exhausted`） | 充值或开通权限 |
| 403 | `forbidden_error` | 来源 IP 不在白名单，或生图接口使用了非 API Key 凭证 | 检查白名单与凭证 |
| 404 | `not_found_error` | 任务不存在、不属于当前账号或超出 7 天查询窗口 | 核对 task_id 与协议端点 |
| 409 | `conflict_error` | 同一 `Idempotency-Key` 但参数已变更 | 重试保持原参数 |
| 422 | `unprocessable_entity_error` | 内容安全审核（1026）或文件体积超限 | 调整提示词/素材 |
| 429 | `rate_limit_error` | 限流（1002）或并发上限 | 指数退避重试 |
| 500 / 503 | `server_error` | 服务端临时异常或队列繁忙 | 带相同 `Idempotency-Key` 退避重试 |

## 15. 注意事项与官网不一致之处

- 轮询间隔：快速开始写「每隔 3–10 秒轮询」，任务状态机写「建议每 5–10 秒轮询一次」，两处表述不同。
- 参考视频大小：通用「素材输入与引用规范」表写视频单段 ≤ 50 MiB，HappyWan 章节写参考视频单文件 ≤ 200 MiB；两者不同，HappyWan 以其章节的限制为准。
- 提示词引用写法：通用规范写「图片1」，HappyWan 章节写「图1 / 视频1 / 音频1」。
- HappyWan 创建成功响应示例带 `base_resp`，其他模型的创建响应示例只有 `task_id`。
- 查询接口说明写可查询「视频生成、Context IR、再生成及 Seedance 任务」，未点名 HappyWan；但 HappyWan 章节说明复用同一查询接口。
- Ark 兼容示例对 `seedance-2.0` 在顶层传了 `generate_audio`，与「happywan / Seedance 额外支持 seed / generate_audio / output_format」的说明一致；原生 V2 接口中 `generate_audio` 参数说明写的是「仅 MiniMax-H3 视频生成支持」。
- 图片下载地址形如 `/api/minimax/v1/files/{file_id}/content`，只出现在查询结果示例中，官网未单独说明该接口。
