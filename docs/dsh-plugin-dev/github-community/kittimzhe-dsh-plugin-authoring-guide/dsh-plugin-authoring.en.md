# Building a DeepSeek Harness Plugin from Zero

> Two plugins — [dsh-session-export](https://github.com/kittimzhe/dsh-session-export) (session export) and [dsh-session-recall](https://github.com/kittimzhe/dsh-session-recall) (cross-session full-text search) — written from scratch and published to npm, with a fair number of pitfalls along the way. This is the write-up after the fact: every line of code comes from those two repos, and every pitfall is one I actually fell into. If you can write TypeScript, you can follow along; no prior DSH source reading required.

---

## 0. What a DSH plugin actually is

DSH (DeepSeek Harness) is built on the Cordis plugin framework, under the banner "Everything is a Plugin". In code, a plugin is an ESM package that exports three things:

```ts
// An ESM package — exporting these three things is enough
export const name = 'my-plugin'          // the plugin name (the id registered in the config tree)
export const inject = ['tools', 'sessionQuery']  // declare the services you use (the #1 pitfall, see section 3)
export function apply(ctx: Context, config?: Config): void { /* attach capabilities */ }
```

`name` is the plugin's id in the config tree. `inject` declares which built-in services you use — miss one and it fails at runtime (section 3 has the details). `apply(ctx, config)` is the entry point: inside it you call `ctx.tools.register(...)` to add a tool for the model, `ctx.commands.register(...)` to add a `/command` for humans, use `ctx.sessionQuery` to read sessions, and so on.

The official repo offers third parties only "idea / showcase" entries (its README says so); the capability is yours to build. But you never need to fork the core repo — installing one plugin is enough to add a capability to the whole agent.

---

## 1. The minimal runnable skeleton

```
my-plugin/
├── package.json        # dsh.bundle declaration + peerDependencies
├── cordis.patch.yml    # the composition layer: decides what gets mounted and which defaults get overridden
├── tsconfig.json
├── tsdown.config.ts    # bundling
├── src/
│   ├── index.ts        # plugin entry
│   └── ...
└── test/               # vitest
```

### package.json (the fields that matter)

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

`dsh.bundle.patch` points to your `cordis.patch.yml`; once installed into a profile it joins the plugin layer stack automatically, so users don't touch config. The services come from DSH itself, which is why they go under `peerDependencies` rather than `dependencies` — you borrow them, you don't ship duplicates. During development, also list those peers in `devDependencies`, or tsc won't find the types.

### The index.ts entry (from dsh-session-recall)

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

`ctx.effect` is a Cordis lifecycle hook: whatever you `yield` gets automatically unregistered when the plugin unloads, so there is no manual cleanup. That matters when plugins get toggled at runtime.

---

## 2. Two kinds of mounting: tools for the model, commands for humans

| Mount point | Who uses it | Cost | Example |
|---|---|---|---|
| `ctx.tools.register(ToolDefinition)` | The model decides when to call it | Every call costs tokens | the recall tool |
| `ctx.commands.register({...})` | A human types `/xxx` in the input box | Zero tokens, never enters model history | `/transcript` |

### Adding a command for humans (from dsh-session-export)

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

### Adding a tool for the model (from dsh-session-recall)

```ts
return defineTool({
  name: 'recall',
  description: RECALL_TOOL_DESCRIPTION,          // tells the model when to call it; spell out trigger scenarios and limitations
  timeoutMs: 10_000,
  isConcurrencySafe: () => true,                  // read-only tools are safe to run concurrently
  parameters: {                                   // input schema (model plane)
    query: { type: 'string', required: true, description: 'Literal phrase to search' },
    session_id: { type: 'string', description: 'Restrict to one session' },
    all_projects: { type: 'boolean', description: 'Search all project dirs' },
    limit: { type: 'integer', description: 'Page size, default 5, at most 10' },
    cursor: { type: 'string', description: 'Opaque continuation cursor' },
  },
  output: {
    schema: recallOutputSchema,                     // machine-readable structured output (JSON Schema)
    render: (_args, value) => recallContentBlocks(value),   // the text/cards the model sees
    presentationMeta: (_args, value) => recallPresentationMeta(value), // replayable payload for the UI plane
  },
  async execute(args, exec) { /* the actual search logic, see section 4 */ },
  presentResult: (_args, result) => ({ /* a native Web UI card */ }),
})
```

What newcomers tend to miss about defineTool is the output side. `parameters` is the input the model sees and shapes how it fills arguments. `output.schema` is required — replay and validation depend on it. `output.render` is what the model reads back. And `presentResult` plus `output.presentationMeta` decide whether the Web UI shows a native card or plain text; getting that pair right changes the experience a lot.

---

## 3. The #1 pitfall: forgetting to declare something in `inject`

This is where the community faceplants most often. Someone in DSH Discussions had a plugin that threw:

```
cannot get property "systemPrompt" without inject
```

The cause is mundane: the code used `ctx.systemPrompt`, but `export const inject` didn't include `'systemPrompt'`.

The rule is one sentence long: every `ctx.xxx` used inside `apply` must appear in the `inject` array. Cordis uses strict injection — an undeclared service is `undefined` at runtime.

```ts
// ❌ uses sessionQuery but never declares it
export const inject = ['tools']   // blows up

// ✅ declare every service you use
export const inject = ['tools', 'sessionQuery']
```

The self-check is unglamorous but works: grep your code for every service name after `ctx.`, and match them one by one against the `inject` array.

---

## 4. A real tool's full execute (including the authorization boundary)

```ts
async execute(args: RecallArgs, exec: ToolRunContext): Promise<RecallResult> {
  const query = normalizeQuery(args.query)
  // exec carries the caller's context: signals, the agent's session header (including cwd), ...
  const agentCwd = exec.agent?.session.header?.cwd ?? null
  const wantAll = args.all_projects === true && cfg.allowAllProjects

  try {
    // Key point: sessionQuery is "trusted infrastructure" — it can read every session.
    // So by default we inject sessionFilters to restrict to the current project by cwd; authorization is on us.
    const request: SessionSearchRequest = { query, limit }
    if (!wantAll && agentCwd != null) {
      request.sessionFilters = [{ kind: 'cwd', values: [agentCwd] }]
    }
    const page = await engine.searchSessions(request, { signal: exec.signal })
    // ...transform into the result and return
  } catch (error) {
    return recallError(query, error)   // see below: on failure return a hint instead of throwing raw
  }
}
```

Two things deserve a closer look.

Always pass `exec.signal` through to every async call — that's what lets the agent cancel you.

`sessionQuery` can read every session, but it does not do authorization for you. The official README puts it plainly: "a model tool or UI must constrain which sessions its caller may inspect". Authorization is the tool author's job; the cwd filter above is the standard approach.

### Don't throw raw errors on failure

The thing on the other end of your tool is not a human, it's an LLM. Throw a raw exception and all it sees is "Error", with no idea what to try next. Return text that points somewhere:

```ts
case 'SESSION_QUERY_SEARCH_DISABLED':
  return hint('full-text search is disabled; enable openAt + a disk path — this plugin\'s patch already sets that')
case 'SESSION_QUERY_STALE_CURSOR':
  return hint('the cursor is stale; restart the recall call without a cursor')
```

The test: if the model could fix the error itself, tell it how. Don't leave it staring at an exception.

---

## 5. Composing with cordis.patch.yml (overriding official defaults)

At this point the plugin does more than add a capability — it can change official default config. Bundle patches compose after the official layer and before the user's profile layer.

In the official web profile, `session-query-sqlite` defaults to an in-memory database with indexing off; their config comment explains why. recall simply overrides it:

```yaml
# dsh-session-recall's cordis.patch.yml (excerpt)
- id: session-query-sqlite          # override that official entry by id
  config:
    openAt: first-search            # lazy loading: build the index on first search only (doesn't slow startup)
    path: !!js dshHomePath('session-recall', 'index.db')  # persist under <DSH_HOME>

- insert:                           # or insert an entry for "ourselves"
    - id: session-recall
      name: 'dsh-session-recall'
```

Overriding by `id` is idempotent — you touch only the fields you care about, everything else inherits the official defaults. `!!js` expressions are evaluated by the official loader (`dshHomePath` is used by the officials themselves); the loaders doc has the full syntax. If a user writes their own `cordis.patch.yml`, it composes after yours — so the user can always override you, but the defaults are yours to set.

---

## 6. Bundle, install, verify, publish

```bash
# 1. Build (tsdown → lib/index.js + index.d.ts)
npm run bundle

# 2. Install into a local headless profile to try it (no npm publish needed after each change)
dsh plugin --profile headless add "file:/abs/path/to/my-plugin"

# 3. Verify the composition: check your patch actually took effect and your id was actually inserted
dsh --dump-config --profile headless | grep -A4 my-plugin

# 4. Smoke test on real data: have the model actually call your tool once
dsh --profile headless "用 my-tool 做一次真实检索并汇报结果"

# 5. Publish to npm (dsh.bundle makes it auto-join the plugin layer stack once installed into a profile)
npm publish

# 6. Push to GitHub and add the tag (the official community plugin index relies on this)
gh repo create you/my-plugin --public --push
gh repo edit --add-topic dsh-plugin
```

Step 4 is the one you can't skip. That's how I validated recall against 31 real sessions — whether Chinese queries actually hit, whether the index persists to disk, whether pagination works. Unit tests don't surface any of that.

---

## 7. How to structure tests (vitest)

The tool's core is a stateless pure function, `createRecallTool(config, engine)`, with the engine injected behind a `RecallQueryEngine` interface — tests plug in a fake, no DSH boot required:

```ts
export interface RecallQueryEngine {
  searchSessions(request, exec?): Promise<SessionSearchPage>
  searchEvents(request, exec?): Promise<SessionEventSearchPage>
  readTitleSnapshots(sessionIds, signal?): Promise<SessionTitleObservationResult[]>
}

// in tests
const tool = createRecallTool(undefined, makeFakeEngine())
```

All 58 of recall's tests run entirely in memory — zero network, zero IO. Push side effects behind an interface and the plugin becomes testable.

---

## 8. Other pitfalls I hit (quick reference)

| Pitfall | Symptom | Fix |
|---|---|---|
| FTS unicode61 CJK tokenization | Chinese written without spaces = one token; searching "字体" won't match it inside a long sentence | On zero CJK hits, fall back to the official `filterEvents` literal text scan for substring matching (v0.2.0); don't suggest "space-separated terms" — that doesn't match unspaced CJK in practice |
| First-search index build times out | Users with long histories find the first search very slow and may hit timeoutMs | Say "the first search may be slow" in the tool description; persist the index so it isn't rebuilt every time |
| In-memory DB lost on restart | `openAt` is enabled but `path` is still `:memory:` | You must also set `path` (`!!js dshHomePath(...)`) |
| Index is single-process exclusive | SQLite FTS errors when multiple processes write at once | Official backend has a single-writer constraint; documented honestly in the README |
| `presentResult` returns undefined on empty args | defineTool soft-validates args first; stale params in historical logs fall back to a generic render | Pass valid args in tests; this is replay-proofing by design, not a bug |

---

## 9. Appendix: two open-source reference implementations

Both are MIT-licensed plugins I published, deliberately kept minimal in structure — good ones to copy from:

| Plugin | What's in it |
|---|---|
| [dsh-session-export](https://github.com/kittimzhe/dsh-session-export) | `ctx.commands` command registration, reading sessions via sessionQuery, Markdown/JSON rendering, atomic file writes |
| [dsh-session-recall](https://github.com/kittimzhe/dsh-session-recall) | `ctx.tools` tool registration, a full defineTool example, authorization filtering, overriding official defaults via cordis.patch.yml, CJK substring fallback, 58 tests (v0.3.0) |

