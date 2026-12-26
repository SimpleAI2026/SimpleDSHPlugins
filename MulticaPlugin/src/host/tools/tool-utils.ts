import type { ToolResult } from '@deepseek-ai/dsh-tools';
import type { GenericCallView, GenericResultView } from '@deepseek-ai/dsh-tools';

export const toolOutputSchema = {
  type: 'object',
  additionalProperties: true,
  properties: {
    ok: { type: 'boolean', required: true },
    message: { type: 'string' },
    confirmationRequired: { type: 'boolean' },
    clientReady: { type: 'boolean' },
  },
} as const;

export function textContent(value: unknown) {
  return [{ type: 'text' as const, text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }];
}

export function output() {
  return { schema: toolOutputSchema, render: (_args: unknown, value: unknown) => textContent(value) };
}

export function presentCall(title: string): GenericCallView {
  return { card: 'generic', kind: 'execute', title };
}

export function presentResult(title: string, result: ToolResult): GenericResultView {
  return { card: 'generic', title: result.isError ? `${title}（失败）` : title };
}

export function requestId(exec: { callId: string }): string {
  return exec.callId;
}

export function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) throw signal.reason instanceof Error ? signal.reason : new Error('Tool call was cancelled');
}

export function confirmation(confirm: unknown, action: string): { ok: false; confirmationRequired: true; message: string } | null {
  return confirm === true ? null : { ok: false, confirmationRequired: true, message: `Explicit confirmation is required to ${action}` };
}
