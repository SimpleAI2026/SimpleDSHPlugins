export interface ProcessTree {
  readonly description: string;
  signal(signal: NodeJS.Signals): void | Promise<void>;
  isAlive(): boolean | Promise<boolean>;
}

export interface ProcessCleanupResult {
  confirmed: boolean;
  forced: boolean;
  diagnostics: string[];
}

export function errorDescription(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}
