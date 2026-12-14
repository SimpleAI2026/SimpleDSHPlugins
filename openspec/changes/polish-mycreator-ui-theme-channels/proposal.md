# Proposal

## Why

`integrate-mycreator-plugin` 交付的 `MyCreatorPlugin` 已经把四模式工作台跑通，但界面层与渠道层留下以下必须收口的问题：

1. **视觉只有「一档深色」且是硬编码的。** `src/client/styles/console.ts` 里 `--mc-*` 变量保留暗色字面量兜底，`background: #080b12`、`#060910`、`rgba(0,0,0,0.22)`、`rgba(255,255,255,0.08)` 等值直接写在主题相关属性上。DSH 外壳把设计令牌定义在 `body` 与 `body[data-ds-dark-theme]` 上（`docs/dsh-plugin-dev/.../native-behaviour.md` §6），暗色下这些硬编码只是「碰巧对」；切到浅色后卡片、灯箱、编辑器、弹层会失焦、灰底配浅字，且 `.mc-hero h1` 的渐变标题因同时写了 `color` 而完全不显示渐变。
2. **选择控件存在真实的选择错误。** 模型下拉以 `m.id` 作为 `value`（`MediaStudio.tsx:387`），MiniMax 国内/国际两个渠道同名模型会产生重复键，选中第二个仍解析到第一个渠道；视频分辨率回退枚举 `512P/768P/1080P`（`MediaStudio.tsx:362`）与 `defaultParams` 的 `720p/1080p`（`model-capabilities.ts:24`）不一致，出现「触发器显示的值不在选项里」；`JimengSelect` 弹层按 `.mc-root` 裁剪、滚动即关闭（`JimengSelect.tsx:150-168`、`92-94`），在设置弹窗里滚动列表就把下拉关掉；设置弹窗的 `Escape` 挂在不可聚焦的 backdrop 上（`SettingsDialog.tsx:136`），实际按不到。
3. **渠道预置与控制台设置未对齐目标形态。** 当前渠道协议、密钥注入和模型目录散落在 Host 驱动中，MiniMax 与 OpenAI Images 无法作为独立创作者 SDK 复用；新增厂商需要重复处理鉴权、异步任务和结果归一化。设置页也缺少对应官方文档入口，默认图片/视频模型曾是自由文本或固定值，容易打错而静默失效。
4. **通用创作者 SDK 缺失。** `docs/api/` 已整理 MiniMax、秘塔 AI（Metaso）、火山方舟、阿里云百炼、可灵、智谱、Vidu、腾讯 TokenHub、百度千帆、OpenAI 与 Google Gemini 的官方图片/视频 API，但插件尚未形成统一调用面。需要在 `lib/creator_api_sdk` 交付可独立导入的 SDK，让调用方选择服务商并只提供 `apiKey` 即可获得默认端点、鉴权、模型目录和默认模型，同时迁移现有 MiniMax 实现，避免两套协议逻辑分叉。
5. **控件配色、密钥展示与连接探测仍有缺口。** 浅色下按钮被批量规则重新加上黑边，悬停可能出现白底白字；输入框使用次级灰底；顶部四个创作模式采用独立文本色与品牌渐变；主题样式仍集中在 `CONSOLE_CSS` 模板字符串。已配置密钥只有文字提示而没有固定掩码，Host 已有的 `probe` 路由也未接入密钥行，且静态模型目录不能被用作连接成功依据。

## What Changes

