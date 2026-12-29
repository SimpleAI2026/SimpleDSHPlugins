import { create } from 'zustand';
import type { ReviewNote } from '../../shared/contracts/actions.ts';

export interface ReviewNoteDraft extends ReviewNote {
  id: string;
}

export interface ReviewDraft {
  notes: ReviewNoteDraft[];
  feedback: string;
}

export const EMPTY_REVIEW_DRAFT: ReviewDraft = { notes: [], feedback: '' };

interface ReviewDraftState {
  drafts: Record<string, ReviewDraft>;
  addNote: (key: string, note: ReviewNote) => void;
  removeNote: (key: string, id: string) => void;
  setFeedback: (key: string, feedback: string) => void;
  clear: (key: string) => void;
}

export function reviewDraftKey(workspaceId: string, runId: string): string {
  return `${workspaceId}:${runId}`;
}

/** Unsent review notes, kept in memory like chat drafts so leaving the Issue does not lose them. */
export const useReviewDrafts = create<ReviewDraftState>((set) => {
  const change = (key: string, next: (draft: ReviewDraft) => ReviewDraft) =>
    set((state) => ({ drafts: { ...state.drafts, [key]: next(state.drafts[key] ?? EMPTY_REVIEW_DRAFT) } }));
  return {
    drafts: {},
    addNote: (key, note) => change(key, (draft) => ({ ...draft, notes: [...draft.notes, { ...note, id: crypto.randomUUID() }] })),
    removeNote: (key, id) => change(key, (draft) => ({ ...draft, notes: draft.notes.filter((note) => note.id !== id) })),
    setFeedback: (key, feedback) => change(key, (draft) => ({ ...draft, feedback })),
    clear: (key) => set((state) => {
      const drafts = { ...state.drafts };
      delete drafts[key];
      return { drafts };
    }),
  };
});
