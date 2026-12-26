import { readdirSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';

export function pruneRawLogs(stateDir: string, retentionDays: number, activeRunIds: ReadonlySet<string>, now = Date.now()): number {
  const directory = path.join(stateDir, 'run-logs');
  let entries: string[];
  try {
    entries = readdirSync(directory);
  } catch {
    return 0;
  }
  const cutoff = now - retentionDays * 24 * 60 * 60 * 1000;
  let removed = 0;
  for (const entry of entries) {
    if (!entry.endsWith('.jsonl')) continue;
    const runId = entry.slice(0, -'.jsonl'.length);
    if (activeRunIds.has(runId)) continue;
    const target = path.join(directory, entry);
    if (!statSync(target).isFile() || statSync(target).mtimeMs >= cutoff) continue;
    rmSync(target, { force: true });
    removed += 1;
  }
  return removed;
}

