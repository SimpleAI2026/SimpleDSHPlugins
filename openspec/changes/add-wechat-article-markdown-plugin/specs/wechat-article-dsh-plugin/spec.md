# Spec Delta

## Purpose

把 Markdown 转公众号文章的能力作为可安装的 DSH 双端插件交付，使用户可以在文章面板中写作、预览、复制和导出，也可以让当前 DSH 会话通过工具完成转换。

## ADDED Requirements

### Requirement: 可安装双端 Bundle

插件 SHALL 以独立 Bundle 交付，`package.json` 的 `dsh.bundle.patch` SHALL 指向 `cordis.patch.yml`，提供 Host ESM 和 Web Client 入口及经实测的 `engines.dsh`、`engines.node`。禁用、卸载或配置重载时 SHALL 清理本实例注册的工具、路由、渲染任务、临时文件和定时器。

#### Scenario: 自定义 Profile 安装

- **WHEN** 用户在自定义 profile 中安装插件并运行 `--dump-config`
- **THEN** 配置树包含该插件层，Host 工具和 Client 面板可以加载

#### Scenario: 卸载或重载

- **WHEN** 用户禁用、卸载插件或修改配置触发重载
- **THEN** 旧实例释放路由、渲染任务和临时资源，新实例不重复注册同名工具或面板

### Requirement: 文章面板

Client SHALL 注册公众号文章主面板和侧栏入口。面板 SHALL 提供 Markdown 编辑区、公众号样式预览、主题选择和复制/导出操作，并 SHALL 支持打开本地 `.md` 文件。外层界面 SHALL 跟随 DSH 主题和 locale，文章预览 MUST 按所选公众号主题显示，不受 DSH 深色模式影响。

#### Scenario: 打开本地 Markdown 文件

- **WHEN** 用户在面板中打开一个本地 `.md` 文件
- **THEN** 编辑区显示文件内容，预览显示按当前主题转换后的公众号效果

#### Scenario: 编辑后刷新预览

- **WHEN** 用户修改编辑区中的 Markdown
- **THEN** 预览在短暂延迟后更新为新的转换结果，未完成的旧渲染不能覆盖新内容

### Requirement: 草稿与显式保存

打开文件和编辑 SHALL 不自动写回源 Markdown。插件 SHALL 持久化当前草稿，使用户重新打开面板或重启 DSH 后可以恢复；用户明确保存时 MUST 检测源文件自打开后是否变化，冲突时不得覆盖外部内容。复制、预览和转换 MUST NOT 修改输入 Markdown。多个面板窗口编辑同一草稿时 SHALL 以 Host 为唯一写入者并使用 revision 比较，迟到窗口 MUST 收到冲突而不是覆盖较新的草稿。

#### Scenario: 编辑后不点击保存

- **WHEN** 用户打开一篇 Markdown 并修改文字但不点击保存，然后关闭并重新打开面板
- **THEN** 编辑区恢复未保存的草稿，磁盘上的原 Markdown 内容保持不变

#### Scenario: 保存遇到外部修改

- **WHEN** 用户打开文件后外部程序修改了同一路径，用户再点击保存
- **THEN** 插件提示源文件已变化并让用户选择覆盖、另存或放弃保存，选择前不写盘

#### Scenario: 两个窗口编辑同一草稿

- **WHEN** 两个面板从同一草稿 revision 开始编辑，第二个窗口在第一个保存后才提交
- **THEN** 第二次保存返回草稿冲突，不覆盖第一个窗口已保存的内容，用户可选择重新加载或另存

### Requirement: 复制到公众号与导出

插件 SHALL 提供「复制到公众号」，把带内联样式的正文 HTML 与纯文本写入剪贴板；用户触发的复制 MUST 在执行时完成，异步转换或渲染未完成时 MUST NOT 假装成功。插件 SHALL 支持把结果导出为 HTML 文件，路径由用户选择或位于允许的输出目录内，且默认不覆盖已有文件。剪贴板写入失败时 SHALL 提示并提供导出 HTML 或手动复制的替代。

