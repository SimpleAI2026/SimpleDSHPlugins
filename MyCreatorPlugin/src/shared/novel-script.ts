export const SCRIPT_SHELF_FILTERS = ['base', 'hollywood', 'kids'] as const;
export type ScriptShelfFilter = (typeof SCRIPT_SHELF_FILTERS)[number];

export const SCRIPT_DURATION_TIERS = ['15-30s', '5m', '10m'] as const;
export type ScriptDurationTier = (typeof SCRIPT_DURATION_TIERS)[number];

export const SCRIPT_FORMAT_KINDS = ['scene-beat', 'hollywood-spec'] as const;
export type ScriptFormatKind = (typeof SCRIPT_FORMAT_KINDS)[number];

export interface ScriptBookProfile {
  format: ScriptFormatKind;
  durationTier: ScriptDurationTier;
  targetSeconds: { min: number; max: number };
  speechCharsPerSecond: [number, number];
  speechEnWordsPerSecond?: [number, number];
  actionBeatSeconds: [number, number];
  songCharsPerSecond?: [number, number];
  onScreenCharsPerSecond?: [number, number];
}

export interface ScriptTemplateMeta {
  shelfFilter: ScriptShelfFilter;
  format: ScriptFormatKind;
  durationTier: ScriptDurationTier;
  defaultEpisodes: number;
  minWordsPerChapter: number;
  contextBudgetChars: number;
  bookProfile: ScriptBookProfile;
}

export function isScriptShelfFilter(value: unknown): value is ScriptShelfFilter {
  return typeof value === 'string' && (SCRIPT_SHELF_FILTERS as readonly string[]).includes(value);
}

export function isScriptDurationTier(value: unknown): value is ScriptDurationTier {
  return typeof value === 'string' && (SCRIPT_DURATION_TIERS as readonly string[]).includes(value);
}

export function isScriptFormatKind(value: unknown): value is ScriptFormatKind {
  return typeof value === 'string' && (SCRIPT_FORMAT_KINDS as readonly string[]).includes(value);
}

export function makeScriptBookProfile(input: {
  format: ScriptFormatKind;
  durationTier: ScriptDurationTier;
  targetSeconds: { min: number; max: number };
  speechCharsPerSecond: [number, number];
  speechEnWordsPerSecond?: [number, number];
  actionBeatSeconds: [number, number];
  songCharsPerSecond?: [number, number];
  onScreenCharsPerSecond?: [number, number];
}): ScriptBookProfile {
  return {
    format: input.format,
    durationTier: input.durationTier,
    targetSeconds: { ...input.targetSeconds },
    speechCharsPerSecond: [input.speechCharsPerSecond[0], input.speechCharsPerSecond[1]],
    speechEnWordsPerSecond: input.speechEnWordsPerSecond
      ? [input.speechEnWordsPerSecond[0], input.speechEnWordsPerSecond[1]]
      : [2.3, 3.0],
    actionBeatSeconds: [input.actionBeatSeconds[0], input.actionBeatSeconds[1]],
    songCharsPerSecond: input.songCharsPerSecond
      ? [input.songCharsPerSecond[0], input.songCharsPerSecond[1]]
      : [2.6, 3.3],
    onScreenCharsPerSecond: input.onScreenCharsPerSecond
      ? [input.onScreenCharsPerSecond[0], input.onScreenCharsPerSecond[1]]
      : [4.0, 5.0],
  };
}

export function cloneScriptBookProfile(profile: ScriptBookProfile): ScriptBookProfile {
  return makeScriptBookProfile(profile);
}

export function makeScriptTemplateMeta(
  shelfFilter: ScriptShelfFilter,
  bookProfile: ScriptBookProfile,
  defaultEpisodes: number,
  minWordsPerChapter: number,
  contextBudgetChars = 24000,
): ScriptTemplateMeta {
  return {
    shelfFilter,
    format: bookProfile.format,
    durationTier: bookProfile.durationTier,
    defaultEpisodes,
    minWordsPerChapter,
    contextBudgetChars,
    bookProfile: cloneScriptBookProfile(bookProfile),
  };
}
