import { chmodSync, mkdirSync, realpathSync } from 'node:fs';
import path from 'node:path';
import type { Context } from '@deepseek-ai/cordis';
import { assertValidConfig, resolveStateDir, type MulticaConfig } from './config.ts';

export interface HostLifecycle {
  readonly stateDir: string;
  isActive(): boolean;
  dispose(): Promise<void>;
}

const STATE_SUBDIRECTORIES = ['attachments', 'run-logs', 'worktrees', 'bridge', 'backups'];

export function prepareStateDirectory(config: MulticaConfig): string {
  const stateDir = resolveStateDir(config);
  mkdirSync(stateDir, { recursive: true, mode: 0o700 });
  chmodSync(stateDir, 0o700);
  for (const name of STATE_SUBDIRECTORIES) {
    mkdirSync(path.join(stateDir, name), { recursive: true, mode: 0o700 });
  }
  return realpathSync(stateDir);
}

export function createHostLifecycle(ctx: Context, config: MulticaConfig): HostLifecycle {
  assertValidConfig(config);
  let active = false;
  let stateDir = '';
  ctx.effect(() => {
    stateDir = prepareStateDirectory(config);
    active = true;
    return () => {
      active = false;
    };
  }, 'multica: state lifecycle');
  return {
    get stateDir() {
      return stateDir;
    },
    isActive: () => active,
    dispose: async () => {
      active = false;
    },
  };
}
