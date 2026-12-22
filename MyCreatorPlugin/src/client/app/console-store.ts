import { emptyDraft, type MediaDraft } from '../domain/drafts.ts';
import { createLocalImagePool } from '../domain/image-picker.ts';
import { createAiController } from '../domain/ai-controller.ts';
import { observable } from '../domain/observable.ts';
import { createSubmissionQueue } from '../domain/submission-queue.ts';
import { createWorksRepository } from '../domain/works-repository.ts';

export type MediaKind = 'image' | 'video';
export type MediaDrafts = Record<MediaKind, MediaDraft>;

/** A prompt that replaced what the author had typed, so it can be put back. */
export interface PromptUndo { kind: MediaKind; previous: string; applied: string }
/** A reply that arrived after its draft had changed; the author decides. */
export interface PromptOffer { kind: MediaKind; text: string }

export interface InspirationBrowse {
  libraryId: string;
  search: string;
  category: string;
  onlyFavorites: boolean;
  visibleLimit: number;
  selectedKey: string;
  scrollTop: number;
}

const TOAST_MS = 4200;

/**
 * State that must survive switching tabs or leaving the workbench. One instance per
 * plugin lifetime; nothing here is written to disk except the works list.
 */
export function createConsoleStore({ call, storage, t }: {
  call: (action: string, payload?: Record<string, unknown>, signal?: AbortSignal) => Promise<any>;
  storage: any;
  t: (key: string) => string;
}) {
  const toast = observable('');
  let toastTimer: number | null = null;
  const say = (message: string) => {
    toast.set(message);
    if (toastTimer !== null) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.set(''), TOAST_MS);
  };

  const drafts = observable<MediaDrafts>({ image: emptyDraft(), video: emptyDraft() });
  const undo = observable<PromptUndo | null>(null);
  const offer = observable<PromptOffer | null>(null);
  const localImages = createLocalImagePool();
  const works = createWorksRepository(storage);
  const queue = createSubmissionQueue({ call, works, localImages, t });
  const ai = createAiController({ call, t, say });
  const inspiration: InspirationBrowse = {
    libraryId: '', search: '', category: '', onlyFavorites: false, visibleLimit: 0, selectedKey: '', scrollTop: 0,
  };
  const session = { last: '' };
  // Recorded here so a reply admitted while the page is closed still names the session.
  ai.state.subscribe(() => {
    const admitted = ai.state.get().pending?.session?.sessionId;
    if (admitted) session.last = admitted;
  });

  const patchDraft = (kind: MediaKind, updater: Partial<MediaDraft> | ((draft: MediaDraft) => Partial<MediaDraft>)) => {
    drafts.set((previous) => {
      const current = previous[kind];
      const patch = typeof updater === 'function' ? updater(current) : updater;
      return { ...previous, [kind]: { ...current, ...patch } };
    });
  };

  /** Replaces a prompt on the author's behalf (idea chip, "make the same"). */
  const replacePrompt = (kind: MediaKind, text: string) => {
    const previous = drafts.get()[kind].prompt;
    if (previous === text) return;
    undo.set(previous.trim() ? { kind, previous, applied: text } : null);
    patchDraft(kind, { prompt: text });
  };

  return {
    toast,
    say,
    drafts,
    patchDraft,
    replacePrompt,
    undo,
    offer,
    localImages,
    works,
    queue,
    ai,
    inspiration,
    session,
    /** Drops pictures no draft refers to; referenced ones stay usable on return. */
    releaseUnusedImages() {
      const keys = new Set<string>();
      for (const draft of Object.values(drafts.get())) {
        for (const ref of [...draft.refs, draft.frames.first, draft.frames.last]) {
          if (ref?.key) keys.add(ref.key);
        }
      }
      localImages.retain(keys);
    },
    dispose() {
      queue.dispose();
      ai.dispose();
      works.flush();
      localImages.clear();
      if (toastTimer !== null) window.clearTimeout(toastTimer);
    },
  };
}

export type ConsoleStore = ReturnType<typeof createConsoleStore>;
