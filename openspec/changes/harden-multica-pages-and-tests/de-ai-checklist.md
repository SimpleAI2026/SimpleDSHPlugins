# 去 AI 味清单（de-ai-checklist）

## 0. 方法与边界

- **模式**：设计评审（Audit 路径），表面类型 **Operate**（操作型界面：密度、一致性、原生习惯；品牌落在精确细节）。
- **取证**：按用户选择只做静态审查（CSS、组件、文案），未渲染截图；数字来自 `audit_counts.py`、`contrast.py` 与 grep。渲染观感类结论标注为"需视觉复验"。
- **深度**（用户选择）：**在现有令牌体系内做减法**——不改信息架构、不改交互、不引入新设计语言、不新增依赖。
- **快照**：2026-12-25 09:17–09:40（CST），期间工作区被并发修改（`refine-multica-header-workspace` 实施中），实施前必须重新定位行号。

## 1. 摘要

- **感知到的方向**：高密度协作工作台，继承 MyCreator 的令牌链与胶囊导航。方向存在且执行一致，但"默认感"偏重——**几乎所有控件是胶囊、几乎所有分组是带边框的圆角盒、主操作是绿→蓝渐变、次要信息一律 11px 灰字**。这四件事叠加就是典型的模板化观感。
- **总体评分：6/10**（无 P0，不触发封顶）。加分项：令牌分层清晰、原生面（选中/滚动条/焦点环/光标）已主题化、动效只动 `transform`/`opacity` 且处理了 `prefers-reduced-motion`、对比度全部达标、文案没有 AI 套话与占位内容。扣分项：装饰性渐变、圆角与字号离刻度、强调色不唯一、零偏移大模糊阴影、彩色侧边条、卡片套卡片。
- **前三个问题**：① 主操作渐变 + 胶囊滥用 + 处处盒子；② 层级靠"更小更灰"（33 处 11px、3 处 10px）而不是字号/字重台阶；③ 令牌债（20 个字面 hex、5 个圆角族、3 档零偏移阴影）。

## 2. 指标（实测）

| 项 | 实测 | 参考阈值 | 判断 |
| --- | --- | --- | --- |
| 字面十六进制颜色 | 20 个（`src/client`）；另有 8 个 `rgba()` | > ~12 即 token 债 | 超标 |
| 字号 | 7 档：`11px`×33、`10px`×3、`12px`×1、令牌 `12/13/15/20/24` | ≤ 6–8 档 | 档数勉强，但 13/15 离模数、11/10 低于可读下限 |
| 圆角 | 7 种：令牌 `9/12/16/999` + `50%`×3 + 裸 `12px` + `0` | ≤ 3 族 | 超标（且 9px 离刻度） |
| 阴影 | 4 种：`shadow-pop`/`shadow-modal`/`shadow-toast`（均零偏移）+ `inset 3px 0 0` 侧条 | ≤ 3 档且需偏移 | 零偏移 + 36% 遮罩色 = 偏发光而非层级 |
| 字体族 | 2（`inherit` 继承宿主 + `ui-monospace` 仅用于 `pre`） | ≤ 2 | 合规（mono 用于代码，合法） |
| 裸 `z-index` | 9 个（1/2/4/5/100） | 应使用层级令牌 | 超标（已在 STY-06） |
| 对比度 | 12 组关键文字/背景全部 AA 通过（最低 4.83:1） | 正文 ≥ 4.5:1 | 通过 |
| 动效 | 仅 `background-color`/`border-color`/`color`/`transform`；1 个 spinner；已处理 `prefers-reduced-motion` | 不动布局属性、尊重减少动效 | 通过 |
| 浏览器自带面 | `::selection`、`scrollbar-color`、`:focus-visible` 轮廓、`caret-color`、`accent-color` 均已主题化 | 必须主题化 | 通过 |
| 文案 | 未发现"赋能/无缝/释放潜能/下一代/颠覆"类套话；无占位人名；无 kicker/eyebrow；无装饰性章节号（Members 指引用 `<ol>` 是真实顺序） | 禁用套话与占位 | 通过 |
| 徽标 | 21 处 `<Badge>`（13 个文件），集中在状态语义 | 徽标只表达状态 | 基本合规 |

