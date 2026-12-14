# 腾讯云 TokenHub / 混元 图片与视频生成 API

- 查阅日期：2026-12-14
- 覆盖能力：图片生成、视频生成
- 官方文档入口：<https://cloud.tencent.com/document/product/1823/135744>（TokenHub 图像生成模型调用概览）
- 说明：腾讯混元大模型、混元生视频等产品文档均提示相关功能逐步迁移至「大模型服务平台 TokenHub」，原平台停止新购。本文以 TokenHub 为主，旧平台接口简要列出。

## 1. 官方文档链接

| 内容 | 链接 |
| --- | --- |
| TokenHub API 使用说明 | <https://cloud.tencent.com/document/product/1823/130078> |
| TokenHub 图像生成模型调用概览 | <https://cloud.tencent.com/document/product/1823/135744> |
| TokenHub 视频生成模型调用概览 | <https://cloud.tencent.com/document/product/1823/135738> |
| Hy 生图调用指南 | <https://cloud.tencent.com/document/product/1823/135745> |
| Hy 生视频调用指南 | <https://cloud.tencent.com/document/product/1823/137202> |
| TokenHub 模型列表 | <https://cloud.tencent.com/document/product/1823/130051> |
| 旧平台：提交混元生图任务 | <https://cloud.tencent.com/document/product/1729/105969> |
| 旧平台：查询混元生图任务 | <https://cloud.tencent.com/document/product/1729/105970> |
| 旧平台：混元生视频 API 概览 | <https://cloud.tencent.com/document/product/1616/107795> |

## 2. 鉴权与域名（TokenHub）

- 广州（中国大陆）：`https://tokenhub.tencentmaas.com`；新加坡（全球）：`https://tokenhub-intl.tencentmaas.com`。备用域名 `tokenhub.tencentmaas.cn` / `tokenhub-intl.tencentmaas.cn`。
- 在 TokenHub 控制台获取 API Key，请求头 `Authorization: Bearer YOUR_API_KEY`。
- 需要在控制台「在线推理 - 视觉模型」处开启对应模型的后付费。
- `GET /v1/models` 可查询当前可调用的模型列表。

## 3. 模型列表（TokenHub）

### 3.1 图片模型

| 系列 | 模型 ID | 能力 | 接口类型 | 备注 |
| --- | --- | --- | --- | --- |
| 混元 | `hy-image-v3.5-preview` | 文生图 / 参考生图 / 多轮编辑 | 同步 | 最高 4K 输出 |
| 混元 | `hy-image-v3` | 文生图 / 参考生图 | 同步 | 官网标注 **2026-11-12 下线** |
| WAND | `wand-vega-image-lite`、`wand-vega-image-flash`、`wand-vega-image-pro` | 文生图 / 参考生图 | 异步 | 1K / 2K / 4K |
| Vidu | `vidu-image-q2` | 参考生图 / 文生图 / 图片编辑 | 异步 | 0～7 张参考图 |
| Seedream | `seedream-image-v5.5`、`seedream-image-v5.0-pro`、`seedream-image-v5.0-flash` | 参考生图 / 文生图 | 同步 | |
| Seedream | `seedream-image-v5.0-lite` | 参考生图 / 文生图 | 同步 | 官网标注 **2026-11-24 下线** |
| Kling | `kling-image-v4`、`kling-image-v4-long`、`kling-image-v3`、`kling-image-o1`、`kling-image-v3-omni` | 文生图 / 图生图等 | 异步 | |
| HiDream | `hidream-image-o1-1.5`、`hidream-image-o1-1.5-edit` | 文生图 / 图片编辑 | 同步 | 原生 2K |
| MiniMax | `minimax-image-h3`、`minimax-image-h3-highspeed` | 文生图 / 图片编辑 | 同步 | OpenAI Images 风格协议 |

### 3.2 视频模型

| 系列 | 模型 ID | 能力 |
| --- | --- | --- |
| 混元 | `hy-video-v1.5` | 文生 / 图生，5 秒，720p |
| WAND | `wand-vega-video-1.0-lite` | 文生 / 首尾帧 / 参考生，4～15 秒，768P～4K |
| WAND 工具 | `wand-vega-previs-1.0-pro`、`wand-vega-previs-1.0-flash`、`wand-vega-previs-1.0-lite` | 白模预演视频 |
| WAND 动效 | `wand-vega-motion-1.0-lite` | 动效视频 / 课件讲解，0.5～45 分钟 |
| PixVerse | `pixverse-video-v6.0-max`、`pixverse-video-v6.0`、`pixverse-video-c1`、`pixverse-video-v5.6` | 文生 / 图生 / 首尾帧 / 参考生 |
| Kling | `kling-video-effects`、`kling-video-v4-flash`、`kling-video-v4`、`kling-video-v3`、`kling-video-v3-omni`、`kling-video-v3-turbo`、`kling-video-o1`、`kling-video-v2.6`、`kling-video-v2.5-turbo`、`kling-video-motion-control-v3.0`、`kling-video-motion-control-v2.6` | 文生 / 图生 / 全能 / 特效 / 动作控制 |
| Vidu | `vidu-video-q4-preview`、`vidu-video-q3-turbo`、`vidu-video-q3-pro`、`vidu-video-q3`、`vidu-video-q2`、`vidu-video-q2-pro`、`vidu-video-q2-turbo` | 文生 / 图生 / 参考生 / 首尾帧 |
| MAGI | `magi-video-v2` | 文生 / 多模态参考，4～30 秒，1080p |
| MiniMax | `minimax-video-h3`、`minimax-video-h3-highspeed`、`minimax-video-h3-lite`、`minimax-video-h3-max`、`minimax-video-v2.3`、`minimax-video-v2.3-fast` | 文生 / 图生 / 多模态参考 |
| 优图 YT | `yt-video-humanactor` | 人像驱动 |

