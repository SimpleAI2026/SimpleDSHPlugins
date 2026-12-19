import type { MediaKind, MediaScene, MediaParameters } from '../host/creator_api_sdk/core/media-capabilities.ts';

export type SavedMediaParameters = MediaParameters & { imageCount?: number };
export interface ModelPreference { params: SavedMediaParameters; scenes: Partial<Record<MediaScene, SavedMediaParameters>> }
export interface KindPreference { lastModelKey: string; byModel: Record<string, ModelPreference> }
export interface MediaPreferences { version: 1; image: KindPreference; video: KindPreference }
export interface MediaPreferencePatch { kind: MediaKind; modelKey: string; select?: true; scene?: MediaScene; params?: SavedMediaParameters }

const SCENES = ['text', 'reference', 'first', 'last', 'pair', 'mixed'] as const;
const MAX_MODELS = 64;
const record = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};

export function validMediaModelKey(key: unknown): key is string {
  return typeof key === 'string' && key.length <= 240 && /^[a-z0-9_.@-]+::[a-z0-9_.@-]+(?:[/:][a-z0-9_.@-]+)*$/i.test(key)
    && !key.includes('..');
}

export function emptyMediaPreferences(): MediaPreferences {
  return { version: 1, image: { lastModelKey: '', byModel: {} }, video: { lastModelKey: '', byModel: {} } };
}

export function sanitizeMediaParameters(value: unknown, kind: MediaKind): SavedMediaParameters {
  const input = record(value);
  const out: SavedMediaParameters = {};
  if (typeof input.aspectRatio === 'string' && /^(?:\d{1,3}:\d{1,3}|adaptive|auto)$/i.test(input.aspectRatio)) out.aspectRatio = input.aspectRatio;
  if (typeof input.resolution === 'string' && /^(?:\d{1,5}(?:p|k)|\d{1,5}[x*]\d{1,5}|auto|adaptive|small|medium|large)$/i.test(input.resolution)) out.resolution = input.resolution;
  if (kind === 'image' && [1, 2, 4].includes(input.imageCount as number)) out.imageCount = input.imageCount as number;
  if (kind === 'video') {
    if (typeof input.duration === 'number' && Number.isSafeInteger(input.duration) && input.duration >= -1 && input.duration <= 120) out.duration = input.duration;
    if (typeof input.generateAudio === 'boolean') out.generateAudio = input.generateAudio;
  }
  return out;
}

export function normalizeMediaPreferences(value: unknown): MediaPreferences {
  const input = record(value);
  const output = emptyMediaPreferences();
  if (input.version !== 1) return output;
  for (const kind of ['image', 'video'] as const) {
    const row = record(input[kind]);
    if (validMediaModelKey(row.lastModelKey)) output[kind].lastModelKey = row.lastModelKey;
    for (const [key, value] of Object.entries(record(row.byModel)).slice(-MAX_MODELS)) {
      if (!validMediaModelKey(key)) continue;
      const entry = record(value);
      const rawScenes = record(entry.scenes);
      const scenes: ModelPreference['scenes'] = {};
      for (const scene of SCENES) if (rawScenes[scene]) scenes[scene] = sanitizeMediaParameters(rawScenes[scene], kind);
      output[kind].byModel[key] = { params: sanitizeMediaParameters(entry.params, kind), scenes };
    }
  }
  return output;
}

export function parseMediaPreferencePatch(value: unknown): MediaPreferencePatch | null {
  const { kind, modelKey, select, scene, params } = record(value);
  if ((kind !== 'image' && kind !== 'video') || !validMediaModelKey(modelKey)) return null;
  if (scene !== undefined && !SCENES.includes(scene as MediaScene)) return null;
  const filtered = sanitizeMediaParameters(params, kind);
  if (params !== undefined && Object.keys(record(params)).length !== Object.keys(filtered).length) return null;
  if (select !== true && !Object.keys(filtered).length) return null;
  return { kind, modelKey, ...(select === true ? { select } : {}), ...(scene === undefined ? {} : { scene: scene as MediaScene }), params: filtered };
}

export function mergeMediaPreference(preferences: MediaPreferences, patch: MediaPreferencePatch): MediaPreferences {
  const kind = preferences[patch.kind];
  const previous = kind.byModel[patch.modelKey] || { params: {}, scenes: {} };
  const fields = patch.params || {};
  const { imageCount: _imageCount, ...sceneFields } = fields;
  const scenes = patch.scene && Object.keys(sceneFields).length
    ? { ...previous.scenes, [patch.scene]: { ...previous.scenes[patch.scene], ...sceneFields } } : previous.scenes;
  const byModel = { ...kind.byModel };
  delete byModel[patch.modelKey];
  byModel[patch.modelKey] = { params: { ...previous.params, ...fields }, scenes };
  const kept = Object.fromEntries(Object.entries(byModel).slice(-MAX_MODELS));
  return { ...preferences, [patch.kind]: { lastModelKey: patch.select ? patch.modelKey : kind.lastModelKey, byModel: kept } };
}

export function savedMediaParameters(preferences: MediaPreferences, kind: MediaKind, modelKey: string, scene: MediaScene): SavedMediaParameters {
  const row = preferences[kind].byModel[modelKey];
  return { ...row?.params, ...row?.scenes[scene] };
}
