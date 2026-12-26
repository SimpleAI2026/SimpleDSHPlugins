# Proposal

## Why

Star500Plugin 的三个市场已经完成卡片、列表、筛选与详情功能，但当前视觉层级仍偏基础：9 种十六进制颜色、6 种圆角和 7 档字号分散在样式表中，卡片名称大量截断，部分小字与链接在浅色兜底主题下低于 WCAG AA 对比度。基线浏览器实测中，375px 与 1280px 视口可见按钮的触控尺寸全部低于 44px；安装“已取消”也沿用红色错误与 `role="alert"`，命令复制失败则没有任何反馈。

## What Changes

- 采用“瑞士功能主义 + 精细数据榜单”的操作型视觉方向，沿用 DSH `--dsw-alias-*` 主题变量并补齐浅/深色语义 token，统一字体尺度、间距、圆角族、边框与有限阴影层级。
- 卡片模式允许插件名称自然换行完整显示，列表模式仍单行省略；强化排名、标题、元信息、描述与底部操作的层级，保留卡片模式简介完整显示和现有瀑布流/列表切换。
- 统一主/次按钮、筛选标签、分页、安装区、空状态与详情弹窗的状态样式；搜索框继续只呈现一圈清晰焦点边界，按钮与链接补齐一致且可见的键盘焦点；通过桌面紧凑尺寸与触屏 44px 尺寸适配提升可达性。
- 将链接外链图标、弹窗关闭图标改为一致线性 SVG；增加文本选中、滚动条、`prefers-reduced-motion` 与 `forced-colors` 细节。
- 区分安装成功、真实失败与取消/未执行状态：取消和未执行不显示为红色失败，也不使用 `role="alert"`；复制命令失败时在原位置给出可读提示，成功仍显示“已复制”。安装请求、去重、结果与筛选行为不变。
- 按仓库规则将 `dsh-star500-plugin` 升 MINOR（`0.3.0` → `0.4.0`），同步 lockfile、发布说明版本引用、`lib/` 构建产物与测试，不改动其它插件。

明确不做：

- 不改 204 个插件、1,581 个 Skill 仓库、634 个 MCP 仓库的数据、排名、筛选语义、分页大小、主题词表与安装命令。
- 不新增图片、截图、收藏、评论、网络请求、模型调用、依赖或新 RPC；不更改 `dsh.bundle`、入口、Host 工具或 `remote.pluginManager.installBundle` 调用契约。
- 不改写卡片点击详情、键盘 Tab 顺序、瀑布流算法、阅读位置锚点或三个市场独立状态逻辑。

## Capabilities

### New Capabilities

- `star500-market-visuals`: 三市场共享的视觉 token、层级与响应式规则，可读对比度与焦点边界，触屏目标尺寸，安装状态语义及命令复制反馈。

### Modified Capabilities

无（现有 Star500 规格均仍在未归档 change 中，`openspec list --specs` 当前为空；本 delta 用新 capability 的 ADDED Requirements 明确视觉与状态反馈契约及其替代范围，不修改其它活动 change 文件。）

## Impact

- 仅影响 `Star500Plugin/`：客户端 `styles.ts`、`MarketViews.tsx`、`CuratedMarket.tsx`、`index.tsx`（仅图标），相关 UI 测试与 README；版本与 `package-lock.json`、`lib/`、`docs/dsh-market-submission.md` 中对应版本引用同步核对。
- 不修改 `MyCreatorPlugin`、`thirdparty/` 或 `docs/how-to-build-a-dsh-plugin.md`；不执行 `git commit` / `git push`。
- 已完成的只读基线：Chrome 实测 375/1280 宽度无横向溢出、瀑布流无重叠；223 个可见按钮尺寸均小于 44px；`#8b949e/#ffffff` 对比度 3.08:1，`#4d6bfe/#ffffff` 4.33:1，均低于普通文字 4.5:1；基线 `npm run verify` 与 123 项测试通过。
