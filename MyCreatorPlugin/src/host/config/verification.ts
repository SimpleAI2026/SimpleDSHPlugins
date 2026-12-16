import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Connection verification records live beside, but separate from, the channel
 * configuration. They contain only channel ids so probing never writes secrets
 * or default bindings back into the profile config.
 */
export interface ConnectionVerificationStore {
  readonly path: string;
  isVerified(channelId: string): boolean;
  markVerified(channelId: string): boolean;
  prune(eligibleChannelIds: Iterable<string>): void;
  listVerified(): string[];
}

interface StoredVerification {
  version?: number;
  channels?: Record<string, unknown>;
}

function readVerifiedIds(path: string): Set<string> {
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as StoredVerification;
    const channels = parsed && typeof parsed === 'object' && parsed.channels && typeof parsed.channels === 'object'
      ? parsed.channels
      : {};
    return new Set(
      Object.entries(channels)
        .filter(([id, value]) => id.trim() !== '' && value === true)
        .map(([id]) => id.trim()),
    );
  } catch {
    return new Set();
  }
}

export function createConnectionVerificationStore(stateDir: string): ConnectionVerificationStore {
  const path = join(stateDir, 'verified.json');
  let ids = readVerifiedIds(path);

  function write(): boolean {
    try {
      mkdirSync(stateDir, { recursive: true, mode: 0o700 });
      const channels = Object.fromEntries([...ids].sort().map((id) => [id, true]));
      writeFileSync(path, `${JSON.stringify({ version: 1, channels }, null, 2)}\n`, { mode: 0o600 });
      return true;
    } catch {
      return false;
    }
  }

  return {
    path,
    isVerified(channelId: string): boolean {
      const id = String(channelId || '').trim();
      return id !== '' && ids.has(id);
    },
    markVerified(channelId: string): boolean {
      const id = String(channelId || '').trim();
      if (id === '') return false;
      if (!ids.has(id)) {
        ids.add(id);
        if (!write()) {
          ids.delete(id);
          return false;
        }
        return true;
      }
      return true;
    },
    prune(eligibleChannelIds: Iterable<string>): void {
      const eligible = new Set([...eligibleChannelIds].map((id) => String(id || '').trim()).filter(Boolean));
      const kept = new Set([...ids].filter((id) => eligible.has(id)));
      if (kept.size === ids.size) return;
      ids = kept;
      write();
    },
    listVerified(): string[] {
      return [...ids].sort();
    },
  };
}
