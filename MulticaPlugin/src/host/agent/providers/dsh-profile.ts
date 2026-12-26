import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { runCommand, type CommandResult } from '../command.ts';
import { sanitizeAcpDiagnostic } from './acp-client.ts';
import { DSH_PROFILE_NAME, DSH_PROTOCOL_VERSION } from './dsh-protocol.ts';

export const DSH_RUNTIME_PACKAGE = '@multica-ai/dsh-runtime';
export const DSH_LEGACY_RUNTIME_PACKAGE = 'dsh-profile-multica';
export const DSH_BASE_BUNDLE = '@deepseek-ai/dsh-base';

export type DshProbeVerdict = 'ok' | 'needs-migration' | 'missing-profile' | 'incompatible' | 'unavailable';

export interface DshProbeClassification {
  verdict: DshProbeVerdict;
  detail: string;
  repairSummary?: string;
}

export interface DshProfileManifestState {
  manifestPath: string;
  manifestExists: boolean;
  present: boolean;
  needsMigration: boolean;
  detail?: string;
}

function isDir(candidate: string): boolean {
  try { return statSync(candidate).isDirectory(); } catch { return false; }
}

function isExecutableFile(candidate: string): boolean {
  try { return statSync(candidate).isFile() && (process.platform === 'win32' || (statSync(candidate).mode & 0o111) !== 0); } catch { return false; }
}

export function resolveDshHome(options: { dshHome?: string; env?: NodeJS.ProcessEnv } = {}): string {
  const env = options.env ?? process.env;
  const explicit = options.dshHome?.trim() || env.DSH_HOME?.trim();
  if (explicit) return path.resolve(explicit);
  const home = env.HOME?.trim() || env.USERPROFILE?.trim() || homedir();
  return path.resolve(home, '.dsh');
}

export function dshProfileManifestPath(dshHome: string): string {
  return path.join(dshHome, 'profiles', DSH_PROFILE_NAME, 'package.json');
}

function namesRuntime(manifest: Record<string, unknown>): boolean {
  const dsh = manifest.dsh && typeof manifest.dsh === 'object' ? manifest.dsh as Record<string, unknown> : {};
  const profile = dsh.profile && typeof dsh.profile === 'object' ? dsh.profile as Record<string, unknown> : {};
  const bundles = Array.isArray(profile.bundles) ? profile.bundles.filter((item): item is string => typeof item === 'string') : [];
  if (bundles.includes(DSH_LEGACY_RUNTIME_PACKAGE)) return false;
  return bundles.includes(DSH_RUNTIME_PACKAGE);
}

