import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export function bridgeCommandPath(stateDir: string, platform: NodeJS.Platform = process.platform): string {
  return path.join(stateDir, 'bin', platform === 'win32' ? 'dsh-multica-bridge.cmd' : 'dsh-multica-bridge');
}

function posixQuote(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`;
}

/**
 * Writes a launcher for the bundled bridge CLI under the plugin state directory.
 * Runs outside the user's PATH: the managed child only needs its existing bridge env.
 */
export function ensureBridgeCommand(options: { stateDir: string; cliPath: string; execPath?: string; platform?: NodeJS.Platform }): string {
  const platform = options.platform ?? process.platform;
  const target = bridgeCommandPath(options.stateDir, platform);
  const executable = options.execPath ?? process.execPath;
  mkdirSync(path.dirname(target), { recursive: true });
  if (platform === 'win32') {
    const script = `@echo off\r\nset "ELECTRON_RUN_AS_NODE=1"\r\n"${executable.replaceAll('"', '""')}" "${options.cliPath.replaceAll('"', '""')}" %*\r\n`;
    writeFileSync(target, script, { encoding: 'utf8' });
  } else {
    const script = `#!/bin/sh\nELECTRON_RUN_AS_NODE=1 exec ${posixQuote(executable)} ${posixQuote(options.cliPath)} "$@"\n`;
    writeFileSync(target, script, { encoding: 'utf8', mode: 0o755 });
    chmodSync(target, 0o755);
  }
  return target;
}
