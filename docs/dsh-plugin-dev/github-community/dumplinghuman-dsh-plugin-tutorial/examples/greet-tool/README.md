# greet-tool 示例插件

本目录是教程 [03-first-tool.md](../../docs/03-first-tool.md) 的完整可运行示例：一个带配置的 `greet` 工具。

## 文件说明

| 文件 | 作用 |
|---|---|
| `src/index.ts` | 插件源码：定义 Config、注册 `greet` 工具 |
| `cordis.yml` | 插入 Web UI 的 patch 覆盖层 |
| `package.json` | 示例包清单（示例插件，非发布包） |

## 运行

在 [deepseek-harness 仓库](https://github.com/deepseek-ai/deepseek-harness) 检出根目录执行：

```sh
pnpm dsh web --patch /absolute/path/to/this/directory/cordis.yml
```

打开 `http://127.0.0.1:3080`，发送：

> Use the greet tool to greet Ada.

模型会调用 `greet`，收到 `Hello, Ada!`（或你在配置里改过的问候语）。

## 尝试修改配置

把 `cordis.yml` 中 `config` 改为：

```yaml
config:
  greeting: 'Howdy'
  uppercase: true
```

保存后插件会热替换（HMR），无需重启。再调用一次，结果变为 `HOWDY, ADA!`。
