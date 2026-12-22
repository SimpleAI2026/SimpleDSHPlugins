import {
  imagePreparationKey, inspectImageBlob, prepareInspectedImage, withImageProcessingSlot,
  type ImageProcessingLimits, type PreparedImage,
} from './image-processing.ts';

export const MAX_LOCAL_CANDIDATES = 64;
export const MAX_LOCAL_CANDIDATE_BYTES = 128 * 1024 * 1024;
const MAX_DERIVED_CACHE_BYTES = 8 * 1024 * 1024;

export type ImagePickerRole = 'reference' | 'first' | 'last';
export type ImagePickerSource = 'work' | 'local';

export interface ImagePickerCandidate {
  key: string;
  url: string;
  name: string;
  source: ImagePickerSource;
  prompt: string;
  model: string;
  createdAt: number;
}

export interface PickedImage {
  key: string;
  source: ImagePickerSource;
  url: string;
  name: string;
}

const SUCCESS_STATUSES = new Set(['succeeded', 'success', 'completed']);

export function makeWorkCandidateKey(id: string): string {
  return `work:${id}`;
}

function isSuccessfulWork(item: any): boolean {
  return SUCCESS_STATUSES.has(String(item?.status || '').trim().toLowerCase());
}

function isImageArtifact(artifact: any, item: any): boolean {
  const kind = String(artifact?.kind || '').toLowerCase();
  const mime = String(artifact?.mimeType || artifact?.mime_type || '').toLowerCase();
  if (kind === 'video' || mime.startsWith('video/')) return false;
  if (kind && kind !== 'image') return false;
  if (mime && !mime.startsWith('image/')) return false;
  if (kind === 'image' || mime.startsWith('image/')) return true;
  // 兼容早期作品产物未写 kind/mime 的记录：视频作品仍不在此处当作图片候选。
  return String(item?.type || '').toLowerCase() !== 'video';
}

function firstAvailableImage(item: any): { url: string; name: string } | null {
  const artifacts = Array.isArray(item?.artifacts) ? item.artifacts : [];
  for (const artifact of artifacts) {
    if (!artifact || artifact.state !== 'available') continue;
    if (typeof artifact.url !== 'string' || !artifact.url) continue;
    if (!isImageArtifact(artifact, item)) continue;
    return {
      url: artifact.url,
      name: String(artifact.filename || artifact.name || item.model || item.id || 'image'),
    };
  }
  return null;
}

/**
 * 从当前作品列表提取可选取的图片候选：只保留成功且具有可用图片产物的作品，
 * 每件作品只取第一张可用图片，跨当前媒体模式并按创建时间倒序。
 */
export function pickImageWorkCandidates(items: any[] | null | undefined): ImagePickerCandidate[] {
  const list = Array.isArray(items) ? items : [];
  const seen = new Set<string>();
  const out: ImagePickerCandidate[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object' || !isSuccessfulWork(item)) continue;
    const id = item.id === null || item.id === undefined ? '' : String(item.id);
    if (!id || seen.has(id)) continue;
    const image = firstAvailableImage(item);
    if (!image) continue;
    seen.add(id);
    out.push({
      key: makeWorkCandidateKey(id),
      url: image.url,
      name: image.name,
      source: 'work',
      prompt: typeof item.prompt === 'string' ? item.prompt : '',
      model: typeof item.model === 'string' ? item.model : '',
      createdAt: Number(item.createdAt) || 0,
    });
  }
  return out.sort((a, b) => b.createdAt - a.createdAt);
}

export function readImageFileAsDataUrl(file: Blob, signal?: AbortSignal): Promise<string> {
  if (signal?.aborted) return Promise.reject(signal.reason);
  return new Promise((resolve, reject) => {
    const Reader = (globalThis as any).FileReader;
    if (typeof Reader !== 'function') {
      reject(new Error('readImageFailed'));
      return;
    }
    const reader = new Reader();
    const cleanup = () => {
      signal?.removeEventListener('abort', abort);
      reader.onload = null;
      reader.onerror = null;
      reader.onabort = null;
    };
    const abort = () => {
      cleanup();
      reader.abort?.();
      reject(signal?.reason);
    };
    reader.onload = () => {
      cleanup();
      if (typeof reader.result === 'string' && reader.result) resolve(reader.result);
      else reject(new Error('readImageFailed'));
    };
    reader.onerror = reader.onabort = () => {
      cleanup();
      reject(new Error('readImageFailed'));
    };
    signal?.addEventListener('abort', abort, { once: true });
    try {
      reader.readAsDataURL(file);
    } catch (error) {
      cleanup();
      reject(error);
    }
  });
}

export interface LocalImageCandidate extends ImagePickerCandidate, Omit<PreparedImage, 'compressed'> {
  source: 'local';
  /** 本地原始字节的 SHA-256；url 仅用于当前工作台预览。 */
  id: string;
}

