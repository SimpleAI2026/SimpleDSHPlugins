# Curated Plugin Market Spec Delta

## MODIFIED Requirements

### Requirement: Install Button

每张精选插件卡片／列表项 SHALL 在底部独立操作行提供「安装」按钮，位于该行右侧，左侧为「使用提示词」；卡片头部 MUST NOT 再显示「安装」按钮。底部原有左侧 GitHub Stars、右侧 GitHub 仓库链接行 SHALL 保留。安装 spec SHALL 继续取安装映射记录的 `installSpec`。当 DSH Web Client 提供 `remote.pluginManager` 时，用户确认后 SHALL 通过 `pluginManager.installBundle` 安装到当前 profile 并显示结果；安装失败、被取消、请求出错或接口不可用时 MUST NOT 显示为已安装，并 SHALL 显示原因及该插件的安装命令。

#### Scenario: Install button is placed in the bottom action row

- **WHEN** 精选面板以卡片视图或列表视图渲染某条插件
- **THEN** 卡片头部只显示 star 排名与插件名称，不含「安装」或「使用提示词」按钮；底部依次保留 Stars 在左、GitHub 仓库链接在右的原底栏，以及其下方独立的操作行，操作行左侧为「使用提示词」、右侧为「安装」

#### Scenario: Install through the DSH plugin manager

- **WHEN** `remote.pluginManager` 可用，用户点击底部操作行的「安装」并在随后展开于卡片内的确认区点击「确认安装」
- **THEN** 插件以该卡片记录的 `installSpec` 调用 `pluginManager.installBundle`（`enabled: true`），成功后底部「安装」按钮显示「已安装」及结果区显示包名／版本，需要重启时提示重启 DSH；未确认前调用次数为零

#### Scenario: Install failure is visible

- **WHEN** `installBundle` 返回失败或请求出错，或返回取消／未执行状态
- **THEN** 卡片内按既有语义显示原因与诊断信息（真实失败用 `role="alert"` 与错误样式，取消／未执行用 `role="status"` 与中性样式），底部「安装」按钮不变成「已安装」，并显示该插件的安装命令供手动复制

#### Scenario: No install interface available

- **WHEN** `remote.pluginManager` 不可用，用户点击底部操作行的「安装」
- **THEN** 不执行安装，卡片内提示当前环境没有可用的插件安装接口、未执行安装，并列出该插件安装映射记录的安装命令供复制

## ADDED Requirements

### Requirement: Curated Usage Prompt Copy

每张精选插件卡片／列表项底部操作行左侧 SHALL 提供「使用提示词」按钮。点击 SHALL 仅把固定模板 `当前插件：<repoUrl>，安装方式：<githubCommand>，介绍其功能以及如何使用` 写入系统剪贴板，其中 `<repoUrl>` 为该条目 `repoUrl`、`<githubCommand>` 为 `install-commands.json` 中该条目的 `githubCommand`。点击 MUST NOT 自动切换面板、修改会话、填入输入框或发送消息，也 MUST NOT 触发插件安装。

#### Scenario: Subdirectory plugin prompt matches the requested sample

- **WHEN** 剪贴板接口可用，用户点击第 1 名 `nexu-io/open-design#packages/dsh-runtime` 卡片底部左侧的「使用提示词」
- **THEN** `navigator.clipboard.writeText` 恰好被调用一次，参数精确等于 `当前插件：https://github.com/nexu-io/open-design/tree/main/packages/dsh-runtime，安装方式：dsh plugin --profile web add github:nexu-io/open-design#path:/packages/dsh-runtime，介绍其功能以及如何使用`，且不调用 `installBundle`、不打开详情、不切换回对话

#### Scenario: GitHub command keeps subdirectories and is not replaced by npm spec

- **WHEN** 用户点击有 npm 预构建包的子目录条目（如 `tt-a1i/archify--integrations-deepseek-harness`）的「使用提示词」
- **THEN** 提示词中的 `<repoUrl>` 等于该条目 `repoUrl`，`<githubCommand>` 等于安装映射的 `githubCommand`（`dsh plugin --profile web add github:tt-a1i/archify#path:/integrations/deepseek-harness`，保留 `#path:` 子目录），不被 npm 包名替换

