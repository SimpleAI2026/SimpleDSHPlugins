// SimpleChat 渲染在开放 Shadow DOM 内；测试通过这里的辅助函数穿透影子树。
import { act } from 'react';
import type { DOMWindow } from 'jsdom';

export function chatGlobals(window: DOMWindow): Record<string, unknown> {
  return { customElements: window.customElements, CustomEvent: window.CustomEvent, HTMLElement: window.HTMLElement, HTMLButtonElement: window.HTMLButtonElement };
}

export function chatShadow(root: ParentNode = document): ShadowRoot | null {
  return root.querySelector('multica-agent-chat')?.shadowRoot ?? null;
}

/** 等价于 querySelectorAll，但同时查找对话组件的影子树。 */
export function deepAll<T extends Element = HTMLElement>(selector: string, root: ParentNode = document): T[] {
  const found = [...root.querySelectorAll<T>(selector)];
  for (const host of root.querySelectorAll('multica-agent-chat')) found.push(...(host.shadowRoot?.querySelectorAll<T>(selector) ?? []));
  return found;
}

/** 页面与对话影子树内的可见文本（不含样式表）。 */
export function deepText(root: ParentNode & Node = document.body): string {
  let text = root.textContent ?? '';
  for (const host of root.querySelectorAll('multica-agent-chat')) {
    for (const child of host.shadowRoot?.children ?? []) if (child.localName !== 'style') text += child.textContent ?? '';
  }
  return text;
}

export function chatTextarea(root: ParentNode = document): HTMLTextAreaElement | null {
  return chatShadow(root)?.querySelector('textarea') ?? null;
}

export async function typeInChat(value: string, root: ParentNode = document) {
  const field = chatTextarea(root)!;
  await act(async () => {
    field.value = value;
    field.dispatchEvent(new (field.ownerDocument.defaultView!).Event('input', { bubbles: true, composed: true }));
  });
}
