# 阿里云 百炼（DashScope / 通义万相 Wan、千问 Qwen-Image）图片与视频生成 API

- 查阅日期：2026-12-14
- 覆盖能力：图片生成与编辑、视频生成与编辑
- 官方文档入口：<https://help.aliyun.com/zh/model-studio/>

## 1. 官方文档链接

| 内容 | 链接 |
| --- | --- |
| 图像生成与编辑模型选择 | <https://help.aliyun.com/zh/model-studio/image-model> |
| 视频生成与编辑模型选择 | <https://help.aliyun.com/zh/model-studio/video-generate-edit-model> |
| Base URL | <https://help.aliyun.com/zh/model-studio/base-url> |
| 获取 API Key | <https://help.aliyun.com/zh/model-studio/get-api-key> |
| 千问图像生成与编辑 API | <https://help.aliyun.com/zh/model-studio/qwen-image-generation-and-editing-api-reference> |
| 万相图像生成与编辑 API | <https://help.aliyun.com/zh/model-studio/wan-image-generation-and-editing-api-reference> |
| Z-Image API | <https://help.aliyun.com/zh/model-studio/z-image-api-reference> |
| 文生图 V2 API | <https://help.aliyun.com/zh/model-studio/text-to-image-v2-api-reference> |
| HappyWan 视频生成 API | <https://help.aliyun.com/zh/model-studio/happywan-video-generation-api-reference> |
| Wan 3.0 视频生成 API | <https://help.aliyun.com/zh/model-studio/wan3-video-generation-api-reference> |
| 文生视频 API | <https://help.aliyun.com/zh/model-studio/text-to-video-api-reference> |
| 图生视频 API | <https://help.aliyun.com/zh/model-studio/image-to-video-general-api-reference> |
| 万相视频编辑 API | <https://help.aliyun.com/zh/model-studio/wan-video-editing-api-reference> |
| HappyHorse 文生 / 图生 / 参考生 / 视频编辑 API | <https://help.aliyun.com/zh/model-studio/happyhorse-text-to-video-api-reference> 等 |
| 管理异步任务 | <https://help.aliyun.com/zh/model-studio/manage-asynchronous-tasks> |

## 2. 鉴权与域名

- 请求头：`Authorization: Bearer $DASHSCOPE_API_KEY`。
- Base URL 必须与同一计费方案、同一地域的 API Key 配套使用，否则报 401；各地域 API Key 相互独立。
- 推荐业务空间专属域名（北京地域）：`https://{WorkspaceId}.cn-beijing.maas.aliyuncs.com/api/v1`（DashScope 原生）。
- 原 DashScope 域名 `https://dashscope.aliyuncs.com/api/v1` 当前可继续使用，官网建议迁移到业务空间专属域名。
- HappyWan 系列模型仅支持业务空间专属域名，不支持 `dashscope.aliyuncs.com`。

## 3. 模型列表

### 3.1 图片模型（官网「图像生成与编辑模型选择」，推荐模型在前）

