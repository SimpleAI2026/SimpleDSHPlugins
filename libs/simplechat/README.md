# SimpleChat browser bundle

单文件 ESM 构建（注册 `<simple-chat>` 并导出宽度、主题工具与 `SimpleChatElement`），附带自包含 TypeScript 类型声明（若构建启用 `emitTypes`）。

## 使用示例

```ts
import './simplechat.min.js';
import type { SimpleChatElement, ExternalBackend, ExternalChatState } from './simplechat.min.js';

const backend: ExternalBackend = {
  async send() { return { accepted: true }; },
  draftChange() {},
  selectThread() {},
  newThread() {},
  action() {},
};
void backend;
```

## 构建元数据

version: 0.2.0
sourceCommit: 929140f865239fdde1659a0d2080c0d236027139
sha256: 47ef012b99195f39652bedc84e608e7f2cb01a8e94d56d98b25539d0056170da (simplechat.min.js)

文件清单：`simplechat.min.js`、`simplechat.min.d.ts`（启用类型生成时）、`simplechat.manifest.json`。
