# Research

## 原始需求（用户原文）

> 获取这几个站点主要的一下数据，做类似的图表展示出来，用 echart，放到 star500Plugin 中，采用 star500Plugin 美化的样式风格，先写 openspec

> 数据可以放到 docs 中

> 通过 api 可以拉取Artificial Analysis，我已经授权了

## 采集结果

抓取时间为 2026-12-27 14:41:58 至 14:42:41（北京时间，UTC+8）。Artificial Analysis 于 2026-12-27 14:50:44（北京时间）改用免费档 API 重新拉取。完整数据见 [docs/model-leaderboards-2026-12-27.md](../../../docs/model-leaderboards-2026-12-27.md) 和 [CSV](../../../docs/model-leaderboards-2026-12-27.csv)。主 CSV 共 700 条、72 个榜单，覆盖 18 个中文领域分类。另有 [Hugging Face 基准索引](../../../docs/model-leaderboards-hf-benchmarks-2026-12-27.csv)，共 66 个基准。

| 来源 | 排名依据 | 榜单数 | CSV 条数 |
| --- | --- | --- | --- |
| Hugging Face 基准榜 | 评测 | 17 | 150 |
| Hugging Face 模型库 | 下载、点赞、趋势 | 12 | 150 |
| LMArena | 用户投票、实际会话评测 | 14 | 140 |
| Artificial Analysis | 评测 | 7 | 80 |
| OpenRouter | 用量、用量增长、消费占比 | 18 | 140 |
| GitHub 快照 | 用户投票、实际会话评测 | 4 | 40 |

## 各来源的读取方式

| 来源 | 实际读取方式 | 原始字段 | 领域信息 |
| --- | --- | --- | --- |
| Hugging Face 基准榜 | 第三方 QuantID 索引提供 66 个基准的领域分组；选取 17 个基准读取 `https://huggingface.co/api/datasets/<id>/leaderboard` | `rank`、`modelId`、`value`、`verified`、`lower_is_better` | 智能体、视觉与视频、科学与知识、文档与 OCR、编程、法律与金融、数学、语音、检索与向量、机器人 |
| Hugging Face 模型库 | `https://huggingface.co/api/models`，分别按 `downloads`、`likes`、`trendingScore` 排序，并按 9 个 `pipeline_tag` 查询 | `id`、`downloads`、`likes`、`trendingScore`、`pipeline_tag`、`tags` | 文本生成、图文理解、文生图、文生视频、语音识别、语音合成、向量、图像分类、机器人 |
| LMArena | Hugging Face 官方数据集 `lmarena-ai/leaderboard-dataset`，通过 datasets-server 读取 `latest` | `model_name`、`organization`、`rating`、`rating_lower`、`rating_upper`、`vote_count`、`rank`、`category`、`leaderboard_publish_date` | 文本、网页开发、视觉、文生图、图像编辑、文生视频、文档、搜索、智能体；文本下的数学、编程、创意写作、专家、中文 |
| Artificial Analysis | 免费档 API `https://artificialanalysis.ai/api/v2/language/models/free`，请求头 `x-api-key` | `evaluations` 中的综合智能指数和六个能力指数、`pricing`、`artificial_analysis_intelligence_index_cost`、`release_date` | 综合智能指数 v5.1，以及经济学、工程、金融与会计、医疗健康、法律、战略与运营能力指数 |
| OpenRouter | `https://openrouter.ai/rankings` 及 `image`、`embeddings`、`rerank`、`video`、`speech`、`transcription` 子页 | 页面排名、模型、组织、用量、变化；内嵌任务消费占比 | 文本、图像、向量、重排、视频、语音合成、语音转写，以及 8 类任务 |
| GitHub 快照 | `AmigaMeow/llm-leaderboard-data` 的 `data/latest.json` 和 `data/history/2026-12-20.json` | `arena_score`、`agent_score`、`license`、`open_weights`、`price_in`、`price_out`、`context_length` | 文本 Arena、开放权重、智能体 |

## 各榜单第一名

下表只列出每个已收录榜单的第一名。不同行的分数不能直接比较。