| 模型 ID | 系列 | 文生图 | 编辑 | 最大输出数 | 最大分辨率 |
| --- | --- | --- | --- | --- | --- |
| `qwen-image-3.0-pro` | Qwen Image（推荐） | 支持 | 支持 | 6 | 2048x2048 |
| `qwen-image-3.0` | Qwen Image（推荐） | 支持 | 支持 | 6 | 2048x2048 |
| `wan2.7-image-pro` | Wan（推荐） | 支持 | 支持 | 4（连续 12） | 4096x4096（文生图）/ 2048x2048（编辑） |
| `wan2.7-image` | Wan（推荐） | 支持 | 支持 | 4（连续 12） | 2048x2048 |
| `z-image-turbo` | Z-Image（推荐） | 支持 | 不支持 | 1 | 2048x2048 |
| `wan2.6-t2i` | Wan | 支持 | 支持 | 4 | 1440x1440 |
| `wan2.6-image` | Wan | 支持 | 支持 | 4 | 1440x1440 |
| `wan2.5-t2i-preview` | Wan | 支持 | 不支持 | 4 | 1440x1440 |
| `wan2.5-i2i-preview` | Wan | 不支持 | 支持 | 4 | 1280x1280 |
| `wan2.2-t2i-plus` | Wan | 支持 | 不支持 | 4 | 1440x1440 |
| `wan2.2-t2i-flash` | Wan | 支持 | 不支持 | 4 | 1440x1440 |
| `wan2.1-t2i-plus` | Wan | 支持 | 不支持 | 4 | 1440x1440 |
| `wan2.1-t2i-turbo` | Wan | 支持 | 不支持 | 4 | 1440x1440 |
| `wanx2.1-imageedit` | Wan（Legacy，仅支持北京地域） | 不支持 | 支持 | 1 | 1024x1024 |
| `qwen-image-2.0-pro` 及快照 `qwen-image-2.0-pro-2026-06-22`、`qwen-image-2.0-pro-2026-04-22`、`qwen-image-2.0-pro-2026-03-03` | Qwen Image | 支持 | 支持 | 6 | 2048x2048 |
| `qwen-image-2.0` 及快照 `qwen-image-2.0-2026-03-03` | Qwen Image | 支持 | 支持 | 6 | 2048x2048 |

> 官网页面之间不一致：千问图像生成与编辑 API 参考页列出的可用模型为 `qwen-image-3.0-pro`、`qwen-image-3.0`、`qwen-image-2.1-pro`、`qwen-image-2.1-turbo`，而模型选择页列出的是 `qwen-image-2.0` 系列，未列出 2.1 系列。使用前请以控制台模型广场为准。

### 3.2 视频模型（官网「视频生成与编辑模型选择」）

| 模型 ID | 类型 / 能力 | 输出规格 |
| --- | --- | --- |
| `happywan` | 全能参考：文生视频、首帧/尾帧/首尾帧、参考生视频、视频编辑、视频延长 | 480P/720P/1080P，最长 45 秒 |
| `happywan-prime` | 同上，优速版 | 同上 |
| `happywan-prime-us` | 同上，美国（弗吉尼亚）部署 | 同上 |
| `happyhorse-1.1-t2v` | 文生视频，有声 | 480P/720P/1080P，3-15 秒，24 fps |
| `happyhorse-1.1-i2v` | 首帧生视频，有声 | 同上 |
| `happyhorse-1.1-r2v` | 参考生视频，有声 | 同上 |
| `happyhorse-1.0-t2v` / `happyhorse-1.0-i2v` / `happyhorse-1.0-r2v` / `happyhorse-1.0-video-edit` | 文生 / 首帧 / 参考生 / 视频编辑 | 720P/1080P，3-15 秒 |
| `wan3.0-video` | 全能参考：文生、首帧/首尾帧、全能参考、有声、声音开关、智能时长 | 480P/720P/1080P，2-30 秒，30 fps |
| `wan3.0-video-prime` | 同上 | 同上 |
| `wan2.7-t2v`（及 `wan2.7-t2v-2026-06-12`、`wan2.7-t2v-2026-04-25`） | 文生视频 | 720P/1080P，2-15 秒 |
| `wan2.7-i2v`（及 `wan2.7-i2v-2026-04-25`） | 图生视频：首帧、首尾帧、续写、音频驱动 | 720P/1080P，2-15 秒 |
| `wan2.7-r2v-2026-06-12` | 视频引用 / 参考生 | 720P/1080P，2-10 秒 |
| `wan2.7-videoedit` | 视频编辑、特效复刻、运镜复刻 | 720P/1080P，最长 10 秒 |
| `wan2.6-t2v` / `wan2.6-i2v` / `wan2.6-i2v-flash` | 文生 / 图生视频 | 720P/1080P，2-15 秒 |
| `wan2.6-r2v` / `wan2.6-r2v-flash` | 视频引用 | 720P/1080P，2-10 秒 |
| `wan2.5-t2v-preview` / `wan2.5-i2v-preview` | 文生 / 图生视频，音频同步 | 480P/720P/1080P，5 或 10 秒 |
| `wan2.2-t2v-plus` / `wan2.2-i2v-plus` / `wan2.2-i2v-flash` / `wan2.2-kf2v-flash` | 文生 / 图生 / 首尾帧，无音频 | 5 秒 |
| `wan2.2-animate-move` / `wan2.2-animate-mix` | 角色动画（动作迁移）/ 视频换人 | 720P，2-30 秒 |
| `wan2.1-t2v-plus` / `wan2.1-t2v-turbo` / `wan2.1-i2v-plus` / `wan2.1-i2v-turbo` / `wan2.1-kf2v-plus` / `wan2.1-vace-plus` | 旧系列（官网标注「推荐使用 Wan 2.7」），无音频 | 5 秒左右 |

