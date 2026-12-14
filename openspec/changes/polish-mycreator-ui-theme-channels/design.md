# Design

## Context

- 现有产物：`MyCreatorPlugin`（包名 `dsh-mycreator-plugin`），Host `src/host/*` + Client `src/client/*`，构建产物 `lib/index.js`、`lib/client.js`，门禁 `npm run verify`（`tsc` + `check:build` + `check:bundle` + `node --test test/*.test.mjs`）。
- 外壳主题事实（`docs/dsh-plugin-dev/.../native-behaviour.md` §6、`plugin-frontend.md` §7）：设计令牌定义在 `body` 与 `body[data-ds-dark-theme]` 上；`alias` 层 78 个令牌中 66 个在暗色下翻转；`ctx.theme` 由 `@deepseek-ai/dsh-client-ui-theme` 提供，`overrideTokens` 值必须是 `{ light, dark }` 对；`ThemePresenter` 属于 `ui-layout`。
- 仓库内已验证可用的真实令牌：`--dsw-alias-bg-base`、`--dsw-alias-bg-layer-1/2/3`、`--dsw-alias-label-primary/secondary/tertiary`、`--dsw-alias-border-l1/l2`、`--dsw-alias-interactive-bg-hover`、`--dsw-alias-interactive-border-focus`、`--dsw-alias-state-success-primary`、`--dsw-alias-state-warning-primary`、`--dsw-alias-state-error-primary`、`--dsw-alias-bg-mask-1`、`--dsw-alias-label-on-accent`。
- 本 change 不改布局契约、Host 工具参数与四模式功能边界；在主题、选择控件和设置弹窗之外，新增独立 `creator_api_sdk` 并迁移 Host 媒体协议。`docs/api/` 是厂商接口与文档链接的事实来源。

## Goals / Non-Goals

**Goals**

1. 工作台在 DSH 深色与浅色外壳下都可读、可比对，暗色保持即梦观感。
2. 提供 `auto|light|dark` 三态外观并持久化，默认跟随外壳。
3. 选择控件在所有值域下「显示值 = 选项值 = 提交值」，跨渠道同名模型可区分。
4. 提供可独立导入的 `creator_api_sdk`，常规预设只需 provider + apiKey，统一十一家官方协议与任务结果。
5. 渠道预置覆盖多服务商，默认 MiniMax，文档链接准确，默认模型可选，写入确定、密钥不丢、引用不悬空。

**Non-Goals**

- 不注册自定义 `ctx.theme` 主题、不调用 `overrideTokens`（品牌变量限制在 `.mc-root` 内，不污染其他插件）。
- 不引入 UI 组件库 / CSS-in-JS 运行时 / 新依赖；样式仍以 `CONSOLE_CSS` 单文件全局注入 + `.mc-*` 前缀。
- 不删除 `mote.ts`、不迁移 `localStorage` 作品数据结构、不改 Host 工具参数。
- 不实现主题市场、字体切换、圆角自定义、动效偏好面板。
- Metaso 首版不接 Context IR、视频再生成、积分、MCP 与兼容协议，只实现原生 V2 媒体生成、查询、模型列表及视频远端取消。

## 现状缺陷清单（修复依据）

| # | 位置 | 现象 | 影响 |
| --- | --- | --- | --- |
| B1 | `styles/console.ts:3-13` | `--mc-*` 直接兜底暗色字面量 | 缺 token 时无问题，但掩盖了浅色缺失 |
| B2 | `console.ts:475`、`542`、`628`、`665`、`218`、`106`、`189`、`260`、`489-493`、`569` | `#080b12` / `#060910` / `rgba(0,0,0,.22)` / `rgba(255,255,255,.04~.1)` / `rgba(4,7,14,.72)` 等硬编码 | 浅色下媒体区、灯箱、编辑器、弹层、hover 失读 |
| B3 | `console.ts:289-297` | `.mc-hero h1` 同时 `background-clip: text` 与 `color: var(--mc-text)` | 渐变标题完全不显示 |
| B4 | `JimengSelect.tsx:150-168` | 裁剪边界取 `.mc-root`，未取弹窗 | 设置弹窗内弹层越过卡片边界 |
| B5 | `JimengSelect.tsx:92-94` | 滚动（capture）直接 `setOpen(false)` | 弹窗内滚动即丢失下拉 |
| B6 | `JimengSelect.tsx:231` | `key={item.value}` 无去重 | 重复值触发 React 键冲突、选中歧义 |
| B7 | `MediaStudio.tsx:387` + `model-capabilities.ts:15` | 模型选项 `value: m.id`，`find` 取首个 | 跨渠道同名模型无法选择另一渠道 |
| B8 | `MediaStudio.tsx:362` vs `model-capabilities.ts:24` | 视频分辨率回退 `512P/768P/1080P` vs `720p/1080p` | 触发器显示值不在选项内、参数被 `paramsForModel` 丢弃 |
| B9 | `MediaStudio.tsx:504`、`515`、`537` | 参数 `value` 取 `draft.params.*` 或硬编码回退 | 与本次 `options` 不同源，出现「未选中态」 |
| B10 | `SettingsDialog.tsx:136` | `Escape` 挂在不可聚焦 backdrop | 实际按不到，弹窗只能点关闭 |
| B11 | `SettingsDialog.tsx:160-161` | 渠道 `id` 可自由编辑 | 与既有密钥绑定失配、重复 id |
| B12 | `SettingsDialog.tsx:186-198` | 默认模型为自由文本 | 打错即静默失效 |
| B13 | `SettingsDialog.tsx:15-52`、`schema.ts:4-32`、`store.ts:184-190` | Client/Host 各自维护少量预设，密钥注入与模型目录分散 | 无法复用为统一 SDK，也无法可靠扩展多服务商 |
| B14 | `SettingsDialog.tsx:50-53` | 驱动下拉暴露 `mote` | 误导用户新增遗留网关渠道 |
| B15 | `store.ts:214-225` | 保存不去重；空数组静默忽略 | 无反馈、密钥可能串渠道 |
| B16 | `console.ts:395`、`810` + `JimengSelect.tsx:310` | 弹层 `position: fixed` 但祖先 `.mc-composer` / `.mc-modal-backdrop` 带 `backdrop-filter` | 祖先成为包含块，弹层整体错位，弹窗内还会被裁剪 |

