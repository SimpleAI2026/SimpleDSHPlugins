import { useEffect, useLayoutEffect, useRef, useState, type MutableRefObject, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type {
  ExternalBackend,
  ExternalChatState,
  ExternalLabels,
  SimpleChatElement,
} from '../../../../libs/simplechat/simplechat.min.js';
import { IMAGE_BREAK } from '../app/chat-state.ts';
import { Notice } from './Notice.tsx';

/** 自有标签名：同页其他插件注册的 `simple-chat` 版本不会影响这里。 */
export const CHAT_TAG = 'multica-agent-chat';

/** 写入影子树。变量指向 Multica 设计令牌，随 DSH 深浅主题切换。 */
const CHAT_THEME_CSS = `
:host {
  --sc-background: var(--multica-surface);
  --sc-foreground: var(--multica-text);
  --sc-muted: var(--multica-text-muted);
  --sc-muted-bg: var(--multica-surface-2);
  --sc-border: var(--multica-border);
  --sc-primary: var(--multica-accent);
  --sc-primary-fg: var(--multica-on-accent);
  --sc-user-bg: var(--multica-active);
  --sc-user-fg: var(--multica-text);
  --sc-assistant-bg: var(--multica-surface-2);
  --sc-assistant-border: transparent;
  --sc-ring: var(--multica-focus);
  --sc-link: var(--multica-accent-text);
  --sc-code-bg: var(--multica-surface-2);
  --sc-danger: var(--multica-danger-text);
  --sc-error-bg: var(--multica-red-soft);
  --sc-error-border: var(--multica-red-soft);
  --sc-tool-bg: var(--multica-surface);
  --sc-tool-border: var(--multica-border);
  --sc-font-mono: var(--multica-mono);
  color-scheme: inherit;
}
.sc-root[data-layout="panel"] {
  --sc-pad: var(--multica-chat-inset);
  --sc-icon-size: var(--multica-control-h);
  --sc-header-height: calc(var(--multica-control-h) + var(--multica-space-4));
}
.sc-root .sc-title { font-size: var(--multica-text-sm); }
.sc-root .sc-thread-name { white-space: normal; overflow-wrap: anywhere; }
.sc-root .sc-thread-name, .sc-root .sc-hint, .sc-root .sc-ext-thinking-body, .sc-root .sc-ext-tool-status,
.sc-root .sc-ext-tool-field-label, .sc-root .sc-ext-tool-input, .sc-root .sc-ext-tool-output { font-size: var(--multica-text-xs); }
.sc-root .sc-send { height: var(--multica-control-h); font-size: var(--multica-text-sm); }
.sc-root .sc-header [data-act="close"] { display: none; }
.sc-root .sc-ext-turn-status:empty { display: none; }
.sc-root .sc-ext-tool-field:has(> pre:empty) { display: none; }
`;

let registration: Promise<void> | null = null;

/** 首次打开对话时才执行 SimpleChat 产物；插件启动不依赖它。 */
function registerChatElement(): Promise<void> {
  registration ??= import('../../../../libs/simplechat/simplechat.min.js').then(({ SimpleChatElement: Base }) => {
    if (!customElements.get(CHAT_TAG)) customElements.define(CHAT_TAG, class extends Base {});
  }).catch((cause: unknown) => {
    registration = null;
    throw cause;
  });
  return registration;
}

function stripImageBreaks(root: Node) {
  const document = root.ownerDocument ?? (root as Document);
  const walker = document.createTreeWalker(root, 4 /* SHOW_TEXT */);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const value = node.nodeValue;
    if (value?.includes(IMAGE_BREAK)) node.nodeValue = value.replaceAll(IMAGE_BREAK, '');
  }
}

export interface SimpleChatSurfaceProps {
  state: ExternalChatState;
  labels: Partial<ExternalLabels>;
  backend: ExternalBackend;
  /** 放进组件头部按钮区的内容。 */
  headerAction?: ReactNode;
  /** 置为 true 后，输入区可用时聚焦一次。 */
  focusPendingRef: MutableRefObject<boolean>;
  focusSignal: number;
  loadErrorText: (cause: unknown) => string;
}

export function SimpleChatSurface({ state, labels, backend, headerAction, focusPendingRef, focusSignal, loadErrorText }: SimpleChatSurfaceProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const backendRef = useRef(backend);
  backendRef.current = backend;
  const [element, setElement] = useState<SimpleChatElement | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);

  useEffect(() => {
    let disposed = false;
    let node: SimpleChatElement | null = null;
    let observer: MutationObserver | null = null;
    registerChatElement().then(() => {
      const container = containerRef.current;
      if (disposed || !container) return;
      const document = container.ownerDocument;
      node = document.createElement(CHAT_TAG) as SimpleChatElement;
      node.setAttribute('backend', 'external');
      node.setAttribute('layout', 'panel');
      node.setAttribute('open', '');
      node.externalBackend = {
        send: (input) => backendRef.current.send(input),
        draftChange: (threadId, text) => backendRef.current.draftChange(threadId, text),
        selectThread: (threadId) => backendRef.current.selectThread(threadId),
        newThread: () => backendRef.current.newThread(),
        action: (input) => backendRef.current.action(input),
      };
      container.appendChild(node);
      node.applyThemeCss(CHAT_THEME_CSS);
      const shadow = node.shadowRoot!;
      const Observer = document.defaultView!.MutationObserver;
      observer = new Observer((records) => {
        for (const record of records) for (const added of record.addedNodes) stripImageBreaks(added);
      });
      observer.observe(shadow, { childList: true, subtree: true });
      setElement(node);
    }).catch((cause: unknown) => { if (!disposed) setLoadError(cause); });
    return () => {
      disposed = true;
      observer?.disconnect();
      node?.remove();
      setElement(null);
    };
  }, []);

  const threadRef = useRef(state.threadId);
  useLayoutEffect(() => { element?.setExternalLabels(labels); });
  useLayoutEffect(() => {
    if (!element) return;
    // 组件会沿用上一会话的滚动跟随状态；切换会话时用它自带的「回到底部」复位。
    const switched = threadRef.current !== state.threadId;
    threadRef.current = state.threadId;
    if (switched) element.shadowRoot?.querySelector<HTMLButtonElement>('.sc-jump-bottom')?.click();
    element.setChatState(state);
    // 组件只在草稿值变化时回填；切换会话时无条件对齐，避免残留上一会话的文字。
    const field = switched ? element.shadowRoot?.querySelector('textarea') : null;
    if (field && field.value !== state.composer.draft) {
      field.value = state.composer.draft;
      field.dispatchEvent(new field.ownerDocument.defaultView!.Event('input', { bubbles: true }));
    }
  });

  useLayoutEffect(() => {
    if (!element || !focusPendingRef.current || state.composer.disabled) return;
    focusPendingRef.current = false;
    element.focusComposer();
  }, [element, state.composer.disabled, focusSignal, focusPendingRef]);

  return <>
    {loadError ? <Notice tone="error">{loadErrorText(loadError)}</Notice> : null}
    <div ref={containerRef} className="multica-chat-host" />
    {element && headerAction ? createPortal(<span slot="header-actions">{headerAction}</span>, element) : null}
  </>;
}
