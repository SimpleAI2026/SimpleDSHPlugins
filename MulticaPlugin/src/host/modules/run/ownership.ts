import { randomUUID } from 'node:crypto';
import { captureProcessFingerprint } from '../../agent/process-inspector.ts';
import type { HostDatabase } from '../../db/transaction.ts';

/** `none`: claimed before ownership was recorded. `dead`: the owner is confirmed gone. */
export type OwnerState = 'none' | 'self' | 'alive' | 'dead';

export const HEARTBEAT_INTERVAL_MS = 15000;

interface OwnershipOptions {
  pid?: number;
  capture?: (pid: number) => Promise<string | null>;
}

/**
 * Identifies the Host process that claims Runs, so that another Host sharing the state directory never
 * settles work that is still running. Silence is not evidence of death: only a missing process is.
 */
export class HostOwnership {
  readonly instanceId = randomUUID();
  private readonly host: HostDatabase;
  private readonly pid: number;
  private readonly capture: (pid: number) => Promise<string | null>;

  constructor(host: HostDatabase, options: OwnershipOptions = {}) {
    this.host = host;
    this.pid = options.pid ?? process.pid;
    this.capture = options.capture ?? captureProcessFingerprint;
  }

  /** The record is written synchronously, before the first claim; the fingerprint follows. */
  register(): Promise<void> {
    const now = new Date().toISOString();
    this.host.db.prepare('INSERT INTO host_instances (id,pid,fingerprint,started_at,heartbeat_at) VALUES (?,?,NULL,?,?)')
      .run(this.instanceId, this.pid, now, now);
    return this.capture(this.pid).catch(() => null).then((fingerprint) => {
      if (fingerprint) this.host.db.prepare('UPDATE host_instances SET fingerprint=? WHERE id=?').run(fingerprint, this.instanceId);
    });
  }

  async heartbeat(): Promise<void> {
    await this.host.write((db) => db.prepare('UPDATE host_instances SET heartbeat_at=? WHERE id=?').run(new Date().toISOString(), this.instanceId));
  }

  async stateOf(ownerInstanceId: string | null | undefined): Promise<OwnerState> {
    if (!ownerInstanceId) return 'none';
    if (ownerInstanceId === this.instanceId) return 'self';
    const owner = this.host.db.prepare('SELECT pid,fingerprint FROM host_instances WHERE id=?').get(ownerInstanceId) as { pid: number; fingerprint: string | null } | undefined;
    if (!owner) return 'dead';
    try {
      process.kill(owner.pid, 0);
    } catch (cause) {
      if ((cause as NodeJS.ErrnoException).code === 'ESRCH') return 'dead';
    }
    if (!owner.fingerprint) return 'alive';
    const current = await this.capture(owner.pid).catch(() => null);
    return current && current !== owner.fingerprint ? 'dead' : 'alive';
  }

  private activeRunCount(instanceId: string): number {
    return Number((this.host.db.prepare(`SELECT count(*) AS count FROM runs WHERE owner_instance_id=? AND status IN ('dispatched','running')`)
      .get(instanceId) as { count: number }).count);
  }

  /** Removes this Host's record on shutdown. Kept while it still owns active Runs. */
  unregister(): boolean {
    if (this.activeRunCount(this.instanceId) > 0) return false;
    this.host.db.prepare('DELETE FROM host_instances WHERE id=?').run(this.instanceId);
    return true;
  }

  async prune(): Promise<void> {
    const others = this.host.db.prepare('SELECT id FROM host_instances WHERE id<>?').all(this.instanceId) as Array<{ id: string }>;
    for (const { id } of others) {
      if (await this.stateOf(id) !== 'dead' || this.activeRunCount(id) > 0) continue;
      await this.host.write((db) => db.prepare('DELETE FROM host_instances WHERE id=?').run(id));
    }
  }
}