export function inspectDshProfileManifest(dshHome: string): DshProfileManifestState {
  const manifestPath = dshProfileManifestPath(dshHome);
  let raw: string;
  try {
    raw = readFileSync(manifestPath, 'utf8');
  } catch (cause) {
    if ((cause as NodeJS.ErrnoException).code === 'ENOENT') {
      return { manifestPath, manifestExists: false, present: false, needsMigration: false };
    }
    return { manifestPath, manifestExists: true, present: true, needsMigration: false, detail: 'profile manifest is not readable and will not be overwritten' };
  }
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch {
    return { manifestPath, manifestExists: true, present: true, needsMigration: false, detail: 'profile manifest is not valid JSON and will not be overwritten' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { manifestPath, manifestExists: true, present: true, needsMigration: false, detail: 'profile manifest is not an object and will not be overwritten' };
  }
  const manifest = parsed as Record<string, unknown>;
  if (namesRuntime(manifest)) return { manifestPath, manifestExists: true, present: true, needsMigration: false };
  const dependencies = manifest.dependencies && typeof manifest.dependencies === 'object' && !Array.isArray(manifest.dependencies)
    ? Object.keys(manifest.dependencies as Record<string, unknown>) : [];
  const dsh = manifest.dsh && typeof manifest.dsh === 'object' ? manifest.dsh as Record<string, unknown> : {};
  const profile = dsh.profile && typeof dsh.profile === 'object' ? dsh.profile as Record<string, unknown> : {};
  const bundles = Array.isArray(profile.bundles) ? profile.bundles.filter((item): item is string => typeof item === 'string') : [];
  const nonBaseBundles = bundles.filter((bundle) => bundle !== DSH_BASE_BUNDLE);
  const needsMigration = dependencies.length > 0 || nonBaseBundles.length > 0;
  return { manifestPath, manifestExists: true, present: false, needsMigration };
}

function dshAppDataDirs(env: NodeJS.ProcessEnv, platform: NodeJS.Platform, home: string): string[] {
  if (platform === 'darwin') {
    if (!home) return [];
    return [
      path.join(home, 'Library', 'Application Support', 'DSH Desktop'),
      path.join(home, 'Library', 'Application Support', 'DeepSeek Harness'),
    ];
  }
  if (platform === 'win32') {
    const base = env.APPDATA?.trim() || (home ? path.join(home, 'AppData', 'Roaming') : '');
    return base ? [path.join(base, 'DSH Desktop'), path.join(base, 'DeepSeek Harness')] : [];
  }
  return [];
}

function listBinDirsUnder(root: string): Array<{ dir: string; mtimeMs: number }> {
  const out: Array<{ dir: string; mtimeMs: number }> = [];
  let entries: string[] = [];
  try { entries = readdirSync(root); } catch { return out; }
  for (const entry of entries) {
    if (entry === 'bin') continue;
    const candidate = path.join(root, entry);
    const bin = path.join(candidate, 'bin');
    if (isDir(bin)) {
      let mtimeMs = 0;
      try { mtimeMs = statSync(candidate).mtimeMs; } catch { /* ignore */ }
      out.push({ dir: bin, mtimeMs });
    }
  }
  if (isDir(path.join(root, 'bin'))) out.push({ dir: path.join(root, 'bin'), mtimeMs: 0 });
  out.sort((a, b) => b.mtimeMs - a.mtimeMs || b.dir.localeCompare(a.dir));
  return out;
}

function dshShimCandidates(appData: string, names: string[]): string[] {
  const tiers: Array<{ dir: string; profiled: boolean }> = [
    { dir: path.join(appData, 'host-commands'), profiled: true },
    { dir: path.join(appData, 'cli'), profiled: false },
  ];
  const paths: string[] = [];
  for (const tier of tiers) {
    const roots: string[] = [];
    if (tier.profiled) {
      try {
        for (const entry of readdirSync(tier.dir)) {
          const generations = path.join(tier.dir, entry, 'generations');
          if (isDir(generations)) roots.push(generations);
        }
      } catch { /* missing tier */ }
    } else roots.push(tier.dir);
    const dirs = roots.flatMap((root) => listBinDirsUnder(root)).sort((a, b) => b.mtimeMs - a.mtimeMs || b.dir.localeCompare(a.dir));
    for (const { dir } of dirs) {
      for (const name of names) paths.push(path.join(dir, name));
    }
  }
  return paths;
}

export function dshExecutableCandidates(options: { env?: NodeJS.ProcessEnv; platform?: NodeJS.Platform; home?: string } = {}): string[] {
  const env = options.env ?? process.env;
  const platform = options.platform ?? process.platform;
  const home = options.home ?? env.HOME?.trim() ?? env.USERPROFILE?.trim() ?? homedir();
  const names = platform === 'win32' ? ['dsh.exe', 'dsh.cmd', 'dsh.bat'] : ['dsh'];
  const candidates: string[] = [];
  for (const appData of dshAppDataDirs(env, platform, home)) candidates.push(...dshShimCandidates(appData, names));
  if (platform === 'darwin') {
    for (const appName of ['DeepSeek Harness.app', 'DSH Desktop.app']) {
      const roots = [path.join('/Applications', appName)];
      if (home) roots.push(path.join(home, 'Applications', appName));
      for (const appRoot of roots) {
        candidates.push(path.join(appRoot, 'Contents', 'Resources', 'runtime', 'cli', 'bin', 'dsh'));
        candidates.push(path.join(appRoot, 'Contents', 'Resources', 'app.asar.unpacked', 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js'));
      }
    }
  }
  return candidates;
}

export function findDshExecutableOnDisk(options: { env?: NodeJS.ProcessEnv; platform?: NodeJS.Platform; home?: string } = {}): string | null {
  for (const candidate of dshExecutableCandidates(options)) {
    if (isExecutableFile(candidate)) return candidate;
  }
  return null;
}

export function dshPluginPathDirs(env: NodeJS.ProcessEnv, platform: NodeJS.Platform = process.platform, home: string = env.HOME ?? homedir()): string[] {
  const override = env.MULTICA_DSH_PLUGIN_PATH?.trim();
  if (override) return isDir(override) ? [override] : [];
  const dirs: string[] = [];
  for (const appData of dshAppDataDirs(env, platform, home)) {
    const root = path.join(appData, 'runtime-commands');
    for (const { dir } of listBinDirsUnder(path.join(root, 'generations'))) dirs.push(dir);
    for (const { dir } of listBinDirsUnder(root)) dirs.push(dir);
  }
  return [...new Set(dirs)];
}

export function dshPluginEnvironment(env: NodeJS.ProcessEnv, platform: NodeJS.Platform = process.platform): Record<string, string> {
  const dirs = dshPluginPathDirs(env, platform);
  if (!dirs.length) return {};
  const existingKey = Object.keys(env).find((key) => key.toLowerCase() === 'path') ?? 'PATH';
  const existing = env[existingKey] ?? '';
  return { [existingKey]: `${dirs.join(path.delimiter)}${existing ? `${path.delimiter}${existing}` : ''}` };
}

export function sanitizeDshDiagnostic(raw: string, secrets: Iterable<string> = [], maxLength = 2000): string {
  return sanitizeAcpDiagnostic(raw.replace(/\0/g, ''), secrets, maxLength);
}

const BRIDGE_COMPATIBILITY_RE = /^dsh(?:\.exe)?: skipping profile bundle "@multica-ai\/dsh-runtime": Error: Plugin (@multica-ai\/dsh-runtime)@([0-9][0-9A-Za-z.+-]{0,79}) is incompatible with dsh ([0-9][0-9A-Za-z.+-]{0,79}): requirements /;
const CORE_COMPATIBILITY_RE = /^[^\r\n]*: disabling profile plugin [^\r\n]+: Plugin (@deepseek-ai\/dsh-(?:agent|session|tools|llm))@([0-9][0-9A-Za-z.+-]{0,79}) is incompatible with dsh ([0-9][0-9A-Za-z.+-]{0,79}): requirements /;

export function parseDshProbeFrame(stdout: string): { v?: number; type: string; runtime: string; protocol_version?: number } | null {
  for (const line of stdout.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const parsed = JSON.parse(line) as Record<string, unknown>;
      if (parsed && parsed.type === 'probe' && typeof parsed.runtime === 'string' && parsed.runtime) {
        return parsed as { v?: number; type: string; runtime: string; protocol_version?: number };
      }
    } catch { /* skip non-JSON diagnostic lines */ }
  }
  return null;
}

export async function classifyDshProfile(options: {
  executable: string;
  dshHome: string;
  baseEnv?: NodeJS.ProcessEnv;
  run?: typeof runCommand;
  timeoutMs?: number;
}): Promise<DshProbeClassification> {
  const manifest = inspectDshProfileManifest(options.dshHome);
  if (manifest.needsMigration) {
    return {
      verdict: 'needs-migration',
      detail: `multica profile has an existing bridge configuration that needs manual repair (${manifest.manifestPath}); refusing to overwrite it`,
      repairSummary: `Back up and inspect ${manifest.manifestPath}, align the Multica runtime bridge with the installed DSH version, then rerun dsh --profile multica --probe.`,
    };
  }
  if (!manifest.present) {
    return {
      verdict: 'missing-profile',
      detail: `multica profile does not load ${DSH_RUNTIME_PACKAGE} (${manifest.manifestPath}); install an explicit reviewed bundle to enable the DeepSeek runtime`,
    };
  }

  const run = options.run ?? runCommand;
  const result: CommandResult = await run({
    executable: options.executable,
    args: ['--profile', DSH_PROFILE_NAME, '--probe'],
    baseEnv: options.baseEnv,
    env: { DSH_HOME: options.dshHome },
    timeoutMs: options.timeoutMs ?? 15000,
    maxOutputBytes: 262144,
  });
  const frame = parseDshProbeFrame(result.stdout);
  if (frame) {
    if (frame.v === DSH_PROTOCOL_VERSION && frame.runtime === 'dsh' && frame.protocol_version === DSH_PROTOCOL_VERSION) {
      return { verdict: 'ok', detail: 'multica runtime profile answered the expected protocol version' };
    }
    return {
      verdict: 'incompatible',
      detail: `multica profile answered with an incompatible protocol version (v=${String(frame.v)}, runtime=${frame.runtime}, protocol_version=${String(frame.protocol_version)})`,
      repairSummary: `Back up and inspect ${manifest.manifestPath} and install a bridge compatible with DSH stdio protocol ${DSH_PROTOCOL_VERSION}.`,
    };
  }

  const after = inspectDshProfileManifest(options.dshHome);
  if (!after.present) {
    return { verdict: 'missing-profile', detail: 'multica profile manifest disappeared during probe' };
  }
  const detail = sanitizeDshDiagnostic([
    result.timedOut ? 'probe timed out' : result.code !== 0 ? `probe exited with code ${String(result.code)}` : '',
    result.stdout.trim() ? `stdout: ${result.stdout.trim()}` : '',
    result.stderr.trim() ? `stderr: ${result.stderr.trim()}` : '',
  ].filter(Boolean).join(' ') || 'probe exited without a protocol frame', Object.values(options.baseEnv ?? process.env).filter((value): value is string => typeof value === 'string'));

  if (!result.timedOut) {
    for (const line of result.stderr.split(/\r?\n/)) {
      const trimmed = line.trim();
      const bridgeMatch = BRIDGE_COMPATIBILITY_RE.exec(trimmed);
      if (bridgeMatch) {
        return {
          verdict: 'needs-migration',
          detail: `${bridgeMatch[1]}@${bridgeMatch[2]} is incompatible with DSH ${bridgeMatch[3]}`,
          repairSummary: `Back up and inspect ${manifest.manifestPath}, update the Multica bridge to a build compatible with the installed DSH, and rerun dsh --profile multica --probe.`,
        };
      }
      const coreMatch = CORE_COMPATIBILITY_RE.exec(trimmed);
      if (coreMatch) {
        return {
          verdict: 'needs-migration',
          detail: `${coreMatch[1]}@${coreMatch[2]} is incompatible with DSH ${coreMatch[3]}`,
          repairSummary: `Back up and inspect ${manifest.manifestPath} to align profile-local DSH core dependencies with the application packages, retain required independent plugins, and rerun dsh --profile multica --probe.`,
        };
      }
    }
  }
  return { verdict: 'unavailable', detail: detail || 'profile probe failed transiently' };
}

const NPM_SPEC_RE = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*(?:@[a-zA-Z0-9._~^>=<+-]+(?:\|[a-zA-Z0-9._~^>=<+-]+)?)?$/;

export function validateDshBundleSource(source: unknown): { ok: true; value: string; kind: 'npm' | 'path' } | { ok: false; reason: string } {
  if (typeof source !== 'string') return { ok: false, reason: 'bundle source must be a string' };
  if (!source.trim()) return { ok: false, reason: 'bundle source is empty' };
  const value = source.trim();
  if (value.length > 512) return { ok: false, reason: 'bundle source exceeds 512 characters' };
  if (value.startsWith('-')) return { ok: false, reason: 'bundle source must not start with - (option injection)' };
  if (/[\0\r\n;`|&><$()]/.test(value)) return { ok: false, reason: 'bundle source contains disallowed shell or control characters' };
  if (value.includes(',')) return { ok: false, reason: 'only a single bundle source per install is accepted' };
  if (path.isAbsolute(value)) {
    if (!existsSync(value)) return { ok: false, reason: 'local bundle path does not exist' };
    return { ok: true, value, kind: 'path' };
  }
  if (NPM_SPEC_RE.test(value)) return { ok: true, value, kind: 'npm' };
  return { ok: false, reason: 'bundle source must be an npm package spec or an absolute local bundle path' };
}

export interface DshProfileInstallResult {
  attempted: boolean;
  installed: boolean;
  status: 'installed' | 'refused' | 'failed';
  reason: string;
}

export async function installDshProfile(options: {
  dshPath: string;
  source?: string;
  confirm: boolean;
  dshHome: string;
  baseEnv?: NodeJS.ProcessEnv;
  run?: typeof runCommand;
  timeoutMs?: number;
}): Promise<DshProfileInstallResult> {
  if (options.confirm !== true) {
    return { attempted: false, installed: false, status: 'refused', reason: 'Explicit confirmation is required before installing into the multica DSH profile' };
  }
  const validation = validateDshBundleSource(options.source);
  if (!validation.ok) return { attempted: false, installed: false, status: 'refused', reason: validation.reason };

  const manifest = inspectDshProfileManifest(options.dshHome);
  if (manifest.manifestExists && (manifest.present || manifest.needsMigration || manifest.detail)) {
    return {
      attempted: false,
      installed: false,
      status: 'refused',
      reason: manifest.present
        ? 'multica profile already loads the Multica runtime; refusing to overwrite an existing profile'
        : manifest.detail ?? 'multica profile has an existing configuration that needs manual repair; refusing to overwrite',
    };
  }

  const run = options.run ?? runCommand;
  const baseEnv = options.baseEnv ?? process.env;
  const pluginPath = dshPluginEnvironment(baseEnv);
  const result = await run({
    executable: options.dshPath,
    args: ['plugin', '--profile', DSH_PROFILE_NAME, 'add', validation.value],
    baseEnv,
    env: { ...pluginPath, DSH_HOME: options.dshHome },
    timeoutMs: options.timeoutMs ?? 180000,
    maxOutputBytes: 65536,
  });
  const after = inspectDshProfileManifest(options.dshHome);
  const diagnostic = sanitizeDshDiagnostic(result.stderr || result.stdout, Object.values(baseEnv).filter((value): value is string => typeof value === 'string'), 800);
  if (result.code === 0 && !result.timedOut && after.present) {
    return { attempted: true, installed: true, status: 'installed', reason: 'installed the Multica runtime bundle into the multica profile' };
  }
  return {
    attempted: true,
    installed: false,
    status: 'failed',
    reason: result.code === 0
      ? `dsh plugin reported success without creating a usable multica profile${diagnostic ? `: ${diagnostic}` : ''}`
      : `dsh plugin add failed (exit ${String(result.code)}${result.timedOut ? ', timed out' : ''})${diagnostic ? `: ${diagnostic}` : ''}`,
  };
}
