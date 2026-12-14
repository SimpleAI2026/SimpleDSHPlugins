# DeepSeek Harness 插件从 0 到 1 教程

一份面向完全小白的 DeepSeek Harness 插件开发教程。你可以先完成一个最小插件，再逐步加入 Tool、Skill、Event、Service、界面、工作流、状态和 Agent preset。

![教程封面](./cover.png)

## 阅读

- [打开网页版教程](./index.html)
- [下载 PDF](./DeepSeek-Harness-Plugin-Guide.pdf)

网页版和 PDF 共 26 页。内容基于 DeepSeek Harness 在 2026 年 8 月 14 日的预发布代码，参考提交为 `47f943859bef60e4160492346772ded9b24f765a`。上游接口仍可能变化。

## 你会学到什么

- 分清 Plugin、Tool、Skill、MCP、Hook、SubAgent 和 Agent preset。
- 用最短路径加载第一个插件，并让模型调用一个真实 Tool。
- 从九种插件类型中选择适合自己的起点。
- 理解 Dynamic Plugin、正式包、Host composition 和 Agent preset 的关系。
- 判断插件的能力范围、运行成本和适用场景。
- 了解热门方向、后续可能性，以及 DeepSeek Harness 与 WorkBuddy、Codex、Claude Code 的区别。
- 用交付清单完成第一次插件验收。

## 本地阅读

```bash
python3 -m http.server 4311
```

然后打开 `http://127.0.0.1:4311/`。

## 目录

```text
.
├── index.html                         # 网页版教程，也是 PDF 的可编辑源文件
├── DeepSeek-Harness-Plugin-Guide.pdf # 可下载版本
├── cover.png                          # README 封面
├── assets/                            # 社交媒体图标
├── LICENSE                            # AGPL-3.0
└── THIRD_PARTY_NOTICES.md             # 上游许可、商标和素材说明
```

## 参与贡献

欢迎提交事实纠错、初学者反馈、可复现示例和版式修正。请先阅读 [CONTRIBUTING.md](./CONTRIBUTING.md)。


## 作者

`@大师的 AI 小灶`

- https://github.com/chuspeeism
- https://www.douyin.com/user/MS4wLjABAAAAohe8JB4RvITJitJ69b7cV4NTaYTMYrVI43C-3SUnPPc
- https://www.xiaohongshu.com/user/profile/62e0c2bb000000001501408c
- https://space.bilibili.com/3537118131391269/