- **主题与外观（新能力 `mycreator-theme-appearance`）**
  - 以即梦 AI 暗色为视觉基准，补出等价的浅色皮肤；`--mc-*` 只允许从 `--dsw-alias-*` 派生，主题相关属性禁止硬编码色值。
  - 双套品牌变量挂在 `.mc-root` 下的 `body[data-ds-dark-theme]` / `body:not([data-ds-dark-theme])` 两个块，另加 `data-mc-scheme` 供手动覆盖；`.mc-root { color-scheme: light dark }` 让原生滚动条、密码框、`<input type="search">` 跟随。
  - 控制台设置新增「外观：跟随系统 / 浅色 / 深色」，默认跟随系统（`ctx.theme` 优先，`matchMedia` 兜底），持久化到 `mycreator.appearance.v1`。
  - 修复渐变标题（补 `-webkit-text-fill-color: transparent`）、浅色下的弹层/输入框/灯箱/编辑器/媒体占位底色与阴影。
  - 将唯一主题源码迁移到 `src/client/styles/style.css`，由 esbuild `text` loader 嵌入 Client 产物；动态定位与尺寸留在组件，颜色、背景、边框、阴影和状态色集中在该文件。
  - 浅色下普通按钮在正常与悬停态使用白底、全局主文本色和灰色边框；「立即生成」「返回对话」等主按钮使用主题色背景与高对比前景，避免白底白字。输入框、密码框、搜索框、文本编辑区统一白色输入底色，焦点轮廓继续使用全局焦点色。
  - 顶部「图片 / 视频 / 游戏 / 小说」的文字、图标、悬停和选中状态继承 DSH 全局语义令牌，移除独立的品牌渐变与选中黑边。
- **选择器与表单可靠性（新能力 `mycreator-select-reliability`）**
  - 模型选项改为 `channelId::modelId` 复合值，`modelById` 支持复合键并保留纯 id 兼容；`JimengSelect` 对重复 `value` 做确定性去重与开发期告警。
  - 选择器值域契约：`value` 不在选项内时显示为「未知值」态且不伪装成选中；模型目录变化时 `MediaStudio` 重新归一化草稿（模型消失 → 回落默认模型并重置参数）。
  - 弹层定位改以最近 `role="dialog"`/`.mc-modal` 为裁剪边界，滚动重算而非关闭；补 `Tab` / `Home` / `End` / `PageUp` / `PageDown`、`aria-activedescendant`、`aria-controls`。
  - 分辨率/比例/时长枚举单一来源 + 大小写归一，`paramsForModel` 回填 spec 原始枚举值。
  - 设置弹窗改为窗口级 `Escape` + 焦点陷阱 + `aria-labelledby`；空模型时模型胶囊直接给「去配置渠道」入口，不再打开空弹层。
- **通用创作者 SDK（新能力 `mycreator-creator-api-sdk`）**
  - 以 `src/host/creator_api_sdk/` 为唯一源码，构建独立 ESM 产物 `lib/creator_api_sdk/index.js` 与类型声明，并从包导出 `dsh-mycreator-plugin/creator_api_sdk`；构建脚本同步生成和校验，禁止手改 `lib/`。
  - 初始化仅要求 `provider` 与 `apiKey`；预设自动提供端点、鉴权头、模型目录、默认图片/视频模型和官方文档地址，高级调用可覆盖端点、超时与厂商专用参数。
  - 统一图片/视频提交、任务查询与等待、同步/异步状态、产物、部分失败和错误结构；所有网络与轮询支持 `AbortSignal`，密钥不得进入日志、错误或返回结果。
  - 按 `docs/api/` 接入 MiniMax、秘塔 AI（Metaso）、火山方舟、阿里云百炼、可灵、智谱、Vidu、腾讯 TokenHub、百度千帆、OpenAI、Google Gemini 的已核实 API Key 接口；OpenAI 仅图片，已关闭模型与需 AK/SK 的即梦视觉接口不纳入。
  - 将现有 MiniMax H3/旧版和 OpenAI Images 协议迁移到同一 SDK，Host 媒体服务改为调用 SDK；保留 `mote` 旧协议与 Host 持久化、审批、落盘职责。
  - 增加可取消、可超时、错误脱敏的真实非付费 `probeConnection`；仅使用已核实的官方轻量接口，缺少该接口的服务商返回 `probe_unsupported`，静态模型目录不得直接产生连接成功。
