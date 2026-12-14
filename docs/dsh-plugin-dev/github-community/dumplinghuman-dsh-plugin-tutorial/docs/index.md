---
layout: home

hero:
  name: DSH 插件开发教程
  text: DeepSeek Harness 插件开发指南
  tagline: 从零开始学习为 DeepSeek Harness 开发插件 —— 环境搭建 · Cordis 基础 · 工具开发 · 事件系统 · LLM 适配器 · 打包发布
  actions:
    - theme: brand
      text: 开始学习
      link: /01-setup
    - theme: alt
      text: 术语表
      link: /00-glossary
    - theme: alt
      text: GitHub 仓库
      link: https://github.com/DumplingHuman/dsh-plugin-tutorial

features:
  - title: 一切皆插件
    details: DSH 基于 Cordis：模型适配器、工具注册表、会话日志、agent 循环本身都是插件，注册是可逆副作用（effect）。
  - title: 中文教程
    details: 面向中文开发者，代码与专有术语保留英文原词，配套可运行示例插件。
  - title: 覆盖全流程
    details: 从环境搭建、第一个 Tool、插件配置，到事件系统、LLM 适配器、会话持久化、后台任务、打包发布。
---

## 📚 目录

| 章节 | 内容 |
|---|---|
| [00-glossary](00-glossary) | 术语表（45 词条） |
| [01-setup](01-setup) | 环境搭建与启动 |
| [02-cordis-basics](02-cordis-basics) | Cordis 插件基础 |
| [03-first-tool](03-first-tool) | 开发你的第一个 Tool |
| [04-plugin-config](04-plugin-config) | 插件配置 |
| [05-events](05-events) | 事件系统：DSH 的扩展点 |
| [06-llm-adapter](06-llm-adapter) | 开发 LLM 适配器 |
| [07-session](07-session) | 会话与持久化 |
| [08-jobs-subagent](08-jobs-subagent) | 后台任务与子代理 |
| [09-publish](09-publish) | 打包与发布插件 |
| [10-reference](10-reference) | 参考资源与能力地图 |

> 内容基于 [DeepSeek Harness 官方文档](https://deepseek-harness.github.io/deepseek-harness/) 与仓库源码整理编写；如与官方冲突，以官方为准。
