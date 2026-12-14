import { defaultParams, referenceLimits, type ModelSpec } from './model-capabilities.ts';

export interface MediaDraft {
  modelId: string | null;
  params: Record<string, any>;
  imageCount: number;
  prompt: string;
  refs: Array<{ url: string; name: string; type: string }>;
  frames: {
    first: { url: string; name: string } | null;
    last: { url: string; name: string } | null;
  };
}

export function emptyDraft(): MediaDraft {
  return {
    modelId: null,
    params: defaultParams(null),
    imageCount: 1,
    prompt: '',
    refs: [],
    frames: { first: null, last: null },
  };
}

export interface DraftIssue {
  key: string;
  count?: number;
}

/** 提交前能力校验：参考图上限、首尾帧支持与互斥（3.10） */
export function draftIssueOf(draft: MediaDraft, model: ModelSpec | null, type: 'image' | 'video'): DraftIssue | null {
  const limits = referenceLimits(model, type);
  if (draft.refs.length > limits.maxRefs) {
    return limits.maxRefs === 0 ? { key: 'issueRefsUnsupported' } : { key: 'issueRefsLimit', count: limits.maxRefs };
  }
  if (type === 'video' && (draft.frames.first || draft.frames.last) && !limits.supportsFrames) {
    return { key: 'issueFramesUnsupported' };
  }
  if (type === 'video' && draft.frames.last && !draft.frames.first) {
    return { key: 'issueLastFrameNeedsFirst' };
  }
  if (type === 'video' && (draft.frames.first || draft.frames.last) && draft.refs.length > 0) {
    return { key: 'issueFramesAndRefs' };
  }
  return null;
}

export function draftIssueText(t: (key: string) => string, issue: DraftIssue | null): string | null {
  if (!issue) return null;
  return issue.count === undefined ? t(issue.key) : `${t(issue.key)} (${issue.count})`;
}

/** @deprecated 使用 draftIssueOf + draftIssueText */
export function referenceIssue(draft: MediaDraft, model: ModelSpec | null, type: 'image' | 'video'): string | null {
  const issue = draftIssueOf(draft, model, type);
  if (!issue) return null;
  return issue.count === undefined ? issue.key : `${issue.key} (${issue.count})`;
}
