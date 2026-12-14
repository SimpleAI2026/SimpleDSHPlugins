export type CreatorMode = 'image' | 'video' | 'game' | 'novel';

export const CREATOR_MODES: ReadonlyArray<{ id: CreatorMode; labelKey: string }> = [
  { id: 'image', labelKey: 'modeImage' },
  { id: 'video', labelKey: 'modeVideo' },
  { id: 'game', labelKey: 'modeGame' },
  { id: 'novel', labelKey: 'modeNovel' },
];
