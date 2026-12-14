import type { ContentBlock } from '@deepseek-ai/dsh-llm';
import type { GenericCallView, GenericResultView, ToolResult } from '@deepseek-ai/dsh-tools';

function asObj(value: unknown): Record<string, any> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, any>)
    : {};
}

export function mediaPresentation(_args: unknown, value: any) {
  const row = asObj(value);
  return {
    mycreator: 1,
    submissionId: typeof row.submissionId === 'string' ? row.submissionId : null,
    state: typeof row.state === 'string' ? row.state : null,
    task: row.task ?? null,
    saved: Array.isArray(row.saved) ? row.saved : [],
    results: Array.isArray(row.results) ? row.results : [],
    summary: typeof row.summary === 'string' ? row.summary : null,
    error: typeof row.error === 'string' ? row.error : null,
  };
}

export function textContent(text: string): ContentBlock[] {
  return [{ type: 'text', text }];
}

export function purePresentCall(title: string, rawInput?: unknown): GenericCallView {
  return {
    card: 'generic',
    kind: 'execute',
    title,
    ...(rawInput !== undefined ? { rawInput } : {}),
  };
}

export function purePresentResult(title: string, result: ToolResult): GenericResultView {
  return {
    card: 'generic',
    title: result.isError ? `${title}（失败）` : title,
  };
}

export function summarizePrompt(args: unknown): string {
  const a = asObj(args);
  const p = typeof a.prompt === 'string' ? a.prompt.trim() : '';
  return p.length > 48 ? `${p.slice(0, 48)}...` : p;
}