## Decisions

### D1. 主题取值链：令牌 → 双套品牌变量 → 兜底

```text
--dsw-alias-*（外壳 body / body[data-ds-dark-theme]）
        │
        ▼
.mc-root { --mc-bg / --mc-surface / --mc-border / --mc-text / --mc-muted / --mc-accent ... }
        │
        ├── body[data-ds-dark-theme] .mc-root        → 暗色品牌端点（薄荷青/天青高饱和）
        ├── body:not([data-ds-dark-theme]) .mc-root  → 浅色品牌端点（同相更深、低饱和）
        └── .mc-root[data-mc-scheme="light"|"dark"]  → 手动覆盖（选择器特异性最高）
```

- `--mc-*` 定义一律写成 `var(--dsw-alias-xxx, <兜底>)`，兜底只用于「令牌缺失」而非「浅色适配」。
- 主题相关属性禁止字面量：新增约束落在 `CONSOLE_CSS` 审查清单 + 单测（正则扫描 `CONSOLE_CSS` 内的 `#0[0-9a-f]{5}`、`rgba(0, 0, 0`、`rgba(255, 255, 255` 是否只出现在允许区段）。允许区段：品牌渐变端点、按钮前景 `#06131f`、暗色兜底块。
- 手动覆盖选择器特异性高于 `body[...]` 版本，保证「外壳深色 + 用户选浅色」时以用户为准；规格上手动模式优先于外壳。

### D2. 即梦暗色基准与浅色映射表

| 语义 | 变量 | 暗色（基准） | 浅色 |
| --- | --- | --- | --- |
| 页面底 | `--mc-bg` | `#0b0f17` | `#f6f7fb` |
| 极光渐变 | `--mc-aurora-1/2` | `rgba(94,242,192,.09)` / `rgba(56,189,248,.07)` | `rgba(13,155,118,.08)` / `rgba(2,132,199,.07)` |
| 卡片面 | `--mc-surface` | `rgba(255,255,255,.045)` | `#ffffff` |
| 次级面 | `--mc-surface-2` | `rgba(255,255,255,.08)` | `#eef1f6` |
| 浮层底 | `--mc-popover-bg` | `#141a26` | `#ffffff` |
| 卡片与分隔装饰边框 | `--mc-border` | `rgba(148,163,184,.18)` | `#dde3ec` |
| 交互控件边框 | `--mc-control-border` | 继承原有控件边框 | `#707e91` |
| 交互控件焦点边框 | `--mc-control-focus` | 继承原有焦点色 | `#006b54` |
| 主前景 | `--mc-text` | `#eef3fa` | `#0f172a` |
| 次前景 | `--mc-muted` | `#8d9bb0` | `#5a6678` |
| 品牌主色 | `--mc-mint` | `#5ef2c0` | `#0d9b76` |
| 品牌辅色 | `--mc-accent` | `#38bdf8` | `#0284c7` |
| 选中底 | `--mc-active` | `rgba(94,242,192,.14)` | `rgba(13,155,118,.10)` |
| 媒体占位 | `--mc-media-bg` | `#080b12` | `#e8ecf3` |
| 舞台底 | `--mc-stage-bg` | `#060910` | `#eef2f8` |
| 编辑区底 | `--mc-editor-bg` | `rgba(0,0,0,.22)` | `#ffffff` |
| 遮罩 | `--mc-mask` | `rgba(4,7,14,.72)` | `rgba(15,23,42,.36)` |
| 阴影 | `--mc-shadow-1/2` | `0 16px 40px rgba(0,0,0,.24)` / `0 24px 64px rgba(0,0,0,.52)` | `0 12px 32px rgba(15,23,42,.08)` / `0 20px 48px rgba(15,23,42,.12)` |