## 3. P0（损坏 / 阻断）

**无。** 静态证据下没有对比度不合格、焦点不可见、键盘陷阱、横向溢出或缺少状态导致的卡死；相关功能缺陷已在 `audit-findings.md` 与 `style-checklist.md` 中单独处理。

## 4. P1（质量与一致性 / AI slop 指纹）

| ID | 位置（快照） | 是什么 | 为什么是"AI 味" | 修法（令牌体系内） |
| --- | --- | --- | --- | --- |
| DAI-01 | `styles.css:180,184,473`；令牌 `:84-86`（`--multica-cta-from`→`--multica-cta-to`）、暗色 `:125-126` | 主操作按钮用 `linear-gradient(135deg, green-700, blue-700)`，hover 再叠 `filter: brightness(1.06)` + 重复渐变；执行区主按钮重复同一渐变 | 渐变被当作品牌而不是有目的的光照/纵深；绿→蓝正是最常见的模板渐变 | 主操作改纯色 `--multica-accent`，hover 用更深一档或既有 `--multica-button-bg-hover` 语义；删除 `--multica-cta-to` 及仅供渐变使用的 `--multica-blue-700`；徽标底色改用 accent |
| DAI-02 | `styles.css` 中 `--multica-radius-pill` 27 处：按钮、chip、tab、select、toast、row-action、triage、toolbar、footer、workspace 下拉、语言选择、状态胶囊、计数徽标、跳转按钮 | 几乎所有控件都是胶囊 | "统一 rounded-2xl" 的同类问题：操作型界面里控件全胶囊会削弱密度与对齐感，也让圆角失去语义 | 控件统一一个圆角族（建议 6–8px，与 `--multica-radius-1` 合并），胶囊只保留给状态与计数徽标 |
| DAI-03 | `styles.css:558`（`.multica-member-guide` ×3 段：指引、Runtime 状态、边界说明）；`:367` 看板列内嵌 `:371` 任务卡；`:264` 空状态图标装在带边框圆角盒 | 分组靠"再加一个带边框的圆角盒"，出现卡片套卡片 | craft floor 明确拒绝嵌套卡片与"每个元素都装在盒子里" | Members 三段改为间距 + 分隔线或表面色差分组；看板列去边框改用表面色；空状态图标去盒 |
| DAI-04 | `styles.css:530` `.multica-team-list-row[aria-pressed="true"] { box-shadow: inset 3px 0 0 var(--multica-accent) }` | 选中态用 3px 彩色侧边条 | "粗彩色侧边框当特色强调"是明确拒绝项 | 选中态用 `--multica-active` 背景 + 字重，去掉 inset 侧条 |
| DAI-05 | `styles.css` 中 `11px`×33、`10px`×3（如 `:303,307,349,446,460,464,502,513,532,574`），多为 `--multica-text-muted` | 次要信息一律用更小更灰的微字 | 层级靠"更小更灰"而不是字号/字重台阶，是"全部 14px 中灰"的变体；10/11px 低于可读下限 | 全部提到 `--multica-text-xs`（12px）及以上；层级用字号 + 字重 + 间距建立，muted 只做颜色区分 |
| DAI-06 | 令牌 `:18-27`（green/blue/mint/amber/red 五个色相）+ `:62-75`（accent green-600、CTA 绿→蓝、状态四色） | 强调色不唯一：accent、CTA 渐变、状态色各用一套 | "处处强调等于没有强调"；`blue-700` 实际只为渐变服务 | 强调色收敛为一个（accent）；状态色只在状态语义位置使用；删除仅供渐变的色相 |
| DAI-07 | `styles.css:88-90` `--multica-shadow-pop: 0 16px 40px var(--multica-mask)`、`shadow-modal: 0 24px 64px`、`shadow-toast: 0 12px 32px`，遮罩色为 `rgba(15,23,42,0.36)` | 三档阴影全部零偏移、大模糊、同一高不透明度颜色 | 零偏移的大模糊阴影是装饰性光晕，不是层级；深色下尤其像发光 | 加纵向偏移、降到低不透明度并多层叠加，或在扁平风格下改用边框 + 表面色表达层级 |
| DAI-08 | `styles.css:372` `.multica-issue-card:hover { border-color: var(--multica-accent) }`；`:302` 导航选中同时用背景 + 边框 + 字重 600 | 悬停与选中共用强调色，且一个状态叠三个信号 | 处处强调 + 冗余信号 | 悬停只用表面色变化；选中保留一个主信号（背景或字重） |

