import type { WxErrorCode, WxErrorEnvelope } from '../shared/contracts.ts';

export class WxError extends Error {
  readonly code: WxErrorCode;
  readonly details?: Record<string, unknown>;

  constructor(code: WxErrorCode, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = 'WxError';
    this.code = code;
    this.details = details;
  }

  toEnvelope(): WxErrorEnvelope {
    return this.details ? { code: this.code, message: this.message, details: this.details } : { code: this.code, message: this.message };
  }
}

export function toWxErrorEnvelope(cause: unknown): WxErrorEnvelope {
  if (cause instanceof WxError) return cause.toEnvelope();
  if (cause instanceof Error) {
    if (cause.name === 'AbortError') return { code: 'CANCELLED', message: 'Operation was cancelled' };
    if (cause.message.startsWith('UNKNOWN_THEME:')) return { code: 'UNKNOWN_THEME', message: cause.message };
    if (cause.message.startsWith('INVALID_THEME_PARAM:')) return { code: 'INVALID_THEME_PARAM', message: cause.message };
  }
  return {
    code: 'INTERNAL_ERROR',
    message: cause instanceof Error ? cause.message : 'Unexpected error',
  };
}
