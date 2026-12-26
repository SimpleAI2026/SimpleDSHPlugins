import { createHash, randomUUID } from 'node:crypto';
import {
  closeSync,
  existsSync,
  linkSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { ASSET_PATH } from './artifacts.ts';
import {
  createPrivateAssetStore, imageFromDataUrl, MAX_PRIVATE_SNAPSHOT_BYTES, privateImageDataUrl,
  privateImageMetadata, readOwnedImage, type PrivateImage,
} from './private-assets.ts';
import { PENDING_STATUSES } from './tasks.ts';
import { trimTask } from './task-view.ts';

const MAX_SNAPSHOT_BYTES = 4 * 1024 * 1024;
const MAX_SNAPSHOT_REFERENCES = 128;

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

function encodeRecord(entry: any): string {
  if (entry.snapshotVersion !== 2) return JSON.stringify(entry);
  // An older plugin must fail closed instead of treating a v2 reference as empty
  // and dispatching a paid request without the original image.
  const { snapshot, ...rest } = entry;
  return JSON.stringify({ ...rest, snapshotV2: snapshot });
}

function decodeRecord(text: string): any {
  const entry = JSON.parse(text);
  if (entry?.snapshotVersion !== 2) return entry;
  const { snapshotV2, ...rest } = entry;
  return { ...rest, snapshot: snapshotV2 };
}

function referenceError(cause: unknown, referenceIndex: number): Error {
  if (!(cause instanceof Error)) return failure('参考素材无效，请重新选择', 'invalid_reference');
  return Object.assign(cause, { details: { ...(cause as any).details, referenceIndex } });
}

function formatSubmissionError(cause: any, apiKey?: string): string {
  let message = cause instanceof Error ? cause.message : '生成失败，请检查模型参数与参考素材';
  if (apiKey) message = message.split(apiKey).join('[redacted]');
  return message
    .replace(/data:[^\s,"'<>]*;base64,[^\s,"'<>]*/gi, '[参考图数据]')
    .replace(/(https?:\/\/[^?\s"'<>]+)\?[^\s"'<>]*/gi, '$1?[redacted]')
    .replace(/[A-Za-z0-9+/]{128,}={0,2}/g, '[redacted]')
    .slice(0, 1200);
}

function isExternalReferenceUrl(value: string): boolean {
  return /^(?:https?:\/\/|asset:\/\/|mm_file:\/\/|oss:\/\/)/i.test(value);
}

function referenceSource(reference: any): { role: string; type: string; name?: string; source: string } {
  if (!reference || typeof reference !== 'object' || Array.isArray(reference) || !['image', 'video', 'audio'].includes(reference.type)) {
    throw failure('参考素材类型无效，请重新选择', 'invalid_reference');
  }
  const fields = ['url', 'file_id', 'asset_id', 'stagedId', 'sourceSubmissionId'].filter((key) => reference[key] !== undefined);
  if (fields.length !== 1 || typeof reference[fields[0]!] !== 'string' || !reference[fields[0]!].trim()
      || reference.privateImage !== undefined || (reference.leaseId !== undefined && fields[0] !== 'stagedId')
      || (reference.referenceIndex !== undefined && fields[0] !== 'sourceSubmissionId')) {
    throw failure('参考素材必须指定且只指定一种来源', 'invalid_reference');
  }
  const role = reference.role ?? 'reference';
  const supported = reference.type === 'image' ? ['reference', 'reference_image', 'first_frame', 'last_frame']
    : reference.type === 'video' ? ['reference', 'reference_video', 'base_video'] : ['reference', 'reference_audio'];
  if (!supported.includes(role)) throw failure('参考素材角色无效，请重新选择', 'reference_role_unsupported');
  const name = typeof reference.name === 'string' ? reference.name.split(/[/\\]/).at(-1)?.slice(0, 128) : undefined;
  return { role, type: reference.type, ...(name ? { name } : {}), source: fields[0]! };
}

/**
 * Durable intent/receipt ledger under writable `stateDir/submissions`.
 * A permanent exclusive `.lock` claim guards every paid attempt against double-spend.
 */
export function createSubmissionStore(directory: string, media: any, {
  privateAssets = createPrivateAssetStore(join(directory, '.media-private')),
  legacyDirectory,
}: { privateAssets?: ReturnType<typeof createPrivateAssetStore>; legacyDirectory?: string } = {}) {
  const active = new Map<string, Promise<any>>();
  const downloads = new Map<string, Promise<any>>();

  const paths = (id: string, preferredDirectory = directory) => {
    if (typeof id !== 'string' || !/^[A-Za-z0-9._:-]{1,128}$/.test(id)) {
      throw failure('submissionId is required', 'submission_id_required');
    }
    const name = createHash('sha256').update(id).digest('hex');
    return { record: join(preferredDirectory, `${name}.json`), claim: join(preferredDirectory, `${name}.lock`) };
  };

  const storedPaths = (id: string) => {
    const current = paths(id);
    if (!legacyDirectory || legacyDirectory === directory || existsSync(current.record) || existsSync(current.claim)) return current;
    const legacy = paths(id, legacyDirectory);
    return existsSync(legacy.record) || existsSync(legacy.claim) ? legacy : current;
  };

  function read(id: string): any {
    const filePath = storedPaths(id).record;
    try {
      const entry = decodeRecord(readFileSync(filePath, 'utf8'));
      if (entry?.id !== id || !entry.snapshot) throw new Error('invalid record');
      if (filePath !== paths(id).record && entry.snapshotVersion === 2) throw new Error('profile boundary');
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
    const filePath = storedPaths(id).record;
    const temporary = `${filePath}.${randomUUID()}.tmp`;
    try {
      writeFileSync(temporary, encodeRecord(next), { flag: 'wx', mode: 0o600 });
      renameSync(temporary, filePath);
    } finally {
      try { unlinkSync(temporary); } catch { /* rename or failed write already removed it */ }
    }
    return next;
  }

  function snapshotForClient(entry: any) {
    if (entry.snapshotVersion !== 2) return entry.snapshot;
    return {
      ...entry.snapshot,
      references: entry.snapshot.references.map((reference: any, referenceIndex: number) => {
        if (!reference?.privateImage) return reference;
        const { role, type, name } = reference;
        return { role, type, ...(name ? { name } : {}), sourceSubmissionId: entry.id, referenceIndex };
      }),
    };
  }

  /** 统一的保存状态视图：自动保存与手动保存对控制台提交和对话来源提交一致。 */
  function saveView(entry: any) {
    const auto = entry.autoSave;
    if (auto?.status === 'saving') return { status: 'saving' };
    const files = Array.isArray(entry.saved) ? entry.saved : [];
    const failed = Array.isArray(entry.savedFailed) ? entry.savedFailed : [];
    if (files.length > 0 && failed.length === 0) return { status: 'saved', dir: entry.savedDir || auto?.dir, files };
    if (auto?.status === 'failed' || failed.length > 0) {
      return {
        status: 'failed',
        error: String(auto?.status === 'failed' && auto.error ? auto.error : (failed[0]?.error || '保存失败')),
        ...(files.length ? { dir: entry.savedDir || auto?.dir, files } : {}),
      };
    }
    return { status: 'none' };
  }

  function view(entry: any, includeSnapshot = false) {
    let state = entry.state;
    if (state === 'prepared' && existsSync(storedPaths(entry.id).claim)) state = active.has(entry.id) ? 'submitting' : 'unknown';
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
      save: saveView(entry),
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
      ...(includeSnapshot ? { snapshot: snapshotForClient(entry) } : {}),
    };
  }

  function imageForHistory(id: string, idx: unknown, signal?: AbortSignal): PrivateImage {
    if (typeof idx !== 'number' || !Number.isSafeInteger(idx) || idx < 0 || idx >= MAX_SNAPSHOT_REFERENCES) {
      throw failure('历史参考图序号无效，请重新选择', 'invalid_reference');
    }
    const entry = read(id);
    const reference = entry?.snapshot?.references?.[idx];
    if (reference?.type === 'image') {
      if (entry.snapshotVersion === 2 && reference.privateImage) return privateAssets.readFrozen(entry.assetBundleId, reference.privateImage, signal);
      if (typeof reference.url === 'string' && /^data:/i.test(reference.url)) return imageFromDataUrl(reference.url, 3 * 1024 * 1024);
    }
    throw failure('历史参考图已失效或不是已保存的图片，请重新选择', 'reference_expired');
  }

  function referenceForEdit(id: string, idx: unknown, signal?: AbortSignal): { dataUrl: string } {
    signal?.throwIfAborted();
    return { dataUrl: privateImageDataUrl(imageForHistory(id, idx, signal)) };
  }

  function referencesForDispatch(entry: any, signal?: AbortSignal) {
    return (entry.snapshot.references || []).map((reference: any, index: number) => {
      signal?.throwIfAborted();
      try {
        if (entry.snapshotVersion === 2 && reference?.privateImage) {
          const { privateImage, ...rest } = reference;
          return { ...rest, url: privateImageDataUrl(privateAssets.readFrozen(entry.assetBundleId, privateImage, signal)) };
        }
        // Old ledger records used inline images. Validate them again, but never
        // resolve a legacy pre-view path to a different file at dispatch time.
        const { source, ...rest } = referenceSource(reference);
        if (source === 'url') {
          const url = reference.url.trim();
          if (rest.type === 'image' && /^data:/i.test(url)) return { ...rest, url: privateImageDataUrl(imageFromDataUrl(url, 3 * 1024 * 1024)) };
          if (isExternalReferenceUrl(url)) return { ...rest, url };
        }
        if (source === 'file_id' || source === 'asset_id') return { ...rest, [source]: reference[source].trim() };
        throw failure('参考素材地址不能是本机文件或预览地址，请重新选择', 'reference_source_unsupported');
      } catch (cause) {
        signal?.throwIfAborted();
        throw referenceError(cause, index);
      }
    });
  }

  function prepare(id: string, raw: any, context?: Record<string, unknown>, { signal }: { signal?: AbortSignal } = {}) {
    signal?.throwIfAborted();
    paths(id);
    if (!raw || !['image', 'video'].includes(raw.kind) || typeof raw.model !== 'string' || !raw.model || typeof raw.prompt !== 'string' || !raw.prompt.trim()) {
      throw failure('生成输入不完整', 'invalid_snapshot');
    }
    const channel = media.channelById(raw.channelId);
    if (
      (raw.params !== undefined && (!raw.params || typeof raw.params !== 'object' || Array.isArray(raw.params)))
      || (raw.references !== undefined && !Array.isArray(raw.references))
    ) {
      throw failure('生成参数或参考素材格式错误', 'invalid_snapshot');
    }
    const snapshot = JSON.parse(JSON.stringify({
      kind: raw.kind,
      channelId: channel?.id ?? raw.channelId,
      model: raw.model,
      prompt: raw.prompt.trim(),
      params: raw.params && typeof raw.params === 'object' && !Array.isArray(raw.params) ? raw.params : {},
      references: Array.isArray(raw.references) ? raw.references : [],
      ...(typeof raw.originalPrompt === 'string' ? { originalPrompt: raw.originalPrompt } : {}),
    }));
    const encoded = JSON.stringify(snapshot);
    if (Buffer.byteLength(encoded) > MAX_SNAPSHOT_BYTES) throw failure('输入快照超过 4 MiB，请减少或压缩参考素材', 'snapshot_too_large');
    const fingerprint = createHash('sha256').update(JSON.stringify(canonical(snapshot))).digest('hex');
    const existing = read(id);
    if (existing) {
      if (existing.fingerprint !== fingerprint) throw failure('同一提交标识不能用于不同输入', 'submission_conflict');
      return view(existing);
    }
    if (existsSync(storedPaths(id).claim)) throw failure('提交标记已存在，结果待核实', 'submission_unknown');
    if (!channel || !channel.enabled || !channel.apiKey) throw failure('请选择已配置的渠道和模型', 'channel_unavailable');
    if (snapshot.references.length > MAX_SNAPSHOT_REFERENCES) {
      throw failure('参考素材数量超过本地提交上限，请减少素材', 'media_request_too_large');
    }
    const images = new Map<string, PrivateImage>();
    let privateBytes = 0;
    snapshot.references = snapshot.references.map((reference: any, index: number) => {
      signal?.throwIfAborted();
      try {
        const { source, ...rest } = referenceSource(reference);
        let image: PrivateImage;
        if (source === 'stagedId' && rest.type === 'image') {
          image = privateAssets.getStaged(reference.stagedId, reference.leaseId);
        } else if (source === 'sourceSubmissionId' && rest.type === 'image') {
          image = imageForHistory(reference.sourceSubmissionId, reference.referenceIndex, signal);
        } else if (source === 'url' && reference.url.startsWith(`${ASSET_PATH}?`) && rest.type === 'image') {
          const url = new URL(reference.url, 'http://mycreator-owned.invalid');
          const fields = [...url.searchParams];
          if (url.hash || fields.length !== 1 || fields[0]![0] !== 'path') throw failure('作品参考图地址无效，请重新选择', 'reference_source_unsupported');
          image = readOwnedImage(media.resolveOutputDir(), fields[0]![1], signal);
        } else if (source === 'url' && /^data:/i.test(reference.url.trim()) && rest.type === 'image') {
          image = imageFromDataUrl(reference.url.trim(), 3 * 1024 * 1024);
        } else if (source === 'url' && !isExternalReferenceUrl(reference.url.trim())) {
          throw failure('参考素材地址不能是本机文件或预览地址，请重新选择', 'reference_source_unsupported');
        } else if (['url', 'file_id', 'asset_id'].includes(source)) {
          return { ...rest, [source]: reference[source].trim() };
        } else {
          throw failure('本地参考素材仅接受图片', 'reference_source_unsupported');
        }
        privateBytes += image.size; // Count every selected occurrence, even when the stored bytes are shared.
        if (privateBytes > MAX_PRIVATE_SNAPSHOT_BYTES) {
          throw Object.assign(failure('参考图合计超过本地提交上限，请减少张数或压缩', 'media_request_too_large'), {
            details: { limitBytes: MAX_PRIVATE_SNAPSHOT_BYTES },
          });
        }
        images.set(image.digest, image);
        return { ...rest, privateImage: privateImageMetadata(image) };
      } catch (cause) {
        signal?.throwIfAborted();
        throw referenceError(cause, index);
      }
    });
    if (Buffer.byteLength(JSON.stringify(snapshot)) > MAX_SNAPSHOT_BYTES) throw failure('输入快照超过 4 MiB，请压缩参考素材', 'snapshot_too_large');
    if (typeof media.validateGeneration === 'function') {
      media.validateGeneration({
        ...snapshot.params, channelId: snapshot.channelId, model: snapshot.model, prompt: snapshot.prompt,
        references: snapshot.references.map((reference: any) => {
          if (!reference.privateImage) return reference;
          const { privateImage, ...rest } = reference;
          return { ...rest, url: privateImageDataUrl(images.get(privateImage.digest)!) };
        }),
      }, snapshot.kind);
    }
    signal?.throwIfAborted();
    const bundle = images.size ? privateAssets.freeze(images.values(), signal) : undefined;
    const entry = {
      id,
      snapshot,
      ...(bundle ? { snapshotVersion: 2, assetBundleId: bundle.id } : {}),
      fingerprint,
      ...(context ? { context } : {}),
      upstreamKey: randomUUID(),
      state: 'prepared',
      dispatched: false,
      createdAt: Date.now(),
    };
    const filePath = paths(id).record;
    const temporary = `${filePath}.${randomUUID()}.tmp`;
    try {
      signal?.throwIfAborted();
      mkdirSync(directory, { recursive: true, mode: 0o700 });
      writeFileSync(temporary, encodeRecord(entry), { flag: 'wx', mode: 0o600 });
      // Publish exclusively from a complete temporary ledger file. A concurrently
      // accepted submission cannot observe a partially written receipt.
      linkSync(temporary, filePath);
    } catch (error: any) {
      bundle?.rollback();
      signal?.throwIfAborted();
      if (error.code !== 'EEXIST') throw failure('无法保存输入快照，未提交生成', 'submission_store_unavailable');
      const winner = read(id);
      if (winner?.fingerprint !== fingerprint) throw failure('同一提交标识不能用于不同输入', 'submission_conflict');
      return view(winner);
    } finally {
      try { unlinkSync(temporary); } catch { /* no temporary receipt to clean */ }
    }
    return view(entry);
  }

  async function get(id: string, { includeSnapshot = false, includeContext = false, refresh = true, signal }: { includeSnapshot?: boolean; includeContext?: boolean; refresh?: boolean; signal?: AbortSignal } = {}) {
    signal?.throwIfAborted();
    let entry = read(id);
    if (!entry) throw failure('生成记录不存在', 'submission_not_found');
    if (refresh && entry.task?.id && PENDING_STATUSES.has(entry.task.status)) {
      try {
        const task = await media.getTask(entry.task.id, entry.snapshot.channelId, signal, { model: entry.task.model, type: entry.task.type });
        entry = update(id, { task, state: 'accepted', error: null });
      } catch (error: any) {
        signal?.throwIfAborted();
        return { ...view(entry, includeSnapshot), ...(includeContext ? { context: entry.context || null } : {}), queryError: formatSubmissionError(error, media.channelById(entry.snapshot.channelId)?.apiKey) };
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
    const claimPath = storedPaths(id).claim;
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
      try {
        const input = {
          ...snapshot.params,
          model: snapshot.model,
          channelId: snapshot.channelId,
          prompt: snapshot.prompt,
          references: referencesForDispatch(entry, signal),
          idempotencyKey: entry.upstreamKey,
          signal,
          onDispatch: () => { entry = update(id, { dispatched: true }); },
          onAccepted: (task: any) => { entry = update(id, { dispatched: true, state: 'accepted', task, error: null }); },
        };
        const task = snapshot.kind === 'video' ? await media.generateVideo(input) : await media.generateImage(input);
        entry = update(id, { dispatched: true, state: 'accepted', task, error: null });
        return view(entry);
      } catch (error: any) {
        const latest = read(id);
        if (latest?.state === 'accepted' && latest.task) return view(latest);
        const dispatched = latest?.dispatched === true;
        const status = error?.httpStatus;
        const explicitDenial = error?.submissionUnknown === false
          || (Number.isInteger(status) && status >= 400 && status < 500 && ![408, 409, 425].includes(status));
        const unknown = error?.submissionUnknown === true || error?.code === 'submission_unknown' || (dispatched && !explicitDenial);
        const message = formatSubmissionError(error, media.channelById(snapshot.channelId)?.apiKey);
        const errorInfo = { code: typeof error?.code === 'string' ? error.code : 'generate_failed', message };
        entry = update(id, { state: unknown ? 'unknown' : 'failed', error: errorInfo });
        if (unknown) throw unknownFailure(message);
        throw Object.assign(new Error(message), { code: errorInfo.code, submissionUnknown: false, details: error?.details });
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
        const items = Array.isArray(result.saved) ? result.saved : [];
        const ok = items.filter((item: any) => item.path && !item.error);
        const failed = items.filter((item: any) => item.error);
        if (ok.length > 0 || failed.length > 0) {
          const patch: Record<string, any> = {
            saved: ok,
            savedDir: result.dir,
            savedFailed: failed.map((item: any) => ({ index: item.index, error: item.error })),
          };
          // 若仍处于 saving（例如手动保存先行完成），将其结算为已保存；其它状态不触碰。
          if (entry.autoSave?.status === 'saving' && ok.length > 0 && failed.length === 0) {
            patch.autoSave = { status: 'saved', dir: result.dir, files: ok, at: Date.now() };
          }
          update(id, patch);
        }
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
    const entries: any[] = [];
    const seen = new Set<string>();
    for (const source of new Set([directory, legacyDirectory])) {
      if (!source || !existsSync(source)) continue;
      for (const name of readdirSync(source)) {
        if (!name.endsWith('.json') || seen.has(name)) continue;
        seen.add(name);
        try {
          const entry = decodeRecord(readFileSync(join(source, name), 'utf8'));
          if (entry?.context?.source === 'chat' && entry.snapshot && entry.id && (source === directory || entry.snapshotVersion !== 2)) entries.push(entry);
        } catch {
          /* ignore unreadable record */
        }
      }
    }
    return entries.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, limit).map((entry) => view(entry));
  }

  /** 仍在进行中、由控制台发起的提交（插件重启后据此恢复后台等待）。 */
  function listPendingConsole() {
    const entries: any[] = [];
    const seen = new Set<string>();
    for (const source of new Set([directory, legacyDirectory])) {
      if (!source || !existsSync(source)) continue;
      for (const name of readdirSync(source)) {
        if (!name.endsWith('.json') || seen.has(name)) continue;
        seen.add(name);
        try {
          const entry = decodeRecord(readFileSync(join(source, name), 'utf8'));
          if (!entry?.id || !entry.snapshot || !entry.task) continue;
          const pending = PENDING_STATUSES.has(entry.task.status);
          const interruptedSave = entry.autoSave?.status === 'saving';
          if (!pending && !interruptedSave) continue;
          if (entry.context?.source === 'chat') continue;
          if (source !== directory && entry.snapshotVersion === 2) continue;
          entries.push(entry);
        } catch {
          /* ignore unreadable record */
        }
      }
    }
    return entries;
  }

  return {
    prepare, generate, get, task, save, listChat, listPendingConsole, referenceForEdit,
    entry: (id: string) => read(id),
    setAutoSave: (id: string, autoSave: Record<string, any> | undefined) => update(id, { autoSave }),
    stageReference: privateAssets.stageReference,
    discardReferenceLease: privateAssets.discardReferenceLease,
  };
}
