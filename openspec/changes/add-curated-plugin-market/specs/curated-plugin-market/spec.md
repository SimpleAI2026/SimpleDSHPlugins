# curated-plugin-market Specification

## Purpose

定义 Star500Plugin（包名 `dsh-star500-plugin`）提供的「精选插件」市场：从 `docs/dsh-star-top500-2026-12-14.csv` 中筛出 GitHub Stars > 500 的 DSH 插件，以类似插件市场的卡片形式展示分类、star、描述与 star 排名，每张卡片提供「安装」按钮，页头显示更新时间，不提供图片、评论、最近收录等能力。

## ADDED Requirements

### Requirement: Curated Dataset Selection

插件 SHALL 只使用 `docs/dsh-star-top500-2026-12-14.csv` 中 `GitHub Stars` 严格大于 500 的数据行作为精选插件数据，并 SHALL 保留 CSV 原有的 `Stars排名`。数据 SHALL 在构建时生成并内置到插件中，运行时 MUST NOT 联网获取或刷新榜单。

#### Scenario: Only rows above 500 stars are included

- **WHEN** 从 `docs/dsh-star-top500-2026-12-14.csv` 生成精选数据
- **THEN** 结果只包含 `GitHub Stars` > 500 的 141 条记录，最低一条为排名 141、502 star，排名 142 及之后（≤ 495 star）的记录不出现

#### Scenario: Original star rank is preserved

- **WHEN** 精选面板按默认顺序展示插件
- **THEN** 顺序与 CSV 的 `Stars排名` 升序一致，卡片上显示的排名等于该行的 `Stars排名`

#### Scenario: Generated data matches the CSV

- **WHEN** 运行数据一致性校验
- **THEN** 插件内置的 `src/data/curated.json` 与按上述规则从 CSV 重新生成的结果逐条一致，否则校验失败

### Requirement: Curated Plugin Entry And Panel

插件 SHALL 以 DSH Bundle 形态交付（`package.json` 声明 `dsh.bundle.patch` 指向 `cordis.patch.yml`，并声明 `dsh.client`）。Web Client 半 SHALL 通过 `sidebar.panellist` 注册标签为「精选插件」的侧栏入口，并通过 `main` 注册同 key 的面板；界面上面向用户的名称 SHALL 为「精选插件」。

#### Scenario: Sidebar entry opens the curated panel

- **WHEN** 用户在侧栏点击「精选插件」
- **THEN** 主区域切换到「精选插件」面板并展示精选插件卡片

#### Scenario: Panel can return to conversation

- **WHEN** 用户在「精选插件」面板点击返回
- **THEN** 主区域切回对话面板

### Requirement: Plugin Card Contents

每张精选插件卡片 SHALL 展示以下信息：star 排名、插件名称、GitHub Stars、市场分类、描述。描述 SHALL 取自该行的「简介」，并 SHALL 以正文直接显示，MUST NOT 带「描述」标签。卡片 MUST NOT 展示「功能」区块或「功能」标签。卡片底部 SHALL 左侧展示 GitHub Stars 数、右侧展示该行「GitHub 仓库」的跳转外链（字段为空时不显示链接）。卡片 MUST NOT 展示「市场页面」链接，卡片头部 MUST NOT 展示 GitHub Stars 数。

#### Scenario: Card shows required fields

- **WHEN** 精选面板渲染某条插件
- **THEN** 卡片上可见该插件的 star 排名、名称、市场分类，以及来自「简介」的描述文本，描述前没有「描述」标签；卡片底部左侧显示 GitHub Stars 数，卡片头部不显示 GitHub Stars 数

#### Scenario: No feature block

- **WHEN** 检查任一卡片
- **THEN** 卡片中没有「功能」区块或「功能」标签

#### Scenario: No market page link

- **WHEN** 检查任一卡片
- **THEN** 卡片中没有「市场页面」链接

#### Scenario: GitHub repository link opens the repository