- **多渠道预置与设置固化（新能力 `mycreator-channel-presets`）**
  - 设置页提供上述官方服务商及既有 SiliconFlow 预设，默认仍为 MiniMax Global；智谱转为 SDK 官方预设并恢复对应密钥注入，不再暴露 `mote` 新增入口。
  - 服务商选择旁提供当前预设的官方文档链接，使用安全的站外打开方式并同步中英文无障碍名称。
  - 渠道保存确定性：`id` 只读且唯一、空 `channels` 数组回填默认渠道、留空密钥按 `id` 沿用、`imageChannelId`/`videoChannelId` 失效即清空并返回可见提示。
  - 默认图片/视频模型使用当前服务商模型目录驱动的 `JimengSelect`；切换服务商时回落到该预设默认模型，无视频能力时明确禁用并清空视频绑定。
  - 已配置密钥在输入框内显示固定 `********` 掩码，掩码仅用于展示，留空保存仍按渠道 `id` 沿用真实旧密钥，Host 不向 Client 下发真实值。
  - 在密钥配置行加入「测试连接」按钮，覆盖探测中、成功、失败、不支持、重复点击、切换服务商与关闭弹窗取消；新密钥探测不自动保存，留空探测使用 Host 已保存密钥。
  - 同步 `MyCreatorPlugin/README.md` SDK 用法、渠道表、能力限制、文档链接、默认端点、密钥掩码与连接探测说明。
- **MiniMax H3 接口接入（新能力 `mycreator-minimax-h3-api`）**
  - 图片：`MiniMax-H3-Image` / `MiniMax-H3-Image-Highspeed` 走 `POST /v1/images/generations`；带参考图时走 `POST /v1/images/edits`，支持 1 ~ 16 张参考图。
  - 视频：`MiniMax-H3` / `-Highspeed` / `-Lite` / `-Max` 走 `POST /v2/video_generation` 与 `GET /v2/query/video_generation/{task_id}`，首帧 / 尾帧 / 参考图使用 `content` 数组与 `role`。
  - 超时与重试：H3 图片接口 `retries: 0`、超时不低于 600 秒；逐项解析 `data[]` 的部分失败告警。
  - 旧 `image-01` 与 Hailuo 模型保持原接口，不改变既有行为。
- **选择器错位修复（并入 `mycreator-select-reliability`）**
  - 弹层改用不受 `backdrop-filter` 祖先影响的挂载点，修正输入卡与设置弹窗内的整体偏移；焦点陷阱放行弹层内焦点。

## Non-Goals（明确不做）

- 不做独立于 DSH 外壳的第二套主题系统，不注册自定义 `ctx.theme` 主题（避免品牌 token 泄漏到其他插件），不承诺自定义品牌主题零闪烁。
- 不改动布局契约（`main` / `sidebar.panellist` / `ctx.layout.selectPanel`）、Host 工具面、四模式功能边界与游戏/小说工作区行为。
- 不删除 `src/host/channels/mote.ts`：历史配置里的 `driver: 'mote'` 仍可读取执行，只是 UI 不再提供新增入口。
- 不接入文档已关闭的 OpenAI Sora、Google Imagen/Veo Preview，不实现需要 Access Key / Secret Key 的即梦视觉服务，不猜测可灵未逐页核实的模型路径或百度价格页未给出 ID 的模型。
- 不把百度千帆的人物分镜视频等复杂输入简化为普通提示词，不要求阿里云业务空间专属域名场景免除必要的端点配置。
- Metaso 首版仅接原生 V2 图片/视频生成、查询、模型列表与远端取消，不扩展到 Context IR、2K 再生成、积分、MCP 或 Ark/OpenAI 等兼容协议。
- 不引入 UI 组件库、CSS-in-JS 运行时、厂商官方 SDK 或新的重型依赖；`lib/` 仍全部由 `npm run build` 生成。
- 不新增「深色/浅色」以外的第三套皮肤，不引入主题市场、字体族切换、圆角自定义。
- 不改动 `docs/api/` 调研资料、`docs/how-to-build-a-dsh-plugin.md` 与 `thirdparty/` 既有样例业务文件。

## Capabilities

### New Capabilities