百炼还托管第三方视频 / 图片模型（可灵 Kling、Vidu、MiniMax、PixVerse）的 API，调用方式见百炼对应 API 参考页，本文不展开。

## 4. 图片生成

### 4.1 调用方式（以千问图像为例）

| 方式 | 方法与地址 | 说明 |
| --- | --- | --- |
| DashScope 同步（推荐，功能最完整） | `POST https://{WorkspaceId}.cn-beijing.maas.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation` | 同步返回 |
| DashScope 异步 | `POST https://{WorkspaceId}.cn-beijing.maas.aliyuncs.com/api/v1/services/aigc/image-generation/generation`，请求头 `X-DashScope-Async: enable` | 提交后用 `task_id` 轮询 `GET .../api/v1/tasks/{task_id}` |
| OpenAI 兼容（同步、非流式） | `POST https://{WorkspaceId}.cn-beijing.maas.aliyuncs.com/compatible-mode/v1/images/generations` | 图生图通过扩展字段 `image`，不使用 `/images/edits` |

万相、Z-Image 图片模型使用 DashScope 原生接口，具体端点以各自 API 参考为准（万相部分模型为异步）。

### 4.2 主要请求参数（DashScope 同步）

| 参数 | 说明 |
| --- | --- |
| `model` | 必选 |
| `input.messages` | 必选，仅支持单轮，一个 `role: user` 对象；`content` 中文生图为 `{"text": ...}`，图生图再加 `{"image": ...}`（3.0 系列 1～3 张，2.1 系列 1～10 张） |
| `parameters.n` | 输出数量 1～6，默认 1 |
| `parameters.size` | `宽*高`，如 `1024*1024`（DashScope 用 `*`；OpenAI 兼容模式用 `x`） |
| `parameters.negative_prompt` | 反向提示词，仅 qwen-image-3.0 系列支持 |
| `parameters.seed` | 随机种子 `[0, 2147483647]` |
| `parameters.prompt_extend` | 提示词智能改写，默认 `true` |
| `parameters.prompt_extend_mode` | `direct` 或 `agent`（agent 仅文生图） |
| `parameters.enable_thinking` | 思考模式，默认 `true` |
| `parameters.watermark` | 默认 `false` |

### 4.3 调用用例

```bash
# DashScope 同步文生图
curl --location 'https://{WorkspaceId}.cn-beijing.maas.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation' \
  --header 'Content-Type: application/json' \
  --header "Authorization: Bearer $DASHSCOPE_API_KEY" \
  --data '{
    "model": "qwen-image-3.0-pro",
    "input": {
        "messages": [
            {"role": "user", "content": [{"text": "儿童绘本风格，一只戴草帽的小猫在向日葵田里玩耍"}]}
        ]
    },
    "parameters": {"size": "1024*1024", "n": 1, "prompt_extend": true}
  }'
```

```bash
# OpenAI 兼容文生图
curl --location 'https://{WorkspaceId}.cn-beijing.maas.aliyuncs.com/compatible-mode/v1/images/generations' \
  --header 'Content-Type: application/json' \
  --header "Authorization: Bearer $DASHSCOPE_API_KEY" \
  --data '{"model": "qwen-image-3.0-pro", "prompt": "儿童绘本风格的小兔子", "size": "1024x1024", "n": 1}'
```

### 4.4 返回结果

- DashScope 同步：图片地址在 `output.choices[].message.content[].image`。
- OpenAI 兼容：图片地址在 `data[].url`，或 `response_format=b64_json` 时在 `data[].b64_json`。
- 图像 URL 有效期 24 小时，请及时下载保存；异步任务数据同样仅保留 24 小时。