- 品牌渐变 `.mc-btn.primary` / `.mc-send-circle` 前景固定 `#06131f`（薄荷青底两色下都深），符合「品牌色渐变两色一致」的既有例外。
- 浅色下 `backdrop-filter` 保留，但玻璃 alpha 降为 `rgba(255,255,255,.72)`，避免糊在浅底上看不出层。
- 灯箱/标签徽标：暗色 `rgba(8,12,20,.78)` + `#e2e8f0`；浅色 `rgba(255,255,255,.86)` + `#0f172a`。

### D3. 外观三态与 DSH 主题订阅

```ts
type Appearance = 'auto' | 'light' | 'dark';   // 默认 'auto'
const APPEARANCE_KEY = 'mycreator.appearance.v1';
```

- 读取顺序：`storage.loadAppearance()` → 校验枚举 → `auto`。
- `auto`：`ctx.get('theme')` 存在且暴露当前配色时用其 `colorScheme`（注册 `theme/change` 监听）；否则 `matchMedia('(prefers-color-scheme: dark)')` + `body[data-ds-dark-theme]` `MutationObserver`（二选一，优先 matchMedia，`MutationObserver` 仅在 `matchMedia` 不可用时启用）。
- `light` / `dark`：`.mc-root[data-mc-scheme]` 写值，`auto` 时移除属性；同时设置 `style.colorScheme`。
- 所有监听在 `ctx.effect` 或 `useEffect` 中注册并返回清理；`mounted` 标记防止卸载后 `setState`。
- 不注入 `theme` 到 `export const inject`（避免把主题服务变成硬依赖）：运行时 `ctx.get('theme')` 探测，与现有 `ctx.get('layout')` 做法一致。

### D4. `JimengSelect` 重写要点

**状态机**：`closed → measuring → open → closing`。`measuring` 阶段先算放置再渲染，避免首帧闪烁与二次布局。

**放置算法（伪代码）**

```text
bounds = closest('[role="dialog"]') ?? closest('.mc-modal') ?? closest('.mc-root') ?? viewport
menuWidth = clamp(max(anchor.width, width), 160, bounds.width - 2*margin)
spaceBelow = bounds.bottom - anchor.bottom - gap
spaceAbove = anchor.top - bounds.top - gap
upward = spaceBelow < 180 && spaceAbove > spaceBelow
left = clamp(anchor.left, bounds.left + margin, bounds.right - margin - menuWidth)
maxHeight = clamp(upward ? spaceAbove : spaceBelow, 120, 320)
```

- 滚动：监听 `scroll`（capture）时若事件目标在弹层内则忽略；否则 `requestAnimationFrame` 节流重算 `placement`，**不关闭**。窗口 `resize` 同样重算。
- 关闭条件仅三种：外部 `pointerdown`、`Escape`、选中项。`Tab` 关闭但不阻止默认（让焦点正常离开），`window.blur` 关闭。
- 去重：`useMemo` 内按 `value` 建 `Set`，重复项丢弃并 `console.warn('[mycreator] duplicate option value', value)`（`process.env.NODE_ENV !== 'production'` 或测试环境下输出一次）。
- 未知值：`activeOption` 缺失且 `value !== ''` → 触发器加 `mc-select-trigger--unknown` 类，`title={value}`，弹层无 `aria-checked="true"`。
- 键盘：`ArrowUp/ArrowDown` 循环、`Home/End`、`PageUp/PageDown`（步长 5）、`Enter` 确认、`Escape` 关闭并回焦、`Tab` 关闭。高亮项通过 `aria-activedescendant` 指向 `mc-opt-<id>`。
- ARIA：`role="listbox"`（列表）+ `role="option"`（项），分组标题 `role="presentation"`；触发器 `aria-haspopup="listbox"`、`aria-expanded`、`aria-controls`。从 `menuitemradio` 迁移到 `listbox/option` 更贴近「选择器」语义，并保留 `aria-checked` 以兼容读屏播报。

### D5. 模型复合键与参数枚举归一

```ts
// 复合键：channelId::modelId；同时接受裸 modelId 以兼容旧草稿/旧工具返回
export function modelOptionValue(m: ModelSpec): string { return `${m.channelId}::${m.id}`; }
export function parseModelOptionValue(v: string): { channelId?: string; modelId: string } {
  const idx = v.indexOf('::');
  return idx < 0 ? { modelId: v } : { channelId: v.slice(0, idx), modelId: v.slice(idx + 2) };
}
export function modelById(models, type, value): ModelSpec | null {
  const { channelId, modelId } = parseModelOptionValue(value ?? '');
  const list = models[type] || [];
  return (channelId ? list.find((m) => m.channelId === channelId && m.id === modelId) : undefined)
    ?? list.find((m) => m.id === modelId) ?? null;
}
```