## 4. 图片生成（混元 Hy-Image）

两个模型均为同步调用，一次请求直接返回结果。

| 模型 | 接口 |
| --- | --- |
| `hy-image-v3.5-preview` | `POST https://tokenhub.tencentmaas.com/v1/wand/hunyuan-image/v35-generation`（Chat/Messages 协议，`messages` 输入） |
| `hy-image-v3`（官网标注 2026-11-12 下线） | `POST https://tokenhub.tencentmaas.com/v1/wand/hunyuan-image/v3-generation` |

Hy-Image-3.5-preview 调用用例（官方示例）：

```bash
curl -X POST 'https://tokenhub.tencentmaas.com/v1/wand/hunyuan-image/v35-generation' \
  -H 'Authorization: Bearer YOUR_API_KEY' \
  -H 'Content-Type: application/json' \
  -d '{
  "model": "hy-image-v3.5-preview",
  "size": "4096x4096",
  "messages": [
    {
      "role": "user",
      "content": [
        { "type": "text", "text": "画一只在沙滩上奔跑的金毛犬，傍晚的暖色光" }
      ]
    }
  ]
}'
```

参考生图时在 `content` 数组中加入 `{ "type": "image_url", "image_url": { "url": "https://your-domain/dog.png" } }`。

Hy-Image-3.0 调用用例（官方示例）：

```bash
curl -X POST 'https://tokenhub.tencentmaas.com/v1/wand/hunyuan-image/v3-generation' \
  -H 'Authorization: Bearer YOUR_API_KEY' \
  -H 'Content-Type: application/json' \
  -d '{
  "model": "hy-image-v3",
  "prompt": "一只橙色小猫在窗台上看向镜头",
  "size": "1024x1024"
}'
```

返回与取回：

- `hy-image-v3`：`data[n].url`。
- `hy-image-v3.5-preview`：`choices[0].delta.image.url` 为最终交付图；多轮编辑可保存 `assembled_history[].content[].image_url.url`。
- 均为临时签名 URL，有效期 12 小时；带鉴权校验，浏览器地址栏直接访问可能被拒绝，建议用 `curl -o` 下载。

## 5. 视频生成（混元 Hy-Video）

| 步骤 | 方法与地址 |
| --- | --- |
| 提交任务（异步） | `POST https://tokenhub.tencentmaas.com/v1/wand/hunyuan-video/generation` |
| 查询任务 | `GET https://tokenhub.tencentmaas.com/v1/wand/hunyuan-video/tasks/{task_id}` |

主要参数：

| 参数 | 说明 |
| --- | --- |
| `model` | 必选，`hy-video-v1.5` |
| `prompt` | 文生视频必选；图生视频可选（用于描述图片中主体的运动） |
| `negative_prompt` | 负向提示词 |
| `image` / `image_url` | 二选一；携带即为图生视频。jpg/jpeg/png，≤10MB |
| `n` | 输出视频数量 |
| `duration` | 当前版本固定 5 秒 |
| `aspect_ratio` | 仅文生视频有效：16:9 / 9:16 / 1:1 / 4:3 / 3:4 |
| `resolution` | 当前版本固定 720p |
| `revise`、`moderation`、`seed` | 提示词改写、内容审核、随机种子 |
| `footnote` | 自定义水印，≤16 字符 |

```bash
curl -X POST 'https://tokenhub.tencentmaas.com/v1/wand/hunyuan-video/generation' \
  -H 'Authorization: Bearer YOUR_API_KEY' \
  -H 'Content-Type: application/json' \
  -d '{
  "model": "hy-video-v1.5",
  "prompt": "一只小狗在草地上奔跑，阳光明媚",
  "negative_prompt": "模糊、变形",
  "aspect_ratio": "16:9"
}'
```

提交成功返回 `task_id`、`created`、`request_id`。

```bash
curl -X GET 'https://tokenhub.tencentmaas.com/v1/wand/hunyuan-video/tasks/YOUR_TASK_ID' \
  -H 'Authorization: Bearer YOUR_API_KEY'
```

视频生成约需数分钟，建议每 3～5 秒轮询一次；`status = succeeded` 后从 `videos[].url` 获取视频地址。

## 6. 旧平台接口（简要）

- 混元生图（产品 1729）：域名 `hunyuan.tencentcloudapi.com`，腾讯云 API 3.0 签名（SecretId / SecretKey）。`SubmitHunyuanImageJob`（Version `2023-09-01`，地域 `ap-guangzhou`）提交异步任务返回 `JobId`，再调用查询接口获取结果。参数包括 `Prompt`、`NegativePrompt`、`Style`、`Resolution`、`Num`（1～4）、`ContentImage` 等。另有多轮对话生图、文生图轻量版接口。
- 混元生视频（产品 1616）：域名 `vclm.tencentcloudapi.com`，腾讯云 API 3.0 签名。包括 `SubmitHunyuanToVideoJob` / 查询、图生视频通用能力、视频特效、人像驱动、图片唱演，以及第三方 Vidu / Kling 生视频任务接口。
- 旧平台文档提示原平台停止新购，新接入建议使用 TokenHub。

## 7. 注意事项

- 腾讯云文档从研究环境访问时返回了验证页，本文内容来自 2026-12-14 在用户电脑上取得的官方 Markdown 文档。
- 第三方系列（Kling、Vidu、MiniMax、Seedream 等）在 TokenHub 上的接口路径与参数与原厂不同，使用前请查看对应调用指南。
