import { spawn, type ChildProcess } from 'node:child_process';
import { errorDescription, type ProcessCleanupResult, type ProcessTree } from './process-tree.ts';
import { UnixProcessGroup } from './process-unix.ts';
import { WindowsProcessTree } from './process-windows.ts';

export const PROCESS_TERMINATE_GRACE_MS = 2000;
export const PROCESS_CLEANUP_CONFIRM_MS = 10000;

const ENV_ALLOWLIST = new Set([
  'PATH', 'HOME', 'USER', 'LOGNAME', 'SHELL', 'LANG', 'LC_ALL', 'LC_CTYPE',
  'TMPDIR', 'TEMP', 'TMP', 'XDG_CONFIG_HOME', 'XDG_CACHE_HOME', 'XDG_DATA_HOME',
  'HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'ALL_PROXY', 'SSL_CERT_FILE', 'SSH_AUTH_SOCK',
  'SYSTEMROOT', 'SYSTEMDRIVE', 'COMSPEC', 'PATHEXT', 'USERPROFILE', 'APPDATA',
  'LOCALAPPDATA', 'PROGRAMDATA', 'PROGRAMFILES', 'PROGRAMFILES(X86)', 'PROGRAMW6432',
]);

export function buildChildEnvironment(
  overrides: Record<string, string> = {},
  base: NodeJS.ProcessEnv = process.env,
): NodeJS.ProcessEnv {
  const environment: NodeJS.ProcessEnv = {};
  for (const [name, value] of Object.entries(base)) {
    if (value !== undefined && ENV_ALLOWLIST.has(name.toUpperCase())) environment[name] = value;
  }
  for (const [name, value] of Object.entries(overrides)) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new Error(`Invalid child environment variable: ${name}`);
    if (value.includes('\0')) throw new Error(`Child environment variable ${name} contains a NUL byte`);
    for (const existing of Object.keys(environment)) {
      if (existing.toUpperCase() === name.toUpperCase()) delete environment[existing];
    }
    environment[name] = value;
  }
  return environment;
}

interface CleanupOptions {
  terminateGraceMs?: number;
  cleanupConfirmMs?: number;
  pollIntervalMs?: number;
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function waitForCleanup(tree: ProcessTree, deadline: number, pollIntervalMs: number): Promise<boolean> {
  while (await tree.isAlive()) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) return false;
    await delay(Math.min(pollIntervalMs, remaining));
  }
  return true;
}

export async function cleanupProcessTree(tree: ProcessTree, options: CleanupOptions = {}): Promise<ProcessCleanupResult> {
  const terminateGraceMs = options.terminateGraceMs ?? PROCESS_TERMINATE_GRACE_MS;
  const cleanupConfirmMs = options.cleanupConfirmMs ?? PROCESS_CLEANUP_CONFIRM_MS;
  const pollIntervalMs = options.pollIntervalMs ?? 25;
  const diagnostics: string[] = [];
  let forced = false;
  if (!await tree.isAlive()) return { confirmed: true, forced, diagnostics };
  try {
    await tree.signal('SIGTERM');
  } catch (cause) {
    diagnostics.push(`${tree.description} SIGTERM: ${errorDescription(cause)}`);
  }
  if (await waitForCleanup(tree, Date.now() + terminateGraceMs, pollIntervalMs)) {
    return { confirmed: true, forced, diagnostics };
  }
  forced = true;
  try {
    await tree.signal('SIGKILL');
  } catch (cause) {
    diagnostics.push(`${tree.description} SIGKILL: ${errorDescription(cause)}`);
  }
  const confirmed = await waitForCleanup(tree, Date.now() + cleanupConfirmMs, pollIntervalMs);
  if (!confirmed) diagnostics.push(`${tree.description} cleanup was not confirmed within ${cleanupConfirmMs}ms`);
  return { confirmed, forced, diagnostics };
}

export interface ManagedProcessOptions extends CleanupOptions {
  executable: string;
  args: string[];
  cwd?: string;
  env?: Record<string, string>;
  baseEnv?: NodeJS.ProcessEnv;
  signal?: AbortSignal;
  platform?: NodeJS.Platform;
  tree?: ProcessTree;
}

export interface ManagedProcess {
  readonly child: ChildProcess;
  readonly pid: number;
  readonly processStartedAt: string;
  readonly ready: Promise<void>;
  readonly done: Promise<{ code: number | null; signal: NodeJS.Signals | null; error?: Error }>;
  readonly stdinFailed: Promise<Error>;
  stop(): Promise<ProcessCleanupResult>;
}

