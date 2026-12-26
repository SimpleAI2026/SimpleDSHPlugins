import type { UiIntent } from '../../host/tools/ui-intents.ts';
import type { HostCall } from '../types.ts';

interface UiIntentControllerOptions {
  call: HostCall;
  clientId: string;
  layoutAvailable: boolean;
  onIntent: (intent: UiIntent) => void;
}

export function createUiIntentController({ call, clientId, layoutAvailable, onIntent }: UiIntentControllerOptions) {
  let ready = false;
  let stopped = false;
  let generation = 0;
  let timer: number | ReturnType<typeof setInterval> | null = null;
  let inFlight: Promise<void> | null = null;
  let pending: UiIntent | null = null;
  const consumed = new Set<string>();
  const acknowledged = new Set<string>();

  async function heartbeat(ack?: { seq: number; intentId: string }): Promise<void> {
    if (stopped || !ready) return;
    if (inFlight) return inFlight;
    const requestGeneration = generation;
    let next: Promise<void> | null = null;
    next = (async () => {
      try {
        const response = await call<{ intent: UiIntent | null }>('ui.heartbeat', {
          clientId,
          mainSlotReady: ready,
          layoutAvailable,
          ...(ack ? { ackSeq: ack.seq, ackIntentId: ack.intentId } : {}),
        });
        if (stopped || requestGeneration !== generation) return;
        if (response.intent) {
          pending = response.intent;
          await consume(response.intent);
        }
      } catch {
        return;
      } finally {
        if (inFlight === next) inFlight = null;
      }
    })();
    inFlight = next;
    return next;
  }

  async function consume(intent: UiIntent): Promise<void> {
    if (stopped) return;
    const key = `${intent.seq}:${intent.intentId}`;
    if (acknowledged.has(key)) return;
    if (!consumed.has(key)) {
      consumed.add(key);
      if (consumed.size > 100) consumed.delete(consumed.values().next().value!);
      onIntent(intent);
    }
    if (stopped) return;
    try {
      await call('ui.heartbeat', {
        clientId,
        mainSlotReady: ready,
        layoutAvailable,
        ackSeq: intent.seq,
        ackIntentId: intent.intentId,
      });
      if (!stopped) acknowledged.add(key);
    } catch {
      return;
    }
  }

  return {
    start() {
      if (ready) return;
      generation += 1;
      ready = true;
      stopped = false;
      void heartbeat();
      timer = typeof window === 'undefined'
        ? globalThis.setInterval(() => void heartbeat(), 2000)
        : window.setInterval(() => void heartbeat(), 2000);
    },
    stop() {
      stopped = true;
      ready = false;
      generation += 1;
      inFlight = null;
      pending = null;
      if (timer) {
        if (typeof window === 'undefined') globalThis.clearInterval(timer);
        else window.clearInterval(timer);
      }
      timer = null;
    },
    heartbeat,
    handleMetadata(metadata: unknown) {
      if (stopped || !pending || !metadata || typeof metadata !== 'object') return;
      const value = metadata as { uiAction?: unknown; ok?: unknown; seq?: unknown; intentId?: unknown };
      if (value.uiAction !== 'open' || value.ok !== true) return;
      if (value.seq === pending.seq && value.intentId === pending.intentId) void consume(pending);
    },
  };
}