- `mycreator-theme-appearance`：`style.css` 单一主题来源、主题取值链（`--dsw-alias-*` → `.mc-root` 双套品牌变量 → 深色兜底）、即梦暗色/浅色视觉基准与对比度、普通按钮白底黑字与灰色边框、主按钮主题色背景与高对比前景、输入控件白色底色、顶部模式全局配色、`auto|light|dark` 三态外观偏好与持久化、`ctx.theme` 可选订阅与 `matchMedia` 回退、`color-scheme` 与原生控件跟随、卸载清理。
- `mycreator-select-reliability`：`JimengSelect` 值域唯一性与重复值防御、未知值显示、复合模型键与草稿归一化、弹窗内弹层定位与滚动重算、不受 `backdrop-filter` 祖先影响的弹层挂载、完整键盘与 ARIA 契约、设置弹窗对话框契约、参数枚举一致性、空目录去配置入口、渐变标题可见性。
- `mycreator-creator-api-sdk`：独立 `creator_api_sdk` 包导出与构建产物、仅需 API Key 的服务商初始化、统一模型目录与媒体任务、十一家官方协议适配、同步/异步结果归一、真实非付费连接探测、取消与脱敏、MiniMax/OpenAI 迁移及 Host 复用。
- `mycreator-channel-presets`：多服务商预设与默认 MiniMax 渠道、MiniMax 端点（Global/国内）切换、官方文档链接、渠道保存确定性（唯一 id / 空列表回填 / 密钥沿用 / 失效引用清理）、固定密钥掩码、密钥行连接探测及请求生命周期、默认模型下拉与绑定校验、旧 `mote` 入口收敛、文档与实现同步。
- `mycreator-minimax-h3-api`：H3 图片生成 / 图片编辑接口路由、H3 视频 V2 的 `content` 数组与角色映射、逐项结果与部分失败告警、600 秒超时与禁用重试、模型能力目录约束、旧 Hailuo 与 `image-01` 兼容；实现迁移后行为保持不变。

### Modified Capabilities

- （无；本 change 以新增能力承载增量，不修改 `integrate-mycreator-plugin` 内已声明能力的 Requirement 文本）

## Impact

- **代码面**：新增 `MyCreatorPlugin/src/host/creator_api_sdk/` 与独立 SDK 构建；同步调整 `src/host/channels/`、`src/host/media/`、`src/host/config/`、`scripts/build.mjs` 和 `package.json`。Client 主题源码由 `src/client/styles/console.ts` 收敛为 `src/client/styles/style.css`，另涉及 `src/client/ui/JimengSelect.tsx`、`src/client/app/ConsoleShell.tsx`、`src/client/features/media/MediaStudio.tsx`、`src/client/features/channels/SettingsDialog.tsx`、`src/client/domain/model-capabilities.ts`、`src/client/storage/works-storage.ts`、`src/client/i18n.ts`、`src/host/config/schema.ts`、`src/host/config/store.ts`、`src/host/media/catalog.ts`、`src/host/media/service.ts`、`src/host/routes/api.ts` 与 `README.md`。
- **构建与产物**：新增 `lib/creator_api_sdk/index.js` 与类型声明，全部由构建脚本生成并纳入 `check:build`；Client 构建通过 `.css: text` loader 将 `style.css` 嵌入 `lib/client.js`，CSS 改动未重新生成时构建一致性检查失败；`lib/client.js`、`lib/index.js` 由 `npm run build` 重新生成；`npm run verify`（`tsc` + `check:build` + `check:bundle` + Host/Client/SDK 契约单测）作为门禁。
- **兼容性**：新增独立 `dsh-mycreator-plugin/creator_api_sdk` 导入路径与 `probeConnection` 调用面；保留既有 `action: 'probe'` 路由、MiniMax/OpenAI 渠道 id、默认模型与作品/草稿格式。旧 `mote` 配置继续执行，原智谱自定义配置可迁移到官方 SDK 预设且密钥按原 id 保留。
- **验证**：新增主题单一来源、按钮/输入/导航配色、密钥掩码、密钥行探测、真实非付费探测与脱敏、选择器和渠道保存契约测试；`openspec validate polish-mycreator-ui-theme-channels --strict` 与 `--all --strict` 通过。
- **上游留档**：不改 `thirdparty/`，仅引用其作为 token 与主题属性用法的对照。
