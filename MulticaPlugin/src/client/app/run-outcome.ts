import type { RunOutcome } from '../types.ts';
import type { MulticaLocaleRuntime } from './locale.ts';

export function runOutcomeMessage(locale: MulticaLocaleRuntime, outcome?: RunOutcome | null): string {
  if (!outcome) return locale.t('run.outcome.none.default');
  if ((outcome.status === 'blocked' || outcome.status === 'unavailable') && outcome.reason) {
    const key = `run.outcome.reason.${outcome.reason}`;
    if (locale.has(key)) return locale.t(key);
  }
  const key = `run.outcome.${outcome.status}`;
  return locale.has(key) ? locale.t(key) : locale.t('run.outcome.unavailable');
}

export function runOutcomeTone(outcome?: RunOutcome | null): 'info' | 'success' | 'warning' | 'error' {
  if (!outcome) return 'info';
  if (outcome.status === 'queued' || outcome.status === 'coalesced') return 'success';
  if (outcome.status === 'blocked') return 'warning';
  return 'error';
}
