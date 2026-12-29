import type { RunView } from '../modules/run/repository.ts';
import { endManagedStdin, spawnManagedProcess } from './process.ts';

export type ProcessInspectionState = 'alive' | 'dead' | 'mismatch' | 'unknown';

export interface ProcessInspection {
  state: ProcessInspectionState;
  detail: string;
}

export interface ProcessInspector {
  inspect(run: RunView): Promise<ProcessInspection>;
}

export async function captureProcessFingerprint(pid: number): Promise<string | null> {
  if (process.platform === 'win32' || !Number.isInteger(pid) || pid <= 0) return null;
  const managed = spawnManagedProcess({
    executable: 'ps',
    args: ['-p', String(pid), '-o', 'lstart=', '-o', 'comm='],
    // Hosts with different TZ settings must read the same start time for the same process.
    env: { LC_ALL: 'C', TZ: 'UTC' },
    terminateGraceMs: 100,
    cleanupConfirmMs: 1000,
  });
  let stdout = '';
  let stderr = '';
  managed.child.stdout!.setEncoding('utf8');
  managed.child.stderr!.setEncoding('utf8');
  managed.child.stdout!.on('data', (chunk: string) => { stdout = `${stdout}${chunk}`.slice(-8192); });
  managed.child.stderr!.on('data', (chunk: string) => { stderr = `${stderr}${chunk}`.slice(-8192); });
  await endManagedStdin(managed);
  await managed.ready;
  const result = await managed.done;
  if (result.code !== 0) return null;
  const line = stdout.trim();
  const match = line.match(/^(\S+\s+\S+\s+\d+\s+\d{2}:\d{2}:\d{2}\s+\d{4})\s+(.+)$/);
  if (!match) throw new Error(`Unable to parse process fingerprint: ${stderr.trim() || 'invalid ps output'}`);
  const startedAtMs = Date.parse(`${match[1]!} UTC`);
  if (!Number.isFinite(startedAtMs)) throw new Error('Invalid process start time');
  return JSON.stringify({ pid, startedAt: new Date(startedAtMs).toISOString(), command: match[2] });
}

type Kill = (pid: number, signal: NodeJS.Signals | 0) => true;

export class LocalProcessInspector {
  private readonly capture: (pid: number) => Promise<string | null>;
  private readonly kill: Kill;

  constructor(options: { capture?: (pid: number) => Promise<string | null>; kill?: Kill } = {}) {
    this.capture = options.capture ?? captureProcessFingerprint;
    this.kill = options.kill ?? process.kill.bind(process);
  }

  private signalAlive(pid: number): boolean | null {
    try {
      this.kill(pid, 0);
      return true;
    } catch (cause) {
      const code = (cause as NodeJS.ErrnoException).code;
      if (code === 'ESRCH') return false;
      if (code === 'EPERM') return true;
      return null;
    }
  }

  async inspect(run: RunView): Promise<ProcessInspection> {
    if (!run.pid) return { state: 'unknown', detail: 'Run has no persisted process ID' };
    const alive = this.signalAlive(process.platform === 'win32' ? run.pid : -run.pid);
    if (alive === false) return { state: 'dead', detail: 'The managed process tree is no longer present' };
    if (alive === null) return { state: 'unknown', detail: 'The managed process tree could not be checked' };
    if (!run.processFingerprint) return { state: 'unknown', detail: 'Run has no persisted process start fingerprint' };
    let current: string | null;
    try {
      current = await this.capture(run.pid);
    } catch (cause) {
      return { state: 'unknown', detail: cause instanceof Error ? cause.message : String(cause) };
    }
    if (!current) {
      return process.platform === 'win32'
        ? { state: 'unknown', detail: 'Windows process start fingerprinting is unavailable' }
        : { state: 'alive', detail: 'The process group still has descendants after the leader exited' };
    }
    if (current !== run.processFingerprint) return { state: 'mismatch', detail: 'The persisted PID now has a different start fingerprint' };
    return { state: 'alive', detail: 'PID and process start fingerprint match' };
  }
}
