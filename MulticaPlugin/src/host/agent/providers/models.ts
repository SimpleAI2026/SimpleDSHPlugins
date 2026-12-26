import type { ModelCatalogResult, ModelDescriptor, ModelEffort, ProviderId } from '../../../shared/runtime-protocol/index.ts';
import { runCommand, type CommandResult } from '../command.ts';

function obj(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function str(value: unknown): string { return typeof value === 'string' ? value.trim() : ''; }

function titleEffort(value: string): string { return value ? value.charAt(0).toUpperCase() + value.slice(1) : value; }

function effortList(values: unknown): ModelEffort[] {
  if (!Array.isArray(values)) return [];
  return values.flatMap((value) => {
    const item = obj(value);
    const id = str(item?.effort ?? item?.id ?? (typeof value === 'string' ? value : ''));
    if (!id) return [];
    const label = str(item?.label ?? item?.name) || titleEffort(id);
    return [{ id, label, ...(str(item?.description) ? { description: str(item?.description) } : {}) }];
  });
}

export function parseClaudeCatalog(output: string): ModelDescriptor[] {
  for (const line of output.split(/\r?\n/)) {
    if (!line.trim()) continue;
    let raw: unknown;
    try { raw = JSON.parse(line); } catch { continue; }
    const envelope = obj(obj(raw)?.response);
    if (obj(raw)?.type !== 'control_response' || envelope?.request_id !== 'multica-list-models') continue;
    if (envelope.subtype !== 'success') throw new Error(str(envelope.error) || str(envelope.subtype) || 'Claude list_models failed');
    const body = obj(envelope.response);
    const source = Array.isArray(body?.models) ? body.models : [];
    const defaultRow = source.map(obj).find((row) => row && str(row.value) === 'default') ?? null;
    const items: ModelDescriptor[] = [];
    const seen = new Set<string>();
    for (const value of source) {
      const row = obj(value);
      if (!row || row.disabled === true) continue;
      const id = str(row.resolvedModel) || str(row.value);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const efforts = row.supportsEffort === true && Array.isArray(row.supportedEffortLevels)
        ? effortList(row.supportedEffortLevels.map((level) => ({ id: level, label: titleEffort(String(level)) }))) : [];
      items.push({ id, label: str(row.displayName) || id, provider: 'anthropic', isDefault: false, efforts });
    }
    if (defaultRow) {
      const defaultId = str(defaultRow.resolvedModel) || str(defaultRow.value);
      const match = items.find((item) => item.id === defaultId);
      if (match) match.isDefault = true;
      else if (defaultId && defaultRow.disabled !== true) items.unshift({ id: defaultId, label: str(defaultRow.displayName) || defaultId, provider: 'anthropic', isDefault: true, efforts: [] });
    }
    return items;
  }
  throw new Error('Claude list_models produced no matching control response');
}

export function parseCodexCatalog(output: string): ModelDescriptor[] {
  const body = obj(JSON.parse(output));
  const source = Array.isArray(body?.models) ? body.models : [];
  const items = source.flatMap((value): ModelDescriptor[] => {
    const row = obj(value);
    const id = str(row?.slug);
    if (!row || !id || row.visibility === 'hide') return [];
    return [{
      id,
      label: str(row.display_name) || id,
      provider: 'openai',
      isDefault: false,
      defaultEffort: str(row.default_reasoning_level) || undefined,
      efforts: effortList(row.supported_reasoning_levels),
    }];
  });
  if (items[0]) items[0].isDefault = true;
  return items;
}

export function parseAntigravityCatalog(output: string): ModelDescriptor[] {
  const seen = new Set<string>();
  const items: ModelDescriptor[] = [];
  for (const line of output.split(/\r?\n/)) {
    const raw = line.trim();
    if (!raw) continue;
    const [idPart, ...rest] = raw.split('\t');
    const id = (idPart ?? '').trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    items.push({ id, label: rest[0]?.trim() || id, provider: 'antigravity', isDefault: false, efforts: [] });
  }
  return items;
}

function unavailable(message: string): ModelCatalogResult { return { status: 'unavailable', items: [], error: message }; }

function versionAtLeast(versionText: string, minimum: [number, number, number]): boolean {
  const match = versionText.match(/(\d+)\.(\d+)\.(\d+)/);
  if (!match) return false;
  const actual: [number, number, number] = [Number(match[1]), Number(match[2]), Number(match[3])];
  for (const [value, target] of [[actual[0], minimum[0]], [actual[1], minimum[1]], [actual[2], minimum[2]]] as const) {
    if (value !== target) return value > target;
  }
  return true;
}

export async function discoverBuiltInModels(
  provider: 'claude' | 'codex' | 'antigravity',
  executable: string,
  options: { run?: typeof runCommand; baseEnv?: NodeJS.ProcessEnv; timeoutMs?: number } = {},
): Promise<ModelCatalogResult> {
  const run = options.run ?? runCommand;
  try {
    if (provider === 'claude') {
      const result = await run({
        executable,
        args: ['--print', '--verbose', '--input-format', 'stream-json', '--output-format', 'stream-json', '--strict-mcp-config'],
        stdin: `${JSON.stringify({ type: 'control_request', request_id: 'multica-list-models', request: { subtype: 'list_models' } })}\n`,
        baseEnv: options.baseEnv,
        timeoutMs: options.timeoutMs ?? 20000,
        maxOutputBytes: 262144,
      });
      if (result.code !== 0 || result.timedOut) return unavailable(result.stderr.trim() || 'Claude list_models failed');
      const items = parseClaudeCatalog(result.stdout);
      return { status: items.length ? 'ready' : 'empty', items, error: items.length ? null : 'Claude returned an empty model catalog' };
    }
    if (provider === 'codex') {
      const version = await run({ executable, args: ['--version'], baseEnv: options.baseEnv, timeoutMs: 5000 });
      if (version.code !== 0 || version.timedOut) return unavailable(version.stderr.trim() || 'Codex version probe failed');
      if (!versionAtLeast(version.stdout, [0, 122, 0])) return unavailable('Codex <0.122.0 does not provide live debug models');
      const result = await run({ executable, args: ['debug', 'models'], baseEnv: options.baseEnv, timeoutMs: options.timeoutMs ?? 15000, maxOutputBytes: 262144 });
      if (result.code !== 0 || result.timedOut) return unavailable(result.stderr.trim() || 'Codex debug models failed');
      const items = parseCodexCatalog(result.stdout);
      return { status: items.length ? 'ready' : 'empty', items, error: items.length ? null : 'Codex returned an empty model catalog' };
    }
    const result = await run({ executable, args: ['models'], baseEnv: options.baseEnv, timeoutMs: options.timeoutMs ?? 10000, maxOutputBytes: 131072 });
    if (result.code !== 0 || result.timedOut) return unavailable(result.stderr.trim() || 'agy models failed');
    const items = parseAntigravityCatalog(result.stdout);
    return { status: items.length ? 'ready' : 'empty', items, error: items.length ? null : 'Antigravity returned an empty model catalog' };
  } catch (cause) {
    return { status: 'error', items: [], error: cause instanceof Error ? cause.message : String(cause) };
  }
}

export function filterProviderArgs(provider: ProviderId, customArgs: readonly string[]): { args: string[]; blocked: string[] } {
  const standalone = provider === 'kimi' ? new Set(['acp', '-y', '--yolo', '--auto']) : provider === 'dsh' ? new Set(['--stdio', '--probe', '--list-models']) : new Set<string>();
  const withValue = provider === 'kimi'
    ? new Set(['-p', '--prompt', '--session', '--resume', '--output-format', '-m', '--model', '--add-dir'])
    : provider === 'dsh' ? new Set(['--profile', '--model', '--reasoning-effort']) : new Set<string>();
  const args: string[] = [];
  const blocked: string[] = [];
  for (let index = 0; index < customArgs.length; index += 1) {
    const argument = customArgs[index]!;
    const name = argument.split('=', 1)[0]!;
    if (standalone.has(name) || withValue.has(name)) {
      blocked.push(name);
      if (withValue.has(name) && argument === name && customArgs[index + 1] !== undefined) index += 1;
      if (provider === 'kimi' && name === '--add-dir' && argument === name) {
        while (customArgs[index + 1] !== undefined && !customArgs[index + 1]!.startsWith('-')) index += 1;
      }
      continue;
    }
    args.push(argument);
  }
  return { args, blocked: [...new Set(blocked)].sort() };
}