- `MediaDraft.modelId` 保存复合值；`defaultParams` / `paramsForModel` 不变，仍按 `ModelSpec` 计算。
- 枚举归一：新增 `resolveEnum(options, value)`，大小写不敏感匹配并返回**选项字面量**；`MediaStudio` 的三个参数选择器 `value={resolveEnum(options, draft.params.x)}`，`onChange` 写回选项字面量。
- 单一来源：`ratioOptions/resolutionOptions/durationOptions` 由 `capabilityOptions(model, kind)` 纯函数产出（含回退默认），组件内不再写死第二套数组。
- 草稿归一化：`useEffect([models, kind])` 内若 `modelById(...)` 为 `null` 且 `draft.modelId !== null`，回落到 `state.imageModel/videoModel` 解析结果 → 首个可用 → 置 `null` 并重置 `params = defaultParams(picked)`。

### D6. `SettingsDialog` 服务商、文档与默认模型

- 保持当前精简结构：`Header` / `外观` / `服务预设` / `默认模型` / `Footer`，不恢复驱动、端点、模型数组等自由编辑字段。外观选择仍即时生效，其余配置点击保存后写入。
- 服务商行使用 `JimengSelect + <a>`：选项值是稳定预设 id；旁边「查看官方文档」链接读取同一预设的 `docsUrl`，`target="_blank"`、`rel="noopener noreferrer"`，并具备本地化无障碍名称。
- Client 不再维护第二份硬编码模型目录。Host 在既有 `state` 响应中返回脱敏 `providerPresets`（id、名称、文档、能力、默认模型和模型 spec），API Key、鉴权头与内部请求配置不下发。
- 初次打开时，若当前渠道与已保存默认模型匹配则回显；切换服务商时清空密钥输入、重置消息，并把两个模型选择回落到新服务商默认值。模型选项按 `kind` 过滤，值沿用 `channelId::modelId` 复合键。
- OpenAI、SiliconFlow 等无视频预设的视频选择器显示「不支持」并禁用，保存时 `videoChannelId` 与 `videoModel` 均为空；无图片模型的服务商同理，不把空字符串当有效模型提交。
- 保存 payload 继续走既有 `config` 动作，只提交当前预设启用的渠道与两个默认绑定；空白密钥按原渠道 id 沿用。Host 校验默认模型确实存在于该渠道对应类型目录，失效引用清理并返回可见提示。
- 关闭契约保持窗口级 `Escape`、焦点陷阱、弹层焦点放行与关闭回焦；文档链接纳入 `a[href]` 焦点循环，不新增原生 `<select>`。
- Host 写入顺序：`channels 规范化 → 空 id 拒绝 → 按 id 去重 → 密钥沿用 → 空列表回填 MiniMax → 模型/类型/渠道引用校验与清理`。错误仍以 `{ status: 400, data: { ok: false, error: { message, details? } } }` 返回。

### D7. 服务商预设目录与默认模型

`creator_api_sdk/presets.ts` 是服务商元数据唯一来源；`DEFAULT_CHANNELS` 由其派生，Client 只消费 Host 返回的脱敏副本。默认模型下表是**新预设**默认值，已有配置中的 `image-01` / Hailuo 选择不被重写。

| provider / 预设 | 默认图片模型 | 默认视频模型 | 默认端点与文档 |
| --- | --- | --- | --- |
| `minimax` / `minimax-cn` | `image-01`（兼容默认，H3 可选） | `MiniMax-Hailuo-2.3`（兼容默认，H3 可选） | `api.minimax.io` / `api.minimax.cn`；`platform.minimax.io/docs` / `platform.minimax.cn/docs` |
| `metaso` | `MiniMax-H3-Image` | `MiniMax-H3` | `metaso.cn`；`metaso.cn/minimax-h3/api-docs` |
| `volcengine` | `doubao-seedream-5-5-261028` | `doubao-seedance-2-5-260628` | `ark.cn-beijing.volces.com/api/v3`；`ark.volcengine.com/.../model-list` |
| `aliyun` | `qwen-image-3.0-pro` | `wan3.0-video` | `dashscope.aliyuncs.com/api/v1`；`help.aliyun.com/zh/model-studio/` |
| `kling` | `kling-4.0` | `kling-4.0` | `api-beijing.klingai.com`；`klingai.com/document-api/` |
| `zhipu` | `glm-image` | `cogvideox-3` | `open.bigmodel.cn/api`；`docs.bigmodel.cn/` |
| `vidu` | `viduq2` | `viduq3-pro` | `api.vidu.cn`；`platform.vidu.cn/docs` |
| `tencent` | `hy-image-v3.5-preview` | `hy-video-v1.5` | `tokenhub.tencentmaas.com`；`cloud.tencent.com/document/product/1823/135744` |
| `baidu` | `musesteamer-air-image` | `ernie-wizshot-me`（需结构化输入） | `qianfan.baidubce.com`；`cloud.baidu.com/doc/qianfan/s/rmh4stp0j` |
| `openai` | `gpt-image-2.6-flare` | 无 | `api.openai.com`；`developers.openai.com/api/docs/guides/image-generation` |
| `google` | `gemini-nano-banana-3` | `gemini-omni-1.2-flash` | `generativelanguage.googleapis.com`；`ai.google.dev/gemini-api/docs/image-generation` |
| `siliconflow` | `Kwai-Kolors/Kolors` | 无 | `api.siliconflow.cn/v1`；`docs.siliconflow.cn/` |

