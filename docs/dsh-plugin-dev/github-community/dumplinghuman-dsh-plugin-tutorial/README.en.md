# DeepSeek Harness Plugin Development Tutorial

> **📖 Online docs: https://DumplingHuman.github.io/dsh-plugin-tutorial/**

[![Docs](https://img.shields.io/badge/📖-Online%20Docs-blue)](https://DumplingHuman.github.io/dsh-plugin-tutorial/)
[![GitHub](https://img.shields.io/badge/GitHub-Repo-black)](https://github.com/DumplingHuman/dsh-plugin-tutorial)

A Chinese-language tutorial for developing plugins for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (DSH), from zero to publishing: environment setup, Cordis basics, your first tool, plugin configuration, the event system, LLM adapters, sessions & persistence, background jobs & subagents, and packaging.

> DSH is a Cordis-based pluginable Agent Harness: **everything is a plugin** — model adapters, the tool registry, the session log, and even the agent loop itself. Registrations are reversible effects, and swapping a provider never changes the model contract.

> **Note:** The tutorial content is in Chinese (中文). English translation is planned — contributions welcome!

## 📚 Table of Contents

| Chapter | Content | Status |
|---|---|---|
| [00-glossary.md](docs/00-glossary.md) | Glossary (45 terms) | ✅ |
| [01-setup.md](docs/01-setup.md) | Environment setup & launch | ✅ |
| [02-cordis-basics.md](docs/02-cordis-basics.md) | Cordis plugin basics | ✅ |
| [03-first-tool.md](docs/03-first-tool.md) | Build your first tool | ✅ |
| [04-plugin-config.md](docs/04-plugin-config.md) | Plugin configuration | ✅ |
| [05-events.md](docs/05-events.md) | Event system: DSH's extension points | ✅ |
| [06-llm-adapter.md](docs/06-llm-adapter.md) | Writing an LLM adapter | ✅ |
| [07-session.md](docs/07-session.md) | Sessions & persistence | ✅ |
| [08-jobs-subagent.md](docs/08-jobs-subagent.md) | Background jobs & subagents | ✅ |
| [09-publish.md](docs/09-publish.md) | Packaging & publishing plugins | ✅ |
| [10-reference.md](docs/10-reference.md) | References & capability map | ✅ |

## 🚀 Quick Start

```sh
# 1. Clone the DSH repo (prereqs: Node 22.19+ / 24+, pnpm 11.7.0 via Corepack, Git 2.26+)
git clone https://github.com/deepseek-ai/deepseek-harness.git
cd deepseek-harness
pnpm install
pnpm run typecheck   # passing typecheck = environment ready

# 2. Configure your model (Settings → Models, or DEEPSEEK_API_KEY env var)

# 3. Launch the Web UI
pnpm dsh web

# 4. Open http://127.0.0.1:3080, pick a workspace, start chatting
```

## 🧩 Example Plugin

[`examples/greet-tool/`](examples/greet-tool/) is a fully runnable example: a configurable `greet` tool demonstrating dependency declaration (`inject`), configuration (`Config` + Schemastery schema), and tool registration (`defineTool`).

```sh
# From the deepseek-harness repo root
pnpm dsh web --patch /absolute/path/to/examples/greet-tool/cordis.yml
```

## 📖 Content Basis

This tutorial is compiled from the [DeepSeek Harness official docs](https://deepseek-harness.github.io/deepseek-harness/) (guide / develop / reference modules) and the repo source. In case of conflict, the official docs take precedence.

## 🤝 Contributing

Issues and PRs welcome. Chapters live in [`docs/`](docs/), examples in [`examples/`](examples/).

## 📄 License

[MIT](LICENSE)
