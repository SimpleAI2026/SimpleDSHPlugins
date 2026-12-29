# Spec Delta

## Purpose

规定笔记与文章排版两个面板在界面、插件列表和工具卡片中对用户展示的名称。

## ADDED Requirements

### Requirement: 笔记插件显示名
笔记插件 SHALL 在侧栏入口、面板标题和插件列表中显示为「笔记」，MUST NOT 再显示「知识库笔记」。

#### Scenario: 查看侧栏与标题
- **WHEN** 用户查看侧栏并打开该面板
- **THEN** 入口与标题均为「笔记」

### Requirement: 文章插件显示名
文章插件 SHALL 在侧栏入口、面板标题、插件列表和工具卡片标题中显示为「文章排版」，MUST NOT 再显示「公众号排版」。

#### Scenario: 查看侧栏与工具卡片
- **WHEN** 用户打开该面板，或 Agent 调用其排版检查工具
- **THEN** 侧栏、面板标题和工具卡片使用「文章排版」

#### Scenario: 复制动作文案
- **WHEN** 用户查看复制富文本的按钮
- **THEN** 按钮仍说明目标为公众号（「复制到公众号」）

### Requirement: 改名保持兼容
改名 MUST NOT 改变插件包名、面板 key、接口路径和工具名。

#### Scenario: 升级后沿用
- **WHEN** 已安装旧版本的用户升级
- **THEN** 无需重新安装或修改配置即可继续使用