- MiniMax 旧 `api.minimaxi.com` 不重写，用户显式切换国内预设时才写 `api.minimax.cn`。阿里云业务空间专属域名、Vidu 国际站、可灵新加坡站与腾讯国际站通过可选 `baseUrl` 覆盖，不要求普通预设用户填写。
- 环境变量按预设 id 注入：`MINIMAX_API_KEY`、`METASO_API_KEY`、`ARK_API_KEY`、`DASHSCOPE_API_KEY`、`KLING_API_KEY`、`ZHIPU_API_KEY`、`VIDU_API_KEY`、`TENCENT_API_KEY`、`QIANFAN_API_KEY`、`OPENAI_API_KEY`、`GEMINI_API_KEY`、`SILICONFLOW_API_KEY`。显式渠道密钥优先于 credentials 与环境变量。
- `normalizeChannel` 保留旧 id 和 `mote`；旧 `openai-images` 映射到 SDK OpenAI 兼容适配器，旧 `zhipu` 映射到智谱适配器。已有 `state.json` 仅在实际保存时规范化，不在升级时静默重写。

### D9. MiniMax H3 接口映射

以下行为整体迁往 `src/host/creator_api_sdk/providers/minimax.ts`，现有 `src/host/channels/minimax.ts` 不再保留平行协议实现；模型目录与结果结构继续供 Host 复用。

| 能力 | 模型 | 创建 | 查询 |
| --- | --- | --- | --- |
| 文生图 | `MiniMax-H3-Image`、`-Highspeed` | `POST /v1/images/generations` | 同步返回 |
| 图片编辑 | 同上 | `POST /v1/images/edits`（`images: [{image_url}]`） | 同步返回 |
| 视频 V2 | `MiniMax-H3`、`-Highspeed`、`-Lite`、`-Max` | `POST /v2/video_generation`（`content[]`） | `GET /v2/query/video_generation/{task_id}` |
| 旧视频 | `MiniMax-Hailuo-*`、`T2V-01`、`I2V-01` | `POST /v1/video_generation` | `GET /v1/query/video_generation` + `files/retrieve` |
| 旧图片 | `image-01`、`image-01-live` | `POST /v1/image_generation` | 同步返回 |

- H3 图片请求体：`model` / `prompt` / `n` / `size: "auto"` / `aspect_ratio` / `area`（取 `resolution`）/ `response_format: "url"` / `aigc_watermark`。`size` 与 `aspect_ratio`、`area` 互斥，恒用 `auto` 组合避免 400。
- H3 图片超时 600 秒、`retries: 0`；上游不保证幂等，重试会重复计费。
- H3 图片响应逐项解析：成功项取 `url` / `b64_json`，失败项 `error` 汇总到任务告警；全失败抛错。
- 视频 `content`：`{type:'text',text}` 必有；首尾帧 `{type:'image_url',image_url:{url},role}`；参考图 `role:'reference_image'`（≤ 9）。`ratio` 对文生视频必填且不得为 `adaptive`，图生视频由服务端忽略，故统一发送具体比例。
- 查询版本判定：本进程创建的任务按 `localTasks` 里的 `model` 选择 V1/V2；未知来源先试 V2，404 时回落 V1，避免重启后旧任务查不到。
- 模型目录新增 H3 家庭，参数按官方限制落值，禁止在组件内另写枚举（沿用 D5 单一来源）。

### D10. 弹层挂载点与包含块

```text
触发元素 (.mc-select-trigger)
      │ closest('.mc-root')
      ▼
createPortal(popover, .mc-root)   ← 不含 backdrop-filter / transform
      │ position: fixed + viewport 坐标
      ▼
对齐触发器，且 z-index 高于弹窗遮罩
```

- 挂载点优先 `.mc-root`（保留 `--mc-*` 变量作用域），取不到时回退原地渲染。
- `z-index` 保持 95，高于 `.mc-modal-backdrop` 的 60，低于 toast。
- 设置弹窗 `focusin` 陷阱跳过 `.mc-popover` 内的元素，避免搜索框被抢焦点；`Escape` 仍由弹窗先判断「有展开的选择器」后放行。
- `react-dom` 已在 `PLATFORM_EXTERNALS`，不新增依赖、不破坏 bundle 纯度门禁。

### D11. `creator_api_sdk` 目录、公开调用面与构建

```text
src/host/creator_api_sdk/
  index.ts                 # createCreatorClient、公开类型与预设导出
  types.ts                 # Provider、ModelSpec、MediaTask、Artifact、错误类型
  presets.ts               # 端点、鉴权、文档、默认模型与能力元数据
  client.ts                # listModels / generateImage / generateVideo / getTask / waitForTask / cancelTask
  core/{request,tasks,errors}.ts
  providers/{minimax,metaso,openai,volcengine,aliyun,kling,zhipu,vidu,tencent,baidu,google}.ts
lib/creator_api_sdk/
  index.js                 # 独立 Node ESM bundle
  index.d.ts + 引用类型声明 # 由 TypeScript 声明输出生成
```

