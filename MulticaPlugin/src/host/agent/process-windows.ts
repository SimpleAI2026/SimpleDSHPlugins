import { spawn } from 'node:child_process';
import type { ProcessTree } from './process-tree.ts';

interface CommandResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

export type WindowsCommandRunner = (executable: string, args: string[]) => Promise<CommandResult>;

function runCommand(executable: string, args: string[]): Promise<CommandResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, { shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`${executable} timed out while terminating the process tree`));
    }, 5000);
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => { stdout = `${stdout}${chunk}`.slice(-8192); });
    child.stderr.on('data', (chunk: string) => { stderr = `${stderr}${chunk}`.slice(-8192); });
    child.once('error', (cause) => {
      clearTimeout(timer);
      reject(cause);
    });
    child.once('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
  });
}

export class WindowsProcessTree implements ProcessTree {
  readonly description = 'windows-taskkill-tree';
  private readonly pid: number;
  private readonly run: WindowsCommandRunner;
  private confirmed = false;

  constructor(pid: number, run: WindowsCommandRunner = runCommand) {
    if (!Number.isInteger(pid) || pid <= 0) throw new Error('A valid process-tree root PID is required');
    this.pid = pid;
    this.run = run;
  }

  async signal(): Promise<void> {
    const result = await this.run('taskkill', ['/PID', String(this.pid), '/T', '/F']);
    if (result.code === 0) {
      this.confirmed = true;
      return;
    }
    const detail = result.stderr.trim() || result.stdout.trim() || `exit code ${result.code ?? 'unknown'}`;
    throw new Error(`taskkill could not confirm process-tree cleanup: ${detail}`);
  }

  isAlive(): boolean {
    return !this.confirmed;
  }
}
