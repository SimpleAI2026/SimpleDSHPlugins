import { endManagedStdin, spawnManagedProcess, writeManagedStdin } from './process.ts';

export interface CommandResult {
  code: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  cleanupConfirmed: boolean;
}

export async function runCommand(options: {
  executable: string;
  args: string[];
  cwd?: string;
  env?: Record<string, string>;
  baseEnv?: NodeJS.ProcessEnv;
  timeoutMs?: number;
  maxOutputBytes?: number;
  stdin?: string;
}): Promise<CommandResult> {
  const managed = spawnManagedProcess({
    executable: options.executable,
    args: options.args,
    cwd: options.cwd,
    env: options.env,
    baseEnv: options.baseEnv,
  });
  let stdout = '';
  let stderr = '';
  const maxOutputBytes = options.maxOutputBytes ?? 65536;
  managed.child.stdout!.setEncoding('utf8');
  managed.child.stderr!.setEncoding('utf8');
  managed.child.stdout!.on('data', (chunk: string) => { stdout = `${stdout}${chunk}`.slice(-maxOutputBytes); });
  managed.child.stderr!.on('data', (chunk: string) => { stderr = `${stderr}${chunk}`.slice(-maxOutputBytes); });
  if (options.stdin === undefined) await endManagedStdin(managed);
  let timedOut = false;
  const cleanup: { pending: ReturnType<typeof managed.stop> | null } = { pending: null };
  const timer = setTimeout(() => {
    timedOut = true;
    cleanup.pending = managed.stop();
  }, options.timeoutMs ?? 5000);
  try {
    await managed.ready;
    if (options.stdin !== undefined) {
      await writeManagedStdin(managed, options.stdin);
      await endManagedStdin(managed);
    }
    const result = await managed.done;
    if (cleanup.pending) await cleanup.pending;
    return {
      code: result.code,
      stdout,
      stderr,
      timedOut,
      cleanupConfirmed: cleanup.pending ? (await cleanup.pending).confirmed : true,
    };
  } catch (cause) {
    return {
      code: null,
      stdout,
      stderr: `${stderr}${stderr ? '\n' : ''}${cause instanceof Error ? cause.message : String(cause)}`,
      timedOut,
      cleanupConfirmed: cleanup.pending ? (await cleanup.pending).confirmed : false,
    };
  } finally {
    clearTimeout(timer);
  }
}