```ts
import { createCreatorClient } from 'dsh-mycreator-plugin/creator_api_sdk';

const client = createCreatorClient({ provider: 'minimax', apiKey });
const image = await client.generateImage({ prompt: '一只橘猫', signal });
const video = await client.generateVideo({ prompt: '纸船漂过池塘', waitSeconds: 0, signal });
const settled = await client.waitForTask(video.id, { signal });
```

- 必填初始化项只有 `provider`、`apiKey`；可选项为 `baseUrl`、`timeoutMs`、`pollIntervalMs`、`fetch` 与厂商专用配置。`fetch` 注入用于契约测试，生产默认 Node 22 全局 `fetch`。
- 生成输入沿用 Host 已有模型、比例、清晰度、时长、参考素材、`providerOptions` 与生命周期回调，省略 model 时从预设解析。`listModels` 返回带类型和约束的目录；`getTask` 可接收模型提示以区分 MiniMax V1/V2。
- 统一任务复用当前 `media.task` 结构，新增 `provider`，产物支持上游 URL 与 Base64。SDK 不写磁盘、不读 DSH Profile、不触发审批，避免独立调用与 Host 副作用耦合。
- `scripts/build.mjs` 增加第三个 esbuild 入口（`platform: 'node'`、`format: 'esm'`、Node 22、仅外部化 `node:*`），并用已安装的 TypeScript 编译器 API 捕获声明输出；`write: false` 同样生成内存结果供 `check:build` 比较。
- `package.json` 增加子路径导出：`types: ./lib/creator_api_sdk/index.d.ts`、`import: ./lib/creator_api_sdk/index.js`。`files` 已包含整个 `lib/`，无需 vendor 厂商 SDK 或新增运行时依赖。
- 构建仍先清空 `lib/`，随后一次性写 Host、Client 与 SDK 全部产物；任何 SDK JS/声明缺失或过期均使 `check:build` 失败。

### D12. 厂商协议映射与共同任务内核

| 服务商 | 创建接口 | 查询与结果映射 |
| --- | --- | --- |
| Metaso | `/api/minimax/v2/image_generation`；`/api/minimax/v2/video_generation` | 图片 `/api/minimax/v2/query/image_generation/{taskId}`；视频 `/api/minimax/v2/query/video_generation/{taskId}`；均为异步，`task.content.url` |
| 火山方舟 | `/images/generations`；`/contents/generations/tasks` | `/contents/generations/tasks/{id}`；`data[]` / `content.video_url` |
| 阿里云百炼 | Qwen `/services/aigc/multimodal-generation/generation`；Wan `/services/aigc/video-generation/video-synthesis` | `/tasks/{task_id}`；`output.choices` / 异步视频 URL，视频提交带 `X-DashScope-Async: enable` |
| 可灵 | `/image-generation/kling-4.0`；`/omni-video/kling-4.0` | `/tasks?task_ids=...`；任务结果 URL |
| 智谱 | `/paas/v4/images/generations`；`/paas/v4/videos/generations` | `/paas/v4/async-result/{id}`；`data[]` / `video_result[]` |
| Vidu | `/ent/v2/reference2image`；按输入选择 `text2video` / `img2video` / `reference2video` / `start-end2video` | `/ent/v2/tasks/{id}/creations`；`creations[]` |
| 腾讯 TokenHub | `/v1/wand/hunyuan-image/v35-generation`；`/v1/wand/hunyuan-video/generation` | `/v1/wand/hunyuan-video/tasks/{task_id}`；`choices` / `videos[]` |
| 百度千帆 | `/v2/musesteamer/images/generations`；`/v2/mm/ernie/ernie-wizshot-me` | `/v2/mm/ernie/tasks?task_id=...`；`data[]` / `content.video_url` |
| OpenAI | `/v1/images/generations`；参考图/编辑使用 multipart `/v1/images/edits` | 同步 `data[].url/b64_json`；不提供视频 |
| Google Gemini | `/v1beta/interactions`（图片与 Omni 视频） | 同步遍历 `steps[].model_output.content`，提取 image/video Base64；带 `x-goog-api-key` 与 `Api-Revision` |
| SiliconFlow | OpenAI 兼容 `/v1/images/generations` | 同步 `data[]`；不提供视频 |

