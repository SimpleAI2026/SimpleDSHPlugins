import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { ActionDefinition } from '../routes/api.ts';

export interface UiIntentTarget {
  area: 'inbox' | 'issues' | 'team';
  teamSection?: 'agents' | 'runtimes' | 'squads' | 'members';
  workspaceId?: string;
  issueId?: string;
  runId?: string;
}

export interface UiIntent extends UiIntentTarget {
  seq: number;
  intentId: string;
}

interface ClientPresence {
  seenAt: number;
  mainSlotReady: boolean;
  layoutAvailable: boolean;
}

export class UiIntentService {
  private readonly clients = new Map<string, ClientPresence>();
  private pending: UiIntent | null = null;
  private sequence = 0;
  private readonly now: () => number;

  constructor(now: () => number = Date.now) {
    this.now = now;
  }

  heartbeat(clientId: string, input: { mainSlotReady: boolean; layoutAvailable: boolean; ackSeq?: number; ackIntentId?: string }) {
    if (this.pending && input.ackSeq === this.pending.seq && input.ackIntentId === this.pending.intentId) this.pending = null;
    this.clients.set(clientId, { seenAt: this.now(), mainSlotReady: input.mainSlotReady, layoutAvailable: input.layoutAvailable });
    return { clientReady: this.ready(), intent: this.pending };
  }

  request(target: UiIntentTarget) {
    if (!this.ready()) return { ok: false, clientReady: false, code: 'client_unavailable', message: 'No ready Multica Client is connected' };
    this.sequence += 1;
    this.pending = { ...target, seq: this.sequence, intentId: randomUUID() };
    return { ok: true, clientReady: true, ...this.pending, message: 'Multica UI intent is ready for consumption' };
  }

  matches(seq: number, intentId: string): boolean {
    return this.pending?.seq === seq && this.pending.intentId === intentId;
  }

  private ready(): boolean {
    const cutoff = this.now() - 15000;
    for (const [id, client] of this.clients) {
      if (client.seenAt < cutoff) this.clients.delete(id);
    }
    return [...this.clients.values()].some((client) => client.mainSlotReady && client.layoutAvailable);
  }

  action(): ActionDefinition {
    return {
      input: z.object({
        clientId: z.string().min(1).max(128),
        mainSlotReady: z.boolean(),
        layoutAvailable: z.boolean(),
        ackSeq: z.number().int().positive().optional(),
        ackIntentId: z.string().uuid().optional(),
      }).strict(),
      workspaceRequired: false,
      handle: (payload) => this.heartbeat(payload.clientId, payload),
    };
  }
}
