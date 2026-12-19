/** 小说流水线的结构化错误：路由层据此返回 { ok:false, error:{ code, message, details } }。 */
export class NovelError extends Error {
  code: string;
  details?: unknown;

  constructor(code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'NovelError';
    this.code = code;
    this.details = details;
  }
}

export function novelErrorPayload(error: unknown): { code: string; message: string; details?: unknown } {
  if (error instanceof NovelError) {
    return {
      code: error.code,
      message: error.message,
      ...(error.details === undefined ? {} : { details: error.details }),
    };
  }
  const code = typeof (error as any)?.code === 'string' ? (error as any).code : 'novel_error';
  return {
    code,
    message: error instanceof Error ? error.message : String(error),
    ...((error as any)?.details === undefined ? {} : { details: (error as any).details }),
  };
}