- Metaso 使用独立 provider，即使模型名与 MiniMax 相同也不共享路由。图片最多 3 张参考图且异步查询；H3 支持 4–30 秒（2K 为 4–15），HappyWan 使用 `model_parameters` 承载音频/seed，Seedance 按型号限制 4K、1080p 与时长。可用 `GET /api/minimax/v1/models` 做目录探测，静态能力约束仍随包内置。
- Metaso 创建请求携带 UUID `Idempotency-Key`：Host 在 prepare 阶段生成并持久化，独立调用方可显式传入；相同提交重试复用原键和参数，不因为支持幂等就开启默认自动重试。视频远端取消调用 `DELETE /api/minimax/v2/video_generation/{taskId}`，图片未声明取消能力。
- 每个 provider adapter 只负责参数校验、官方请求体、提交/查询路径和响应映射；共享内核负责鉴权头、超时、脱敏、可取消 fetch/sleep、状态归一和本地同步任务登记。
- 阿里云默认模型仅纳入已定义输入映射的 Qwen Image 与 Wan 系列；HappyWan 等专属域名模型只有在显式覆盖业务空间 `baseUrl` 后启用。可灵其他型号、TokenHub 第三方托管模型不在没有路径资料时猜测接入。
- 百度视频通过 `providerOptions` 接收 `scene_type`、`personas`、`fragments`，适配器校验官方必填结构；其模型在通用简单提示词 UI 中标记为需要高级输入，不误导用户直接生成。
- 所有付费创建请求 `retries: 0`；查询可对网络错误、429 和 5xx 做有限退避。同步 Google/Base64 与 H3 图片使用适配后的长超时，其他模型使用各自目录配置。
- 状态映射集中处理大小写与别名：queued/submitted/created/preparing/pending → `queued`，running/processing → `running`，success/succeeded → `succeeded`，fail/failed → `failed`，cancelled/canceled → `cancelled`。未知状态返回 `running` 并保留原始状态告警，不伪造终态。

### D13. Host 迁移、取消与密钥边界

- `createMediaService` 按规范化渠道创建并缓存 SDK client，配置保存时同时清空模型与 client 缓存。旧 `openai-images` 和新增 provider id 经显式映射进入 SDK；只有 `mote` 继续走 `src/host/channels/mote.ts` 与通用 `/media/v1` 协议。
- `media/catalog.ts` 改为聚合 SDK 模型目录；`media/service.ts` 删除 MiniMax/OpenAI 分支和旧驱动实例化；`media/tasks.ts` 对全部 SDK 异步服务商调用对应 `client.getTask`，不再只筛选 MiniMax/Mote。
- `submissions.ts` 以模型能力和 SDK 支持为准，不再硬编码“只有 MiniMax/Mote 支持视频”。既有 prepare → accepted → status 落盘顺序、`onDispatch` / `onAccepted`、多图拆分与付费审批保持在 Host。
- MiniMax 任务查询把持久化模型作为版本提示；本进程未知模型时才保留 V2 → V1 回退。OpenAI/Google 返回的 Base64 由 Host 既有 artifact 层嗅探 MIME、写文件和生成资产 URL，SDK 本身不落盘。
- 独立 SDK 与 Host 均使用共享 `AbortSignal` 请求和睡眠。Host 的本地取消只中断等待；`mote` 与 Metaso 视频可调用各自远端取消接口，只有上游确认后才能声明 `cancelled`，其他 provider 保持仅本地中止。
- 密钥解析仍是显式配置 > `ctx.credentials` > 环境变量。SDK client 保存在 Host 私有缓存，不进入 `state`、`providerPresets`、工具结果或 Client bundle；错误构造先移除密钥、带密钥 URL 与 Authorization 内容再抛出。

### D14. 迁移步骤与风险控制

1. 先引入 SDK 骨架与 MiniMax/OpenAI 适配，运行现有 Host 契约证明 parity；再切 Host 调用并删除旧协议文件，最后逐家新增 provider，避免一次性改写导致无法定位回归。
2. 旧配置只在用户保存时规范化，保留旧渠道 id、密钥与模型；新增预设不自动启用，避免升级后向错误厂商发送任务。回滚时可恢复旧 Host 驱动，既有 `state.json` 无需逆向迁移。
3. [官方文档之间模型清单不一致] → 只暴露已实现且测试覆盖的模型，把控制台模型广场作为用户最终可用性依据，不用价格页推断 ID。
4. [临时 URL 过期与 Base64 大响应] → 保持上游/本地产物区分，Host 及时落盘；限制参考素材与响应大小，取消和超时贯穿读取过程。
5. [真实付费与联调风险] → `npm run verify` 全部使用测试桩，不自动消耗额度；只有用户提供对应 Key 并明确批准后才做真实小参数生成，没有实测的厂商不得标记为已联调验收。

### D8. 验证矩阵与分阶段验收