| 来源 | 榜单 | 领域 | 排名依据 | 第一名 | 数值 |
| --- | --- | --- | --- | --- | --- |
| Hugging Face 基准榜 | terminal-bench-2.1 | 智能体 | 评测 | PCL-RSI-lab/Seshat-agent-pro | 93.3 |
| Hugging Face 基准榜 | IFBench_test | 智能体 | 评测 | Qwen/Qwen3.8-2.4T-A95B | 82.8 |
| Hugging Face 基准榜 | MMMU_Pro | 视觉与视频 | 评测 | moonshotai/Kimi-K3.1-Pro | 90 |
| Hugging Face 基准榜 | Video-MME-v2 | 视觉与视频 | 评测 | MiniMaxAI/MiniMax-M3 | 85.4 |
| Hugging Face 基准榜 | MMLU-Pro | 科学与知识 | 评测 | internlm/Intern-S2-Preview-397B | 89.75 |
| Hugging Face 基准榜 | gpqa | 科学与知识 | 评测 | Jibay-Ai/Jibay_6 | 100 |
| Hugging Face 基准榜 | hle | 科学与知识 | 评测 | moonshotai/Kimi-K3.1-Pro | 70 |
| Hugging Face 基准榜 | olmOCR-bench | 文档与 OCR | 评测 | SoMarkAI/OXR-1.0 | 87.84 |
| Hugging Face 基准榜 | SWE-bench_Verified | 编程 | 评测 | ornith-ai/Ornith-1.5-397B | 86 |
| Hugging Face 基准榜 | SWE-bench_Pro | 编程 | 评测 | thinkingmachines/Inkling-2-Small | 97.7 |
| Hugging Face 基准榜 | finance_agent | 法律与金融 | 评测 | deepseek-ai/DeepSeek-V4.1-Flash | 65.428 |
| Hugging Face 基准榜 | LEXam | 法律与金融 | 评测 | FINAL-Bench/Darwin-760B-RSI | 71.84 |
| Hugging Face 基准榜 | aime_2026 | 数学 | 评测 | deepseek-ai/DeepSeek-V4.1-Flash | 100 |
| Hugging Face 基准榜 | gsm8k | 数学 | 评测 | Jibay-Ai/Jibay_6 | 100 |
| Hugging Face 基准榜 | open-asr-leaderboard | 语音 | 评测 | Edge0/ARK-ASR-3B | 4.76 |
| Hugging Face 基准榜 | BRIGHT | 检索与向量 | 评测 | FINAL-Bench/Darwin-BRIGHT-Retriever | 0.307 |
| Hugging Face 基准榜 | vlabench_primitive_ft_lerobot_video | 机器人 | 评测 | nvidia/GR00T-N1-2B | 39.7 |
| Hugging Face 模型库 | 全站下载量 | 综合 | 下载 | sentence-transformers/all-MiniLM-L6-v2 | 135492131 次 |
| Hugging Face 模型库 | 全站点赞 | 综合 | 点赞 | Qwen/Qwen3.8-27B | 21638 次 |
| Hugging Face 模型库 | 全站趋势 | 综合 | 趋势 | meta-models/Muse-Glimmer-1.5-30B | 899 趋势分 |
| Hugging Face 模型库 | text-generation 下载量 | 文本生成 | 下载 | openai-community/gpt2 | 26549700 次 |
| Hugging Face 模型库 | image-text-to-text 下载量 | 视觉与视频 | 下载 | unsloth/Qwen4-35B-A3B-GGUF | 45416287 次 |
| Hugging Face 模型库 | text-to-image 下载量 | 图像生成与编辑 | 下载 | Comfy-Org/Qwen-Image-2.1 | 11231046 次 |
| Hugging Face 模型库 | text-to-video 下载量 | 视觉与视频 | 下载 | QuantStack/Wan2.2-TI2V-5B-GGUF | 1059170 次 |
| Hugging Face 模型库 | automatic-speech-recognition 下载量 | 语音 | 下载 | argmaxinc/whisperkit-coreml | 103499728 次 |
| Hugging Face 模型库 | text-to-speech 下载量 | 语音 | 下载 | hexgrad/Kokoro-82M | 13900526 次 |
| Hugging Face 模型库 | feature-extraction 下载量 | 检索与向量 | 下载 | BAAI/bge-small-en-v1.5 | 36275246 次 |
| Hugging Face 模型库 | image-classification 下载量 | 视觉与视频 | 下载 | timm/tf_efficientnetv2_s.in21k_ft_in1k | 8941596 次 |
| Hugging Face 模型库 | robotics 下载量 | 机器人 | 下载 | bageldotcom/worlddit | 759042 次 |
| LMArena | 文本综合 | 文本生成 | 用户投票 | GPT-6.3 Astra (Max) | 1547.51 Arena 分 |
| LMArena | 网页开发 | 编程 | 用户投票 | GPT-6.3 Astra (Max) | 1938.4 Arena 分 |
| LMArena | 视觉理解 | 视觉与视频 | 用户投票 | GPT-6.3 Astra (Max) | 1379.82 Arena 分 |
| LMArena | 文生图 | 图像生成与编辑 | 用户投票 | GPT-Image-2.5 Sunburst | 1428.46 Arena 分 |
| LMArena | 图像编辑 | 图像生成与编辑 | 用户投票 | GPT-Image-2.5 Sunburst | 1518.41 Arena 分 |
| LMArena | 文生视频 | 视觉与视频 | 用户投票 | Muse Video 2 | 1611.73 Arena 分 |
| LMArena | 文档 | 文档与 OCR | 用户投票 | GPT-6.3 Astra (Max) | 1585.46 Arena 分 |
| LMArena | 搜索 | 检索与向量 | 用户投票 | Amazon-Web-Search-Agent | 1266.29 Arena 分 |
| LMArena | 智能体 | 智能体 | 实际会话评测 | Claude Fable 5.2 (Max) | 34.93 % |
| LMArena | 文本·数学 | 数学 | 用户投票 | GPT-6.3 Astra (Max) | 1578.41 Arena 分 |
| LMArena | 文本·编程 | 编程 | 用户投票 | GPT-6.3 Astra (Max) | 1569.1 Arena 分 |
| LMArena | 文本·创意写作 | 创意写作 | 用户投票 | Gemini 4 Carbon (High) | 1560.72 Arena 分 |
| LMArena | 文本·专家 | 科学与知识 | 用户投票 | GPT-6.3 Astra (Max) | 1578.89 Arena 分 |
| LMArena | 文本·中文 | 文本生成 | 用户投票 | Gemini 4 Argon (High) | 1608.72 Arena 分 |
| Artificial Analysis | 综合智能指数 v5.1 | 综合 | 评测 | Claude Opus 5.6 (Max, Default Fallback) | 65 指数 |
| Artificial Analysis | 经济学能力指数 | 经济 | 评测 | Claude Fable 5.2 (Max, Default Fallback)、Claude Opus 5.6 (Max, Default Fallback) | 69 指数 |
| Artificial Analysis | 工程能力指数 | 工程 | 评测 | Claude Opus 5.6 (Max, Default Fallback) | 70 指数 |
| Artificial Analysis | 金融与会计能力指数 | 法律与金融 | 评测 | Claude Opus 5.6 (Max, Default Fallback) | 70 指数 |
| Artificial Analysis | 医疗健康能力指数 | 医疗 | 评测 | Claude Opus 5.6 (Max, Default Fallback) | 70 指数 |
| Artificial Analysis | 法律能力指数 | 法律与金融 | 评测 | Claude Opus 5.6 (Max, Default Fallback) | 69 指数 |
| Artificial Analysis | 战略与运营能力指数 | 综合 | 评测 | Claude Opus 5.6 (Max, Default Fallback) | 74 指数 |
| OpenRouter | 文本·近 7 天 | 文本生成 | 用量 | DeepSeek V4.1 Flash 1214 | 110000000000000 tokens |
| OpenRouter | 文本·近 24 小时 | 文本生成 | 用量 | DeepSeek V4.1 Flash 1214 | 16700000000000 tokens |
| OpenRouter | 文本·近 30 天 | 文本生成 | 用量 | DeepSeek V4.1 Flash 1017 | 296000000000000 tokens |
| OpenRouter | 文本·新模型与趋势 | 文本生成 | 用量增长 | Hy4.1 flash | 9640000000000 tokens |
| OpenRouter | 图像·近 7 天 | 图像生成与编辑 | 用量 | GPT Image 2.5 Flare | 3620000 requests |
| OpenRouter | 向量·近 7 天 | 检索与向量 | 用量 | Text Embedding 3 Small | 203000000 requests |
| OpenRouter | 重排·近 7 天 | 检索与向量 | 用量 | rerank-2.5 | 7960000 requests |
| OpenRouter | 视频·近 7 天 | 视觉与视频 | 用量 | Muse Video 2 | 99000 requests |
| OpenRouter | 语音合成·近 7 天 | 语音 | 用量 | Gemini 3.8 Flash TTS | 3190000 requests |
| OpenRouter | 语音转写·近 7 天 | 语音 | 用量 | Whisper Large V3 Turbo | 14000000 requests |
| OpenRouter | Software / software.implementation | 编程 | 消费占比 | anthropic/claude-opus-5.5-20260921 | 15.8 % |
| OpenRouter | Data / data.evaluation | 数据分析 | 消费占比 | anthropic/claude-opus-5.5-20260921 | 13.4 % |
| OpenRouter | Information / information.context_grounded_qa | 科学与知识 | 消费占比 | anthropic/claude-opus-5.5-20260921 | 15.5 % |
| OpenRouter | Writing / writing.drafting | 创意写作 | 消费占比 | anthropic/claude-opus-5.5-20260921 | 12.41 % |
| OpenRouter | Assistance / assistance.transactional_assistance | 综合 | 消费占比 | anthropic/claude-opus-5.5-20260921 | 23.05 % |
| OpenRouter | Creative / creative.interactive_roleplay | 创意写作 | 消费占比 | google/gemini-3.8-flash-20260902 | 11.21 % |
| OpenRouter | Media / media.image_generation_editing | 视觉与视频 | 消费占比 | google/gemini-3.1-flash-image-20260528 | 22.56 % |
| OpenRouter | Retrieval / retrieval.reranking | 检索与向量 | 消费占比 | mistralai/mistral-nemo | 23.04 % |
| GitHub 快照 | GitHub 快照·文本 Arena | 文本生成 | 用户投票 | GPT-6.3 Astra | 1551.6 Arena 分 |
| GitHub 快照 | GitHub 快照·开放权重 | 文本生成 | 用户投票 | Kimi K3.1 Pro | 1488 Arena 分 |
| GitHub 快照 | GitHub 快照·智能体 | 智能体 | 实际会话评测 | Claude Fable 5.2 | 34.93 % |
| GitHub 快照 | GitHub 历史快照·文本 Arena（2026-12-20） | 文本生成 | 用户投票 | GPT-6.3 Astra | 1549.6 Arena 分 |

