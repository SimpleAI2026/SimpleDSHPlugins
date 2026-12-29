# Spec Delta

## Purpose

规定用户在笔记插件中整理知识库的方式。

## ADDED Requirements

### Requirement: 目录整理
目录树 SHALL 可逐级折叠并记住状态；用户 SHALL 能新建文件夹、在指定文件夹新建笔记、把笔记移动到其他文件夹，移动时链接一并更新。

#### Scenario: 移动笔记
- **WHEN** 用户把一篇被引用的笔记移到另一个文件夹
- **THEN** 文件移动，指向它的无歧义链接仍可打开

#### Scenario: 越界路径
- **WHEN** 新建文件夹的路径指向知识库之外或经过符号链接
- **THEN** 拒绝，磁盘不变

### Requirement: 层级标签
形如 `#a/b` 的标签 SHALL 按层级显示，选择父级时匹配其全部子标签。

#### Scenario: 选择父标签
- **WHEN** 用户选择 `a`
- **THEN** 列出带 `a` 或 `a/…` 标签的笔记

### Requirement: 笔记上下文
右栏 SHALL 显示当前笔记的大纲、出链、反向链接和标签。

#### Scenario: 点击大纲
- **WHEN** 用户点击大纲中的标题
- **THEN** 正文滚动到该标题

### Requirement: 每日笔记与收藏
面板 SHALL 提供“今日笔记”（`daily/YYYY-MM-DD.md`，按本地日期）和笔记收藏，收藏跨重启保留。

#### Scenario: 今日笔记已存在
- **WHEN** 用户再次点击“今日笔记”
- **THEN** 打开已有文件，不覆盖内容
