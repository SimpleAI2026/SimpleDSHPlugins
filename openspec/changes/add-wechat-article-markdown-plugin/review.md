# 审查结论（2026-12-25）

## 结论

本变更已经完成第二轮设计复核，`openspec validate ... --strict` 通过。当前方案可以作为审批稿：首期主路径是“Client 文章面板内生成并复制/导出公众号富文本”，Host 工具提供不含 Mermaid 渲染的批处理 HTML，公众号平台兼容性仍由真实验收闸门决定。

这轮不再只是把原稿补全。核对本机 DSH `0.3.0-rc.5` 的服务契约和 `@wenyan-md/core@3.0.14` 发布包后，发现原稿的三条核心假设不成立：Host 可以直接调用某个目录 picker；`./wrapper` 是没有发布副作用的纯渲染入口；上游浏览器 Mermaid renderer 会逐块隔离错误。相关设计已改正，详见 `design.md` D16 与 `research.md` 7.5。

本轮只改 `openspec/changes/add-wechat-article-markdown-plugin/` 下的规划产物，未创建 `WechatArticlePlugin/`、未安装依赖、未实现插件源码、未提交或推送。

## 本轮发现并修正的设计问题

| 级别 | 位置 | 问题 | 已采取的修正 |
| --- | --- | --- | --- |
| 高 | design D0/D7/D12、diagrams 规格、tasks | `./wrapper` 被当作 Host 渲染入口，但它加载时会创建 JSDOM、实例化 `ConfigStore` 并在用户主目录创建 Wenyan 配置，还静态引入发布模块和发布专用 peer；插件无法声称“只导入不调用就没有副作用” | Host 只用 `@wenyan-md/core` 主入口 + JSDOM，关闭 Mermaid；不导入 wrapper，不安装其发布专用 peer，工具结果明确 `requires_client_render` |
| 高 | design D7、diagrams 规格 | 上游 `MermaidRenderer.renderHtml` 会处理整篇，任一图失败就整篇抛出；原稿同时承诺“逐块失败”与“直接复用官方 renderer”无法兼得 | Client 增加逐块隔离适配器：每个 Mermaid 块单独交给官方浏览器 renderer，只替换失败块；Host 明确不渲染，不再承诺 Node 图表可重试成功 |
| 高 | design D0/D3/D10、proposal | 把 Client 和 Host 描述为“唯一渲染流水线”，但两者运行环境、图表能力和字体度量不同，无法保证输出一致 | 明确 Client 是预览/复制/导出的权威输出；Host 是工具批处理输出。共享主入口、主题/参数 DTO 与诊断，不比较图表几何或 HTML 字节 |
| 高 | design D2/D8、dsh-plugin 规格 | 原稿写 Host 直接使用 `ctx.directoryPicker`，但本机 Host 只有 `capability()`；同时用 Node fs 手写路径规范化和临时文件发布，绕过 DSH 现有文件系统与沙箱契约 | Client 用 `uiWorkspace.pickDirectory()`；文件统一走 `ctx.fs` 的 `resolve`/`contains`/版本守卫/`createIfAbsent` 或 `replaceIfVersion` 原子写入，并遵守当前沙箱；不可映射的远程主机返回不支持 |
| 高 | design D8、dsh-plugin 规格 | “纯转换”“写文件时审批”“默认不覆盖”互相含混；工具既可能返回大 HTML 又可能写盘，审批触发条件和输出路径不清楚 | `convert` 总是写新文件、每次审批、从不覆盖、只返回路径和摘要；`check`/`themes` 只读且不审批；去掉“无写盘 convert”分支，避免同一工具多义 |
| 高 | design D6/D8、dsh-plugin 规格 | 原稿允许面板选择的目录成为模型工具输入，模糊了用户对 UI 的授权与对 Agent 的授权 | 两类授权分开：面板选择只服务面板；模型工具只读会话目录和 `inputDirs` 配置。面板授权不自动扩大模型范围，工具仍受 DSH 沙箱约束 |
| 中 | design D6、dsh-plugin 规格、tasks | “自包含导出”没有区分本地内嵌图片与未下载的远程图片；远程地址仍留在 HTML 时文件并非自包含 | 只有本地资源全部内嵌时才称自包含；远程图保留 https 地址但不下载，标为“非完全自包含”并给出诊断 |
| 中 | design D6/D8、dsh-plugin 规格 | 工具转换写出的 HTML 对本地图片应保留路径、嵌入还是省略没有规定，直接写本机路径会使产物不可移植并泄露目录 | 从 `sourcePath` 转换时经 `ctx.fs` 在预算内嵌入来源目录中的稳定位图；内联 Markdown 无来源目录时只给诊断，不猜当前目录；仍不下载远程图 |
| 中 | design D3/D8、diagrams 规格 | 原稿暗示面板能接手工具导出的 HTML 或自动重渲染其中的图表，但 HTML 不是可逆 Markdown，内联输入也没有来源文件 | 明确面板不把 HTML 反解析为 Markdown；文件输入在结果中带来源路径，可打开同一 Markdown 重渲染；内联输入不承诺自动交接 |
| 中 | design D2/D10、dsh-plugin 规格 | 多窗口只写“通过 Host 协调”，没有可执行的冲突契约；最后写入者可能静默覆盖更早的草稿 | Host 是 `storageDomain` 唯一写入者；草稿/偏好带 revision 比较，过期写请求返回 `DRAFT_CONFLICT`；补了双窗口场景 |
| 中 | design D4、themes 规格 | 主题集合在“候选”和“至少三套”之间摇摆；主色/字号被写成所有主题都保证可调，但不同主题不一定有稳定语义目标 | 首期固定 `default`、`orangeheart`、`lapis`，替换须修订变更；每套主题在适配表中声明支持的参数与目标，未声明参数不假装支持；规格只要求声明过的参数生效 |
| 中 | design D9/D13、conversion 规格 | 源文、图表、SVG、输出没有实际预算，“有界取消”缺少可验证的失败/降级差异 | 增加源/输出/图表数/SVG/图片像素上限；源或输出超限整次失败，单图超限只降级对应块；同步解析不可抢占的限制保持不变 |
| 中 | conversion/diagrams 规格、design D5 | 规格把“本地渲染出 SVG”误写成“公众号可显示”，且相对链接若先保留 `href` 会被上游脚注编号 | 本地表示与平台可粘贴分开承诺；相对内部链接在进入上游脚注前移除 `href` 或拆成文字，只有外链进入脚注 |
| 低 | review.md、README、tasks | 上一版审查表的“本轮处理”仍写“可选浏览器适配器”，与后加的 Node 方案、再后来的 Client-only 方案层层冲突，读者无法判断现行决定 | 重写本审查记录；研究、设计、规格、任务和 README 都对齐到当前决定 |