- **WHEN** 用户点击卡片底部右侧的「GitHub 仓库」
- **THEN** 在新窗口/外部浏览器打开 CSV 中对应的 https 链接，并带 `rel="noopener noreferrer"`

### Requirement: Category Filter And Search

面板 SHALL 提供按「市场分类」筛选的分类按钮，包含「全部」及每个分类下的精选插件数量；SHALL 提供按插件名称或描述（简介）搜索的输入框。分类筛选与搜索 SHALL 可以叠加，结果 SHALL 继续按 star 排名排列。无匹配结果时 SHALL 显示空状态提示。

#### Scenario: Filter by category

- **WHEN** 用户选择某个分类按钮
- **THEN** 只显示该分类的精选插件，并保持 star 排名顺序

#### Scenario: Search by name or description

- **WHEN** 用户在搜索框输入关键词
- **THEN** 只显示名称或简介中包含该关键词（不区分大小写）的精选插件

#### Scenario: No matches

- **WHEN** 当前分类与搜索条件没有匹配的插件
- **THEN** 面板显示「没有匹配的插件」之类的空状态，而不是空白

### Requirement: Install Button

每张精选插件卡片 SHALL 提供一个「安装」按钮，并 SHALL 与插件名称并排显示在卡片头部同一行的右侧。安装所用的 spec SHALL 来自该插件「市场页面」记录的安装命令。

当 DSH Web Client 提供 `remote.pluginManager` 时，用户确认后插件 SHALL 通过 `pluginManager.installBundle` 安装到当前 profile，并 SHALL 显示安装结果。安装失败、被取消、请求出错或安装接口不可用时，界面 MUST NOT 把该插件显示为已安装，并 SHALL 显示原因及该插件的安装命令。

#### Scenario: Install button is placed beside the plugin name

- **WHEN** 精选面板渲染某条插件
- **THEN** 卡片头部同一行依次显示 star 排名、插件名称和「安装」按钮

#### Scenario: Install through the DSH plugin manager

- **WHEN** `remote.pluginManager` 可用，用户点击某卡片的「安装」并在确认区点击「确认安装」
- **THEN** 插件以该卡片记录的 spec 调用 `pluginManager.installBundle`，成功后显示「已安装」及包名/版本，需要重启时提示重启 DSH

#### Scenario: Install failure is visible

- **WHEN** `installBundle` 返回失败、被取消或请求出错
- **THEN** 卡片内以错误提示显示失败原因与诊断信息，按钮不变成「已安装」，并显示该插件的安装命令

#### Scenario: No install interface available

- **WHEN** `remote.pluginManager` 不可用，用户点击某卡片的「安装」
- **THEN** 不执行安装，卡片内提示当前环境没有可用的插件安装接口、未执行安装，并列出该插件市场页面记录的安装命令

### Requirement: Data Update Time

面板副标题 SHALL 在数据来源之后显示「更新时间：<时间>」。更新时间 SHALL 来自数据本身记录的时间；CSV 与内置数据没有记录快照时间时，SHALL 使用 CSV 文件的修改时间（Asia/Shanghai，精确到分钟），MUST NOT 编造时间。

#### Scenario: Subtitle shows update time

- **WHEN** 用户打开「精选插件」面板
- **THEN** 副标题显示「GitHub Stars > 500 的 DeepSeek Harness 插件，共 141 个，按 Star 排名排列。数据来源：docs/dsh-star-top500-2026-12-14.csv，更新时间：2026-12-14 10:19」，其中时间取自该 CSV 的文件修改时间 2026-12-14 10:19:07（Asia/Shanghai）

### Requirement: Excluded Market Capabilities

「精选插件」面板 MUST NOT 展示插件图片、截图或图标图片，MUST NOT 提供评论，MUST NOT 提供「最近收录」区块，MUST NOT 展示「收录日期」。

#### Scenario: No images, comments or recent additions

- **WHEN** 用户打开「精选插件」面板
- **THEN** 页面中没有 `<img>` 插件图片、评论入口、最近收录区块和收录日期