## 5. 视频生成

### 5.1 调用方式

| 步骤 | 方法与地址 |
| --- | --- |
| 创建任务（仅异步） | `POST https://{WorkspaceId}.cn-beijing.maas.aliyuncs.com/api/v1/services/aigc/video-generation/video-synthesis`，必须带 `X-DashScope-Async: enable`（缺少时报错 “current user api does not support synchronous calls”） |
| 查询任务 | `GET https://{WorkspaceId}.cn-beijing.maas.aliyuncs.com/api/v1/tasks/{task_id}` |

### 5.2 主要请求参数（HappyWan）

| 参数 | 说明 |
| --- | --- |
| `model` | `happywan`、`happywan-prime`、`happywan-prime-us` |
| `input.prompt` | 文本提示词，不超过 25000 字符；与 `media` 必填其一 |
| `input.media` | 素材数组，元素含 `type` 与 `url`。`type`：`first_frame`、`last_frame`、`reference_image`（最多 50 张）、`reference_video`（最多 10 段，总时长 ≤ 45 秒）、`reference_audio`（最多 10 段） |
| `parameters.reference_task_type` | `auto`（默认）、`reference`、`edit`（`ratio` 须 `adaptive`、`duration` 须 `-1`）、`extend` |
| `parameters.resolution` | `1080P`（默认）、`720P`、`480P` |
| `parameters.ratio` | 默认 `adaptive`；`21:9`、`16:9`、`4:3`、`1:1`、`3:4`、`9:16` |
| `parameters.duration` | 默认 `-1`（智能时长）；指定时为 [2, 45] 的整数 |
| `parameters.audio` | 默认 `true` |
| `parameters.return_last_frame` | 默认 `false` |
| `parameters.output_format` | `mp4`（默认）或 `mov` |
| `parameters.watermark` | 默认 `false` |

其他 Wan 系列视频模型的请求结构相同（`model` + `input` + `parameters`），但 `input` 字段（如 `img_url`、`first_frame_url`）和参数取值不同，以对应 API 参考为准。

### 5.3 调用用例（官方示例）

```bash
curl --location 'https://{WorkspaceId}.cn-beijing.maas.aliyuncs.com/api/v1/services/aigc/video-generation/video-synthesis' \
    -H 'X-DashScope-Async: enable' \
    -H "Authorization: Bearer $DASHSCOPE_API_KEY" \
    -H 'Content-Type: application/json' \
    -d '{
    "model": "happywan-prime",
    "input": {
        "prompt": "一只小猫在月光下的屋顶上奔跑，城市的霓虹灯在远处闪烁，电影级画质，流畅运镜。"
    },
    "parameters": {
        "reference_task_type": "auto",
        "resolution": "720P",
        "ratio": "adaptive",
        "duration": 5,
        "audio": true
    }
}'
```

创建成功响应：

```json
{
    "output": {
        "task_status": "PENDING",
        "task_id": "0385dc79-5ff8-4d82-bcb6-xxxxxx"
    },
    "request_id": "4909100c-7b5a-9f92-bfe5-xxxxxx"
}
```

```bash
# 查询任务
curl -X GET 'https://{WorkspaceId}.cn-beijing.maas.aliyuncs.com/api/v1/tasks/YOUR_TASK_ID' \
  -H "Authorization: Bearer $DASHSCOPE_API_KEY"
```

### 5.4 返回与取回

- `task_status`：`PENDING`、`RUNNING`、`SUCCEEDED`、`FAILED`、`CANCELED`、`UNKNOWN`。
- 成功后返回视频链接，有效期 24 小时；`task_id` 查询有效期 24 小时。请及时下载并转存。

## 6. 注意事项

- help.aliyun.com 从部分网络环境无法直接访问；本文内容来自 2026-12-14 在用户电脑上取得的官方页面。
- 千问图像模型列表在不同官方页面不一致（见 3.1 说明）。
- 异步接口必须带 `X-DashScope-Async: enable`。