export function createLocalImagePool() {
  let scope = new AbortController();
  let snapshot: readonly LocalImageCandidate[] = [];
  const candidates = new Map<string, LocalImageCandidate>();
  const listeners = new Set<() => void>();
  const derived = new Map<string, { limits: string; data: PreparedImage }>();
  const weights = new Map<string, number>();
  let sourceBytes = 0;
  let derivedBytes = 0;

  function publish() {
    snapshot = Array.from(candidates.values());
    for (const listener of listeners) listener();
  }

  function readCached(key: string, limits?: ImageProcessingLimits): PreparedImage | undefined {
    const current = derived.get(key);
    return current?.limits === imagePreparationKey(limits) ? current.data : undefined;
  }

  function dropCached(key: string) {
    const current = derived.get(key);
    if (!current) return;
    derived.delete(key);
    if (current.data.compressed) derivedBytes -= current.data.size;
  }

  function cache(key: string, limits: ImageProcessingLimits | undefined, data: PreparedImage) {
    dropCached(key);
    if (data.compressed && data.size > MAX_DERIVED_CACHE_BYTES) return;
    const allowance = Math.min(MAX_DERIVED_CACHE_BYTES, MAX_LOCAL_CANDIDATE_BYTES - sourceBytes);
    if (data.compressed && data.size > allowance) return;
    for (const oldKey of derived.keys()) {
      if (derivedBytes + (data.compressed ? data.size : 0) <= allowance) break;
      dropCached(oldKey);
    }
    derived.set(key, { limits: imagePreparationKey(limits), data });
    if (data.compressed) derivedBytes += data.size;
  }

  function signalFor(signal?: AbortSignal): AbortSignal {
    return signal ? AbortSignal.any([scope.signal, signal]) : scope.signal;
  }

  async function prepare(key: string, limits?: ImageProcessingLimits, signal?: AbortSignal): Promise<PreparedImage> {
    const scoped = signalFor(signal);
    scoped.throwIfAborted();
    const candidate = candidates.get(key);
    if (!candidate) throw new Error('readImageFailed');
    const hit = readCached(key, limits);
    if (hit) return hit;
    return withImageProcessingSlot(async () => {
      const cached = readCached(key, limits);
      if (cached) return cached;
      const data = await prepareInspectedImage(candidate.blob, candidate, limits, scoped);
      scoped.throwIfAborted();
      cache(key, limits, data);
      return data;
    }, scoped);
  }

  async function importFile(file: File, limits?: ImageProcessingLimits, signal?: AbortSignal): Promise<LocalImageCandidate> {
    const scoped = signalFor(signal);
    return withImageProcessingSlot(async () => {
      const { bytes, meta, blob: source } = await inspectImageBlob(file, scoped);
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      scoped.throwIfAborted();
      const id = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
      const key = `local:${id}`;
      const previous = candidates.get(key);
      if (!previous && (candidates.size >= MAX_LOCAL_CANDIDATES || sourceBytes + source.size > MAX_LOCAL_CANDIDATE_BYTES)) {
        throw new Error('imagePickerPoolFull');
      }
      const blob = previous?.blob || source;
      let preview = blob;
      const data = readCached(key, limits) || await prepareInspectedImage(blob, meta, limits, scoped, !previous,
        previous ? undefined : (value) => { preview = value; });
      scoped.throwIfAborted();
      // 并发导入可能处理了同一份文件；只创建一个候选及一个预览 URL。
      const winner = candidates.get(key);
      if (winner) {
        cache(key, limits, data);
        return winner;
      }
      const retainedBytes = blob.size + (preview === blob ? 0 : preview.size);
      if (candidates.size >= MAX_LOCAL_CANDIDATES || sourceBytes + retainedBytes > MAX_LOCAL_CANDIDATE_BYTES) {
        throw new Error('imagePickerPoolFull');
      }
      const candidate: LocalImageCandidate = {
        id, key, blob, size: blob.size, ...meta, url: URL.createObjectURL(preview),
        name: file.name || 'image', source: 'local', prompt: '', model: '', createdAt: Date.now(),
      };
      candidates.set(key, candidate);
      sourceBytes += retainedBytes;
      weights.set(key, retainedBytes);
      cache(key, limits, data);
      publish();
      return candidate;
    }, scoped);
  }

  return {
    list: () => snapshot,
    get: (key: string) => candidates.get(key),
    getPrepared: readCached,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    importFile,
    prepare,
    /** Keeps only the named candidates, releasing the preview URLs of the others. */
    retain(keys: ReadonlySet<string>) {
      let removed = false;
      for (const [key, candidate] of candidates) {
        if (keys.has(key)) continue;
        URL.revokeObjectURL(candidate.url);
        dropCached(key);
        candidates.delete(key);
        sourceBytes -= weights.get(key) ?? 0;
        weights.delete(key);
        removed = true;
      }
      if (removed) publish();
    },
    clear() {
      scope.abort();
      scope = new AbortController();
      for (const candidate of candidates.values()) URL.revokeObjectURL(candidate.url);
      candidates.clear();
      derived.clear();
      weights.clear();
      sourceBytes = 0;
      derivedBytes = 0;
      publish();
    },
  };
}

export type LocalImagePool = ReturnType<typeof createLocalImagePool>;