## 第一轮已经确认、仍然有效的边界

- 公众号是否保留 Base64 本地图、外链图、内联 SVG 公式和 Mermaid，只能在真实公众号编辑器粘贴固定样张后判断；调研中的成功案例不能替代本插件的验收。未通过时保留逐张 PNG 复制和手动上传。
- 不可信 Markdown 的 raw HTML、危险 URL、事件属性、过度 CSS 与本地路径不能靠“微信会清洗”兜底；由 DOMPurify allowlist、CSS 属性白名单、CSP、路径边界和受信任 Fetch 分层处理。
- 草稿与源文件分离：编辑/预览/复制/转换不改源稿；用户显式保存才写回，外部变化提示冲突。
- 不发布草稿、不保存 AppID/Secret、不引入远程图床或 Chromium 依赖；主题只用已核对许可的内容。

## 仍需在批准后验证的事实

1. 安装锁定的 Wenyan Core 和 JSDOM，验证主入口 + JSDOM 在 DSH Host 中能处理 Markdown、主题、MathJax 和高亮，确认 Host bundle 不加载 wrapper、Mermaid 或发布依赖。
2. 验证 Client 逐块 Mermaid 适配器实际错误行为和 Chromium 版式；确认动态 chunk、字体回退和 SVG 栅格化在 DSH 的构建链可用。
3. 用恶意 HTML/CSS、恶意图表标签、符号链接路径、超大/高像素图片验证消毒、`ctx.fs` 边界、预算与 `createIfAbsent`。
4. 在本机 DSH 0.3.0-rc.5 验证 `uiWorkspace.pickDirectory`、`ctx.fs` 写入与版本冲突、`storageDomain` 双窗口 revision、`tools/pre-execute` 的审批与取消。
5. 在真实公众号后台按阶段 0 固定样张逐项比对；没有真实证据的能力保持“未验收”，不把自动测试或预览效果当成平台验收。

## 放行条件

- 用户审阅并批准本变更后才能开始实现（`tasks.md` 0.7）。
- 实现前完成 tasks 第 1 节的外部兼容性闸门；若公众号对所有带图/公式的方案都不通过，锁定文本 HTML 粘贴 + 每张图单独复制的降级交付。
- 实现后按 `design.md` D14 完成 Host、Client、真实 DSH、真实公众号与安全矩阵验收，再谈归档或发布。
