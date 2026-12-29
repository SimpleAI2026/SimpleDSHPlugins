# Spec Delta

## Purpose

让用户在笔记与文章排版面板中看到可读、安全的 Mermaid 图表。

## ADDED Requirements

### Requirement: 笔记预览显示图表
「笔记」预览 SHALL 把 `mermaid` 代码块渲染为图表，MUST NOT 修改笔记源文件。

#### Scenario: 打开含图表的笔记
- **WHEN** 用户打开含 Mermaid 代码块的笔记并查看预览
- **THEN** 显示节点、文字和箭头清晰可辨的图表

#### Scenario: 语法错误
- **WHEN** 某个图表语法错误
- **THEN** 该处显示错误说明和源码，其他内容与图表正常

#### Scenario: 切换主题
- **WHEN** DSH 在浅色与深色之间切换
- **THEN** 图表配色随之切换

#### Scenario: 编辑时不闪烁
- **WHEN** 用户在图表之外或之内连续输入
- **THEN** 已显示的图表不会反复退回加载占位

### Requirement: 文章图表保留样式
「文章排版」的预览、复制和导出 SHALL 保留图表的填充、描边、箭头和文字位置，MUST 继续清除脚本与外部资源。

#### Scenario: 预览流程图
- **WHEN** 文章含流程图
- **THEN** 节点不是黑色方块，节点文字可见

#### Scenario: 导出
- **WHEN** 用户导出 HTML
- **THEN** 图表样式与预览一致，且不含 `<style>` 与 `<script>`
