# Skill Repository Market Spec Delta

## MODIFIED Requirements

### Requirement: Separate Markets In The Existing Star500 Panel

Star500 SHALL 在原「精选插件」侧栏入口对应的面板内依次提供并列的「精选插件」「Skill 市场」和「MCP 市场」页签，首次打开默认选中「精选插件」，保留「返回对话」。市场页签 SHALL 可用键盘切换，具有可见焦点与可识别的选中态；非活动内容 MUST NOT 进入键盘焦点序列。原 DSH 插件榜单的收录条件、顺序、用途／市场分类、详情和安装行为 MUST NOT 改变。

#### Scenario: The existing entry opens the plugin catalogue by default

- **WHEN** 用户首次点击原侧栏「精选插件」入口
- **THEN** 同一面板上方依次显示「精选插件」「Skill 市场」「MCP 市场」三个页签，默认显示 GitHub Stars > 500 的 204 个 DSH 插件及原有操作，不额外出现侧栏入口

#### Scenario: Keyboard navigation switches market without leaving the panel

- **WHEN** 用户聚焦市场页签并用左右方向键或 Home／End 切换
- **THEN** 方向键按页签顺序移动并在首尾循环，Home 到「精选插件」、End 到「MCP 市场」；焦点和选中态随活动页签移动，只能操作活动内容，仍可点击「返回对话」回原对话面板
