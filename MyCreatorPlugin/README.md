# MyCreatorPlugin (`dsh-mycreator-plugin`)

面向创作者的 **DeepSeek 统一创作控制台**：以单一 DSH 双端 Bundle 融合即梦 AI 风格交互与视觉体验、MiniMax 官方图像/海螺视频生成、HTML5 小游戏构建试玩、小说创作与六库 3,634 条案例的灵感工作台五大模式，并在激活创作模式时用工作台整体替代默认聊天主区。

> 参考即梦 AI 信息架构与交互风格进行界面设计；本插件为开源融合实现，不宣称即梦官方品牌授权。

---

## 1. 模式与上游借鉴映射（融合而非插件并排）

| 模式 | 主要借鉴 | 明确剔除的上游缺陷 / 冲突 |
| --- | --- | --- |
| 图片 (`image`) | `thirdparty/dsh-mote-media`（即梦式输入卡、悬浮下拉、瀑布流、幂等提交）+ MiniMax `image-01` 官方接口 | 剔除 `platform.sgt.site` 默认配置、包根目录 `.mote-state.json` 明文写密钥、轮询忽略 `exec.signal` |
| 视频 (`video`) | `thirdparty/dsh-mote-media`（首尾帧/轮询体验）+ MiniMax Hailuo (`MiniMax-Hailuo-2.3` / `02`) 官方接口 | 剔除 `generateVideo` 漏传 `AbortSignal`、非受控公网代理 |
| 灵感 (`inspiration`) | 统一 case schema 与按库 zip 的六库案例库（GPT Images / Nano Banana / 风格图鉴 / Seedance / 广告视频 / 其他视频），交互参考 `thirdparty/dsh-image-gen` 灵感页 | 参考页蓝色色板、原生 `<select>`、远端刷新/缓存管理界面不引入；不再使用 dsh-image-gen 静默快照与旧松散图片目录，改为 MyCreator 主题、按库加载与 `JimengSelect` |
| 游戏 (`game`) | `thirdparty/dsh-game-studio`（Collector 模板、视口模拟器、资产槽位缩略图、HTML/ZIP 导出） | 剔除「右栏作为创作模式主入口」；Base 包不强绑重型 `playwright-core` 浏览器二进制 |
| 小说 (`novel`) | `thirdparty/oh-story-dsh` 的角色状态/时间线思路与 14 个 AI 小说项目的状态管理、合同化章节循环设计（代码借鉴仅限 MIT/Apache-2.0） | 剔除顶层强阻塞 `inject`、全局无作用域写拦截钩子；不复制 AGPL/GPL 或无许可项目代码 |

### 与上游插件互斥建议

若同一 DSH profile 中同时安装了 `@local/dsh-mote-media`、`@zseven-w/dsh-game-studio` 或 `@oh-story/dsh`，会产生重复的 Skills、重复的侧栏/工具入口以及相互竞争的 `tools/pre-execute` 写守卫。建议在启用 `dsh-mycreator-plugin` 前**禁用或卸载**上述上游包。

---

## 2. 默认厂商与渠道预设

插件预设以下官方服务商（密钥默认留空，初始只有 MiniMax Global 启用）。保存任一服务商密钥后，所有仍持有 API Key 的预置服务商都保持可用，不再只启用最后一次保存的服务商。默认图片/视频模型通过设置页「默认模型」卡片选择；端点、驱动和模型目录由 `creator_api_sdk` 统一提供。

