# Spec Delta

## Purpose

规定仓库内各插件复用公共界面代码后，用户在安装、对话框交互和外观上可以依赖的行为。

## ADDED Requirements

### Requirement: 插件独立安装运行
复用公共代码的每个插件 SHALL 能单独安装并运行，MUST NOT 要求先安装其他插件或公共组件包。

#### Scenario: 只安装一个插件
- **WHEN** 用户在干净的 profile 中只添加其中一个插件
- **THEN** 插件正常启动，面板与弹窗完整可用

#### Scenario: 按子目录从 Git 安装
- **WHEN** 用户按 README 的子目录 Git 安装命令添加插件
- **THEN** 安装成功，不因找不到公共源码而失败

### Requirement: 对话框行为一致
五个插件的模态对话框 SHALL 在打开时移入焦点、将 Tab 限制在框内、响应 Escape 关闭并在关闭后归还焦点。

#### Scenario: 打开与关闭
- **WHEN** 用户从某个按钮打开对话框后按 Escape
- **THEN** 对话框关闭，焦点回到该按钮

#### Scenario: 层叠对话框
- **WHEN** 两层对话框叠加时用户按一次 Escape
- **THEN** 只关闭最上层

#### Scenario: 不应关闭的情形
- **WHEN** 用户在输入法组合中按 Escape、框内浮层已展开，或操作正在提交
- **THEN** 对话框保持打开，已输入内容不丢失

### Requirement: 插件间样式互不影响
同时启用多个插件时，任一插件的样式 MUST NOT 改变其他插件界面的外观，即使它们构建时使用的公共代码版本不同。

#### Scenario: 版本不同的插件并存
- **WHEN** 用户只更新其中一个插件后在各面板间切换
- **THEN** 未更新插件的外观与更新前一致

### Requirement: 既有插件体验不变
MyCreator、Multica 与精选插件面板改用公共代码后，其外观、文案和功能 SHALL 与改用前一致，对话框行为按本规格补齐者除外。

#### Scenario: 升级后使用
- **WHEN** 用户升级这三个插件并执行原有操作
- **THEN** 界面布局、样式与操作结果与升级前一致
