import { useEffect, useRef, type RefObject } from 'react';

/** 同一插件内打开中的弹窗栈；只有栈顶响应键盘。 */
const dialogStack: symbol[] = [];

const FOCUSABLE = 'button, input, textarea, select, summary, a[href], [tabindex]';

/** 渲染树中的父节点：插槽内容归到插槽下，影子根归到宿主元素下。 */
function composedParent(node: Element): Element | null {
  if (node.assignedSlot) return node.assignedSlot;
  if (node.parentElement) return node.parentElement;
  const parent = node.parentNode;
  return parent && parent.nodeType === 11 ? (parent as ShadowRoot).host ?? null : null;
}

/** 按渲染顺序遍历，进入开放的 Shadow Root，插槽处取实际分配的内容。 */
function collectFocusable(node: ParentNode, found: HTMLElement[]) {
  const element = node as Element;
  const assigned = element.localName === 'slot' ? (element as HTMLSlotElement).assignedElements() : [];
  const children = element.shadowRoot ? element.shadowRoot.children : assigned.length ? assigned : node.children;
  for (const child of Array.from(children)) {
    if (child.matches(FOCUSABLE)) found.push(child as HTMLElement);
    collectFocusable(child, found);
  }
}

function isReachable(item: HTMLElement, root: ParentNode): boolean {
  if (item.tabIndex < 0 || item.matches(':disabled, input[type="hidden"]')) return false;
  const view = item.ownerDocument.defaultView;
  let inside = true;
  for (let node: Element | null = item; node; node = composedParent(node)) {
    if (node.matches('[hidden], [inert], [aria-hidden="true"]')) return false;
    // 样式只检查到 root 为止；属性检查一直到文档根。
    if (node === root) inside = false;
    if (!inside) continue;
    const style = view?.getComputedStyle(node);
    if (style && (style.display === 'none' || style.visibility === 'hidden')) return false;
  }
  return true;
}

export function focusableIn(root: ParentNode | null | undefined): HTMLElement[] {
  if (!root) return [];
  const found: HTMLElement[] = [];
  collectFocusable(root, found);
  return found.filter((item) => isReachable(item, root));
}

/** 焦点在 Shadow DOM 内时，`document.activeElement` 只给出宿主元素，这里取到实际元素。 */
export function deepActiveElement(doc: Document): HTMLElement | null {
  let active = doc.activeElement as HTMLElement | null;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement as HTMLElement;
  return active;
}

export interface DialogFocusOptions {
  /** 默认 true。 */
  open?: boolean;
  onClose: () => void;
  /** 提交中：Escape 与遮罩都不关闭。 */
  busy?: boolean;
  /** 返回首选的初始焦点；缺省为框内第一个可聚焦元素。 */
  initialFocus?: (dialog: HTMLElement) => HTMLElement | null | undefined;
  /** 指定归还目标；返回 null 时仍归还给打开前的焦点元素。 */
  restoreTarget?: () => HTMLElement | null | undefined;
  /** 触发元素已不可用时的焦点归还目标。 */
  restoreFallback?: () => HTMLElement | null;
  /** 返回 true 时本次 Escape 交给框内浮层处理。 */
  keepOpenOnEscape?: (dialog: HTMLElement) => boolean;
  /** 挂在弹窗 DOM 之外、但属于本弹窗的浮层根节点。 */
  extraRoots?: () => HTMLElement[];
  /** true：每次 Tab 都由本钩子移动焦点；false：只在首尾回卷，中间沿用浏览器顺序。 */
  manualTab?: boolean;
  listenOn?: 'window' | 'document';
}

/**
 * 弹窗焦点契约：打开时移入焦点、Tab 限制在框内、Escape 关闭栈顶、关闭后归还焦点。
 * 输入法组合中的按键一律忽略。
 */
export function useDialogFocus<T extends HTMLElement = HTMLDivElement>(options: DialogFocusOptions): { ref: RefObject<T | null>; isTop: () => boolean } {
  const ref = useRef<T>(null);
  const tokenRef = useRef(Symbol('dialog'));
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const open = options.open ?? true;

  useEffect(() => {
    if (!open) return undefined;
    const token = tokenRef.current;
    const dialog = ref.current;
    if (!dialog) return undefined;
    const doc = dialog.ownerDocument;
    const view = doc.defaultView ?? window;
    const previous = deepActiveElement(doc);
    dialogStack.push(token);

    const preferred = optionsRef.current.initialFocus?.(dialog);
    const usable = preferred && doc.contains(preferred) && !preferred.matches(':disabled') ? preferred : null;
    (usable ?? focusableIn(dialog)[0] ?? dialog).focus();

    const onKeyDown = (event: Event) => {
      const key = event as KeyboardEvent;
      if (key.defaultPrevented || key.isComposing || key.keyCode === 229 || dialogStack[dialogStack.length - 1] !== token) return;
      const current = optionsRef.current;
      if (key.key === 'Escape') {
        if (current.keepOpenOnEscape?.(dialog)) return;
        key.preventDefault();
        if (!current.busy) current.onClose();
        return;
      }
      if (key.key !== 'Tab') return;
      const items = [...focusableIn(dialog), ...(current.extraRoots?.() ?? []).flatMap((root) => focusableIn(root))];
      const active = deepActiveElement(doc);
      const index = active ? items.indexOf(active) : -1;
      const last = items.length - 1;
      let next: number;
      if (current.manualTab) {
        next = index < 0 ? (key.shiftKey ? last : 0) : (index + (key.shiftKey ? -1 : 1) + items.length) % items.length;
      } else if (index < 0) {
        next = key.shiftKey ? last : 0;
      } else if (index === (key.shiftKey ? 0 : last)) {
        next = key.shiftKey ? last : 0;
      } else {
        return;
      }
      key.preventDefault();
      (items[next] ?? dialog).focus();
    };

    const target: EventTarget = optionsRef.current.listenOn === 'document' ? doc : view;
    target.addEventListener('keydown', onKeyDown);
    return () => {
      target.removeEventListener('keydown', onKeyDown);
      const index = dialogStack.lastIndexOf(token);
      if (index >= 0) dialogStack.splice(index, 1);
      const usableTarget = (element: HTMLElement | null | undefined) => (element?.isConnected && !element.matches(':disabled') && !element.closest('[hidden]') ? element : null);
      const target_ = usableTarget(optionsRef.current.restoreTarget?.()) ?? usableTarget(previous) ?? optionsRef.current.restoreFallback?.();
      target_?.focus({ preventScroll: true });
    };
  }, [open]);

  return { ref, isTop: () => dialogStack[dialogStack.length - 1] === tokenRef.current };
}