#### Scenario: 复制富文本

- **WHEN** 用户点击「复制到公众号」，文章不依赖未能渲染的图片或图表
- **THEN** 剪贴板包含带内联样式的正文 HTML，粘贴后的标题、列表、引用、代码和文本与预览一致

#### Scenario: 导出 HTML

- **WHEN** 用户选择导出 HTML 并指定保存位置
- **THEN** 在该位置生成包含内联样式且可本地预览的 HTML 文件，原 Markdown 文件不被修改

#### Scenario: 剪贴板不可用

- **WHEN** 当前环境不允许写入剪贴板
- **THEN** 插件提示复制失败，并提供导出 HTML 或手动选择预览内容复制的入口

### Requirement: 有图片文章的复制降级

文章含本地图片或已渲染图表时，插件 SHALL 在预览和导出中显示它们，并 SHALL 提供每张资产的单独复制入口及公众号后台上传说明。若当前兼容配置未验证公众号可直接粘贴这些图片，界面 MUST NOT 宣称含图文章可以一键完整粘贴，且 MUST 在复制正文后提示核对图片。

#### Scenario: 图片不能随正文保留

- **WHEN** 公众号编辑器粘贴后没有保留正文中的本地图片或图表
- **THEN** 用户仍能逐张复制对应 PNG 并上传到公众号，正文保留已排好的文字样式；插件不把这一步标为“全部已复制”

#### Scenario: 本地图片导出

- **WHEN** Markdown 引用了与文章同目录的普通位图，用户导出 HTML
- **THEN** 导出的 HTML 内嵌该图片，离线打开仍可显示，原图未超出配置限制

#### Scenario: 含远程图片的导出

- **WHEN** Markdown 引用了未下载的远程图片，用户导出 HTML
- **THEN** 导出可以保留 https 地址但标为“非完全自包含”，诊断提示离线或公众号中可能不显示；插件不宣称该文件可完全离线显示

### Requirement: 图片处理边界

插件 SHALL 只读取用户打开文件所在目录或用户授权范围内的本地图片；越界路径 MUST 被拒绝且 MUST 在对应位置显示缺失提示。Host 转换器 MUST NOT 抓取网络图片；网络图片在预览中可由浏览器加载，同时 SHALL 提示其在公众号中可能无法显示。Host 从 `sourcePath` 转换时 SHALL 在预算内把来源目录内的本地位图内嵌为 data URI，MUST NOT 把本机绝对路径写进 `<img src>`；内联 Markdown 没有来源目录时 MUST 把相对图片标为无法解析。

#### Scenario: 网络图片提示

- **WHEN** Markdown 引用了网络图片
- **THEN** 插件提示该图片可能需要在公众号后台重新上传，Host 工具不把它下载进输出

#### Scenario: 图片路径越界

- **WHEN** Markdown 用相对路径引用授权目录以外的本地文件
- **THEN** 插件不读取该文件，在预览和诊断中标出越界图片位置

#### Scenario: 工具转换同目录图片

- **WHEN** 转换工具以 `sourcePath` 读取一篇引用同目录位图的 Markdown，图片在大小和像素限制内
- **THEN** 输出 HTML 内嵌该图片为 data URI，不写宿主绝对路径；超过限制时保留文字或占位并给出诊断

### Requirement: 智能体转换工具

Host SHALL 通过 `defineTool` 注册三个职责分离的工具：`wechat_article_convert` 把 Markdown 文本或允许的本地 Markdown 文件转换并写入一个新的公众号 HTML 文件；`wechat_article_check` 只检查输入并返回诊断；`wechat_article_themes` 只列出主题与参数。转换工具 SHALL 返回输出文件路径、诊断摘要、资产或图表状态，MUST NOT 用大段 HTML 填满工具结果。工具写入 MUST 限于允许的输出位置，MUST NOT 修改输入 Markdown，且即使得到用户批准也 MUST NOT 覆盖已有输出文件。

