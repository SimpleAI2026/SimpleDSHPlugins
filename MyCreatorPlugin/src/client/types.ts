export type CreatorMode = 'image' | 'video' | 'inspiration' | 'game' | 'novel';

export const CREATOR_MODES: ReadonlyArray<{ id: CreatorMode; labelKey: string }> = [
  { id: 'inspiration', labelKey: 'modeInspiration' },
  { id: 'image', labelKey: 'modeImage' },
  { id: 'video', labelKey: 'modeVideo' },
  { id: 'novel', labelKey: 'modeNovel' },
  { id: 'game', labelKey: 'modeGame' },
];

export const DEFAULT_MODE: CreatorMode = 'inspiration';

export interface ModeVisibility {
  game: boolean;
  novel: boolean;
}

export const DEFAULT_MODE_VISIBILITY: ModeVisibility = { game: false, novel: false };

export function normalizeModeVisibility(raw: unknown): ModeVisibility {
  const value = raw && typeof raw === 'object' ? raw as Partial<ModeVisibility> : {};
  return {
    game: value.game === true,
    novel: value.novel === true,
  };
}

export function resolveVisibleMode(raw: unknown, visibility: ModeVisibility): CreatorMode {
  if (raw === 'game' || raw === 'novel') return visibility[raw] ? raw : DEFAULT_MODE;
  if (raw === 'image' || raw === 'video' || raw === 'inspiration') return raw;
  return DEFAULT_MODE;
}
