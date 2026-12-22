import type { ComponentPropsWithRef } from 'react';

/** Shared presentation only; each novel action owns its own input and draft. */
export function NovelPromptField(props: Omit<ComponentPropsWithRef<'textarea'>, 'className' | 'maxLength'>) {
  return <div className="mc-ai-input mc-novel-prompt-field">
    <textarea {...props} className="mc-textarea" maxLength={1500} />
  </div>;
}
