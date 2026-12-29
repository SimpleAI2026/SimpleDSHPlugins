# Spec Delta

## Purpose

规定笔记插件的知识图谱向用户呈现的内容与交互。

## ADDED Requirements

### Requirement: 全库图谱
面板 SHALL 提供当前知识库的图谱视图：每篇笔记一个节点，已解析的链接为边；MUST NOT 把同名歧义链接连到任一候选。

#### Scenario: 打开图谱并进入笔记
- **WHEN** 用户打开图谱并点击一个笔记节点
- **THEN** 打开该笔记

#### Scenario: 浏览
- **WHEN** 用户滚轮缩放、拖动空白处或拖动节点
- **THEN** 视图缩放、平移，或节点随指针移动且相邻节点跟随调整

#### Scenario: 悬停
- **WHEN** 指针停在某节点上
- **THEN** 该节点与直接邻居及其边高亮，其余变淡

### Requirement: 图谱过滤
图谱 SHALL 支持按标题或路径过滤，以及开关未创建笔记、标签、孤立笔记三类节点。

#### Scenario: 显示未创建的笔记
- **WHEN** 用户开启“未创建”并点击一个占位节点
- **THEN** 经确认后新建该笔记

### Requirement: 局部图谱
打开笔记时，右栏 SHALL 显示以它为中心、可选 1 或 2 层邻居的局部图谱。

#### Scenario: 切换笔记
- **WHEN** 用户打开另一篇笔记
- **THEN** 局部图谱以新笔记为中心

### Requirement: 图谱稳定与可达
图谱 SHALL 跟随深浅主题；数据未变时 MUST NOT 重新排布；开启减少动态效果时 SHALL 直接呈现稳定布局；节点 SHALL 能用键盘经列表或过滤框到达。

#### Scenario: 后台轮询
- **WHEN** 图谱打开且知识库没有变化
- **THEN** 节点位置与视角保持不变