| 用例 | 层级 | 断言 |
| --- | --- | --- |
| T1 主题变量来源 | 单测（读 `CONSOLE_CSS`） | 所有 `--mc-*` 定义含 `var(--dsw-alias-`；出现 `body[data-ds-dark-theme] .mc-root` 与 `body:not([data-ds-dark-theme]) .mc-root` 两段 |
| T2 硬编码扫描 | 单测 | 主题相关声明中不再出现 B2 列出的字面量（白名单仅品牌渐变/按钮前景/兜底块） |
| T3 渐变标题 | 单测 | `.mc-hero h1` 规则含 `-webkit-text-fill-color: transparent` |
| T4 外观持久化 | 渲染测试 | 写入 `mycreator.appearance.v1=dark` → `.mc-root[data-mc-scheme="dark"]`；非法值回落 `auto` 且无属性 |
| T5 跟随系统 | 渲染测试 | mock `matchMedia` 触发 `change` → 根节点 `style.colorScheme` 切换 |
| T6 重复 value | 渲染测试 | 传重复 `options` → 只渲染一项、无重复 key、`console.warn` 一次 |
| T7 未知值 | 渲染测试 | `value` 不在选项 → 触发器显示原值、无 `aria-checked="true"` |
| T8 弹窗内定位 | 渲染测试（mock `getBoundingClientRect`） | 弹层 `left+width <= dialog.right`，下方不足时 `bottom` 定位 |
| T9 滚动不关闭 | 渲染测试 | 弹窗容器派发 `scroll` → 弹层仍存在 |
| T10 键盘 | 渲染测试 | `ArrowDown`→`Enter` 选中；`Escape` 关闭并回焦；`End` 跳末项 |
| T11 复合模型键 | 纯函数 | 两个渠道同名 `image-01`，复合值分别解析到各自 `channelId`；裸 `image-01` 回落首个 |
| T12 枚举归一 | 纯函数 | `resolveEnum(['768P','1080P'],'1080p') === '1080P'`；`paramsForModel` 保留 spec 值 |
| T13 草稿归一化 | 渲染测试 | 删除当前模型后保存 → 草稿切默认模型并重置参数 |
| T14 渠道去重 | Host 单测 | 重复 id → 保留首个；返回列表 id 唯一 |
| T15 空列表回填 | Host 单测 | `channels: []` → 返回 MiniMax 默认渠道 |
| T16 空 id 报错 | Host 单测 | 缺 id → 400 + 可读 message，配置不变 |
| T17 密钥沿用 | Host 单测 | 留空 apiKey → 沿用同 id 旧密钥 |
| T18 引用清理 | Host 单测 | 删除渠道后 `imageChannelId` 被清空 |
| T19 遗留配置 | Host 单测 | `driver:'mote'` / `id:'zhipu'` 可加载执行，不因预置变更报错 |
| T20 文档一致 | 脚本/人工 | README 渠道表与 SDK 预设逐项对齐，覆盖端点、默认模型、能力限制与文档链接 |
| T21 SDK 独立导入 | Node 契约测试 | 从包子路径导入并创建 client，无 Cordis/DOM；TypeScript 能解析声明，`check:build` 覆盖 SDK 产物 |
| T22 初始化与鉴权 | SDK 单测 | 仅 provider + apiKey 可解析默认端点/模型；Vidu Token、Google `x-goog-api-key`、其余 Bearer 正确；空 key 无网络请求 |
| T23 十一家协议映射 | SDK 测试桩 | 每家已支持图片/视频接口的方法、路径、请求体、查询与结果映射符合 `docs/api/`，付费提交零自动重试 |
| T24 统一任务与取消 | SDK 单测 | 同步/异步、部分失败、等待预算、AbortSignal、未知状态与错误脱敏符合规格 |
| T25 MiniMax/OpenAI parity | Host + SDK 契约 | 现有 H3/V1/OpenAI 用例全绿，Host 与独立 SDK 请求一致，旧协议实现无平行副本 |
| T26 服务商文档链接 | Client JSDOM | 链接与当前预设一致，`target/_blank` 与安全 rel 完整，切换 Vidu/Google 后同步更新且键盘可聚焦 |
| T27 默认模型下拉 | Client JSDOM + Host | 两个 JimengSelect 按服务商/类型过滤；切换回落默认；保存模型绑定生效；OpenAI 视频禁用并清空 |
| T28 Metaso 原生协议 | SDK + Host 测试桩 | 异步图片/视频各自创建与查询正确；同名模型不走 MiniMax；UUID 幂等复用、模型约束、视频 DELETE 远端取消和图片不声明取消符合 `metaso.md` |

**分阶段验收**

1. 阶段 A（主题）：T1–T5 通过，`npm run build` 产物在深/浅两色下人工走查四模式 + 设置弹窗 + 灯箱。
2. 阶段 B（选择器）：T6–T13 通过，人工验证「双渠道同名模型」「视频分辨率」「弹窗内滚动」三个原始缺陷场景。
3. 阶段 C（渠道）：T14–T20 通过，用真实 MiniMax / SiliconFlow Key 或 `probe` 做一次端到端探测，确认默认端点与模型目录。
4. 阶段 E（SDK 核心与迁移）：T21、T24、T25 通过，独立 Node 示例只传 provider + apiKey 在测试桩完成图片/视频闭环，MiniMax/OpenAI 旧测试无回归。
5. 阶段 F（多服务商与设置）：T22、T23、T26、T27、T28 通过；人工走查截图红框位置的服务商文档链接和两个默认模型下拉，OpenAI 视频不支持状态清晰，Metaso 文档链接与默认 H3 模型正确。
6. 阶段 G（收尾）：`npm run verify` 与 `openspec validate polish-mycreator-ui-theme-channels --strict`、`--all --strict` 全绿；更新 `MyCreatorPlugin/README.md`。真实厂商仅在用户明确提供 Key 与付费批准后逐家验收，否则交付说明保留「测试桩通过、真实服务未联调」。
