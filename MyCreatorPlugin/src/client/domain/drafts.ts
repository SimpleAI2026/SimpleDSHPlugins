import { mediaInputIssue, type ImageRole, type MediaIssue } from '../../host/creator_api_sdk/core/media-capabilities.ts';
import type { ModelSpec } from './model-capabilities.ts';

export interface DraftImage {
  url: string;
  name: string;
  key?: string;
  source?: 'local' | 'work';
}

export interface MediaDraft {
  modelId: string | null;
  params: Record<string, any>;
  imageCount: number;
  prompt: string;
  refs: Array<DraftImage & { type: string }>;
  frames: {
    first: DraftImage | null;
    last: DraftImage | null;
  };
}

export function emptyDraft(): MediaDraft {
  return {
    modelId: null,
    params: {},
    imageCount: 1,
    prompt: '',
    refs: [],
    frames: { first: null, last: null },
  };
}

type DraftReference = DraftImage & { role: ImageRole; type: 'image' };

export function draftReferences(draft: MediaDraft, type: 'image' | 'video'): DraftReference[] {
  const refs: DraftReference[] = draft.refs.map((ref) => ({ ...ref, type: 'image', role: 'reference' }));
  if (type === 'video' && draft.frames.first) refs.push({ ...draft.frames.first, role: 'first_frame', type: 'image' });
  if (type === 'video' && draft.frames.last) refs.push({ ...draft.frames.last, role: 'last_frame', type: 'image' });
  return refs;
}

export function draftIssueOf(draft: MediaDraft, model: ModelSpec | null, type: 'image' | 'video'): MediaIssue | null {
  return model ? mediaInputIssue(model, draftReferences(draft, type)) : null;
}

export function draftIssueText(t: (key: string) => string, issue: MediaIssue | null): string | null {
  if (!issue) return null;
  const reason = issue.count === undefined ? t(issue.key) : `${t(issue.key)} (${issue.count})`;
  return issue.index === undefined ? reason : `${t('issueReferenceItem').replace('{n}', String(issue.index + 1))} ${reason}`;
}

/** @deprecated 使用 draftIssueOf + draftIssueText */
export function referenceIssue(draft: MediaDraft, model: ModelSpec | null, type: 'image' | 'video'): string | null {
  const issue = draftIssueOf(draft, model, type);
  if (!issue) return null;
  return issue.count === undefined ? issue.key : `${issue.key} (${issue.count})`;
}
