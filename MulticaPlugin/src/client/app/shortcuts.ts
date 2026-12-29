/** Plugin keyboard shortcuts. They only apply while focus is inside the workbench. */
export type Shortcut = 'quick-open' | 'new-issue';

const TEXT_ENTRY = 'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="combobox"], [role="listbox"], [role="menu"]';
const OVERLAY = '.multica-modal-backdrop, .multica-popover';

export function shortcutFor(event: KeyboardEvent, document: Document): Shortcut | null {
  // An input method uses these keys while composing.
  if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || event.repeat) return null;
  if (document.querySelector(OVERLAY)) return null;
  const command = event.metaKey || event.ctrlKey;
  if (command) return !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'k' ? 'quick-open' : null;
  if (event.altKey || event.shiftKey || event.key !== 'c') return null;
  // Inside a shadow tree the event is retargeted to its host, so look at where it started.
  const origin = event.composedPath()[0] as Element | undefined;
  return origin?.closest?.(TEXT_ENTRY) ? null : 'new-issue';
}
