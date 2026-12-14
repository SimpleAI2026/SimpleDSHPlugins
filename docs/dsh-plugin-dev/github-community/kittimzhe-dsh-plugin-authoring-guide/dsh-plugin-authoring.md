# 从 0 到 1 造一个 DeepSeek Harness 插件

> 两个插件——[dsh-session-export](https://github.com/kittimzhe/dsh-session-export)（会话导出）和 [dsh-session-recall](https://github.com/kittimzhe/dsh-session-recall)（跨会话全文检索）——从零写到发上 npm，中间踩的坑不少。这篇是做完之后的整理：代码全部出自这两个仓库，坑都是我真实掉进去过的。会 TypeScript 就能跟着做，不用先读 DSH 源码。

---

## 0. 先想清楚 DSH 插件是什么

DSH（DeepSeek Harness）底层是 Cordis 插件框架，口号是 "Everything is a Plugin"。落到代码上，一个插件就是一个 ESM 包，导出三样东西：

```ts
// 一个 ESM 包，导出三个东西就够了
export const name = 'my-plugin'          // 插件名（注册进配置树的 id）
export const inject = ['tools', 'sessionQuery']  // 声明要用的服务（头号坑，见第 3 节）
export function apply(ctx: Context, config?: Config): void { /* 挂能力 */ }
```

`name` 是插件在配置树里的 id。`inject` 声明你要用哪些内置服务，漏声明会在运行时直接报错（第 3 节细说）。`apply(ctx, config)` 是入口，在里面调 `ctx.tools.register(...)` 给模型加工具、`ctx.commands.register(...)` 给人加 `/command`、用 `ctx.sessionQuery` 读会话，等等。

官方仓库对第三方只提供 "idea / showcase"（README 原话），能力要自己造。但不需要 fork 核心仓库——装一个插件就能给整个 agent 加能力。

---

## 1. 最小可运行骨架

```
my-plugin/
├── package.json        # dsh.bundle 声明 + peerDependencies
├── cordis.patch.yml    # 组合层：决定挂不挂、覆盖什么默认值
├── tsconfig.json
├── tsdown.config.ts    # 打包
├── src/
│   ├── index.ts        # 插件入口
│   └── ...
└── test/               # vitest
```

### package.json（关键字段）

```json
{
  "name": "dsh-session-recall",
  "version": "0.1.0",
  "type": "module",
  "main": "lib/index.js",
  "types": "lib/index.d.ts",
  "exports": {
    ".": { "types": "./lib/index.d.ts", "default": "./lib/index.js" },
    "./package.json": "./package.json"
  },
  "dsh": { "bundle": { "patch": "./cordis.patch.yml" } },
  "peerDependencies": {
    "@deepseek-ai/cordis": "^4.0.1",
    "@deepseek-ai/dsh-session": "^0.1.1-rc.2",
    "@deepseek-ai/dsh-session-query": "^0.1.1-rc.2",
    "@deepseek-ai/dsh-tools": "^0.1.1-rc.2"
  }
}
```

`dsh.bundle.patch` 指向你的 `cordis.patch.yml`，装进 profile 之后会自动加入插件层栈，用户不用手动改配置。服务由 DSH 本体提供，所以写 `peerDependencies` 而不是 `dependencies`——你只是借用，不重复安装。开发期记得把这些 peer 同时放进 `devDependencies`，否则 tsc 会报类型找不到。

### index.ts 入口（来自 dsh-session-recall）

```ts
import type { Context } from '@deepseek-ai/cordis'
import { createRecallTool } from './tool.ts'

export const name = 'session-recall'
export const inject = ['tools', 'sessionQuery']

export function apply(ctx: Context, config?: RecallConfig): void {
  ctx.effect(
    function* () {
      yield ctx.tools.register(createRecallTool(config, ctx.sessionQuery))
    },
    'session-recall lifecycle',
  )
}
```

`ctx.effect` 是 Cordis 的生命周期钩子：`yield` 出去的注册，在插件卸载时会自动反注册，不用手动清理。这一点对"动态开关插件"的场景很关键。

---

## 2. 两种挂载：给模型的工具，给人的命令

| 挂载点 | 谁在用 | 消耗 | 例子 |
|---|---|---|---|
| `ctx.tools.register(ToolDefinition)` | 模型自己决定何时调用 | 每次调用花 token | recall 工具 |
| `ctx.commands.register({...})` | 人在输入框敲 `/xxx` | 零 token，不进模型历史 | `/transcript` |

### 给人加命令（来自 dsh-session-export）

```ts
export const name = 'session-export'
export const inject = ['commands', 'sessionQuery']

export function apply(ctx: Context, config?: TranscriptConfig): void {
  ctx.effect(
    function* () {
      yield ctx.commands.register({
        name: 'transcript',
        description: 'Export this session (or another, via --id) as a Markdown/JSON transcript',
        handler: (invocation) => executeTranscript(ctx, invocation, config),
      })
    },
    'session-export lifecycle',
  )
}
```

### 给模型加工具（来自 dsh-session-recall）

```ts
return defineTool({
  name: 'recall',
  description: RECALL_TOOL_DESCRIPTION,          // 决定模型何时调用，写清楚触发场景与限制
  timeoutMs: 10_000,
  isConcurrencySafe: () => true,                  // 只读工具可并发
  parameters: {                                   // 入参 schema（model plane）
    query: { type: 'string', required: true, description: 'Literal phrase to search' },
    session_id: { type: 'string', description: 'Restrict to one session' },
    all_projects: { type: 'boolean', description: 'Search all project dirs' },
    limit: { type: 'integer', description: 'Page size, default 5, at most 10' },
    cursor: { type: 'string', description: 'Opaque continuation cursor' },
  },
  output: {
    schema: recallOutputSchema,                     // 机器可读的结构化输出（JSON Schema）
    render: (_args, value) => recallContentBlocks(value),   // 模型看到的文本/卡片
    presentationMeta: (_args, value) => recallPresentationMeta(value), // UI plane 可回放载荷
  },
  async execute(args, exec) { /* 真正的检索逻辑，见第 4 节 */ },
  presentResult: (_args, result) => ({ /* Web UI 原生卡片 */ }),
})
```

defineTool 容易漏的是输出那几个面：`parameters` 是模型看到的入参，决定它怎么填；`output.schema` 是结构化输出，必须给，回放和校验都靠它；`output.render` 是模型读到的结果；`presentResult` 和 `output.presentationMeta` 决定 Web UI 里渲染成原生卡片还是纯文本——这一对做好了，体验差别很大。

---

## 3. 头号坑：inject 漏声明

社区里翻车最多的就是这里。DSH Discussions 上有人的插件跑起来直接报：

```
cannot get property "systemPrompt" without inject
```

原因很简单：代码里用了 `ctx.systemPrompt`，`inject` 里没写 `'systemPrompt'`。

规则只有一条：apply 里用到的每个 `ctx.xxx`，都得出现在 inject 数组里。cordis 是严格注入制，没声明的服务拿到的是 undefined。

```ts
// ❌ 用了 sessionQuery 但没声明
export const inject = ['tools']   // 炸

// ✅ 声明所有用到的服务
export const inject = ['tools', 'sessionQuery']
```

自查的办法很土但有效：grep 一遍代码里 `ctx.` 后面出现过的服务名，跟 inject 数组逐个对一遍。

---

## 4. 一个真实工具的完整 execute（含授权边界）

```ts
async execute(args: RecallArgs, exec: ToolRunContext): Promise<RecallResult> {
  const query = normalizeQuery(args.query)
  // exec 里藏着调用方上下文：信号、agent 的会话头（含 cwd）……
  const agentCwd = exec.agent?.session.header?.cwd ?? null
  const wantAll = args.all_projects === true && cfg.allowAllProjects

  try {
    // 关键：sessionQuery 是"可信基础设施"——能读所有会话。
    // 所以默认注入 sessionFilters 按 cwd 限定当前项目，授权自己做。
    const request: SessionSearchRequest = { query, limit }
    if (!wantAll && agentCwd != null) {
      request.sessionFilters = [{ kind: 'cwd', values: [agentCwd] }]
    }
    const page = await engine.searchSessions(request, { signal: exec.signal })
    // ...转成结果返回
  } catch (error) {
    return recallError(query, error)   // 见下：失败给 hint 不裸抛
  }
}
```

两件事值得展开。

`exec.signal` 一定要透传给所有异步调用，这决定 agent 能不能取消你。

`sessionQuery` 能读所有会话，但它不管授权。官方 README 写得很直白："a model tool or UI must constrain which sessions its caller may inspect"——授权是工具作者的责任。上面按 cwd 过滤就是最典型的做法。

### 失败不要裸抛

工具的另一端不是人，是 LLM。裸抛异常它只能看到 "Error"，猜不出下一步该干嘛。返回一段能指路的文字：

```ts
case 'SESSION_QUERY_SEARCH_DISABLED':
  return hint('full-text search is disabled; enable openAt + a disk path — this plugin\'s patch already sets that')
case 'SESSION_QUERY_STALE_CURSOR':
  return hint('the cursor is stale; restart the recall call without a cursor')
```

判断标准：模型能自己修的错误，就告诉它怎么修；别让它对着异常发呆。

---

## 5. 用 cordis.patch.yml 覆盖官方默认

走到这一步，插件就不只是加能力了——还能改官方的默认配置。bundle patch 的组合顺序是：官方层之后、用户 profile 层之前。

官方 web profile 里 `session-query-sqlite` 默认内存库、索引关闭，原因写在官方配置那行的注释里。recall 直接覆盖它：

```yaml
# dsh-session-recall 的 cordis.patch.yml（节选）
- id: session-query-sqlite          # 按 id 覆盖官方那行
  config:
    openAt: first-search            # 懒加载：首次搜索才建索引（不拖慢启动）
    path: !!js dshHomePath('session-recall', 'index.db')  # 持久化到 <DSH_HOME>

- insert:                           # 或插入"我们自己"这行
    - id: session-recall
      name: 'dsh-session-recall'
```

按 `id` 覆盖是幂等的，只改关心的字段，其余继承官方默认。`!!js` 表达式由官方 loader 求值，`dshHomePath` 官方自己也在用，完整语法见 loaders 文档。用户如果自己配了 `cordis.patch.yml`，会在你的层之后组合——所以用户永远能覆盖你，但默认值是你定的。

---

## 6. 打包、安装、验收、发布

```bash
# 1. 构建（tsdown → lib/index.js + index.d.ts）
npm run bundle

# 2. 本地装进 headless profile 试（改完不用发 npm）
dsh plugin --profile headless add "file:/abs/path/to/my-plugin"

# 3. 验证组合：看你的 patch 是否真生效、id 是否真插入
dsh --dump-config --profile headless | grep -A4 my-plugin

# 4. 真数据冒烟：让模型真调一次你的工具
dsh --profile headless "用 my-tool 做一次真实检索并汇报结果"

# 5. 发 npm（dsh.bundle 会让它装进 profile 后自动加入插件层栈）
npm publish

# 6. 发 GitHub + 打 tag（官方社区插件索引靠这个）
gh repo create you/my-plugin --public --push
gh repo edit --add-topic dsh-plugin
```

第 4 步不能省。我的 recall 就是这样在 31 个真实会话上验的——中文 query 能不能命中、索引会不会落盘、翻页有没有用，这些光跑单测看不出来。

---

## 7. 测试怎么搭（vitest）

工具核心是无状态纯函数 `createRecallTool(config, engine)`，引擎走 `RecallQueryEngine` 接口注入，测试塞 fake 就行，不用真起 DSH：

```ts
export interface RecallQueryEngine {
  searchSessions(request, exec?): Promise<SessionSearchPage>
  searchEvents(request, exec?): Promise<SessionEventSearchPage>
  readTitleSnapshots(sessionIds, signal?): Promise<SessionTitleObservationResult[]>
}

// 测试里
const tool = createRecallTool(undefined, makeFakeEngine())
```

recall 的 58 个测试全跑在内存里，零网络零 IO。把副作用收到接口后面，插件就好测了。

---

## 8. 我踩过的其他坑（速查）

| 坑 | 现象 | 解法 |
|---|---|---|
| FTS unicode61 中文分词 | 中文连着写 = 一个 token，搜"字体"搜不到长句里的 | 零命中且含中文时回退官方 `filterEvents` 字面扫描做子串匹配（v0.2.0）；别用"改空格分隔"——实测对无空格原文无效 |
| 首搜建索引超时 | 长历史用户第一次搜索很慢，可能撞上 timeoutMs | tool description 里写"首次搜索可能较慢"；索引走持久化避免每次都重建 |
| 内存库重启即失 | `openAt` 开了但 `path` 还是 `:memory:` | 必须同时给 `path`（`!!js dshHomePath(...)`） |
| 索引单进程独占 | SQLite FTS 多进程同时写报错 | 官方后端单写者约束，README 里如实说明 |
| `presentResult` 传空参返回 undefined | defineTool 会先软校验 args，历史日志里参数旧了就回退通用渲染 | 测试里给合法 args；这是防重放的设计不是 bug |

---

## 9. 附录：两个开源参考实现

都是我发布的 MIT 插件，结构做过减法，适合照着抄：

| 插件 | 内容 |
|---|---|
| [dsh-session-export](https://github.com/kittimzhe/dsh-session-export) | `ctx.commands` 命令注册、sessionQuery 读会话、Markdown/JSON 渲染、原子写文件 |
| [dsh-session-recall](https://github.com/kittimzhe/dsh-session-recall) | `ctx.tools` 工具注册、defineTool 完整示例、授权过滤、cordis.patch.yml 覆盖官方默认、CJK 子串回退，58 tests（v0.3.0） |

