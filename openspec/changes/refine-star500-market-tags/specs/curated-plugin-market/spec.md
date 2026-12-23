# Curated Plugin Market Spec Delta

## ADDED Requirements

### Requirement: One Visible Focus Boundary For Star500 Inputs

Star500 面板内的文本输入 SHALL 在浅色和深色主题下使用可辨认的单圈焦点边界。焦点时 MUST NOT 叠加出第二圈或改变输入框位置；MUST 保留键盘可见焦点、搜索取消操作（浏览器支持时）和现有搜索交互。此规则 MUST NOT 改变其他控件或 DSH 宿主的焦点外观。

#### Scenario: Mouse or keyboard focuses each market search

- **WHEN** 用户点击或通过 Tab 聚焦「精选插件」主搜索、「Skill 市场」主搜索或「更多」内的标签搜索框
- **THEN** 输入框只显示一圈清楚的焦点边界，没有外描边或阴影叠加产生的双边框，切换焦点时控件尺寸和位置不跳动

#### Scenario: Programmatically restored focus stays visible

- **WHEN** 用户展开「更多」后焦点进入标签搜索，或清除空结果筛选后焦点回到主搜索
- **THEN** 聚焦位置仍可见且只显示一圈边界，用户无需再点击即可继续输入和搜索

### Requirement: Subtle Outlined Tags In Market Cards

Star500 两个市场卡片中的标签徽标 SHALL 使用随 DSH 浅色／深色主题变化的浅色细描边，不使用实色底块。标签文字 SHALL 保持可读、可换行；标签内容及顺序 MUST NOT 改变，筛选按钮的选中态 MUST 保留。

#### Scenario: Tags read as metadata in both themes

- **WHEN** 用户在浅色和深色主题下查看精选插件及 Skill 仓库卡片，包括带长标签、无标签提示或 `+N` 摘要的仓库
- **THEN** 卡片标签是低强调的细线边框、无实色填充；文字与所在表面有足够对比且不溢出，详情中的原始标签内容不变，交互筛选仍可辨认选中状态
