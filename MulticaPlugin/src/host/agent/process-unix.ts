import type { ProcessTree } from './process-tree.ts';

type Kill = (pid: number, signal: NodeJS.Signals | 0) => true;

export class UnixProcessGroup implements ProcessTree {
  readonly description = 'unix-process-group';
  private readonly pid: number;
  private readonly kill: Kill;

  constructor(pid: number, kill: Kill = process.kill.bind(process)) {
    if (!Number.isInteger(pid) || pid <= 0) throw new Error('A valid process-group leader PID is required');
    this.pid = pid;
    this.kill = kill;
  }

  signal(signal: NodeJS.Signals): void {
    try {
      this.kill(-this.pid, signal);
    } catch (cause) {
      if ((cause as NodeJS.ErrnoException).code === 'ESRCH') return;
      throw cause;
    }
  }

  isAlive(): boolean {
    try {
      this.kill(-this.pid, 0);
      return true;
    } catch (cause) {
      if ((cause as NodeJS.ErrnoException).code === 'ESRCH') return false;
      if ((cause as NodeJS.ErrnoException).code === 'EPERM') return true;
      throw cause;
    }
  }
}
