# WechatArticlePlugin (`dsh-wechat-article-plugin`)

「文章排版」面板：DeepSeek Harness（DSH）Markdown 文章排版插件（初版），输出可直接粘贴到微信公众号的富文本。

## 首期能力

- Markdown 转公众号兼容富文本 HTML：复用 `@wenyan-md/core@3.0.14` 主入口（不导入 `./wrapper` 或发布模块），内置三套经核验主题（`default`、`orangeheart`、`lapis`），使用 `css-tree` 静态展开 `:root` CSS 变量并应用主色/字号覆盖。
- 安全边界：双重 DOMPurify 白名单消毒 + 行内 CSS 属性白名单 + 导出文档严格 CSP；移除 `javascript:` / `file:` 等不安全协议，本地相对链接保留文本并移出脚注编号；Host 不抓取远程图片（零 SSRF）。
- 图表与公式：Web 面板端通过 `createBrowserMermaidRenderer` 逐块隔离渲染 Mermaid（单个图表语法错误不影响其余图表），并提供「复制 PNG」兜底；Host 批处理显式关闭 Mermaid 并返回 `diagramStatus: 'requires_client_render'`。数学公式与代码高亮由 `@wenyan-md/core` 统一内联。
- 智能体工具面：只读工具 `wechat_article_themes` / `wechat_article_check`；写入工具 `wechat_article_convert`（总是新建 HTML 文件、永不覆盖已有文件、每次经 DSH `tools/pre-execute` 触发 `ask` 逐次审批）。

## 0.4.0：样式弹窗、草稿项菜单与设备外观

- **样式弹窗**：点击「样式」打开弹窗（主题卡片、字号、主色、外链脚注），修改即时生效并自动保存。弹窗在窗口内居中，遮罩较浅。最近一次使用的样式单独记录，草稿删空后新建仍沿用。
- **草稿项「⋯」菜单**（取代工具栏的「文件」下拉）：复制到公众号、复制为 Markdown、复制为 HTML 代码、保存到原文件（仅关联本地文件时）、另存为、导出 HTML、重命名、删除。操作其他草稿不会切换当前草稿。「新建」与「打开文件夹」在草稿列表头部。
- **不用填路径**：「打开文件夹」弹出系统文件夹对话框，再从列出的 Markdown 中挑一篇；「另存为」「导出 HTML」也是选文件夹、填文件名。宿主只支持应用内浏览时在弹窗里逐级选择。
- **保存回原文件**：草稿记录源文件版本，重开面板或重启后仍可写回；磁盘文件被外部修改时不覆盖，可选择另存为或用磁盘内容覆盖草稿。旧草稿没有版本记录时，先用「打开文件夹」重新打开一次。
- **设备预览**：按机型区分外观（灵动岛、挖孔、带按键的经典款、平板、二合一、带底座的智能屏、桌面窗口），状态栏与手势条不遮挡正文，缩小时标明比例。设备选择器显示图标与逻辑尺寸，支持方向键。

## 0.3.0 新增：样式自动保存、多设备预览与草稿库

- **样式即时生效并自动保存**：主题、主色、正文字号、外链脚注的每次有效修改都会立即驱动预览重渲染，无需再点保存。样式与正文一起自动保存到当前草稿（防抖）；重新打开面板或重启 DSH 后恢复上次的样式，而不是配置默认值。工具栏显示保存状态（未保存 / 保存中 / 已保存 / 保存失败可重试 / 冲突需处理）。样式面板改为工具栏下方常驻面板，切换控件时不会因浮层关闭而丢失输入。
- **多设备 / PC 预览**：预览头部可在「自适应」与预置设备间切换——移动设备（iPhone SE、iPhone 16、iPhone 16 Pro Max、Pixel 9、Pixel 9 Pro、Pixel 10、Samsung Galaxy A55）、可折叠设备（Pixel 9 Pro Fold、Galaxy Z Fold 6）、平板电脑和桌面设备（iPad Mini、iPad Pro 13、Surface Pro 10）、智能显示屏（Nest Hub Max）以及 PC 宽屏 / PC 窄屏。选定设备后显示对应外观外壳与开孔，文章按该设备逻辑视口宽高渲染，长文在屏幕内独立滚动；外壳超出预览区时整机等比缩小（只缩不放），不改变文章布局宽度。设备选择只影响预览，不进复制到公众号 / 导出 HTML 的结果，并跨会话记住。
- **草稿库**：存储从单份全局草稿升级为草稿集合（storage domain `wechat_article` v2，`compatibleVersions: [1]`）。「新建」创建新记录并继承当前样式，旧稿保留在左侧草稿列表中，可切换、按标题搜索、重命名、确认删除；草稿列表显示标题、更新时间与是否关联本地文件。正文与样式自动保存，切换 / 新建 / 关闭前先落盘；重启后回到上次活动草稿。旧版单草稿数据在首次打开时无损迁移为 `legacy-1` 草稿。打开已绑定的本地文件时会询问「读取磁盘最新内容」或「继续编辑草稿」，不静默覆盖。两个窗口编辑同一草稿时以每份草稿的 revision 检测冲突，迟到保存返回 `DRAFT_CONFLICT`，可重新加载服务端版本或另存为新草稿。
- **契约**：`CONTRACT_VERSION` 升至 2；新增 `draft.list/create/save/rename/delete/setActive`、`prefs.save`，`draft.save` 改为补丁式（`{ id?, expectedRevision, patch }`），`file.open` 支持与草稿库绑定与选择。Client 与 Host 需使用同一插件版本整体升级。

## 本地安装

```bash
dsh plugin --profile <your-profile> add ./WechatArticlePlugin
```

或在 DeepSeek Harness 桌面 App 的「设置 → 插件」页面选择本地目录 `WechatArticlePlugin` 安装。