| 服务商 | 默认图片模型 | 默认视频模型 | 默认端点 / 官方文档 | 环境变量 |
| --- | --- | --- | --- | --- |
| MiniMax Global（默认） | `image-01` | `MiniMax-Hailuo-2.3` | `https://api.minimax.io` · [文档](https://platform.minimax.io/docs) | `MINIMAX_API_KEY` |
| MiniMax 中国 | `image-01` | `MiniMax-Hailuo-2.3` | `https://api.minimax.cn` · [文档](https://platform.minimax.cn/docs) | `MINIMAX_API_KEY` |
| 秘塔 AI（Metaso） | `MiniMax-H3-Image` | `MiniMax-H3` | `https://metaso.cn` · [文档](https://metaso.cn/minimax-h3/api-docs) | `METASO_API_KEY` |
| 火山方舟 | `doubao-seedream-5-5-261028` | `doubao-seedance-2-5-260628` | `https://ark.cn-beijing.volces.com/api/v3` · [文档](https://ark.volcengine.com/region:cn-beijing/docs/model-list) | `ARK_API_KEY` |
| 阿里云百炼 | `qwen-image-3.0-pro` | `wan3.0-video` | `https://dashscope.aliyuncs.com/api/v1` · [文档](https://help.aliyun.com/zh/model-studio/) | `DASHSCOPE_API_KEY` |
| 快手可灵 | `kling-4.0` | `kling-4.0` | `https://api-beijing.klingai.com` · [文档](https://klingai.com/document-api/) | `KLING_API_KEY` |
| 智谱 BigModel | `glm-image` | `cogvideox-3` | `https://open.bigmodel.cn/api` · [文档](https://docs.bigmodel.cn/) | `ZHIPU_API_KEY` |
| 生数科技 Vidu | `viduq2` | `viduq3-pro` | `https://api.vidu.cn` · [文档](https://platform.vidu.cn/docs) | `VIDU_API_KEY` |
| 腾讯 TokenHub | `hy-image-v3.5-preview` | `hy-video-v1.5` | `https://tokenhub.tencentmaas.com` · [文档](https://cloud.tencent.com/document/product/1823/135744) | `TENCENT_API_KEY` |
| 百度千帆 | `musesteamer-air-image` | `ernie-wizshot-me` | `https://qianfan.baidubce.com` · [文档](https://cloud.baidu.com/doc/qianfan/s/rmh4stp0j) | `QIANFAN_API_KEY` |
| Google Gemini | `gemini-nano-banana-3` | `gemini-omni-1.2-flash` | `https://generativelanguage.googleapis.com` · [文档](https://ai.google.dev/gemini-api/docs/image-generation) | `GEMINI_API_KEY` |
| OpenAI Images | `gpt-image-2.6-flare` | 不支持 | `https://api.openai.com` · [文档](https://developers.openai.com/api/docs/guides/image-generation) | `OPENAI_API_KEY` |
| SiliconFlow | `Kwai-Kolors/Kolors` | 不支持 | `https://api.siliconflow.cn/v1` · [文档](https://docs.siliconflow.cn/) | `SILICONFLOW_API_KEY` |

设置页只需选择服务商并填写 API Key，旁边提供对应官方文档链接。已配置密钥在输入框中显示固定 `********`，真实值不会下发到 Client；留空保存仍按原渠道 `id` 沿用旧密钥，掩码不会作为新密钥提交。也可通过 DSH `ctx.credentials` 或表中环境变量注入。旧 `api.minimaxi.com`、自定义渠道和 `mote` 配置保持兼容，但不提供新增 `mote` 入口。保存设置只会启用当前预置及所有已保存密钥的预置渠道，不会把其他已配置渠道写成禁用；历史配置中被旧逻辑写为禁用的已配置预置服务商会自动恢复模型目录可用，遗留自定义与 `mote` 渠道仍按自身 `enabled` 标记处理。

「默认模型」卡片以连接测试成功的服务商 Tab 展示（顺序跟随预置目录），仅配置密钥但从未测试成功的服务商不出现；切换 Tab 后从对应服务商目录选择图片/视频默认模型，无视频能力时禁用并清空视频绑定。尚无已验证服务商时显示配置引导；保存默认模型时绑定当前默认模型 Tab 的服务商，尚无已验证 Tab 时绑定本次在配置区保存密钥的服务商。

密钥行提供「测试连接」：MiniMax Global/中国、OpenAI、SiliconFlow 和 Metaso 使用已核实的非付费轻量接口；其他尚未核实探测接口的预设返回 `probe_unsupported`，不会用静态模型目录伪报成功，遗留 `mote` 沿用 `/media/v1/models`。输入新密钥时只用于本次探测，留空时使用 Host 已保存密钥。使用已保存密钥探测成功时，Host 在独立的 `stateDir/verified.json` 中记录已验证渠道（只保存渠道 id，不写入渠道配置 schema，不保存新密钥输入、默认模型或生成 Client 缓存）；使用新密钥探测成功时只在当前设置会话内临时入选，保存该密钥时一并持久化验证状态。后续探测失败不撤销既有验证记录。

「AI 协作模型」区域列出当前 DSH 模型目录中的全部路由及其模型（DeepSeek 路由，以及在 DSH「设置 → 模型」中配置的自定义服务商和模型）：Host 通过 `ctx.llm.listProviders` / `listModels` / `resolveModelInfo` 读取，不按 provider id 过滤，也不写死模型 id，每个模型带适配器声明的推理等级与默认等级（未声明等级的模型只能跟随模型默认）；单个路由读取失败时单独报告，不影响其它路由。选择结果写入插件配置 `agentProvider` / `agentModel` / `agentReasoningEffort`（前两者为空 = 跟随 DSH 默认；等级为空 = 跟随模型默认）。保存时 Host 按当前目录校验：服务商必须在目录中、模型必须属于该路由、等级必须属于该模型；目录不可用或校验不通过时拒绝保存并保持原配置不变。只有用户改动过 AI 模型时才提交这三个字段，未改动时保存其它设置不受目录可用性影响。不提供目录外模型 id 的手动输入，也不预检 provider 凭据：目录里有但未配置密钥的模型要到实际请求时才会失败。

能力边界：

- 阿里云 Wan3 和 HappyWan 视频需关联本地域业务空间专属 `baseUrl`（例如 `https://<WorkspaceId>.cn-beijing.maas.aliyuncs.com/api/v1`，可在渠道配置中指定）；图像仍可使用受支持的 DashScope 公共端点。Vidu 使用 `Authorization: Token`，Google 使用 `x-goog-api-key`，其余多数预设使用 Bearer。
- 可灵首版只开放已核实的 4.0 图片/视频路径；OpenAI Sora、Google Imagen/Veo Preview 与 Genie 不作为可用能力暴露，OpenAI 与 SiliconFlow 不提供视频默认值。
- 百度 `ernie-wizshot-me` 需要 `providerOptions.personas` / `fragments` 等人物、分镜、音频和台词结构化输入，不能用普通提示词代替。
- Metaso 首版接原生 V2 图片/视频生成、查询、模型列表、UUID 幂等和视频 `DELETE` 远端取消；不接 Context IR、2K 再生成、积分、MCP 或其他兼容协议。Metaso 图片也是异步任务，不能复用 MiniMax 官方同步图片路径。

### MiniMax H3 接口

| 能力 | 模型 | 接口 |
| --- | --- | --- |
| 文生图 | `MiniMax-H3-Image` / `-Highspeed` | `POST /v1/images/generations`（`size: auto` + `aspect_ratio` + `area`） |
| 图片编辑 | 同上 | `POST /v1/images/edits`（1 ~ 16 张参考图） |
| 视频生成 | `MiniMax-H3` / `-Highspeed` / `-Lite` / `-Max` | `POST /v2/video_generation`（`content[]` + `role`） |
| 视频查询 | 同上 | `GET /v2/query/video_generation/{task_id}`（`task.content.url`） |

- H3 图片：面积 `1K` / `2K` / `4K`；超时 600 秒，关闭自动重试（接口不幂等，重试会重复计费）；`data[]` 逐项返回，未通过审核的项以告警形式回显。
- H3 视频：`MiniMax-H3` 支持 `768P` / `2K`，其余三档仅 `480P` / `768P`；时长 4 ~ 15 秒（`MiniMax-H3-Max` 为 5 ~ 15 秒）；参考图最多 9 张，且不能与首尾帧混用。
- 旧 `image-01` 与 Hailuo 模型仍走原接口。

### 2.1 独立创作者 SDK（`creator_api_sdk`）

Node.js 22+ 可直接导入 SDK，不需要 DSH、Cordis 或浏览器。常规调用只需选择 `provider` 并传入 `apiKey`，默认端点、鉴权方式和默认模型由预设提供；生成请求不自动重试，避免重复计费。

```ts
import { createCreatorClient } from 'dsh-mycreator-plugin/creator_api_sdk';

const client = createCreatorClient({ provider: 'minimax', apiKey: process.env.MINIMAX_API_KEY! });
const controller = new AbortController();
const probe = await client.probeConnection({ signal: controller.signal });
const image = await client.generateImage({ prompt: '一只橘猫', signal: controller.signal });
const accepted = await client.generateVideo({ prompt: '纸船漂过池塘', waitSeconds: 0, signal: controller.signal });
const video = await client.waitForTask(accepted.id, { waitSeconds: 60, signal: controller.signal });

// controller.abort() 只中断本地请求/等待，不冒充上游任务已取消。
```

`listModels()` 查询能力目录，`probeConnection()` 返回 `{ provider, models }` 的真实非付费探测结果，`getTask()` 单次查询，`waitForTask()` 可取消等待。图片/视频统一返回 `media.task`，产物可以是上游 URL 或 Base64 Data URI。SDK 不写磁盘；MyCreator Host 在同一实现之上额外负责审批、提交持久化和产物落盘。真实生成会消耗厂商额度，测试应注入 `fetch` 测试桩。

以下独立 Node 示例用测试桩完成一次 MiniMax 探测，不访问真实服务：

```js
import { createCreatorClient } from 'dsh-mycreator-plugin/creator_api_sdk';

const probeClient = createCreatorClient({
  provider: 'minimax',
  apiKey: 'test-key',
  fetch: async (url) => {
    if (String(url) === 'https://api.minimax.io/v1/files/list?purpose=video_generation') {
      return new Response(JSON.stringify({ base_resp: { status_code: 0 }, files: [] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    throw new Error(`Unexpected request: ${url}`);
  },
});
const result = await probeClient.probeConnection();
console.log(result.provider, result.models.length > 0);
```

---

## 3. Host 工具列表（均基于 `defineTool`）

| 工具名 | 作用与边界 |
| --- | --- |
| `mycreator_open` | 请求打开 创作控制台并可选切换 `mode`（`image` / `video` / `inspiration` / `game` / `novel`）；无参数时复用最近交接快照；基于 Client 心跳检测 `mainSlotReady`，headless/未连接时诚实返回 `clientReady: false` |
| `mycreator_close` | 请求退出创作控制台并调用 `ctx.layout.selectPanel(null)` 返回对话；返回 `mode` / `workspace` / `sessionId`，无客户端时返回 `clientReady: false` |
| `mycreator_models` | 查询已配置渠道与图片/视频模型目录及默认模型 |
| `mycreator_image` | 提交文生图/图生图（`prepare → generate` 幂等，支持 MiniMax `image-01` 与 OpenAI 兼容驱动，严格响应 `exec.signal`） |
| `mycreator_video` | 提交文生视频/图生视频/首尾帧（支持 MiniMax Hailuo `/v1/video_generation` 等，默认 `wait_seconds: 0` 返回任务回执，严格响应 `exec.signal`） |
| `mycreator_task` | 查询/轮询/取消/下载任务（支持 `submission_id` 与 `task_id`，MiniMax 自动通过 `query/video_generation` + `files/retrieve` 提取下载链接，轮询支持 `exec.signal` 中断） |
| `mycreator_project` | 扫描游戏工作区（`scan`）、探测可选工具（`preflight`）、按用户请求初始化游戏目录（`scaffold`）或构建单文件游戏（`build_game`） |
| `mycreator_novel` | `list` 列出作品，`read` 查询或读取已提交章节；用 `novelId`（或作品自身会话）查询状态 `status`、启动/查询/恢复/取消单章运行、重建投影与提交已裁决状态。`run_start` 使用用户选定的同作品 `sessionId`，不接受裸目录。创建绑定由用户在「我的作品」确认 |

---

## 4. 运行时行为与边界

### 视觉体系

- `src/client/styles/style.css` 提供全局主题语义令牌，小说书架局部样式同样通过 esbuild `text` loader 嵌入 `lib/client.js` 并复用主题；构建一致性检查会检测未重新生成的样式产物，toast 高于其他浮层。
- 工作台跟随 DSH 外壳的浅色 / 深色主题，不提供独立的外观切换控件；样式表中每个 `--dsw-alias-*` 引用都带兜底值。语义令牌把文字色与填充色分开：`--mc-cta-from` / `--mc-cta-to` / `--mc-cta-text`（主按钮渐变与前景）、`--mc-success-text`（成功与强调文字）、`--mc-warning`（警告）、`--mc-media-well`（媒体井）、`--mc-button-bg-active`（激活态）。激活态按钮同时改变底色、边框和字重，普通按钮悬停与静止态可区分；实测主按钮与成功文字对比度在两套主题下都不低于 4.5:1。
- 控件高度统一为 `--mc-control-h`（32px）与 `--mc-control-h-lg`（36px，仅「立即生成」等大号按钮），按钮、选择器、输入与状态胶囊引用同一令牌；提示条内的按钮不换行、不被压缩。
- 对话框契约：确认类对话框 `.mc-confirm-modal` 不超过 480px，目录选择器 680px，作品详情灯箱高度随内容；宽度变体声明在 `.mc-modal` 基础规则之后；底栏是弹窗直接子元素并右对齐，不随正文滚动。
- 顶栏支持换行和横向滚动，手机宽度下固定为两行（品牌与操作一行、模式页签一行）；右上角设置入口为文字按钮（中文「设置」、英文 `Settings`），不再是齿轮图标；游戏/小说分栏在窄宽度退化为单列；作品按创建时间倒序排列，缩略图完整保留比例，灯箱展示原图。
- 作品瀑布流列宽随容器拉伸（`minmax(0, 1fr)`），最后一列与画廊标题右边缘对齐；卡片状态徽标显示文字，失败、结果未知、已取消各有占位样式；删除入口在卡片角标，不占用主操作行。AI 等待遮罩覆盖整个提示词输入框。
- 「渠道与控制台设置 → 模式显示」提供独立的「显示游戏」「显示小说」开关，默认均关闭并本地持久化，无需保存渠道即可生效；设置中不再有浅色 / 深色外观控件，工作台外观跟随 DSH 外壳。两个开关使用 `--mc-*` 语义令牌自绘为 16px 复选框，选中态跟随主题强调色，浅色/深色下都不使用浏览器默认黑色绘制。关闭时隐藏对应 Tab；保存模式、交接快照或外部打开命令指向隐藏模式时回退「灵感」，既有项目与作品数据不受影响。顶栏顺序固定为 **灵感 · 图片 · 视频 · 小说 · 游戏**；首次打开（没有已保存模式）默认进入「灵感」，已保存的有效模式仍原样恢复。
- 图片/视频 tab 的模型选择器按已配置服务商分组，只显示当前类型有模型的服务商；组标题使用服务商显示名，缺失时显示本地化的未命名服务商标识。组默认展开，标题的 `>` chevron 可点击或键盘折叠；搜索匹配服务商名与模型并自动展开匹配组，折叠/搜索不改变当前选中值、提交参数或复合键。跨渠道同名模型继续使用 `channelId::modelId`。
- 图片和视频主提示词输入框的默认最小高度为 `111px`，较原 `74px` 增加 50%，仍可垂直调整；游戏新建提示词与小说编辑器保持各自原高度。
- 通栏警告与卡内提示分离；模态弹窗与灯箱支持 `Escape`、焦点陷阱及关闭回焦，可见文案提供中英文词典且 `ZH` / `EN` 键与占位符对齐，英文缺失键不回退中文。只有当前模型和输入方式支持时才提供「自适应」，发送厂商所需的 `adaptive` 或 `auto`；固定或取决于输入图的比例不可编辑。
- 「渠道与控制台设置」保存时只写回本次改动的内容：其他渠道、启用状态、自定义模型列表和没有主动选择过的默认模型保持不变；配置尚未读到时不能保存。
- 「渠道与控制台设置」按功能分为「模式显示」「媒体服务商与密钥」「默认媒体模型」「作品保存」「AI 协作模型」五个区域与固定底栏：头部、正文、底栏共用同一水平内边距，底栏固定在弹窗底部、不随正文滚动，上边框贴齐弹窗边缘；每个区域左右边缘与正文内容边缘一致，区域内使用「标签列 + 控件列」两列栅格（标签左对齐、控件占满剩余宽度并右对齐），窄宽度退化为单列，不再有内嵌卡片或不同缩进，控件宽度统一。加载、错误、探测结果与保存提示显示在所属区域或全局提示条内。
- 图片与视频分别提供 6 条独立灵感提示词（自动换行展示、不横向滚动，替换掉已输入内容后可撤销），图片侧重画面与材质，视频侧重动作、运镜与时序。普通按钮为白底、全局主文本色和灰色边框，悬停有可见变化；「立即生成」「返回对话」等主按钮使用专用渐变令牌与高对比前景。输入、密码、搜索与多行编辑区统一白底，键盘焦点使用全局焦点色。顶部当前可见创作模式的文字、图标和交互背景继承 DSH 全局令牌。参考图与首尾帧提供独立删除按钮；图片选择弹窗列出有可用图片产物的「我的作品」卡片（图片/视频模式共用），也可导入本地图。确认前不改草稿；重开弹窗仍可复选当前工作台工作区的本地候选，切工作区或刷新会清理候选；关闭工作台会清理草稿没有引用的候选。候选不写入「我的作品」。
- 图片/视频草稿（提示词、参考图、首尾帧、参数）在切换页签、返回对话或切换侧栏面板后保留，刷新页面后清空。
- 图片/视频分别在当前 DSH Profile 记住最近明确选择的渠道和模型，并按模型恢复合法参数。这不影响设置中的「默认媒体模型」，也不保存提示词或参考图。目录暂不可用不覆盖最近选择；不可用的值会明确回退或省略。
- 本地选择器支持静态 JPEG、PNG、WebP，原图安全上限 32 MiB/4000 万像素，当前工作区最多 64 张、总计 128 MiB。导入时按润色附件的 2 MiB 单图上限与当前模型的更严格限制自动压缩或缩放；润色与生成都使用处理后的素材，合规原图不重新编码，不修改磁盘上的原文件。这不是厂商统一限制。局域网、浏览器对象地址、DSH 私有预览不是厂商可访问地址；已选本地图通过厂商支持的方式传送，不自动公开或自动外传到中转存储。只接受已核实格式和角色的能力，未核实的分支会在请求前提示。已准备提交可继续使用其固定的素材版本。
- 「作品保存」区域提供「自动保存生成结果」开关（配置项 `autoSaveEnabled`，默认开启，历史配置缺省也为开启）与「保存目录」（复用 `outputDir`）。未配置目录时展示默认产物目录的解析路径并标明「默认：」（当前工作区下的 `mycreator-output`，无工作区时为插件状态目录下的 `output`）；「选择目录」优先走系统目录选择器，无原生选择器时在设置内打开应用内目录浏览；「恢复默认」把 `outputDir` 清空。非绝对路径的目录会被 Host 拒绝并显示在「作品保存」区域内、原配置不变；未改动开关或目录时不提交这两个字段。
- 自动保存由 Host 后台完成：控制台提交被受理后 Host 启动后台等待（优先 `ctx.jobs`，不可用时插件内执行，插件卸载时中止），不依赖控制台是否打开；任务成功后按当时的开关状态保存到生效目录。插件启动时为仍在进行中的控制台提交恢复等待（对话来源提交不参与）。任务失败或取消不保存；目录不可写、部分产物下载失败等记为保存失败并写明原因，不改变作品状态、不自动重试（已成功写入的文件保留）；连续查询失败达 10 次停止等待且不记保存失败。
- 「保存到本地」按钮与保存状态：控制台提交受理后 Host 即把保存状态标为进行中并随 `generate` 响应下发，客户端在「任务进行中」或「正在保存」时持续轮询直至保存完成或回到未保存。开关开启时，已保存到本地（自动或手动）的作品在卡片与详情弹窗隐藏「保存到本地」，并显示「已保存：目录」；未保存、历史或自动保存失败的作品照常显示「保存到本地」（失败显示原因且按钮可用）；自动保存进行中显示「正在自动保存」并禁用按钮。自动保存开关关闭时所有作品都显示「保存到本地」。按钮文案保持「保存到本地」：点击后先通过 DSH `directoryPicker` 选择目录（桌面端系统选择框，其它为应用内目录浏览），确认后才写入并尝试打开目录，失败单独提示；已有缓存产物也会复制到本次选择的目录。
- 生成中的媒体卡片在中央显示旋转 Loading 与状态文本，`pending`、`processing`、`accepted` 等状态先统一归一化；失败与加载占位的文案使用独立正行高与自动断行，空态不再用固定 4:3 高度裁切长错误，并与右上角状态徽标分离；图片、视频和游戏作品详情采用大尺寸上下结构 Modal，依次展示媒体/沙箱预览、提示词或项目信息、编辑与保存/导出操作。
- 媒体作品使用自然比例瀑布流，按容器宽度以 260px 卡宽和 14px 间距动态计算 1–4 列，宽度不足自动减列，列宽随容器拉伸并与画廊标题右边缘对齐；图片/视频以自然宽高比撑开卡片，不使用统一比例容器，避免横图/竖图留边。右上角徽标显示状态文字（已完成 / 失败 / 结果未知 / 已取消等），删除入口在卡片左上角角标；列表、数量、搜索、筛选和清理均按当前图片/视频模式隔离。

### 灵感模式

- 顶栏第一位提供始终可见的「灵感」入口（默认进入），一级页签固定为 **GPT Images**、**Nano Banana**、**风格图鉴**、**Seedance**、**广告视频**、**其他视频**。当前锁定快照构建出 3,634 条案例：GPT Images 1,634（5 个来源）、Nano Banana 616（4 个来源）、风格图鉴 626（1 个来源：396 种风格 + 194 种排版 + 36 种单色）、Seedance 279（3 个来源）、广告视频 52（1 个来源）、其他视频 427（2 个来源）；三个视频库的案例 `type` 均为 `video`。来源按模型/风格聚合，不按仓库拆页签。
- 首次进入只读取 `assets/inspiration/index.json` 的轻量索引；选中或切换页签后按需读取对应 `gpt-images.zip` / `nano-banana.zip` / `styles.zip` / `seedance.zip` / `ad-video.zip` / `other-videos.zip` 中的案例，并在会话内缓存。单个案例库包损坏时只在该页签显示错误与重试，不影响其他库。
- 每个案例库都是一个 zip，内含 `manifest.json`、一个或多个 `cases/*.json` 与 `thumbnails/*.webp` 缩略图（以及兼容用的包内原图）。没有零散案例 JSON、没有 `assets/inspiration/<sourceId>/` 图片目录。
- 所有案例 JSON 共用统一 case schema（机器可读版本见 `scripts/inspiration/case.schema.json`）：
  - 必填：`id`、`name`、`type`（`image` / `video`）、`prompt`、`description`、`source`、`sourceId`、`image`、`category`。
  - 可选：`thumbnail` 指向当前案例库 zip 内的 WebP 缩略图；`image` 仍是原始图片 URL，案例 ID、计数和收藏键不变。
  - `description` 优先取上游描述，缺失时由 Prompt 生成确定性纯文本摘要；空描述会被校验拒绝。
  - `image` 为 HTTP(S) URL 或当前 zip 内的 `.webp` 相对路径；没有可用图片的案例在构建时剔除，不进入索引、搜索、收藏或 API。
  - 案例 `id` 为 `<sourceId>::<nativeId>`，与旧收藏键兼容；例如 `awesome-gpt-image-2::544`、`handraw-style::s-001` 在升级后继续匹配。
- 图片分为两层：卡片与详情只加载随包 WebP 缩略图，点击打开灯箱时才加载原始 `image` URL。卡片与详情布局尺寸保持不变，构建期把来源图片压缩为长边 ≤280px、单张 ≤20KiB 的 WebP 缩略图；当前固定快照中 3,624/3,634 条案例有缩略图，缩略图合计 26,606,344 字节（约 25.4MiB），六个库与索引合计 29,632,180 字节（约 28.3MiB），10 条源 URL 已失效的案例保留原始 URL 回退。缩略图读取走 `/api/mycreator/inspiration-image?libraryId=…&caseId=…&variant=thumbnail` 同源路由；Host 不抓取或代理远程原图，拒绝任意 URL、未知库/案例、路径穿越与跨源请求。灯箱原图 URL 只在打开灯箱后请求，加载失败仍显示占位与重试。
- 案例卡片显示来源，底部一行左侧为 `媒体类型·分类`、右侧为「做同款」，不单独占用一行按钮高度以压缩卡片；详情显示 `description`、来源、作者、原始来源链接、仓库许可与完整 Prompt。搜索匹配名称、完整 Prompt、描述、分类、标签、来源与作者；工具栏只有搜索和「仅看收藏」，分类用下方的分类标签选择，来源筛选不进入工具栏。离开灵感页再返回时保留案例库、搜索、分类、选中案例和滚动位置。复制 Prompt、收藏（`mycreator.inspiration_favorites.v1`，存案例 ID）、灯箱与「做同款」均保留。
- 「做同款」按案例 `type` 分流：图片案例进图片模式、视频案例进视频模式，填入完整 Prompt，不自动生成、不改模型/比例/时长等其他草稿参数、不强制切换模型。
- 本期纳入 15 个来源：`awesome-gpt-image-2`、`awesome-gpt-image-2-API-Prompts`、`GPT-Image2-Skill`、`awesome-gpt-image`、`YouMind-OpenLab-awesome-gpt-image-2`、`Awesome-Nano-Banana-images`、`awesome-nano-banana-pro-prompts`、`awesome-nanobanana-pro`、`banana-prompt-quicker`、`handraw-style`，以及视频库的 `awesome-ai-video-prompts`（按模型拆分为 Seedance 与其他视频）、`awesome-seedance-2-prompts`、`awesome-seedance-2-5-prompts`、`awesome-ad-video-prompts`、`awesome-grok-imagine-prompts`。视频库打包封面缩略图，不打包任何视频文件；视频库另按露骨内容关键词过滤明显不安全案例。许可、提交与排除原因写入 `NOTICE` 和 `scripts/inspiration/sources.json`；`GokuScraper-seedance-2-prompts-datasets` 因案例量过大不纳入本次精选，另暂不纳入 `gpt4o-image-prompts`（无 LICENSE）、`awesome-image-video-prompts`（GPL/转载内容、混合媒体）与 `ai-image-prompts-skill`（CMS 全量副本、缺少逐案例署名与图片）。刷新来源时先把 `thirdparty/<sourceId>` 留档更新到目标提交，再修改登记表中的 `commit`，最后运行 `npm run assets:inspiration` 并检查 `build-report.json` 与契约测试。
- 维护者在 `MyCreatorPlugin` 目录运行 `npm run assets:inspiration`，即可从锁定提交的 `thirdparty/` 留档重建六个案例库包、索引、缩略图和 `scripts/inspiration/build-report.json`；未变化的缩略图默认复用，`npm run assets:inspiration:refresh` 强制刷新缩略图，`npm run assets:inspiration:check` 是不写资产的检查。完整构建需要 Python 3 + Pillow，并需要 ffmpeg 处理个别非图片视频源；具有远程图片的构建需要网络。当前网络直连 YouMind CMS 会 TLS 失败，可配置构建期代理：`INSPIRATION_IMAGE_PROXY='https://wsrv.nl/?url={url}' npm run assets:inspiration`。构建报告包含 34 个候选来源的准入结论、15 个纳入来源的原始/保留/去重/无图/无 Prompt/安全计数、缩略图覆盖/缺失/字节数/最大尺寸、失败 URL 和来源哈希。
- 当前快照的已知例外：10 个案例的源 URL 不可获取，因此没有缩略图，但保留原 URL 回退；它们是 `awesome-nanobanana-pro::1.9`、`::1.17`、`::10.3`，以及 `banana-prompt-quicker::h-e1142514d204`、`h-e46c595272c8`、`h-e7ac973a868a`、`h-90333122d1cd`、`h-8e70c68a0d61`、`h-e7fef68ddcda`、`h-339d02843a81`。完整失败 URL 列表在 `scripts/inspiration/build-report.json` 的 `thumbnailFailures`。`awesome-gpt-image-2-API-Prompts::portrait:103:713c9e597583` 的 `image` 实际上是 MP4，缩略图由 ffmpeg 首帧生成，灯箱仍打开该原始 MP4 URL。

#### 案例 JSON 示例

下面三条示例均通过 `scripts/inspiration/case.schema.json` 与 Host `validateCase` 校验，覆盖 GPT Images、Nano Banana 和风格图鉴：

<!-- inspiration-case-examples:start -->
```json
[
  {
    "id": "awesome-gpt-image::h-6b7ea9ab1076",
    "name": "Xuanwu Gate Incident Moments Feed",
    "type": "image",
    "prompt": "玄武门之变的朋友圈",
    "description": "玄武门之变的朋友圈",
    "source": "Awesome GPT Image",
    "sourceId": "awesome-gpt-image",
    "image": "https://pbs.twimg.com/media/HGa2ROUX0AAadhO?format=jpg&name=large",
    "thumbnail": "thumbnails/ad81f1d98a72591a35797b6f1f378ef4355b7550.webp",
    "category": "UI & Interfaces",
    "sourceCategory": "UI/UX & Social Media",
    "sourceUrl": "https://x.com/Tz_2022/status/2046523491940225366",
    "author": "@Tz 2022",
    "imageAlt": "Xuanwu Gate Incident Moments Feed",
    "tags": ["UI/UX & Social Media"]
  },
  {
    "id": "Awesome-Nano-Banana-images::case-100",
    "name": "将参考图像变为透明物体",
    "type": "image",
    "prompt": "使该对象透明",
    "description": "使该对象透明",
    "source": "Awesome Nano Banana Images",
    "sourceId": "Awesome-Nano-Banana-images",
    "image": "https://raw.githubusercontent.com/PicoTrex/Awesome-Nano-Banana-images/2558bf0bb825be150c5d1aeab918cd90004882d3/images/case100/output.jpg",
    "thumbnail": "thumbnails/80da75b7160f5512816bfc3834a5b79f019d85b2.webp",
    "category": "Editing & Reference",
    "sourceCategory": "Nano Banana 例子",
    "sourceUrl": "https://x.com/icreatelife/status/1967759082544332817",
    "author": "icreatelife",
    "imageAlt": "将参考图像变为透明物体",
    "tags": ["Nano Banana"]
  },
  {
    "id": "handraw-style::l-ip-003",
    "name": "IP-003 16宫格角色微信表情包",
    "type": "image",
    "prompt": "请用16宫格设计角色的微信表情包。\n\nDesign a 16-grid WeChat emoji and sticker sheet for the character.",
    "description": "请用16宫格设计角色的微信表情包。",
    "source": "Handraw Style",
    "sourceId": "handraw-style",
    "image": "https://raw.githubusercontent.com/yang0/handraw-style/d7a094f09aa98a150d8fbe294d5dce3e041c14ca/images/layouts/ip-characters/IP-003.webp",
    "thumbnail": "thumbnails/718e3ad4a38a08e0b3d723fcd9c54b406c821360.webp",
    "category": "排版 · IP 设计",
    "sourceCategory": "ip-character",
    "author": "yang0/handraw-style",
    "imageAlt": "16宫格角色微信表情包",
    "tags": ["ip-character", "16宫格", "微信表情包", "表情包", "角色表情", "4x4宫格"]
  }
]
```
<!-- inspiration-case-examples:end -->

- 灵感页使用 MyCreator 的 `.mc-*` 样式与 `--mc-*` / `--dsw-alias-*` 主题 token，跟随 DSH 外壳的浅色 / 深色主题；不提供远端刷新（检查更新）、缓存清理界面、宝玉维度组合或 Agent 灵感检索工具。
- Host 端 action：`inspirations` 返回六库索引摘要；`inspiration-library`（参数 `libraryId`）读取对应 zip 并返回该库案例；`/api/mycreator/inspiration-image` 使用 `libraryId`、`caseId` 和可选 `variant=thumbnail`。`mycreator_open` 与生成路由不受影响。

### 异步与生成可靠性

- 只有上游可能已受理但结果不确定时才标记「待核实」；参数、渠道和审核等确定性失败显示原因并允许重试。视频任务登记接口版本，查询异常可见且可恢复。
- 客户端批量轮询并从 3 秒退避至最多 30 秒，页面隐藏时暂停，卸载时中止查询请求并同步保存作品。
- 已确认的一批生成会全部提交，与是否停留在图片/视频页无关；页面刷新后尚未发出的项保持「待提交」，不自动补发。
- 网络中断时只有只读请求会自动换地址重试；创建、导入、提交、取消等请求不重发。
- 多张生成逐条准备，准备失败不留下未准备的空占位；失败作品重试使用新提交标识，必须先确认「再次提交并可能再次计费」，不会复用已受理标识重复扣费。
- 提交前按模型能力校验参考图、首尾帧、时长和分辨率，不合法时在输入区提示并阻止提交。

### 小说与游戏工作台

- 小说模式先显示「我的作品」；「创建小说」弹窗只创建空白小说。「模板」保留单一标题与单一卡片列表（无分组小标题），上方有 5 个筛选标签：全部 / 小说提纲 / 基础体裁 / 好莱坞 / 儿童，默认「全部」共 32 个内置模板（各标签分别为 32 / 20 / 3 / 5 / 4 张卡）。小说提纲 20 个：结构写法（三幕式结构、英雄之旅、救猫咪节拍表、起承转合、雪花写作法）和题材提纲（金庸风格、古龙风格、仙侠修真、东方玄幻、西方奇幻、历史小说、架空穿越、本格推理、悬疑惊悚、谍战、科幻、末世生存、都市现实、现代言情、古代言情）。剧本模板 12 个：基础体裁 3 个（短剧 · 15–30秒钩子、长剧本 · 5分钟剧集、电影 · 10分钟分集）；好莱坞 5 个（好莱坞 · 标准剧本 + 动作冒险 / 科幻 / 悬疑惊悚 / 浪漫喜剧 4 个细分）；儿童 4 个（动画冒险、科普益智、音乐歌舞剧与幼儿认知超短剧）。点击模板卡进入启动页，建书前可预览该模板总纲；首次在页内填写书名并确认专用可写空目录。选目录时立即预检目录可写、非空（Finder 的 `.DS_Store` 不算非空）、未被 DSH 空间占用且不与已登记或未完成目录重叠，未通过时禁用确认创建；浏览选择器从已选目录开始且不列出隐藏子目录。存在未完成创建记录时可在「创建小说」弹窗内清理，或在模板未完成页按预填的原书名、原目录继续或放弃后重建；放弃只清除插件未完成登记，不删除磁盘目录、文件或会话，仅在绑定 DSH 空间无会话且目录一致时一并注销该空壳空间登记。已有对应作品时卡片显示「继续创作」并直接打开，否则显示「使用模板」；多部作品使用同一模板时，首次进入需选择要继续的作品。每张作品卡封面左上角有与图片/视频一致的「×」删除按钮（悬停或聚焦显现、触屏常显），点击弹出「删除记录」确认框，点「确认移除」后只取消书架登记并清理封面与模板关联，**不会删除**磁盘上的作品目录、已有文件、DSH 空间或会话；作品有进行中的运行时会被拒绝。移除后目录不再是空目录，不能直接作为新小说的专用空目录。Host 只在确认后注册独立 DSH 空间并初始化，不自动创建会话或生成正文。点击已登记作品卡也可进七阶段工作台，文件面板默认展开，小说模式没有全局工作区选择器。
- 模板预填可编辑的总纲、首章细纲、人物卡、世界观及文风基准，全部为原创；「金庸风格」「古龙风格」只借鉴写法，不使用原作人物、地名、门派、情节或文字。打开模板作品点击「生成首章」；以后的「生成下一章」可复用已确认的同书会话。快捷补充要求和手动写作输入区样式一致、草稿独立，快捷要求可留空。每次只生成一章待审稿，作者确认后才写入正文。剧本模板同样预填同 5 类规划文件与版本锁定（版本 1），并按每集目标时长档写作：短剧与幼儿认知为 15–30 秒/集（默认规划 30 集季纲、每集自身完整独立可单篇使用），长剧与 5 分钟儿童剧为 5 分钟/集多集（默认 12 集），电影与好莱坞为约 10 分钟/集多集（默认 10 集对应约 100 分钟长片序列，末集闭合）。剧本正文用两套可解析格式契约（`scene-beat` 中文场号扩展格式、`hollywood-spec` 好莱坞 Spec Script 元素格式），界面章单位显示为「集」（如「0 集」「第 1 集」「生成首集／生成下一集」），底层仍沿用 `正文/第NNN章.md` 与内部章号。
- **0.11.0 不兼容旧书架**：书架改用新的登记文件，0.10.x 及更早登记的全部小说（含空白小说）不再显示，原「原创武侠 · 边关江湖」模板移除。旧登记文件 `library.json`、作品目录、DSH 空间和会话都原样保留；原目录非空，不能直接用来新建小说。需要看旧稿时直接打开原作品目录。
- 小说目录契约：`设定/`（世界观、人物卡、文风基准）、`大纲/`（总纲与 `细纲_第NNN章.md`）、`正文/`、`追踪/state.json`（唯一权威状态，含 `state_revision`、`last_chapter`、角色快照、伏笔、时间线、约束、下一章承诺、章节摘要）及派生视图 `追踪/上下文.md`、`追踪/伏笔.md`、`追踪/时间线.md`；`.novel/runs/<runId>/` 存运行产物、`.novel/commits/` 存审计记录、`.novel/index.json` 为可重建索引。`.novel/`、`追踪/state.json` 与派生视图不计入字数。
- **0.7.0 行为变化：** 书架按 DSH profile 保存登记；仅显示经新入口创建的作品，不扫描、导入、迁移或清理旧小说、旧空间、旧路径选择与草稿。原有文件和 DSH 空间保留原样；非空或已经绑定的目录不会被接管。目录或空间遗失时作品卡显示原因，不回退到其它目录。
- 单章七阶段流水线：细纲 → 上下文包 → 起草 → 确定性检查 → 带证据审稿 → 状态提交 → 投影。阶段 1–5 不写正文与权威状态；模板快捷续写仅在目标章完全缺细纲时允许第一阶段拟纲，通过校验后独占发布至 `大纲/`，不覆盖已有文件。小说每个 AI 阶段受理后最多等待 30 分钟，并在超时、待输入、空文本或控制器缺失时反馈。超时只停止等待，不撤销 DSH 会话；如果原会话仍运行、排队或待输入，须先查看对话处理，再从原阶段恢复。
- 确定性检查由 Host 脚本执行：字数下限、结尾截断与引号/括号闭合、重复段落/12-gram 退化、模板占位/工程词、细纲合同、受保护文件越界与状态漂移警告；审稿 Finding 的 `evidence.quote` 逐字校验，未命中标记 `source_mismatch` 且不作为有效 blocker。存在 error 或未豁免 blocker 时提交禁用；作者可填原因豁免 blocker/major，可选择 `draft.md` 或 `revision.md` 并丢弃修订候选。剧本模板作品在初始 `追踪/state.json` 的 `book.script` 持久化格式与时长参数、`min_words_per_chapter` 写入档位下限（普通短剧 120、幼儿认知 80、5 分钟档 1000、10 分钟档 2200 去空白总字符）、`context_budget_chars` 为 24000；检查按剧本 profile 执行：字数低于下限仍报 `length` error 阻断，`truncation` 接受英文句点与剧本结束行，`repetition` 统计排除场景头/标题/唱段行，并新增 `duration` 本地时长估算（台词与唱段按语速、动作拍按拍时、屏幕字按阅读速度估算秒数区间写入 `stats.scriptDuration`，非实测成片时长），估算中点偏离目标窗口时给出 `duration` warning 而不阻断作者确认提交。无 `book.script` 的小说与空白作品规则完全不变。
- 状态提交使用 `expectedStateRevision` 乐观并发与类型化 `delta`，按「正文 → `追踪/state.json` → `.novel/commits/<commitId>.json`」顺序原子写入，失败回滚，同 `runId` 幂等；投影失败标记 `projection_pending`，可经 `novel_project_rebuild` 独立重建，重建不递增 revision。运行账本持久化在 `run.json`，支持失败阶段重试复用已完成产物、取消不改正文与状态。
- 大纲守卫仅作用于含 `大纲/`、`追踪/` 或 `.novel/` 的小说工作区：新建 `正文.md` 或 `正文/第N章…` 时要求唯一的目标章非空壳细纲（去标题与占位后 ≥ 40 字，支持前导零）与合法 `追踪/state.json`；已有正文编辑、`apply_patch` 与非小说工作区放行。
- 文件面板按设定、大纲、正文、追踪和运行产物分组，模板新书优先预览首章细纲，窄屏按单列排列。阅读排版隐藏 Markdown 注释，编辑仍显示原文。草稿按作品 ID 和文件恢复，重复点当前文件不重载；保留外部修改冲突处理（覆盖/放弃/另存副本），返回「我的作品」同样受未保存保护。有未保存修改时不能发起或续跑写作；点当前页签不会触发未保存确认；取消运行需二次确认。
- 作品卡、工作台章卡/导航及「阅读模式」使用同一份已提交正文清单，字数为去空白后的字符数；草稿、另存副本与大纲不计入。封面可用本地图片设置、替换或移除，阅读弹窗支持章内和跨章翻页。
- 游戏新建后保持 Host 返回的项目选中；构建/导出共享忙碌状态并显示产物信息，预览只接受自身 iframe 消息，运行错误去重且可交给 DeepSeek。
- 游戏新建弹窗将难度与游戏模板置于最前，内置从 `docs/kids-game-prompts/儿童卡通经典小游戏提示词样例.csv` 确定性转换的 1000 条 JSON 模板（简单 400、中等 301、复杂 200、困难 99）；选择模板自动填充可编辑的作品名、英文项目名和完整提示词，再沿用图片/视频导入与 DeepSeek 创建流程。运行 `npm run templates:games` 可重新生成 JSON。
- 游戏的预览、导出、构建信息和运行错误只对应当前选中的项目；新项目内容读到之前显示加载并禁用导出；详情弹窗打开时只运行这一个试玩实例。
- 游戏仍从工作区栏切换目录，从游戏项目卡切换预览。小说详情中的章节卡仍打开对应章节，和书架的一书一卡独立。

### 返回对话与 AI 会话投递

- 「返回对话」先保存模式及目标会话，再切到当前工作区的会话：当前会话已在该工作区时保持不变，否则优先本工作台最近使用过的会话，其次该工作区最近更新的会话（小说作品页按该书的 DSH 工作区）；归档、子代理与空白会话不作为目标。没有可用会话时停在原会话并给出提示。保存的交接状态只用于下一次恢复。
- `mycreator_open` 指令执行一次即确认清除，超过 60 秒未被领取则作废，刷新页面不会重放。
- 普通打开小说模式回到「我的作品」，从小说运行的「查看对话」返回时可恢复同一作品，不使用工作区路径交接。
- 工作台不再提供页内「DeepSeek 协作」抽屉、只读对话镜像或抽屉快捷指令。媒体提示词润色、游戏 AI 创建/修复/升级与小说流水线使用会话选择弹窗。小说只列所属空间内、实际目录相符的会话；手动调用 `novel_run_start({ novelId, runAction, chapter, instruction, sessionId })`，武侠快捷请求额外带 `quick: true`、`expectedStateRevision` 和幂等 `requestId`。快捷入口可复用此前确认的同书会话，Host 仍会重验。
- 图片／视频提示词润色和游戏 AI 协作，在确认会话选择后按需 `session_prepare_images` → `session_create` → `session_prompt`；受理后以原游标调用 `session_wait`，最多等待 10 分钟。`session_prompt` 只通过 `ctx.sessionController.prompt` 投递；`session_wait` 通过 `ctx.sessionController.wait` 读取最后一条已提交 `assistant/message` 的可见文本，不回退 `agents.followup`。这不是图片／视频生成任务轮询的时限，生成回执和轮询规则不变。
- 媒体/游戏等待期间 AI 发起按钮保持禁用，目标输入区覆盖灰色 loading 遮罩（媒体为提示词输入框、游戏创建为玩法需求输入框、游戏修复/升级为预览区，详情升级为详情预览区）。小说流水线不覆盖编辑器，而是在流水线卡片的当前阶段显示等待态与「查看对话」按钮（`onOpenConversation(sessionId)`）；运行中与等待作者裁决时提交按钮与其他启动入口禁用，轮询 1.5 秒一次并在终态/卸载时停止。
- 已受理的等待不随页面离开而中止，返回后结果仍在；等待遮罩提供「停止等待」（不取消 Agent）。等待完成后媒体 AI 润色用最终助手文本覆盖当前草稿提示词（保留图片/模型等其它字段；提示词在等待期间被改过时改为让作者决定是否使用），游戏动作重新扫描项目与预览；小说由 Host 校验阶段产物并推进账本，不把结果插入编辑器，只有作者在审稿面板点击「确认提交」才写入正文与状态。等待超时、需要审批/提问、空文本或读取失败时移除遮罩/标记阶段失败，不取消 Agent、不自动重发，并显示「查看对话」提示。
- 媒体 AI 等待、媒体生成、游戏构建/导出/新建与小说保存等操作互斥：媒体 AI 等待期间「立即生成」和作品卡片的继续提交/重试置灰禁用，媒体生成期间「AI 润色」置灰禁用；游戏 AI 等待期间新建、构建、导出及详情弹窗操作/关闭禁用且详情保持打开（新建弹窗在提示词受理后可以关闭，创建继续进行），游戏构建/导出期间 AI 入口禁用；小说运行中/等待裁决/保存中禁用发送与重新发起。互斥按钮使用原生禁用并同步拦截处理函数与快捷键，导航入口仍遵守目标保护。
- 新建会话通过 `ctx.sessionController.create` 创建；小说必须使用绑定空间的 `workspaceId`，投递前重验会话的实际目录。其他模式维持原来的工作区路径或 Host 默认位置规则。
- 所有会话派发入口（媒体 AI 润色、游戏 AI 创建/修复/升级、小说流水线的每个 AI 阶段）在投递提示词前，按「AI 协作模型」设置把目标会话的会话内模型选择切换为所选模型与推理等级；新建与已有会话同样应用，已一致时不重复记录。切换只记录会话内选择（`ctx.sessionController.resolveAgent` → `ctx.llm.resolveCallConfig` 校验 → `agent.model.select`），不调用 `ctx.sessionController.selectModel` 或 `ctx.agentDefaultModel.saveSelection`，因此不改动 DSH 全局默认模型。应用失败（会话无法解析或正忙、模型或等级不受支持）时不投递提示词并返回可读原因，媒体/游戏弹窗保持可重试，小说阶段标记失败可恢复；当前 DSH 缺少会话模型选择能力时降级为使用会话自身的模型继续派发，并在设置中提醒。未设置模型偏好时不触碰会话模型。
- 媒体 AI 润色在发送前把参考图、首帧和末帧落盘到 `<工作区>/.mycreator/attachments/`；没有当前工作区时回退到插件 state 目录。提示词包含所有图片的绝对路径，例如 `关联图片：<路径1>,<路径2>，基于 “<原提示词>” 提示词优化`，不使用 data URL。任一图片无法落盘时不会创建会话或投递。润色提示词无论是否带图都在末尾追加「最后只需要给出润色提示词，不需要其他信息。」；英文界面使用等义英文，小说与游戏动作不追加。
- 图片准备、会话创建或提示词受理失败时保留弹窗、目标选择、已创建会话、已落盘图片路径和文本供重试；同一意图的重试复用 `requestId` 和已创建会话。等待完成后留在工作台并显示成功提示，点击「查看对话」通过 `ctx.uiWorkspace.openSession(sessionId)` 打开并选中目标会话；该服务不可用时回退 `ctx.layout.selectPanel(null)` 并提示手动选择。`llm_models` / `llm_generate` Host 路由仅为既有 API 兼容保留，当前控制台不调用。

---

## 5. 安装与验证路径

> 兼容性声明：`engines.dsh` 为 `>=0.2.0-0 <0.5.0-0`（已在 DSH `0.4.0-rc.1` 对齐；依赖 DSH `0.4.0-rc.1` 与 React `19.3.1` 类型构建，兼容 DSH 0.2/0.3/0.4）。

```bash
DSH="/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh"
"$DSH" plugin --profile mycreator-dev add /Volumes/my/github/SimpleDSHPlugins/MyCreatorPlugin
"$DSH" --profile mycreator-dev --dump-config
"$DSH" --profile mycreator-dev
```

桌面 App 请在 **设置 → 插件** 页面安装/启用，勿用 CLI 强改 `desktop` profile。

---

## 6. 本地构建与测试

```bash
npm install
npm run build         # 构建 lib/index.js 与 lib/client.js（含 __ModuleLoader__.load 与纯度门禁）
npm run verify        # tsc 类型检查 + build 一致性 + check:bundle + 全部单测
npm run assets:inspiration          # 从锁定 thirdparty 数据重建六个案例库 zip、索引、缩略图与构建报告
npm run assets:inspiration:refresh  # 忽略旧缩略图与远程缓存，强制刷新缩略图
npm run assets:inspiration:check    # 只检查当前抽取与包数据，不下载、不写 assets
```

小说可用 `node scripts/smoke-novel-profile.mjs "$DSH"` 在隔离的临时 Web profile 验证。该脚本已在 DSH `0.3.0-rc.4` 验证目录浏览、独立空间及会话、作品隔离和重启恢复，不调用模型、不改桌面 profile。桌面系统目录选择仍需在实际 App 中手动验收。

资产构建的运行时依赖仍为空；以下工具只用于维护者重建 `assets/inspiration/`：

- Python 3 与 Pillow（`python3 -m pip install Pillow`）；可用 `INSPIRATION_PYTHON` 指定解释器。
- ffmpeg：为极少数以图片 URL 引用的视频源抽取首帧。视频字节不会进入 zip。
- 远程图片需要网络；可用 `INSPIRATION_IMAGE_PROXY='https://wsrv.nl/?url={url}'` 配置抓取代理，代理只在构建期使用。
- 原始下载缓存位于被忽略的 `.cache/inspiration-images/`；已提交的缩略图在默认构建中复用，故常规维护不需要重新下载全部图片。

---

## 7. 许可证与归属

本插件采用 **MIT** 许可证（见 [`LICENSE`](./LICENSE)），并依照 MIT 条款保留了对以下上游项目的完整版权声明（见 [`NOTICE`](./NOTICE)）：
- `dsh-mote-media` (`MuRanSea`, MIT)
- `dsh-game-studio` (`ZSeven-W`, MIT)
- `oh-story-dsh` (`zenstory-ai`, MIT)