### Requirement: Curated Prompt Copy Feedback And Recovery

「使用提示词」按钮在剪贴板写入成功后 SHALL 在该按钮显示「已复制」，2 秒后恢复「使用提示词」；恢复计时前再次点击 SHALL 重置计时，组件卸载 SHALL 清理计时器。剪贴板接口缺失或写入被拒绝时 MUST NOT 抛出未处理异常，SHALL 在卡片内展示完整、可选择的提示词纯文本以及 `role="status"` 的「复制失败，请手动选择提示词」；后续复制成功 SHALL 清除失败提示。该反馈状态 MUST NOT 改变底部「安装」按钮的安装状态。

#### Scenario: Successful copy reverts after two seconds

- **WHEN** 剪贴板写入成功，用户点击「使用提示词」并推进时间
- **THEN** 按钮立即显示「已复制」，在 2 秒内保持并在满 2 秒时恢复「使用提示词」，底部「安装」按钮的文案与安装状态不受影响

#### Scenario: Repeated clicks reset the timer and unmount clears it

- **WHEN** 首次点击成功 1 秒后再点击一次且第二次也成功，推进时间并在下一次计时到期前卸载组件
- **THEN** 第二次点击后不会在相对首次满 2 秒时提前恢复，而是在相对第二次点击满 2 秒时恢复「使用提示词」；卸载时计时器被清理，继续推进计时器不触发已卸载组件更新或报错

#### Scenario: Clipboard rejection reveals selectable prompt and recovers

- **WHEN** 第一次 `writeText` 返回拒绝（reject），第二次返回成功（resolve）
- **THEN** 第一次后无未处理 Promise 拒绝，按钮保持「使用提示词」，卡片内出现完整精确的提示词文本和 `role="status"` 的「复制失败，请手动选择提示词」；第二次后失败提示与错误文本消失、按钮显示「已复制」

#### Scenario: Missing clipboard API degrades gracefully

- **WHEN** 环境中 `navigator.clipboard` 不存在或 `writeText` 不是函数时用户点击「使用提示词」
- **THEN** 界面不抛出未捕获异常，显示与写入拒绝一致的可选中完整提示词与复制失败提示

### Requirement: Curated Bottom Action Button Sizing And Isolation

底部操作行的「使用提示词」与「安装」按钮在桌面鼠标／精确指针环境下 SHALL 与卡片内 `.s500-tag` 同尺度：`font-size: var(--s500-text-xs)`（12px）、`line-height: 1.4`、`padding: 2px var(--s500-space-2)`（2px 8px）、`border-radius: var(--s500-radius-sm)`（8px）、1px 边框，且 MUST NOT 保留 32px 的 `min-height`。两个按钮 SHALL 为纯文字按钮，不新增图标。在 `pointer: coarse` 下 SHALL 继续满足至少 44×44px 的实际点击区域。点击这两个按钮或在提示词反馈区点击、选择文本 MUST NOT 打开或关闭卡片详情弹窗。

#### Scenario: Desktop buttons match tag dimensions

- **WHEN** 在非粗指针环境下检查卡片底部两个按钮与卡片内 `.s500-tag` 的 CSS 尺寸规则
- **THEN** 两者字号、行高、上下内边距、左右内边距和圆角一致（对应 12px / 1.4 / 2px / 8px / 8px），`.s500-install` 不再带 `min-height: 32px`，两个按钮内均没有额外 SVG 图标

#### Scenario: Coarse pointer retains 44px targets

- **WHEN** 检查 `@media (pointer: coarse)` 下两个按钮匹配到的最小尺寸规则
- **THEN** 两个按钮的最小高度和最小宽度均不小于 44px，紧凑 tag 尺寸规则不会覆盖粗指针点击目标

#### Scenario: Action and feedback interactions do not toggle detail dialog

- **WHEN** 用户点击底部「使用提示词」（含复制失败展示反馈文本后点击／选择该文本）以及点击底部「安装」，随后点击卡片非交互区域
- **THEN** 前一组操作均未打开详情对话框，底部「安装」只展开安装面板；最后点击卡片非交互区域时详情对话框正常打开
