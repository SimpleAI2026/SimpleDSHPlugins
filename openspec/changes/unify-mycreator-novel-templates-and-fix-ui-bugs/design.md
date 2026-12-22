# Design

## Context

动机见 `proposal.md`。排查基线是工作区中的 `dsh-mycreator-plugin` 0.10.0（含未提交改动）：类型检查、构建一致性、Bundle 检查和 388 项测试全部通过，因此下列问题都没有现有测试覆盖。

排查方式：**复现** = 用一次性测试页（真实客户端源码 + 真实 Host 构建物 + 假的 DSH 服务，无头 Chrome，主题为插件自带回退色值）观察到；**代码** = 只由阅读代码确认，实施时须先补失败用例。两者都不是真实 DSH 桌面 GUI 验收。

| # | 缺陷 | 位置（`MyCreatorPlugin/src/client/`） | 依据 |
| --- | --- | --- | --- |
| B1 | 对话工具卡样式只在工作台挂载时注入，未打开工作台时无样式，缩略图无尺寸限制 | `app/ConsoleShell.tsx:666`、`features/chat/ToolViews.tsx` | 代码 |
| B2 | 审稿加载 effect 依赖 `run` 对象引用，任何状态刷新都清空豁免理由和稿件选择 | `features/narrative/NovelRunPanel.tsx:126-180` | 代码 |
| B3 | 「清理已完成」不记录对话来源记录，重新进入后复活；清理与删除无确认，且连失败记录一起清掉 | `features/media/MediaStudio.tsx:1107-1114,1215-1221` | 代码 |
| B4 | 建游戏/构建/导出错误渲染在弹窗背后；错误路径用模板名而非项目目录 | `features/game/GameWorkbench.tsx:317,581` | 复现 |
| B5 | 灵感详情栏 `sticky` 且无最大高度，640px 高时按钮顶部位于 737px | `styles/style.css:1498` | 复现 |
| B6 | 重选当前文件直接返回，刷新也不重读，提交后预览仍是旧内容 | `features/narrative/NovelWorkbench.tsx:414` | 代码 |
| B7 | 设置弹窗焦点 effect 依赖内联 `onClose`，切换开关后焦点跳到弹窗容器 | `features/channels/SettingsDialog.tsx:168-208` | 复现 |
| B8 | 外观即时生效，但无 Key 时「保存」禁用、「取消」不撤销 | `features/channels/SettingsDialog.tsx:400-567` | 复现（禁用态） |
| B9 | `submission_unknown` 被当作进行中，显示「正在生成作品」 | `domain/works.ts:1,29`、`MediaStudio.tsx:1152-1165` | 复现 |
| B10 | 显示原始 `cancelled` / `succeeded` / 渠道 ID；审稿 `severity`、`category` 原样输出 | `MediaStudio.tsx:1169,1295`、`NovelRunPanel.tsx:430-431` | 复现（前三项）、代码 |
| B11 | 网格固定像素宽并居中，1280px 下首卡左缘 99px，标题 40px | `MediaStudio.tsx:1127-1130` | 复现 |
| B12 | 作品预览区是无 `tabIndex` 的 `div` | `MediaStudio.tsx:1138` | 复现 |
| B13 | 剪贴板失败仍提示已复制 | `MediaStudio.tsx:1310-1313` | 代码 |
| B14 | 「参考图生图」「首尾帧视频」与纯文本卡行为相同 | `MediaStudio.tsx:1071-1082` | 代码 |
| B15 | 模板卡未建书也显示「继续创作」；空运行提示要求填写作要求；副标题含「即梦」并提及隐藏模式 | `NovelLibrary.tsx:142`、`i18n.ts:50`、`novelNoRuns` | 复现 |
| B16 | 空参考条占一行（高 0 但仍产生间距），输入框与容器叠两层半透明底色 | `MediaStudio.tsx:789`、`styles/style.css:531-612` | 复现 |

## Goals / Non-Goals

**Goals:** 模板是纯数据，新增模板不改流程代码；每项缺陷有回归用例。

**Non-Goals:** 不重构工作台结构，不换设计语言，不改七阶段流水线、会话派发和媒体轮询协议。

## Decisions

### 1. 模板数据与生成器分离

每个模板一个数据模块（结构分段、首章四项、人物、世界观、文风、默认写作指引），由一个生成器渲染为现有的资料文件路径。名称、简介、标签仍放 `i18n.ts`，预填说明全部模板共用一条。删除 `group`、多版本种子表和 `wuxia-borderlands` 标识；保留 `templateVersion: 1`，因为中断后的建书重试依赖它锁定内容。
备选「每个模板手写一套 Markdown」被否决：20 份重复格式难以统一检查。

内置模板正文只提供中文，与现有模板一致。

### 2. 预览走独立只读动作

新增 `novel_template_preview { templateId }`，返回总纲正文（不含书名标题，页面标题已是模板名）。清单接口保持轻量，不随 20 份正文膨胀。预览复用 `MarkdownReader`。

### 3. 旧数据：换登记文件名

新登记写入 `library-v2.json`（内部 `version: 2`），旧 `library.json` 不打开。这样无需兼容分支，也不会因旧的未知模板标识让整个书架读取失败。
用户已确认接受旧书从书架上消失。
备选：(a) 沿用旧文件并忽略未知模板标识——保留旧书但属于兼容逻辑，用户已明确不需要；(b) 删除旧文件——不可逆，否决。

### 4. 缺陷修复要点

- B1：工具卡自带一段只覆盖 `.mc-tool-row` 及其子元素的样式，直接使用 `--dsw-alias-*` 令牌和回退值，不依赖 `.mc-root` 变量。
- B2：effect 依赖收敛为运行 ID、状态、稿件版本标识；草稿内容变化才重置裁决。
- B6：刷新链路增加「无脏编辑时重读当前文件」，沿用现有代次守卫丢弃旧响应。
- B3：清理与删除统一走一个移除函数，记录隐藏的提交 ID 后再过滤；确认框复用现有弹窗与焦点钩子。
- B7：改用现有 `useDialogFocus`（回调存于 ref），删除 SettingsDialog 自带的焦点 effect。
- B5：详情栏设最大高度为滚动容器可视高度并内部滚动。
- B11：网格去掉固定宽度与居中，用 `repeat(n, minmax(0, 260px))` 左对齐。这替代 `integrate-mycreator-plugin` 设计中「整组居中」的做法。
- B14：快捷卡设置待打开的选择器角色，模型与能力就绪后打开；不支持时给出说明。

## Risks / Trade-offs

- 升级后用户看不到旧书 → README 与发布说明写明原目录位置和原因；旧登记原样保留，需要时可另起变更恢复。
- 旧目录不再受「小说目录」路径保护，通用文件接口可按工作区规则访问 → 与未登记目录一致，接受。
- 15 份新提纲的原创与质量无法只靠自动化 → 自动检查结构与专名清单，另做一次人工审读。
- `lib/index.js` 现约 640 KB，新增提纲约增几十到一百 KB → 可接受。
- 工作区已有大量 0.10.0 未提交改动 → 实施前确认是否先提交，避免两版改动混在一起。

## Migration Plan

按版本升级发布；回退到 0.10.0 时旧登记仍在，旧书架原样恢复，0.11.0 新建的书不会出现在旧版中。