## 获取失败与部分数据

| 地址 | HTTP 状态 | 抓取时间（北京时间） | 说明与替代方式 |
| --- | --- | --- | --- |
| [链接](https://arena.ai/leaderboard/text) | 403 | 2026-12-27 14:41:58 | LMArena 官方网页返回 403；改用 LMArena 在 Hugging Face 发布的官方数据集 `lmarena-ai/leaderboard-dataset`，未绕过网页限制。 |
| [链接](https://artificialanalysis.ai/api/v2/data/llms/models) | 410 | 2026-12-27 14:41:58 | Artificial Analysis 旧版 API 已停用（410）；改读公开排行页面内嵌数据。 |
| [链接](https://huggingface.co/api/benchmarks) | 401 | 2026-12-27 14:41:58 | 尝试的 `/api/benchmarks` 返回 401；改用各基准数据集的 `/api/datasets/<id>/leaderboard`。 |
| [链接](https://huggingface.co/docs/leaderboards/finding-leaderboards) | 404 | 2026-12-27 14:42:06 | 尝试的文档地址返回 404；不影响数据获取。 |
| [链接](https://artificialanalysis.ai/leaderboards/coding) | 404 | 2026-12-27 14:42:06 | 尝试的 `/leaderboards/coding` 返回 404；编程分项改用主排行页内嵌的 FrontierCode-AA 2.0 等分项。 |
| [链接](https://openrouter.ai/rankings/text) | 404 | 2026-12-27 14:42:41 | 尝试的 `/rankings/text` 返回 404；文本数据来自 OpenRouter 默认排行页 `/rankings`。 |
| [链接](https://artificialanalysis.ai/api/v2/language/models/free) | 401 | 2026-12-27 14:42:41 | 当时未提供密钥，返回 401；改读公开排行页面内嵌数据。 |
| [链接](https://artificialanalysis.ai/api/v2/language/models/free) | 200 | 2026-12-27 14:50:44 | 使用用户提供的密钥后，免费档 API 返回 200。当前 Artificial Analysis 数据改以此接口为准。 |
| [链接](https://artificialanalysis.ai/api/v2/language/models) | 403 | 2026-12-27 14:50:44 | 完整语言模型列表需要 Pro 订阅，返回 403。未改用其他方式获取 Pro 字段。 |

部分数据说明：

- Hugging Face 官方文档只介绍榜单类型。66 个基准及其领域分组来自第三方 QuantID 索引，该索引自称与 Hugging Face 无隶属关系。从中选取覆盖全部 10 个领域的 17 个基准，直接读取 Hugging Face 官方 API，每个基准最多取前 10 条；其余 49 个基准只保留索引中的第一名和条目数。HF 基准分数来自模型仓库发布的评测结果；本次收录的 150 条中，`verified=true` 为 0 条，`verified=false` 为 150 条。
- Hugging Face 模型库只取全站下载、点赞、趋势各前 20，以及 9 个任务各自按下载量排序的前 10。下载量是 API 返回的 `downloads` 字段，不代表模型能力。
- LMArena 收录 9 个主榜和 5 个文本子类，每榜前 10。未收录全部语言、职业和风格控制子类。搜索榜发布日期为 2026-11-19，文生图和图像编辑为 2026-12-16，比其他榜单旧。第三方 whatisthelatest.ai 仅用于初步核对，未作为 CSV 数据来源。
- Artificial Analysis 已改为通过免费档 API 拉取。`GET /api/v2/language/models/free` 返回 200，共 828 个模型或推理档位，其中 112 个有综合智能指数。`GET /api/v2/language/models` 返回 403，提示完整列表需要 Pro 订阅。免费档的编程指数和智能体指数全部为空，也不包含单项基准分数。因此当前收录综合智能指数 v5.1，以及经济学、工程、金融与会计、医疗健康、法律、战略与运营六个能力指数。此前从公开页面整理的单项评测不再作为当前 Artificial Analysis 数据。指数为整数，同分使用竞赛排名；第 10 名若有同分，同分模型一并收录。接口未给出统一的榜单发布日期。免费档不返回开放权重和上下文长度。
- OpenRouter 文本榜按 tokens 排名；图像、向量、重排、视频、语音合成和语音转写按请求数排名。CSV 数值由页面显示的缩写换算，是近似值，原文保留在 `extra.display_value`。带 `*` 的模型表示 BYOK 用量受到限制。趋势榜按用量增长排序，新模型排在前面。任务消费占比取自页面内嵌数据，统计窗口为 30 天；该内嵌数据与同页可见文字中的部分百分比略有差异，本文件统一使用内嵌数据。
- GitHub 快照是第三方汇总，与 LMArena 数据有重叠。仓库最新快照日期为 2026-12-26，共 114 个模型；另取 2026-12-20 的历史快照作对照。GitHub 快照没有为每个模型提供完整的适用领域标签。

## 许可与再分发

- LMArena 官方数据集 `lmarena-ai/leaderboard-dataset` 标注为 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。本文件做了筛选、字段整理和数值舍入。
- OpenRouter 排行页声明排行数据采用 CC BY 4.0，使用时需署名。
- GitHub 仓库 `AmigaMeow/llm-leaderboard-data` 标注 MIT；其中的上游数据仍受上游条款约束。
- [Artificial Analysis 使用条款](https://artificialanalysis.ai/terms-of-use)（页面标注 2026-09-15 修订）将网站内容限制为个人、非商业使用，并限制复制和分发。[Data API 说明](https://artificialanalysis.ai/data-api)写明免费 API 仅供内部使用，不能再分发。用户已授权使用其密钥拉取接口数据。这不等于 Artificial Analysis 授予公开再分发许可。docs 中的 Artificial Analysis 数据仍仅供本地参考；随插件公开分发前，需要取得该来源的分发授权或排除这部分数据。密钥不写入 OpenSpec 或 docs。
- Hugging Face 的模型许可证逐条记录；未记录的许可证留空，不推断为开放权重。

## 对方案的影响

- 各来源原有页面主要以横向条形图、排名表、散点图和趋势图展示。Star500Plugin 使用 ECharts 做同类图表，并以单个榜单为展示单位。
- 领域筛选使用统一的中文分类，同时保留原始任务标签。
- OpenRouter 不同模态使用不同单位，切换榜单时必须同时切换单位。
- Hugging Face 语音识别榜越低越好，图表需要标明排序方向。
- 当前只有 GitHub 快照采集了两个历史时间点，历史对比仅用于该来源。
- Star500Plugin 现有数据流程是从 `docs/` 生成离线快照，因此本次沿用该流程。
