import type { KbErrorCode, KbErrorEnvelope } from '../shared/contracts.ts';

export class KbError extends Error {
  readonly code: KbErrorCode;
  readonly details?: Record<string, unknown>;

  constructor(code: KbErrorCode, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = 'KbError';
    this.code = code;
    this.details = details;
  }

  toEnvelope(): KbErrorEnvelope {
    return this.details ? { code: this.code, message: this.message, details: this.details } : { code: this.code, message: this.message };
  }
}

export function toErrorEnvelope(cause: unknown): KbErrorEnvelope {
  if (cause instanceof KbError) return cause.toEnvelope();
  if (cause instanceof Error && cause.name === 'AbortError') {
    return { code: 'CANCELLED', message: 'Operation was cancelled' };
  }
  return {
    code: 'INTERNAL_ERROR',
    message: cause instanceof Error ? cause.message : 'Unexpected error',
  };
}
