const NOTICE_MS = 5000;

/**
 * A short notice attached to the page itself, for messages produced while the
 * workbench is closing. It needs no DSH service and removes itself.
 */
export function createPageNotice() {
  let element: HTMLElement | null = null;
  let timer: number | null = null;

  const dispose = () => {
    if (timer !== null) window.clearTimeout(timer);
    timer = null;
    element?.remove();
    element = null;
  };

  return {
    dispose,
    show(message: string) {
      dispose();
      element = document.createElement('div');
      element.setAttribute('role', 'status');
      element.setAttribute('data-mc-page-notice', '');
      element.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:2147483000;'
        + 'max-width:min(480px,calc(100vw - 32px));padding:10px 16px;border-radius:10px;font:13px/1.5 system-ui,sans-serif;'
        + 'background:var(--dsw-alias-bg-layer-2,#2b2d31);color:var(--dsw-alias-label-primary,#f5f6f7);'
        + 'border:1px solid var(--dsw-alias-border-l2,#4a4d52);box-shadow:0 8px 24px rgba(0,0,0,.24)';
      element.textContent = message;
      document.body.appendChild(element);
      timer = window.setTimeout(dispose, NOTICE_MS);
    },
  };
}