#### Scenario: 智能体转换文件

- **WHEN** 用户在会话中要求「把 article.md 转成公众号文章，用默认主题」
- **THEN** 智能体调用转换工具，返回生成的 HTML 路径和诊断情况，`article.md` 内容不变

#### Scenario: 输入文件不存在

- **WHEN** 工具参数指向不存在的 Markdown 文件
- **THEN** 工具返回明确错误，不生成输出文件

#### Scenario: 只检查不改文件

- **WHEN** 智能体只需要检查 Markdown 的转换问题并调用 `wechat_article_check`
- **THEN** 工具返回诊断和状态，不创建或修改任何文件，也不触发写盘审批

#### Scenario: 目标文件已存在

- **WHEN** 转换工具的输出位置已有同名文件
- **THEN** 即使调用经过写盘审批，工具也返回输出已存在错误，不覆盖原文件，不留下新文件或临时文件

#### Scenario: 工具不能读取任意本机路径

- **WHEN** 工具参数指向当前会话目录和已授权输入目录以外的本地文件
- **THEN** 工具拒绝读取并说明允许的来源范围，不生成输出

#### Scenario: 面板授权不自动给模型

- **WHEN** 用户曾在文章面板中选择一个目录，随后智能体工具参数引用该目录而它不在会话目录或工具输入配置内
- **THEN** 工具拒绝读取该目录；面板选择产生的授权不扩大模型工具的文件范围

### Requirement: 工具写盘经审批

`wechat_article_convert` 每次写盘前 MUST 经 DSH 单次用户审批；一次批准 MUST NOT 授权后续调用。用户拒绝、取消或无可用审批者时 MUST 不写文件。只读的 `wechat_article_check` 和 `wechat_article_themes` MUST NOT 被要求为写盘授权。插件自己的审批与目标目录放行 MUST NOT 绕过当前 DSH 沙箱或文件系统策略。

#### Scenario: 用户拒绝输出

- **WHEN** 智能体请求转换并写文件，用户拒绝 DSH 的写盘审批
- **THEN** 没有创建或修改任何输出文件，工具返回取消/拒绝结果

### Requirement: 渲染不可用时显式降级

Host 转换不渲染 Mermaid，但 SHALL 保留其源码并在结果中给出 `requires_client_render` 或等价的结构化状态，MUST NOT 宣称图表已成功渲染或返回不存在的资产。Host 的其余渲染步骤（主题、公式、高亮）失败时 SHALL 返回明确的失败或降级项；输出中保留可安全降级的内容，用户可在文章面板中使用浏览器渲染器完成图表。

#### Scenario: Host 转换含图表的文章

- **WHEN** 含 Mermaid 的 Markdown 由转换工具处理
- **THEN** 工具标明图表待文章面板渲染并保留其源码，文章文本和其余可转换部分仍正常返回

### Requirement: 取消与临时资源

转换、预览渲染、图片处理和导出 SHALL 在可取消的等待点响应取消信号。上游同步解析无法抢占时，插件 MUST 在它返回后丢弃结果、不发布输出；取消或失败 MUST NOT 留下已发布的半成品输出或本次调用的临时文件。

#### Scenario: 转换过程中取消

- **WHEN** 用户在图表渲染尚未完成时取消工具调用
- **THEN** 工具在可停止处结束，不再发布输出文件，不留下该调用的临时目录

### Requirement: 不自动发布

插件 MUST NOT 在首期自动发布文章或保存到公众号草稿箱，MUST NOT 要求或保存公众号 AppID/Secret。

#### Scenario: 面板没有发布按钮

- **WHEN** 用户打开公众号文章面板
- **THEN** 面板提供复制和导出操作，不提供发布或保存草稿操作
