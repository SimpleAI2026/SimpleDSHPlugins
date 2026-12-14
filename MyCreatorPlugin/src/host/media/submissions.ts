import { createHash, randomUUID } from 'node:crypto';
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { ASSET_PATH, sniffMime } from './artifacts.ts';
import { PENDING_STATUSES } from './tasks.ts';
import { trimTask } from './task-view.ts';

function failure(message: string, code: string): Error & { code: string } {
  return Object.assign(new Error(message), { code });
}

/** 上游可能已受理：调用方必须走「恢复查询」而不是再次提交 */
function unknownFailure(message: string): Error & { code: string; submissionUnknown: true } {
  return Object.assign(new Error(message), { code: 'submission_unknown', submissionUnknown: true as const });
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, canonical((value as Record<string, unknown>)[key])]),
    );
  }
  return value;
}

/**
 * Durable intent/receipt ledger under writable `stateDir/submissions`.
 * A permanent exclusive `.lock` claim guards every paid attempt against double-spend.
 */
export function createSubmissionStore(directory: string, media: any) {
  const active = new Map<string, Promise<any>>();
  const downloads = new Map<string, Promise<any>>();

  const paths = (id: string) => {
    if (typeof id !== 'string' || !/^[A-Za-z0-9._:-]{1,128}$/.test(id)) {
      throw failure('submissionId is required', 'submission_id_required');
    }
    const name = createHash('sha256').update(id).digest('hex');
    return { record: join(directory, `${name}.json`), claim: join(directory, `${name}.lock`) };
  };

  function read(id: string): any {
    const filePath = paths(id).record;
    try {
      const entry = JSON.parse(readFileSync(filePath, 'utf8'));
      if (entry.id !== id || !entry.snapshot) throw new Error('invalid record');
      return entry;
    } catch (error: any) {
      if (error.code === 'ENOENT') return null;
      throw failure('生成记录不可读，请保留提交标识并核实结果', 'submission_store_unavailable');
    }
  }

  function update(id: string, patch: Record<string, any>) {
    const entry = read(id);
    if (!entry) throw failure('生成记录不存在', 'submission_not_found');
    const next = { ...entry, ...patch, updatedAt: Date.now() };
    if (entry.task && !PENDING_STATUSES.has(entry.task.status) && patch.task && PENDING_STATUSES.has(patch.task.status)) {
      next.task = entry.task;
    }
    const filePath = paths(id).record;
    const temporary = `${filePath}.${randomUUID()}.tmp`;
    writeFileSync(temporary, JSON.stringify(next), { mode: 0o600 });
    renameSync(temporary, filePath);
    return next;
  }

  function view(entry: any, includeSnapshot = false) {
    let state = entry.state;
    if (state === 'prepared' && existsSync(paths(entry.id).claim)) state = active.has(entry.id) ? 'submitting' : 'unknown';
    if (state === 'submitting' && !active.has(entry.id) && !entry.task) state = 'unknown';
    return {
      id: entry.id,
      state,
      channelId: entry.snapshot.channelId,
      kind: entry.snapshot.kind,
      model: entry.snapshot.model,
      createdAt: entry.createdAt,
      snapshotAvailable: true,
      task: entry.task ? trimTask(entry.task) : null,
      error: entry.error || (state === 'unknown' ? { code: 'submission_unknown', message: '提交结果待核实，请恢复查询，避免重复生成' } : null),
      ...(entry.context?.source === 'chat'
        ? {
            source: 'chat',
            creation: {
              prompt: entry.snapshot.prompt,
              originalPrompt: entry.snapshot.originalPrompt || entry.snapshot.prompt,
              params: Object.fromEntries(
                Object.entries(entry.snapshot.params).filter(([key]) => !['providerOptions', 'waitSeconds'].includes(key)),
              ),
            },
            saved: entry.saved || [],
          }
        : {}),
      ...(includeSnapshot ? { snapshot: entry.snapshot } : {}),
    };
  }

  function prepare(id: string, raw: any, context?: Record<string, unknown>) {
    paths(id);
    if (!raw || !['image', 'video'].includes(raw.kind) || typeof raw.model !== 'string' || !raw.model || typeof raw.prompt !== 'string' || !raw.prompt.trim()) {
      throw failure('生成输入不完整', 'invalid_snapshot');
    }
    const channel = media.channelById(raw.channelId);
    if (!channel || !channel.enabled || !channel.apiKey) throw failure('请选择已配置的渠道和模型', 'channel_unavailable');
    if (raw.kind === 'video' && channel.driver !== 'minimax' && channel.driver !== 'mote') {
      throw failure('该渠道不支持视频生成', 'channel_unavailable');
    }
    if (channel.driver === 'openai-images' && raw.references?.length) throw failure('该 OpenAI 图片驱动不支持参考素材', 'references_unsupported');
    if (
      (raw.params !== undefined && (!raw.params || typeof raw.params !== 'object' || Array.isArray(raw.params)))
      || (raw.references !== undefined && !Array.isArray(raw.references))
    ) {
      throw failure('生成参数或参考素材格式错误', 'invalid_snapshot');
    }
    const snapshot = JSON.parse(JSON.stringify({
      kind: raw.kind,
      channelId: channel.id,
      model: raw.model,
      prompt: raw.prompt.trim(),
      params: raw.params && typeof raw.params === 'object' && !Array.isArray(raw.params) ? raw.params : {},
      references: Array.isArray(raw.references) ? raw.references : [],
      ...(typeof raw.originalPrompt === 'string' ? { originalPrompt: raw.originalPrompt } : {}),
    }));
    const encoded = JSON.stringify(snapshot);
    if (Buffer.byteLength(encoded) > 4 * 1024 * 1024) throw failure('输入快照超过 4 MiB，请减少或压缩参考素材', 'snapshot_too_large');
    const fingerprint = createHash('sha256').update(JSON.stringify(canonical(snapshot))).digest('hex');
    const existing = read(id);
    if (existing) {
      if (existing.fingerprint !== fingerprint) throw failure('同一提交标识不能用于不同输入', 'submission_conflict');
      return view(existing);
    }
    if (existsSync(paths(id).claim)) throw failure('提交标记已存在，结果待核实', 'submission_unknown');
    snapshot.references = snapshot.references.map((reference: any) => {
      if (!reference || typeof reference !== 'object' || !['image', 'video', 'audio'].includes(reference.type) || !(reference.url || reference.file_id || reference.asset_id)) {
        throw failure('参考素材不完整', 'invalid_reference');
      }
      if (typeof reference.url !== 'string' || !reference.url.startsWith(`${ASSET_PATH}?`)) return reference;
      const requested = new URL(reference.url, 'http://owned.invalid').searchParams.get('path');
      const outputDirectory = media.resolveOutputDir();
      const target = requested ? resolve(outputDirectory, requested) : outputDirectory;
      const rel = relative(outputDirectory, target);
      if (!rel || rel.startsWith('..') || isAbsolute(rel) || reference.type !== 'image') throw failure('本地参考素材路径无效', 'invalid_reference');
      const actual = realpathSync(target);
      const actualRelative = relative(realpathSync(outputDirectory), actual);
      if (!actualRelative || actualRelative.startsWith('..') || isAbsolute(actualRelative)) throw failure('本地参考素材路径无效', 'invalid_reference');
      if (statSync(actual).size > 2500000) throw failure('本地参考图过大，请压缩后重试', 'snapshot_too_large');
      const bytes = readFileSync(actual);
      return { ...reference, url: `data:${sniffMime(bytes)};base64,${bytes.toString('base64')}` };
    });
    if (Buffer.byteLength(JSON.stringify(snapshot)) > 4 * 1024 * 1024) throw failure('输入快照超过 4 MiB，请压缩参考素材', 'snapshot_too_large');
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    const entry = {
      id,
      snapshot,
      fingerprint,
      ...(context ? { context } : {}),
      upstreamKey: randomUUID(),
      state: 'prepared',
      dispatched: false,
      createdAt: Date.now(),
    };
    try {
      writeFileSync(paths(id).record, JSON.stringify(entry), { flag: 'wx', mode: 0o600 });
    } catch (error: any) {
      if (error.code !== 'EEXIST') throw failure('无法保存输入快照，未提交生成', 'submission_store_unavailable');
      const winner = read(id);
      if (winner.fingerprint !== fingerprint) throw failure('同一提交标识不能用于不同输入', 'submission_conflict');
      return view(winner);
    }
    return view(entry);
  }

  async function get(id: string, { includeSnapshot = false, includeContext = false, refresh = true, signal }: { includeSnapshot?: boolean; includeContext?: boolean; refresh?: boolean; signal?: AbortSignal } = {}) {
    signal?.throwIfAborted();
    let entry = read(id);
    if (!entry) throw failure('生成记录不存在', 'submission_not_found');
    if (refresh && entry.task?.id && PENDING_STATUSES.has(entry.task.status)) {
      try {
        const task = await media.getTask(entry.task.id, entry.snapshot.channelId, signal);
        entry = update(id, { task, state: 'accepted', error: null });
      } catch (error: any) {
        signal?.throwIfAborted();
        return { ...view(entry, includeSnapshot), ...(includeContext ? { context: entry.context || null } : {}), queryError: error.message };
      }
    }
    return { ...view(entry, includeSnapshot), ...(includeContext ? { context: entry.context || null } : {}) };
  }

  async function generate(id: string, { signal }: { signal?: AbortSignal } = {}) {
    signal?.throwIfAborted();
    if (active.has(id)) return active.get(id);
    let entry = read(id);
    if (!entry) throw failure('请先保存生成输入', 'submission_not_found');
    if (entry.state === 'accepted' || entry.state === 'failed') return get(id, { signal });
    const claimPath = paths(id).claim;
    if (entry.state !== 'prepared' || entry.dispatched) throw unknownFailure('提交结果待核实，请恢复查询，避免重复生成');
    let fd: number;
    try {
      fd = openSync(claimPath, 'wx', 0o600);
    } catch (error: any) {
      if (error.code === 'EEXIST') throw unknownFailure('提交结果待核实，请恢复查询，避免重复生成');
      throw failure('无法保存提交锁，未提交生成', 'submission_store_unavailable');
    }
    try {
      writeFileSync(fd, JSON.stringify({ id, at: Date.now() }));
    } finally {
      closeSync(fd);
    }
    const run = (async () => {
      entry = update(id, { state: 'submitting' });
      const { snapshot } = entry;
      const input = {
        ...snapshot.params,
        model: snapshot.model,
        channelId: snapshot.channelId,
        prompt: snapshot.prompt,
        references: snapshot.references,
        idempotencyKey: entry.upstreamKey,
        signal,
        onDispatch: () => { entry = update(id, { dispatched: true }); },
        onAccepted: (task: any) => { entry = update(id, { dispatched: true, state: 'accepted', task, error: null }); },
      };
      try {
        const task = snapshot.kind === 'video' ? await media.generateVideo(input) : await media.generateImage(input);
        entry = update(id, { dispatched: true, state: 'accepted', task, error: null });
        return view(entry);
      } catch (error: any) {
        const latest = read(id);
        const dispatched = latest?.dispatched === true;
        const unknown = dispatched || error.code === 'submission_unknown';
        const errorInfo = { code: error.code || 'generate_failed', message: error.message };
        entry = update(id, { state: unknown ? 'unknown' : 'failed', error: errorInfo });
        if (unknown) throw Object.assign(new Error(error.message), { code: 'submission_unknown', submissionUnknown: true });
        throw Object.assign(new Error(error.message), { code: error.code || 'generate_failed', submissionUnknown: false });
      }
    })();
    active.set(id, run);
    try {
      return await run;
    } finally {
      active.delete(id);
    }
  }

  function task(id: string) {
    const entry = read(id);
    if (!entry?.task) throw failure('任务尚未生成，无法保存', 'task_not_found');
    return entry.task;
  }

  async function save(id: string, { artifactIndex, outputDir, signal }: { artifactIndex?: number; outputDir?: string; signal?: AbortSignal } = {}) {
    signal?.throwIfAborted();
    const downloadKey = `${id}:${outputDir || ''}`;
    if (artifactIndex === undefined && downloads.has(downloadKey)) return downloads.get(downloadKey);
    const entry = read(id);
    if (!entry?.task) throw failure('任务尚未生成，无法保存', 'task_not_found');
    const run = (async () => {
      const result = await media.saveArtifacts(entry.task, { artifactIndex, outputDir, signal });
      if (artifactIndex === undefined) {
        const ok = (result.saved || []).filter((item: any) => item.path && !item.error);
        if (ok.length > 0 && entry.context?.source === 'chat') update(id, { saved: ok });
      }
      return result;
    })();
    if (artifactIndex !== undefined) return run;
    downloads.set(downloadKey, run);
    try {
      return await run;
    } finally {
      downloads.delete(downloadKey);
    }
  }

  function listChat(limit = 30) {
    if (!existsSync(directory)) return [];
    const entries: any[] = [];
    for (const name of readdirSync(directory)) {
      if (!name.endsWith('.json')) continue;
      try {
        const entry = JSON.parse(readFileSync(join(directory, name), 'utf8'));
        if (entry?.context?.source === 'chat' && entry.snapshot && entry.id) entries.push(entry);
      } catch {
        /* ignore unreadable record */
      }
    }
    return entries.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, limit).map((entry) => view(entry));
  }

  return { prepare, generate, get, task, save, listChat };
}
