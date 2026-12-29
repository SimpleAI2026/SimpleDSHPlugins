# Tasks

用户已于 2026-12-28 确认开始实现。验证记录见 [verification.md](./verification.md)。

本期不接入、不修改 WechatArticlePlugin、KnowledgeNotesPlugin 或其他插件，包括其源码、测试、文档、构建产物和版本。

## 1. 实施前核对

- [x] 1.1 （待用户批准后实施）确认用户已批准本期实施，检查 `git status`，记录 `libs/` 和各插件现有文件的状态或校验值，保留现有未提交改动；将记录写入本变更目录。
- [x] 1.2 （待用户批准后实施）在仓库外的临时页面中，使用本机已安装的 Mermaid 渲染流程图和时序图样例，检查 SVG 的样式、箭头和圆角结构，以及 `secure` 能否阻止源码覆盖面板主题；将结果记录到本变更目录，不修改任何插件。

## 2. 公共主题与 SVG 处理

- [x] 2.1 （待用户批准后实施）新增 `libs/diagram/themes.ts`，借鉴 beautiful-mermaid 的配色方式，由背景色和前景色派生四套预设，并支持调用方传入主色；借鉴 modern_mermaid，生成 `theme: 'base'` 和 `themeVariables` 配置。在仓库外临时目录运行单元测试，验证颜色派生、单独覆盖、无效输入、范围边界和固定安全配置。
- [x] 2.2 （待用户批准后实施）新增 `libs/diagram/svg.ts`，实现样式内联、圆角、背景和箭头保留；用临时目录中的单元测试验证层叠、节点级作者样式、深色背景，以及外部资源和脚本事件被丢弃。
- [x] 2.3 （待用户批准后实施）新增 `libs/diagram/queue.ts`，实现串行渲染和取消；用临时目录中的单元测试验证顺序、失败后继续执行和取消后的结果丢弃。

## 3. 公共界面

- [x] 3.1 （待用户批准后实施）新增 `libs/diagram/DiagramStyleEditor.tsx` 和 `libs/diagram/MermaidDiagram.tsx`，复用现有公共控件；用模拟渲染回调和消毒回调测试预设切换、恢复预设、无效输入提示、源码全局指令提示、必须消毒和错误纯文本显示。
- [x] 3.2 （待用户批准后实施）新增 `libs/ui/diagram.css` 并从 `libs/ui/styles.ts` 导出独立的 `diagramCss(scope)`；用独立测试验证所有规则位于插件作用域内，且 `libs/diagram/` 除 react、react-dom 和 `libs/` 内部相对导入外没有其他依赖。
- [x] 3.3 （待用户批准后实施）更新 `libs/README.md`，登记新增文件和注入渲染器的接入方式，保持依赖规则不变；检查文档中的路径与实际文件一致。

## 4. 独立验证与范围检查

- [x] 4.1 （待用户批准后实施）在仓库外临时目录中，用本机已有工具对新增公共源码做类型检查和打包；确认无类型错误，且打包结果不包含 Mermaid 或其他第三方渲染器。
- [x] 4.2 （待用户批准后实施）在仓库外的临时浏览器页面中验收流程图、时序图、类图、状态图、ER 图、饼图和甘特图，覆盖中文标签、四套预设、自定义参数和独立 SVG 显示；记录截图或验收结果。
- [x] 4.3 （待用户批准后实施）对现有 `libs/` 使用方运行只读的 `npm run check:build`，并对比 1.1 的记录；确认本变更没有修改任何插件的源码、测试、文档、产物或版本。若发现本变更导致产物变化，修正公共库后重新检查。
  - 结果：三个插件检查通过；KnowledgeNotesPlugin 和 WechatArticlePlugin 的产物在本期实施前就已过期。对比实施前后的内存构建，结果相同，本期未写入插件产物。详见 verification.md。
- [x] 4.4 （待用户批准后实施）运行 `openspec validate add-shared-mermaid-theming --strict`，并确认 `docs/how-to-build-a-dsh-plugin.md` 的 SHA-256 仍为 `3769bd4d8548ccd7092807865ee41a2cd7c53d65eed2ba845b2b2afa6cc69ded`，`thirdparty/` 未被修改。

## Workflow follow-up

- 后续接入 WechatArticlePlugin 或其他插件前，须由用户另行决定并另行编写或修订 OpenSpec。原文章插件接入计划保留在 [future-wechat-article-integration.md](./future-wechat-article-integration.md)。
- 用户完成整体验收并明确要求后，再归档本变更。
- 提交和推送仅在用户另行要求时执行。