export function spawnManagedProcess(options: ManagedProcessOptions): ManagedProcess {
  if (!options.executable || options.executable.includes('\0')) throw new Error('A valid executable is required');
  if (options.args.some((argument) => argument.includes('\0'))) throw new Error('Process arguments cannot contain NUL bytes');
  if (options.signal?.aborted) throw new Error('Process launch was aborted');
  const platform = options.platform ?? process.platform;
  const child = spawn(options.executable, options.args, {
    cwd: options.cwd,
    env: buildChildEnvironment(options.env, options.baseEnv),
    shell: false,
    detached: platform !== 'win32',
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const pid = child.pid ?? -1;
  const processStartedAt = new Date().toISOString();
  const unavailableTree: ProcessTree = {
    description: 'unavailable-process',
    signal: () => undefined,
    isAlive: () => false,
  };
  const tree = options.tree ?? (pid > 0
    ? platform === 'win32' ? new WindowsProcessTree(pid) : new UnixProcessGroup(pid)
    : unavailableTree);
  let readyReject: (cause: Error) => void = () => undefined;
  const ready = new Promise<void>((resolve, reject) => {
    readyReject = reject;
    child.once('spawn', resolve);
  });
  const stdinFailed = new Promise<Error>((resolve) => {
    child.stdin!.on('error', (error) => {
      readyReject(error);
      resolve(error);
    });
  });
  const done = new Promise<{ code: number | null; signal: NodeJS.Signals | null; error?: Error }>((resolve) => {
    child.once('error', (error) => {
      readyReject(error);
      resolve({ code: null, signal: null, error });
    });
    child.once('close', (code, signal) => resolve({ code, signal }));
    void stdinFailed.then((error) => resolve({ code: null, signal: null, error }));
  });
  let stopping: Promise<ProcessCleanupResult> | null = null;
  const stop = () => {
    stopping ??= cleanupProcessTree(tree, options).catch((cause) => ({
      confirmed: false,
      forced: true,
      diagnostics: [`${tree.description}: ${errorDescription(cause)}`],
    }));
    return stopping;
  };
  const abort = () => { void stop(); };
  options.signal?.addEventListener('abort', abort, { once: true });
  void done.then(() => options.signal?.removeEventListener('abort', abort));
  return { child, pid, processStartedAt, ready, done, stdinFailed, stop };
}

export async function writeManagedStdin(managed: ManagedProcess, data: string | Uint8Array): Promise<void> {
  const stdin = managed.child.stdin!;
  if (stdin.destroyed || !stdin.writable) throw new Error('Managed process stdin is closed');
  const writing = new Promise<void>((resolve, reject) => {
    let accepted = false;
    const cleanup = () => {
      stdin.off('error', fail);
      stdin.off('close', closed);
      stdin.off('drain', complete);
    };
    const complete = () => { cleanup(); resolve(); };
    const fail = (cause: unknown) => { cleanup(); reject(cause instanceof Error ? cause : new Error(String(cause))); };
    const closed = () => fail(new Error('Managed process stdin closed during a write'));
    stdin.once('error', fail);
    stdin.once('close', closed);
    try {
      accepted = stdin.write(data, (cause) => {
        if (cause) fail(cause);
        else if (accepted) complete();
      });
      if (!accepted) stdin.once('drain', complete);
    } catch (cause) {
      fail(cause);
    }
  });
  await Promise.race([writing, managed.stdinFailed.then((cause) => { throw cause; })]);
}

export async function endManagedStdin(managed: ManagedProcess): Promise<void> {
  const stdin = managed.child.stdin!;
  if (stdin.writableEnded) return;
  if (stdin.destroyed || !stdin.writable) throw new Error('Managed process stdin is closed');
  const ending = new Promise<void>((resolve, reject) => {
    const cleanup = () => {
      stdin.off('error', fail);
      stdin.off('close', closed);
    };
    const complete = () => { cleanup(); resolve(); };
    const fail = (cause: unknown) => { cleanup(); reject(cause instanceof Error ? cause : new Error(String(cause))); };
    const closed = () => {
      if (stdin.writableEnded) complete();
      else fail(new Error('Managed process stdin closed before end completed'));
    };
    stdin.once('error', fail);
    stdin.once('close', closed);
    try { stdin.end(complete); } catch (cause) { fail(cause); }
  });
  await Promise.race([ending, managed.stdinFailed.then((cause) => { throw cause; })]);
}
