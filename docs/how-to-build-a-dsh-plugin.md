# 如何实现 DSH 插件：从零到可发布 Bundle

> 适用版本：DeepSeek Harness 0.2.x（本文实测基线：`dsh 0.2.2-rc.1`，本机 App 内置 Node.js 24.21.0 / pnpm 11.28.5）
>
> 官方文档：<https://deepseek-harness.github.io/deepseek-harness/> · 源码仓库：<https://github.com/deepseek-ai/deepseek-harness>
>
> 本文把官方 `docs/user/develop/` 下的 Basic / Framework / Publish 三组文档串成一条完整路径，并补充了本机（macOS 桌面版）的实操细节和排错清单。

---

## 目录

1. [先建立心智模型](#1-先建立心智模型)
2. [环境准备](#2-环境准备)
3. [第一个插件：Hello Plugin](#3-第一个插件hello-plugin)
4. [给模型加一个工具](#4-给模型加一个工具)
5. [让插件可配置](#5-让插件可配置)
6. [依赖注入、事件与服务](#6-依赖注入事件与服务)
7. [热更新（HMR）](#7-热更新hmr)
8. [打包成可分发 Bundle 并安装](#8-打包成可分发-bundle-并安装)
9. [桌面 App 与自定义 Profile](#9-桌面-app-与自定义-profile)
10. [调试与排错清单](#10-调试与排错清单)
11. [设计与代码规范](#11-设计与代码规范)
12. [参考链接](#12-参考链接)
13. [附录：本仓库建议结构](#13-附录本仓库建议结构)

---

## 1. 先建立心智模型

### 1.1 一切皆插件

DSH 的内核没有特权：模型适配器（`llm`）、会话历史（`session`）、Web 服务（`webserver`）、左侧栏（`ui-sidebar`）、甚至 **Agent 主循环（`agent-loop`）** 本身都是插件。你在设置里看到的插件列表，就是整个应用的组成清单。

这带来两个直接结论：

- **写插件 = 写一个能被组合进配置树的模块**，不是"给核心打补丁"。
- 插件的注册（工具、事件监听、定时器、UI 组件……）都挂在上下文 `ctx` 上，**插件卸载时会自动清理**，不需要手写 `removeListener` / `clearInterval`。

### 1.2 插件的最小形态

插件本质上是导出 `name` 和 `apply` 的模块，由底层框架 [Cordis](https://github.com/cordiverse/cordis) 加载：

```ts
import type { Context } from '@deepseek-ai/cordis'

export const name = 'hello-plugin'

export function apply(ctx: Context) {
  // 在这里注册能力：工具、事件、服务、定时器……
}
```

插件有三种写法（函数式足够覆盖大多数场景）：

```ts
// 1) 函数式
export const name = 'p1'
export function apply(ctx: Context) { /* ... */ }

// 2) 对象式
export default {
  name: 'p2',
  inject: ['tools'],
  apply(ctx: Context) { /* ... */ },
}

// 3) 类式：需要向其他插件提供 Service 时使用
import { Service } from '@deepseek-ai/cordis'
export default class MetricsService extends Service {
  static inject = ['tools']
  constructor(ctx: Context) {
    super(ctx, 'metrics')   // 服务名，其他插件通过 ctx.metrics 访问
  }
}
```

### 1.3 Fiber 生命周期

每个被加载的插件都拥有一个 Fiber 作用域：

```
PENDING → LOADING → ACTIVE
                 ↘ FAILED

ACTIVE → UNLOADING → DISPOSED
```

| 状态 | 含义 |
| --- | --- |
| PENDING | 已声明，但 `inject` 声明的依赖还没就绪 |
| LOADING | 依赖就绪，`apply` 正在执行 |
| ACTIVE | 正常运行 |
| FAILED | `apply` 抛错 |
| UNLOADING / DISPOSED | 卸载中 / 已完全卸载 |

**依赖驱动加载**：只要 `inject` 里有服务没就绪，插件就停在 PENDING，不会执行 `apply`。依赖服务消失时，插件自动卸载，服务恢复后自动重新加载。

**注册即副作用，卸载即回滚**：

```ts
export function apply(ctx: Context) {
  ctx.on('tools/result', handler)        // 卸载时自动移除

  ctx.effect(() => {                     // 自定义资源，返回 disposer
    const timer = setInterval(() => console.log('heartbeat'), 5000)
    return () => clearInterval(timer)    // 卸载时执行
  })
}
```

**嵌套上下文**：`ctx.plugin(childPlugin)` 创建子 Fiber，随父插件一起卸载；也可以拿到 `fiber.dispose()` 手动提前卸载。

### 1.4 选对扩展点

| 你想做的事 | 该写什么 | 成本 |
| --- | --- | --- |
| 改模型判断、输出格式、工作流程 | **Skill**（一个 Markdown 文件） | 5 分钟 |
| 加一个工具（调外部 API、读写文件、执行命令） | **Host 插件 + `defineTool`** | 30 分钟起 |
| 提供可被替换的实现（LLM 适配器、Bash 执行器……） | **Service 定义 / Provider / Consumer 三包拆分** | 较高 |
| 改 Web UI 的展示 | **Client 插件**（`tool.call.toolview` 等 slot） | 较高 |

经验法则：**能用自然语言说清楚的，先写 Skill；要新增工具或接外部服务，再写代码插件。** 本文只讲代码插件。

---

## 2. 环境准备

### 2.1 两条开发路线

| 路线 | 需要 | 适合 |
| --- | --- | --- |
| **A. 源码 checkout + `--patch` 覆盖层** | 克隆仓库、`pnpm install`、`pnpm run build` | 快速迭代、读源码、贡献插件 |
| **B. 独立 bundle 包 + 安装到 profile** | 已安装 `dsh` CLI | 发布、给他人使用、不想动主仓库 |

官方教程默认走 A，发布教程走 B。两条都要会，下面依次演示。

### 2.2 安装 Node.js 与 pnpm

从源码开发需要 Node.js + pnpm。建议版本与运行中的 DSH 对齐（本机 App 内置 Node 24.21.0 / pnpm 11.28.5）。

```sh
node -v     # 建议 24.x
pnpm -v
```

### 2.3 本机 CLI 的位置（macOS 桌面版）

桌面 App 自带 CLI，但通常没有加进 `PATH`。可以直接用绝对路径：

```sh
DSH="/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh"
"$DSH" -V        # 例如 0.2.2-rc.1
"$DSH" --help
```

也可以用 `npx @deepseek-ai/dsh web` 直接跑官方发布版，无需本地仓库。

> **注意**：桌面 App 使用的 `desktop` profile 由 Electron 应用独占管理（CLI 对该 profile 执行 `--dump-config` 会被拒绝：`profile "desktop" is managed exclusively by the Electron application`）。所以：
> - 只想给桌面 App 装插件 → 用 **设置 → 插件页**（Discover / 插件索引）；
> - 想用 CLI 做实验 → 另建一个自定义 profile，见[第 9 节](#9-桌面-app-与自定义-profile)。

---

## 3. 第一个插件：Hello Plugin

### 3.1 拉取并构建源码

```sh
git clone https://github.com/deepseek-ai/deepseek-harness.git
cd deepseek-harness
pnpm install
pnpm run build
```

### 3.2 创建插件文件

在仓库根目录创建临时项目：

```sh
mkdir -p scratch-plugin/src
```

`scratch-plugin/src/my-plugin.ts`：

```ts
import type { Context } from '@deepseek-ai/cordis'

export const name = 'hello-plugin'

export function apply(ctx: Context) {
  // 走到这里说明依赖已就绪
  console.log('[hello-plugin] plugin loaded!')
}
```

### 3.3 用 patch 把它插进配置树

`scratch-plugin/cordis.yml`（`name` 必须是**绝对路径**）：

```yaml
- insert:
    - id: hello
      name: '/absolute/path/to/deepseek-harness/scratch-plugin/src/my-plugin.ts'
```

> patch 只提供"配置层"，不会改变 profile 目录，所以解析模块时用的是 profile 目录；本地 `.ts` 文件必须写绝对路径。

### 3.4 启动并验证

```sh
pnpm dsh web --patch ./scratch-plugin/cordis.yml
```

打开终端里打印的地址（默认 `http://127.0.0.1:3080`）。启动过程中终端出现：

```
[hello-plugin] plugin loaded!
```

就说明插件被成功加载。改代码后重启命令，或启用 HMR（见第 7 节）实现热替换。

### 3.5 验证自动清理

```ts
export function apply(ctx: Context) {
  console.log('plugin loading')

  ctx.effect(() => {
    console.log('effect registered')
    return () => console.log('effect cleaned up')
  })
}
```

加载打印前两行，卸载打印 `effect cleaned up`。这证明 **注册即 effect、卸载即回滚**，这也是 HMR 和插件热替换能安全工作的基础。

---

## 4. 给模型加一个工具

工具是模型能调用的能力。注册工具需要 `tools` 服务，用 `inject` 声明依赖，用 `defineTool` 定义契约。

把 `scratch-plugin/src/my-plugin.ts` 替换为：

```ts
import type { Context } from '@deepseek-ai/cordis'
import { defineTool } from '@deepseek-ai/dsh-tools'

export const name = 'greet-tool'
export const inject = ['tools']

export function apply(ctx: Context) {
  ctx.tools.register(defineTool({
    name: 'greet',
    description: 'Greet someone by name.',
    parameters: {
      name: { type: 'string', required: true, description: 'The name to greet' },
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    async execute(args) {
      return `Hello, ${args.name}!`
    },
  }))
}
```

这段代码里每个字段的职责：

- `parameters`：模型可见的参数 schema。`defineTool` 会在执行前**统一校验**参数（类型、必填、字面量约束、嵌套值），`execute` 里的 `args` 是类型推导后的结果。
- `output.schema`：**唯一的规范返回值**（canonical value），可以是对象、数组、标量或 null。
- `output.render`：把规范值转成模型可见内容（`text` 块等），**不要**在 `execute` 里直接拼面向 UI 的文案。
- `execute`：真正的执行逻辑。声明了必填 `exec.signal`，长耗时操作要响应取消。
- `inject: ['tools']`：保证 `apply` 执行时 `ctx.tools` 已就绪。

重启开发命令后，在 Web UI 里发一句：

> Use the greet tool to greet Ada.

模型会调用 `greet` 并拿到 `Hello, Ada!`。

### 4.1 更贴近真实工具：读文件

```ts
import { readFile } from 'node:fs/promises'
import type { Context } from '@deepseek-ai/cordis'
import { defineTool } from '@deepseek-ai/dsh-tools'

export const name = 'read-file-tool'
export const inject = ['tools']

export function apply(ctx: Context) {
  ctx.tools.register(defineTool({
    name: 'read_file',
    description: 'Read a file from disk.',
    parameters: {
      path: { type: 'string', required: true, description: 'Absolute path' },
      limit: { type: 'number' },
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    async execute(args, exec) {
      return readFile(args.path, { encoding: 'utf8', signal: exec.signal })
    },
  }))
}
```

更完整的工具契约（后台任务 `run_in_background`、策略钩子 `tools/pre-execute`、执行包装 `tools/execute`、UI 卡片 `presentCall` / `presentResult`、PTC 模式等）见官方 [Tool authoring reference](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/cookbook/adding-a-tool.md)。先实现最小版本，再按需扩展。

---

## 5. 让插件可配置

**规则：任何两个部署可能想改的值，都必须是配置项，不能硬编码。**

### 5.1 定义 Config 类型 + Schema

```ts
import type { Context } from '@deepseek-ai/cordis'
import Schema from '@deepseek-ai/schemastery'

export const name = 'my-plugin'

export interface Config {
  greeting: string
  maxRetries: number
  verbose?: boolean
}

export const Config: Schema<Config> = Schema.object({
  greeting: Schema.string().default('Hello'),
  maxRetries: Schema.number().default(3),
  verbose: Schema.boolean().default(false),
})

export function apply(ctx: Context, config: Config) {
  console.log(config.greeting)   // 用户值或 schema 默认值
}
```

### 5.2 在 cordis.yml 里传配置

```yaml
- insert:
    - id: hello
      name: './src/my-plugin.ts'
      config:
        greeting: 'Hi there'
        maxRetries: 5
```

Cordis 加载时用导出的 schema 校验配置并填默认值；**不要**导出一个普通对象当 `Config`（它不实现 Cordis 需要的 Standard Schema 接口）。

### 5.3 更严格的校验

```ts
export const Config = Schema.object({
  apiKey: Schema.string().required(),
  timeout: Schema.number().default(30000),
  mode: Schema.union(['fast', 'accurate']).default('fast'),
})
```

- 配置不合法 → 插件加载失败，并给出可操作的错误信息（**fail loudly**，不要静默回退）。
- `inject` 依赖的服务相关约束无法写进 schema，需要走依赖注入的契约。
- 配置编辑支持 **HMR**：旧实例卸载、新实例加载，注册项自动清理，不会残留。

---

## 6. 依赖注入、事件与服务

### 6.1 消费服务：`inject`

`tools`、`llm`、`agents` 等都是挂载在 `ctx` 上的服务。声明后 `apply` 运行时保证就绪：

```ts
export const inject = ['tools']

export function apply(ctx: Context) {
  ctx.tools.register(/* ... */)
}
```

可选依赖：不写 `inject`，在使用处查询：

```ts
export function apply(ctx: Context) {
  const metrics = ctx.get('metrics')
  metrics?.record('plugin_loaded', 1)
}
```

服务消失时：依赖插件自动卸载（ACTIVE → DISPOSED），服务恢复后重新加载。这样不会出现"调用一个已不存在的服务"。

### 6.2 提供服务：继承 `Service`

```ts
import { Service, type Context } from '@deepseek-ai/cordis'

declare module '@deepseek-ai/cordis' {
  interface Context {
    metrics: MetricsService
  }
}

export default class MetricsService extends Service {
  static inject = ['llm']        // 服务本身也可以依赖其他服务

  constructor(ctx: Context) {
    super(ctx, 'metrics')        // 其他插件通过 ctx.metrics 访问
  }

  record(event: string, value: number) {
    // ...
  }
}
```

使用者：

```ts
export const inject = ['metrics']

export function apply(ctx: Context) {
  ctx.metrics.record('tool_call', 1)
}
```

当同一个能力需要可替换实现时（如 Bash 执行：`dsh-shell` 定义 + `dsh-bash-local` 提供 + `dsh-tool-bash` 消费），按"Service Definition / Provider / Consumer"拆成独立包，详见官方[三角色能力设计](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/develop/practice/index.md)。**不要提前拆**：只有一个实现、不需要替换时，一个包就够了。

### 6.3 事件

事件是插件之间最松耦合的通信方式。Cordis 提供四种模式：

| 模式 | 行为 | 用法 |
| --- | --- | --- |
| `emit` | 广播，所有监听器同步执行，返回值忽略 | `ctx.emit('x', payload)` |
| `bail` | 顺序执行，第一个非 `null/false/undefined` 的返回值成为最终结果（短路） | `ctx.bail('check', input)` |
| `serial` | 顺序执行并 await，第一个有效返回值停止后续 | `await ctx.serial('setup', ctx)` |
| `waterfall` | 管道，监听器**必须调用 `next()`** 才能继续下游 | `ctx.on('transform', async (i, next) => ...)` |

监听器同样是 effect，插件卸载自动移除。示例——记录所有工具调用：

```ts
import type { Context } from '@deepseek-ai/cordis'
import '@deepseek-ai/dsh-tools'

export const name = 'tool-logger'

export function apply(ctx: Context) {
  ctx.on('tools/result', (exec, result) => {
    console.log(`[tool] ${exec.name}(${JSON.stringify(exec.arguments)})`)
    const text = result.content
      .map(block => block.type === 'text' ? block.text : '')
      .join('')
    console.log(`[tool result] ${text.slice(0, 100)}`)
  })
}
```

> 注意区分两类"事件"：Cordis 事件用 `namespace/action` 命名（如 `agent/pre-step`、`tools/result`、`session/event`）；而 `turn/*`、`step/*`、`tool/call`、`tool/result`、`compaction/*` 是**持久化会话事件**，要观察它们需监听 `session/event` 并检查 `event.type`。

类型化事件用声明合并：

```ts
declare module '@deepseek-ai/cordis' {
  interface Events {
    'my-plugin/ready': (payload: { id: string }) => void
    'my-plugin/check': (input: string) => boolean | undefined
  }
}
```

---

## 7. 热更新（HMR）

在 `cordis.yml` 中加载 `@deepseek-ai/dsh-hmr` 后，修改插件源码会自动：

1. 卸载旧实例并清理它注册的所有内容；
2. 加载新代码；
3. 执行新的 `apply`。

因为注册都是 effect，热替换不会残留旧监听器/旧工具。配合 `pnpm run dev:web` 或 `pnpm dsh web --patch ...` 使用，开发体验接近前端框架的 HMR。

---

## 8. 打包成可分发 Bundle 并安装

前面的 `--patch` 只适合本地调试。要让别人（或别的 profile）用上你的插件，需要把它打成 **Bundle**。

### 8.1 Bundle 与 Profile 是两个概念

| 概念 | 是什么 | `package.json` 里的清单 |
| --- | --- | --- |
| **Bundle** | 一个 npm 包，携带一层配置（patch），回答"这个包贡献什么" | `dsh.bundle` |
| **Profile** | `$DSH_HOME/profiles/<name>` 目录，描述一次可运行的组合，回答"按什么顺序叠加哪些 bundle" | `dsh.profile` |

**Bundle 是你写的、要发布的；Profile 是用户启动时用的。** 一个包不同时是两者。

### 8.2 Bundle 的目录结构

```
hello-plugin/
├── package.json        # 声明 dsh.bundle
├── cordis.patch.yml    # 这个 bundle 贡献的配置层
└── index.js            # patch 行引用的插件模块
```

`hello-plugin/package.json`：

```json
{
  "name": "dsh-hello-plugin",
  "version": "0.1.0",
  "type": "module",
  "main": "index.js",
  "files": ["index.js", "cordis.patch.yml"],
  "dsh": { "bundle": { "patch": "./cordis.patch.yml" } },
  "engines": { "dsh": ">=0.2.0-0 <0.3.0" }
}
```

`hello-plugin/index.js`：

```js
export const name = 'hello-plugin'

export function apply() {
  console.log('[hello-plugin] plugin loaded!')
}
```

`hello-plugin/cordis.patch.yml`（注意：这里用**包名**而不是相对路径，让 Node 解析到已安装的代码）：

```yaml
- insert:
    - id: hello
      name: dsh-hello-plugin
```

要点：

- `patch` 也可以是有序数组（`["./base.patch.yml", "./web.patch.yml"]`），启动器按顺序作为一层应用，每个文件里的相对插件路径以该文件所在目录为基准解析。
- 没有 `dsh.bundle` 声明的包**仍可安装**，但只会作为普通依赖：`dsh plugin` 会打印警告，不会激活任何配置层。库（被其他插件 import 的包）就用这种形式。
- 用 TypeScript 编写时：先把 `src/` 编译为 ESM 的 `index.js`（tsc / esbuild / tsdown 均可），再把 `main` 指向产物。

### 8.3 声明支持的 DSH 版本

```json
"engines": { "dsh": ">=0.2.0-0 <0.3.0" }
```

- 安装和 profile 启动都会校验；不满足则**拒绝**安装/启动。
- 没写 `engines.dsh` 时，会退回检查 `@deepseek-ai/dsh*` 的 peerDependencies 范围。
- **预发布版注意（semver 规则）**：`0.2.2-rc.1` 这类带 prerelease 的版本，默认不被 `>=0.2.0 <0.3.0` 匹配。要在 rc 上测试，下界带上 `-0`（如 `>=0.2.0-0 <0.3.0`），或直接写 `>=0.2.2-rc.1`。

### 8.4 声明依赖关系

- 需要与宿主**共享实例**的 `@deepseek-ai/dsh*` 包：同时写进 `peerDependencies` 和 `devDependencies`。运行时优先用 dsh 安装里的那份；devDependency 那份供你本地类型检查和独立测试。
- 独立版本的三方依赖、无状态的 dsh 工具函数：放 `dependencies`。

### 8.5 安装到 Profile

```sh
# 假设当前目录是 hello-plugin 的父目录
dsh plugin --profile demo add ./hello-plugin
```

第一次使用会自动初始化 profile（以 `@deepseek-ai/dsh-base` 作为第一个 bundle），pnpm 会 link 本地目录，**因为包声明了 `dsh.bundle`，dsh 会自动把 bundle 追加到 `dsh.profile.bundles`**：

```json
{
  "name": "dsh-profile-demo",
  "private": true,
  "dependencies": {
    "dsh-hello-plugin": "link:/path/to/hello-plugin"
  },
  "dsh": {
    "profile": {
      "bundles": [
        "@deepseek-ai/dsh-base",
        "dsh-hello-plugin"
      ]
    }
  }
}
```

先验证配置层，再启动：

```sh
dsh --profile demo --dump-config   # 应能看到 "# == dsh-hello-plugin" 这一层
dsh --profile demo
```

卸载：

```sh
dsh plugin --profile demo remove dsh-hello-plugin   # 依赖和配置层一起移除
```

> `dsh plugin --profile <name> <args...>` 只是把参数**原样转发给 profile 目录下的 pnpm**，所以 `add` / `remove` / `why` 等 pnpm 动词都能用。

### 8.6 配置层的叠加顺序

最终配置 = 从空根开始，按顺序应用：

1. `dsh.profile.bundles` 里每个 bundle 的 patch，按列表顺序（`@deepseek-ai/dsh-base` 永远在最前）；
2. profile 自己的 `cordis.patch.yml`（用户层）；
3. `$DSH_HOME/cordis.patch.yml`（本机所有 profile 共享的偏好）；
4. 每个 `--patch <path>` 覆盖层，按 argv 顺序。

**后应用的层按行覆盖前一层**；patch 会**整段替换**一行的 `config`，而不是深合并。因此：

- 你的 bundle 可以按 `id` 覆盖更早层的行，但必须把这一行需要的所有 key 都写全；
- 用户可以在自己的 `cordis.patch.yml` 里覆盖你的行，所以默认值要选用户大概率会保留的，其余交给 schema 承载。

### 8.7 从 GitHub 安装：两个坑

```sh
dsh plugin --profile demo add github:you/hello-plugin
```

git 安装拿到的是**源码，不是构建产物**，不会自动跑 `build`。所以：

1. **作者侧**：提供 `prepare` 脚本（pnpm 在 git 安装后会执行），从源码构建出发布入口，且必须自包含（不能依赖同仓 monorepo 的上下文）。一个独立的 tsdown config 可以只转译 `src/`，不做 project references、不做类型检查。
2. **用户侧**：pnpm ≥ 10 默认拒绝执行 git 依赖的 `prepare` 脚本，第一次 `add` 会失败。把 pnpm 打印的包名原样加进 profile 的 `pnpm-workspace.yaml`：

   ```yaml
   allowBuilds:
     dsh-hello-plugin: true
   ```

   然后重新 `add`。

> ⚠️ 这个 allowlist 等价于**允许在安装时在你的机器上执行该包的代码**（在 Agent 沙箱之外）。只对你信任源码的包放行，并用 `#<sha>` 固定 commit，防止后续 push 悄悄改变执行内容。

不想让用户做这个授权，就分发**构建产物**（两种都不需要任何构建授权）：

- 发布到 npm（在 `pnpm publish` 时构建好 `lib/`），用户 `dsh plugin add your-package`；
- 用 `pnpm pack` 出 tarball，用户 `dsh plugin add ./hello-plugin-0.1.0.tgz`。

### 8.8 发布检查清单

- [ ] `package.json` 有 `dsh.bundle.patch`，`files` 包含 patch 与构建产物
- [ ] `main` 指向实际存在的 ESM 入口
- [ ] `engines.dsh` 覆盖目标版本（注意 prerelease）
- [ ] `@deepseek-ai/dsh*` 在 `peerDependencies` + `devDependencies` 中都声明
- [ ] patch 行引用的插件路径是**包名**或包内相对路径，不是本机绝对路径
- [ ] 在干净 profile 里 `dsh plugin add` + `dsh --profile X --dump-config` + 启动验证通过
- [ ] 没有任何硬编码的本机路径 / 密钥 / 可调参数
- [ ] README 写明安装命令、配置项、兼容的 dsh 版本

---

## 9. 桌面 App 与自定义 Profile

桌面 App（macOS：`/Applications/DeepSeek Harness.app`）使用受 App 独占管理的 `desktop` profile：

- 图形界面：**设置 → 插件** 查看/启用/禁用插件；「发现」标签页可从你添加的**插件索引**浏览安装第三方插件（前提是启用"自定义插件索引"）。
- 不要用 CLI 直接改 `desktop` profile（会报 `profile "desktop" is managed exclusively by the Electron application`）。

**想用 CLI 做开发/实验**，就建独立 profile：

```sh
# 用内置 web 模板创建（或重置）一个叫 mydev 的 profile，并启动
dsh --profile mydev --from-default-profile web

# 之后把开发中的 bundle 装进去
dsh plugin --profile mydev add ./hello-plugin
```

其他常用命令：

```sh
dsh --profile mydev --dump-config     # 打印组合后的完整插件树
dsh --profile mydev --help            # 该 profile 应用自己的参数
dsh --profile mydev --patch ./x.yml   # 额外叠加一层 patch
```

App 内置 CLI 的完整路径：

```sh
"/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh"
```

---

## 10. 调试与排错清单

| 现象 | 可能原因 | 排查 |
| --- | --- | --- |
| 终端没有 `plugin loaded!` | patch 路径没写绝对路径 / profile 目录相对路径解析不到 | patch 里的本地文件必须是绝对路径；`--dump-config` 看该行是否存在 |
| 插件一直不加载 | `inject` 的服务不存在或未就绪（PENDING） | 先去掉 `inject` 验证；或检查服务提供者是否已加载 |
| `apply` 抛错（FAILED） | 代码异常、配置校验失败 | 看启动日志里的堆栈；把配置临时清空验证 schema |
| 改了代码没生效 | 没重启 / 没开 HMR | 重启开发命令；或加载 `@deepseek-ai/dsh-hmr` |
| 工具注册了但模型看不到 | 没有 `inject: ['tools']`；插件 FAILED | 检查 `ctx.tools.register` 是否执行到；看插件树状态 |
| bundle 安装了却没生效 | 包没有 `dsh.bundle` 声明（只当普通依赖装了） | `dsh plugin add` 时注意警告；`--dump-config` 看不到 `# == 包名` 层 |
| 安装被版本拒绝 | `engines.dsh` 与当前 dsh 不匹配（尤其 rc 版本） | 放宽为 `>=0.2.0-0 <0.3.0`，或对准当前版本 |
| 端口被占用 / 页面连到旧实例 | 有残留 dsh 进程占着端口 | 找到并结束旧进程，重新启动；`EADDRINUSE` 时页面可能"看似正常"但连的是旧服务 |
| 配置改了不生效 | patch 整段替换 `config`，不是深合并 | 把该行需要的所有 key 都写全 |

常用命令：

```sh
dsh --profile <name> --dump-config        # 看组合后的插件树与各层来源
dsh --profile <name> --dump-config-schema # 看 profile 条目/patch 的 JSON Schema
dsh --profile <name> --dump-default-config# 不带用户层和 --patch 的默认树
```

---

## 11. 设计与代码规范

**配置**
- 任何两个部署可能想改的值 → 配置项（判断标准：改这个值是否需要改代码）。
- 非法配置在**加载期**失败，并给出可操作的错误（fail loudly），不要静默用默认值兜底。

**注册与生命周期**
- 所有资源都通过 `ctx` 注册（`ctx.on` / `ctx.effect` / `ctx.tools.register` / `ctx.plugin`），不要自己管理全局监听器。
- 有顺序依赖的清理逻辑放进**同一个** `ctx.effect()` 的 disposer 里串行 await；多个异步 disposer 之间没有顺序保证。
- 长耗时工具必须响应 `exec.signal`；后台任务用 `ctx.jobs.start()`，且用任务自己的取消信号，而不是 `exec.signal`。

**工具契约**
- `execute` 只返回 `output.schema` 声明的那个规范值；不要把 UI 文案塞进规范值。
- `output.render` 负责模型可见内容；`presentationMeta` + `presentCall` / `presentResult` 负责可回放的 UI 卡片，且必须是 `args`（和结果）的**纯函数**——会跑在实时流和会话回放上，禁止 I/O、读会话状态、时钟/随机。
- 失败用 `throw`（基础设施错误）；成功的业务结果即使是"不理想状态"（如命令非零退出）也放在规范值里表达。

**服务与耦合**
- 能被替换的能力才拆成 Service Definition / Provider / Consumer 三包；简单工具插件保持单包。
- 用事件（`ctx.on` / `ctx.emit`）解耦，不要互相 import 实现。
- 服务名用声明合并补齐类型（`declare module '@deepseek-ai/cordis'`）。

**命名**
- 插件 `name`、bundle 包名（`dsh-` 前缀）保持稳定；配置字段语义清晰。
- 事件名用 `namespace/action` 形式。

---

## 12. 参考链接

官方文档（源码 `docs/` 目录，中文版为同目录 `*.zh.md`）：

- 第一个插件：<https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/develop/basic/index.md>
- 构建工具：<https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/develop/basic/tool.md>
- 插件配置：<https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/develop/basic/config.md>
- 打包与安装：<https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/develop/basic/publish.md>
- 插件与生命周期：<https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/develop/framework/index.md>
- 服务与依赖：<https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/develop/framework/service.md>
- 事件系统：<https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/develop/framework/events.md>
- 三角色能力设计：<https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/develop/practice/index.md>
- 工具权威参考：<https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/cookbook/adding-a-tool.md>
- Cordis 教程：<https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/cordis-tutorial/index.md>
- CLI 行为参考：<https://github.com/deepseek-ai/deepseek-harness/blob/master/apps/cli/reference/README.md>
- 文档站：<https://deepseek-harness.github.io/deepseek-harness/>
- Cordis 框架：<https://github.com/cordiverse/cordis>

---

## 13. 附录：本仓库建议结构

`SimpleDSHPlugins` 如果用来放多个插件，建议 monorepo 布局：

```
SimpleDSHPlugins/
├── docs/                          # 文档（本文件所在目录）
├── packages/
│   └── hello-plugin/
│       ├── package.json           # dsh.bundle + engines.dsh
│       ├── cordis.patch.yml       # 该 bundle 的配置层
│       ├── src/index.ts           # 插件源码
│       └── README.md              # 安装方式、配置项、兼容版本
├── pnpm-workspace.yaml
└── README.md                      # 仓库总览：每个插件一句话 + 安装命令
```

每个插件一个包、一个 `cordis.patch.yml`、一个 README；根 README 维护"插件目录 + 安装命令 + 兼容的 dsh 版本"表格。这样既可以用 `dsh plugin --profile <name> add ./packages/hello-plugin` 本地联调，也能逐个发布到 npm 或在 profile 里用 `link:` 引用。
