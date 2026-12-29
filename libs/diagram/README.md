# libs/diagram — 公共 Mermaid 美化能力

这里是插件共用的 Mermaid 主题、SVG 样式处理和调整界面源码。本目录**不包含渲染引擎**，也不依赖 `mermaid`。使用方插件自己提供渲染回调和消毒回调，再从 `index.ts` 引入这里的组件和函数。

使用方：KnowledgeNotesPlugin（预览组件，见其 `src/client/diagram.ts`）、WechatArticlePlugin（只用 `inlineDiagramSvg`）。

## 文件

| 文件 | 内容 |
| --- | --- |
| `themes.ts` | 四套预设、颜色派生、样式参数校验、生成官方 Mermaid 配置、检测源码里的全局样式设置 |
| `svg.ts` | 把 SVG 内的样式写成元素上的内联样式和属性，处理圆角和背景，并去掉不安全内容 |
| `queue.ts` | 串行渲染队列。单个任务失败不影响后续任务，取消后的结果会被丢弃 |
| `DiagramStyleEditor.tsx` | 受控的样式调整面板 |
| `MermaidDiagram.tsx` | 图表预览组件，以及 `renderStyledDiagram` |
| `index.ts` | 对外入口 |

图表界面的样式不在本目录。它在 `libs/ui/diagram.css`，由 `libs/ui/styles.ts` 的 `diagramCss(scope)` 单独导出。

## 依赖规则

与 `libs/README.md` 相同：只能依赖 `react`、`react-dom`，以及 `libs/` 内部的相对导入。不得引入其他 npm 包、`node:` 内置模块、插件代码或 DSH 运行时模块。组件不 `import` CSS。

## 使用手册

### 1. 引入

插件用相对路径导入，由自己的构建打进 `lib/client.js`。

```ts
import {
  DiagramStyleEditor,
  MermaidDiagram,
  type DiagramStyle,
} from '../../libs/diagram/index.ts';
import { diagramCss } from '../../libs/ui/styles.ts';
import { installStyle } from '../../libs/ui/style.ts';
```

相对路径按插件源码所在位置调整。

### 2. 注入样式

使用图表界面时，注入 `diagramCss(scope)`。它已经包含基础公共样式。面板根节点仍需带 `data-dshx="<作用域>"`。

```ts
installStyle({
  id: 'my-plugin-diagram-style',
  plugin: 'my-plugin',
  css: diagramCss('my-plugin'),
});
```

没有使用图表能力的插件不要引入这些模块。

### 3. 提供渲染和消毒

`render(source, config, signal)` 由使用方实现。它应使用传入的 `config` 调用自己已有的 Mermaid，并返回 SVG 字符串。`config` 使用官方 Mermaid 的 `theme: 'base'`、`themeVariables` 和受限的 `themeCSS`，并固定 `securityLevel: 'strict'`、`startOnLoad: false`、`htmlLabels: false`。

`sanitize(svg)` 必填。图表插入页面前，由使用方用自己的消毒逻辑处理 SVG。没有消毒回调时，预览组件不显示图表。

样式内联发生在消毒之前。这样 Mermaid 写在 SVG 内部 `<style>` 里的样式，不会在消毒时被整段删掉。

### 4. 预览和调整

```tsx
const [style, setStyle] = useState<DiagramStyle>({ preset: 'clean-light' });

<DiagramStyleEditor value={style} onChange={setStyle} />
<MermaidDiagram
  source={source}
  style={style}
  render={render}
  sanitize={sanitize}
/>
```

`DiagramStyleEditor` 是受控组件。设置由使用方通过 `value` 和 `onChange` 保存。本目录不负责把样式写入草稿或本地存储。

面板可以调整：

- 图表主题：简洁浅色、深色、柔和蓝色、暖色。调用方传入 `primaryColor` 时，还可以显示「跟随主色」。
- 颜色：背景色、节点填充色、节点边框色、文字色、连线色。
- 字体：系统无衬线、系统衬线、系统等宽。
- 字号：12 到 24。
- 节点圆角：0 到 20。
- 绘制风格：经典、手绘。
- 流程图连线：曲线、直线、阶梯。
- 流程图间距：紧凑、标准、宽松。
- 「恢复当前预设」会清掉单独改过的颜色和其他参数，保留当前预设；如果正在跟随主色，也会保留主色。

### 5. 样式参数

```ts
interface DiagramStyle {
  preset?: 'clean-light' | 'dark' | 'soft-blue' | 'warm';
  primaryColor?: string;
  colors?: Partial<DiagramColors>;
  font?: 'sans' | 'serif' | 'mono';
  fontSize?: number;
  radius?: number;
  look?: 'classic' | 'handDrawn';
  curve?: 'basis' | 'linear' | 'stepAfter';
  density?: 'compact' | 'standard' | 'loose';
}
```

未指定 `preset` 时使用 `clean-light`。`primaryColor` 存在时，按该主色派生浅色配色，替代预设配色。`colors` 可以单独覆盖派生结果。

| 预设 | 名称 |
| --- | --- |
| `clean-light` | 简洁浅色 |
| `dark` | 深色 |
| `soft-blue` | 柔和蓝色 |
| `warm` | 暖色 |

### 6. 不使用预览组件时

需要自己拼接 HTML 的使用方，可以直接调用：

- `createDiagramMermaidConfig(style)`：生成交给 Mermaid 的配置。
- `inlineDiagramSvg(svg, style, options)`：在消毒前把样式内联。需要 DOM。目标环境不支持 `CSSStyleSheet` 时，可以通过 `options.parseCss` 注入解析器。
- `renderStyledDiagram(source, style, render, sanitize, options)`：按队列渲染、内联样式并消毒，返回可插入的 SVG。
- `createDiagramQueue()`：自建串行队列。默认预览组件使用 `sharedDiagramQueue`。
- `validateDiagramStyle(input)`：校验样式参数。
- `detectDiagramStyleOverrides(source)`：找出源码中的 `%%{init}%%` 或 front matter 全局样式设置。

源码里的全局样式设置在美化模式下不生效，当前使用面板中的样式。`MermaidDiagram` 检测到这些设置时会显示提示，但不会改用户的 Markdown 源码。

渲染失败时，预览组件显示错误说明，并保留图表源码。

## 参考的项目

本目录是自行编写的源码，没有复制下列项目的代码，也没有把它们作为依赖引入。

| 项目 | 借鉴了什么 | 没有采用什么 |
| --- | --- | --- |
| [lukilabs/beautiful-mermaid](https://github.com/lukilabs/beautiful-mermaid) | 配色方式：以背景色和前景色为基础，再派生节点、边框、文字、连线和分组颜色，并允许单独覆盖 | 没有引入它的独立渲染器。它只支持 6 类图，并依赖 elkjs |
| [gotoailab/modern_mermaid](https://github.com/gotoailab/modern_mermaid) | 主题配置方式：用官方 Mermaid 的 `theme: 'base'` 和 `themeVariables` 定义主题 | 没有引入它的编辑器应用 |
| [mermaid-js/mermaid](https://github.com/mermaid-js/mermaid) | 渲染仍使用官方 Mermaid 的配置接口，由使用方插件提供 | 本目录不打包 Mermaid |

调研记录在 `openspec/changes/add-shared-mermaid-theming/research.md`。其中还比较了 [obsidianmd/pele](https://github.com/obsidianmd/pele) 等备选渲染器，本期没有采用。

## 修改之后

改动本目录会改变使用方的插件产物。按 `libs/README.md` 重建使用方，产物有变化的插件按根 `AGENTS.md` 4.1 升版本。