## 5. P2（打磨）

| ID | 位置（快照） | 是什么 | 修法 |
| --- | --- | --- | --- |
| DAI-09 | `src/client/ui/MultiSelect.tsx:111`（`'✓'`）、同文件 chip 移除按钮（`'×'`） | 用 Unicode 字符冒充图标 | 改用已有 `UiIcon` SVG，保持同一描边与字重 |
| DAI-10 | `styles.css:264` 空状态图标 `color: var(--multica-success-text)` + 边框圆角盒 | 空状态图标用成功绿并装在盒子里，属装饰性着色 | 改中性色（`--multica-text-muted`），去盒，保留图标与标题的间距 |
| DAI-11 | `styles.css:283`（top-nav）、`:313`（team-tabs）、`:440`（inbox-tabs）、`:330`（issue-toolbar 分组）、`multica-modes` | 五个"带边框的胶囊分段容器"重复同一模式 | 收敛为一个分段控件模式（或改为无边框 tabs + 选中下划线/背景），减少容器边框 |
| DAI-12 | `overlays/.../runtimes/components/runtime-list.tsx`（每行 1 个状态 Badge + 两行 11px 小字）；全仓 21 处 `<Badge>` | 行内徽标 + 微字叠加，密度过高 | 保留状态语义必需的徽标；次要信息改 12px 并减少行数 |
| DAI-13 | `styles.css:37` `--multica-radius-1: 9px` | 圆角离刻度 | 并入 8px 族（与 DAI-02 的控件圆角统一） |
| DAI-14 | `styles.css:44-46` `--multica-text-sm: 13px`、`--multica-text-base: 15px` | 正文字号离模数（12/14/16/20/24） | 并入 14/16px 模数 |

## 6. 明确不做

- 不改信息架构、交互与布局结构；不换字体族（继续继承宿主字体，mono 仅用于代码块）。
- 不引入新依赖、新设计语言或"更炫"的方向（渐变、玻璃、霓虹、弹性动效一律不加）。
- 不删除 Multica 品牌、版权与归属信息（无书面 branding waiver）。
- 不为减法而减少状态覆盖：hover/focus/active/disabled/loading/empty/error 必须都还在。
- 不改上游 overlay 的结构与来源声明，只调整 class 使用与 `src/client/styles.css`。

## 7. 验证

- `audit_counts.py MulticaPlugin/src` 复跑：字面 hex ≤ ~12、字号 ≤ 6–8 档且无低于 12px、圆角 ≤ 3 族、阴影 ≤ 3 档且有偏移。
- `contrast.py` 复跑改动后的关键组合：仍全部 AA。
- `runVisualCheck({ requireMatrixPass: true })` 重跑全矩阵；减法后不得比现状更"空"——按 craft floor 复核状态覆盖、真实内容与键盘焦点。
- 每批改动后重跑，不逐条截图；同一项两轮不过则停下如实报告。

## 8. 建议实施顺序

1. 先改令牌与控件基础：DAI-01（去渐变）、DAI-02 + DAI-13（控件圆角族）、DAI-05 + DAI-14（字号台阶）、DAI-06（强调色收敛）。
2. 再做容器与层次：DAI-03（去盒子）、DAI-04（去侧条）、DAI-07（阴影）、DAI-08（悬停/选中信号）、DAI-11（分段容器）。
3. 最后打磨：DAI-09（Unicode 图标）、DAI-10（空状态）、DAI-12（行密度）。
4. 每批之后重跑指标与视觉矩阵；与 `style-checklist.md` 的 STY 项同批处理，避免两次改动同一选择器。
