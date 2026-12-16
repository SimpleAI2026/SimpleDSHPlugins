export const MAX_INPUT_IMAGE_BYTES = 2 * 1024 * 1024;

export type ImagePickerRole = 'reference' | 'first' | 'last';
export type ImagePickerSource = 'work' | 'local';
export type ImageUploadIssue = 'uploadImageOnly' | 'uploadTooLarge';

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
  url: string;
  name: string;
}

const SUCCESS_STATUSES = new Set(['succeeded', 'success', 'completed']);

export function makeWorkCandidateKey(id: string): string {
  return `work:${id}`;
}

/** 本地候选 key 只在同一次弹窗内需要唯一：序号由弹窗递增分配，避免同名文件冲突。 */
export function makeLocalCandidateKey(ordinal: number, name: string): string {
  return `local:${ordinal}:${name}`;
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

export function imageUploadIssue(file: { type?: string; size?: number } | null | undefined): ImageUploadIssue | null {
  if (!file || typeof file.type !== 'string' || !file.type.toLowerCase().startsWith('image/')) {
    return 'uploadImageOnly';
  }
  if (Number(file.size) > MAX_INPUT_IMAGE_BYTES) return 'uploadTooLarge';
  return null;
}

export function readImageFileAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const Reader = (globalThis as any).FileReader;
    if (typeof Reader !== 'function') {
      reject(new Error('readImageFailed'));
      return;
    }
    const reader = new Reader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result) resolve(reader.result);
      else reject(new Error('readImageFailed'));
    };
    reader.onerror = () => reject(new Error('readImageFailed'));
    reader.onabort = () => reject(new Error('readImageFailed'));
    reader.readAsDataURL(file);
  });
}

export function createLocalImageCandidate(
  file: { name?: string },
  url: string,
  ordinal: number,
): ImagePickerCandidate {
  const name = String(file?.name || 'image');
  return {
    key: makeLocalCandidateKey(ordinal, name),
    url,
    name,
    source: 'local',
    prompt: '',
    model: '',
    createdAt: 0,
  };
}
