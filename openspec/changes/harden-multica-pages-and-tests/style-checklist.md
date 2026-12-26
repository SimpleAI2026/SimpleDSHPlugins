# 样式一致性清单（style-checklist）

范围：按用户选择**只做一致性修复**（令牌、间距、对比度、焦点、响应式断点），不做视觉重设计、不改信息架构。所有条目均经独立复核确认存在于快照（2026-12-25 09:17–09:30）；实施前必须重新定位行号。模板化观感（渐变、胶囊滥用、处处盒子、微字层级、彩色侧边条、零偏移阴影）见同目录 \`de-ai-checklist.md\`，与本清单同批实施。

统一约束：
- 令牌分层必须是 `--dsw-alias-*`（带 fallback）→ `--multica-*` → 组件令牌；组件规则 MUST NOT 直接引用 `--dsw-alias-*`。
- 唯一样式入口仍是 `src/client/styles.css`，由 `src/client/index.tsx` 单次注入；不新增页面私有 CSS 文件。
- 修改 overlay 后同步 `upstream/manifest.json` 并跑 `npm run upstream:check`；视觉基线变更后重跑 `runVisualCheck({ requireMatrixPass: true })`。

| ID | 位置（快照） | 问题 | 目标令牌 / 模式 | 验收方式 |
| --- | --- | --- | --- | --- |
| STY-01 | `styles.css:123-124`（暗色块），对照 `:72-73`（浅色用 alias） | 暗色 `--multica-danger: #f87171` / `--multica-warning: #f59e0b` 硬编码，丢弃 `--dsw-alias-state-error-primary` / `warning-primary`，宿主换主题时不跟随 | `var(--dsw-alias-state-error-primary, #f87171)`、`var(--dsw-alias-state-warning-primary, #f59e0b)` | 明暗主题切换后语义色跟随宿主别名；样式契约测试断言暗色块也走 alias 链 |
| STY-02 | `styles.css:63`（浅色）、`:122`（暗色） | `--multica-text-muted` 直接指向 `--multica-neutral-600` / `--multica-dark-muted`，从未经过 `--dsw-alias-label-*` | `var(--dsw-alias-label-secondary, <原值>)` | 次要文本色随宿主标签别名变化，fallback 生效 |
| STY-03 | `styles.css:599-600` | `.multica-tool-view` 直接引用 `--dsw-alias-label-secondary` / `--dsw-alias-label-primary`，绕过 `--multica-*` 中间层 | `color: var(--multica-text-muted)` / `var(--multica-text)` | 组件规则中不再出现 `--dsw-alias-*` 直接引用 |
| STY-04 | `styles.css` 多处（`11px` 约 25 处、`10px` 4 处，如 `:193,196,212,225,307,339,446,583,584,586`） | 字号不在刻度内且低于 12px 可读下限 | 统一 `--multica-text-xs`（12px）；确需更小时新增 `--multica-text-2xs: 11px` 并只在必要处使用 | 字号只取自刻度令牌；无裸 `10px` |
| STY-05 | `styles.css` 多处（如 `:191 gap:5px`、`:204 padding:5px 8px`、`:276 padding:9px 16px`、`:388 padding:7px 0`、`:415 gap:14px`、`border-radius:12px`） | 间距与圆角不在 4px 刻度上 | `--multica-space-*`、`--multica-radius-*` | 组件区无离刻度 px 间距/圆角 |
| STY-06 | `styles.css:327,339,411,428,463,591` | 裸 `z-index`（2/1/5/4/100）绕过分层令牌；`:411` 的 `position: static; z-index: 2` 是无效声明 | `--multica-z-sticky/-modal/-toast/-popover`；删除无效声明 | 组件区无裸 `z-index`；弹层统一使用 popover 层级 |
| STY-07 | `styles.css:155-189`；`ui/Button.tsx:13-25` | `.multica-btn*` 与 `.multica-primary-button/.multica-danger-button/.multica-quiet-button/.multica-icon-button/.multica-upload-button` 两套类族并存且已漂移（`.multica-btn-danger` 有边框/背景而 `.multica-danger-button` 只有 color） | 保留一套类族，移除 `Button.tsx` 的 `LEGACY_CLASS` 映射与旧选择器 | 按钮样式只有一处定义；危险按钮在两种类名下表现一致（改后只剩一种） |
| STY-08 | `styles.css:584,586,588-589,658,661`；`.multica-issue-filters`（`334/336/607/633/666`） | 重复与死声明：`.multica-model-trigger code` 与 `.multica-model-trigger-id` 规则完全相同；`:588` 的 `max-width: 280px` 被 `:589` 更高特异性覆盖；`.multica-workspace` 的 `max-width` 被覆盖；同一选择器多处定义 | 合并为单一规则，删除被覆盖与重复声明 | 样式契约测试可加"无重复选择器块"检查；视觉矩阵无回归 |
| STY-09 | `styles.css:523,636,642,648-649,654`；`app/MulticaShell.tsx:48-49,86-97,148` | 窄布局混用容器 `data-layout` 与视口 `@media`：窄面板嵌在宽窗口时页头已收窄但团队分栏、表单栅格、弹窗与转录行仍按宽视口 | 窄布局规则改为 `[data-layout="narrow"]`/`[data-layout="compact"]` 选择器，或改用容器查询 | 1280 窗口 + 520 面板下分栏/表单/弹窗按容器折叠；无横向溢出 |
| STY-10 | `styles.css:188,675-676` | `@media (pointer: coarse)` 只抬 `min-height: 44px`，图标按钮宽度仍是 `--multica-control-h`（32/40px），呈 32×44 椭圆 | coarse 下同时设置 `width` 与 `min-height` 为触控尺寸令牌 | 粗指针下图标按钮为方形触控尺寸 |
| STY-11 | `ui/AreaIcon.tsx:4-8`；`ui/Icons.tsx:5-7`；`ui/PanelIcon.tsx:4` | 同一图标三处实现且已漂移（inbox 路径与 `strokeWidth` 不同；issues 一处用直角路径、一处用 `rx` 圆角） | 收敛到 `UiIcon` 单一来源，删除重复实现 | 全仓只有一处图标路径定义 |
| STY-12 | `ui/Notice.tsx:14`；`ui/Modal.tsx:8` | 默认无障碍标签硬编码英文（`'Close'`、`'Close dialog'`） | 默认值改为从 locale 取 `common.close` / `common.closeDialog`，或改为必传 | 中文界面读屏不再出现英文默认标签（当前所有调用点已显式传值，属低危收口） |
| STY-13 | `ui/MultiSelect.tsx:105`；`styles.css:2,97-101,200` | portal 根同时挂 `.multica-plugin`，继承 `height: 100%`、`display:flex`、`overflow:hidden`，弹层被内联 `maxHeight: 360px` 截成恒定高度 | portal 不挂根布局类，或为弹层显式 `height: auto` | 选项很少时弹层高度贴合内容；翻转判断基于真实高度（与 CLI-03 同源） |
| STY-14 | `test/visual-contract.test.ts:6,14` | "无硬编码色"断言只作用于 `css.split('/* Components */')[1]`，令牌定义区与暗色覆盖块被排除，造成"已覆盖主题"的假安全感 | 断言扩展到整份 CSS 的令牌区与暗色块（区分"调色板定义"与"组件硬编码"） | 暗色块改为 alias 后测试仍通过；人为加入硬编码色时测试失败 |
| STY-15 | `styles.css:107,109-111` | 暗色选择器覆盖 `body[data-ds-dark-theme]`、`:root[data-theme="dark"]`、`.dark`；若宿主使用其它主题标记，基础 `color-scheme: light` 与浅色 fallback 会残留 | 与宿主实际主题标记核对后统一选择器集合 | 宿主全部主题切换方式下明暗都正确 |
| STY-16 | `overlays/.../issues/components/process-activity-block.tsx:10` | 使用 `className="multica-activity-kind"`，但 `styles.css` 中不存在该选择器，活动类型标签没有任何视觉区分 | 在 `styles.css` 补齐 muted 小字号标签样式（复用 `--multica-text-muted`、`--multica-text-xs`） | 活动流类型标签有稳定样式且明暗一致 |

## 明确不做

- 不改配色体系、不改信息架构、不重做组件视觉；不新增动画或装饰。
- 不为"更美观"引入新依赖或新样式文件。
- 不删除 Multica 品牌、版权与归属信息（无书面 branding waiver）。
