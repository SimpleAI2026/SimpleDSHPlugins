import type { DatabaseSync } from 'node:sqlite';
import type { ReviewNote } from '../../../shared/contracts/actions.ts';

/** Text the Host composes around a follow-up Run. User text is quoted, never rewritten. */

export const FEEDBACK_LIMIT = 8000;
const DESCRIPTION_LIMIT = 4000;

function bounded(value: string, limit: number): string {
  return value.length > limit ? `${value.slice(0, limit)}\n[truncated]` : value;
}

export function taskHeader(issue: { identifier: string; title: string; description: string | null }): string {
  const description = issue.description?.trim();
  return `Task ${issue.identifier}: ${issue.title}${description ? `\n\n${bounded(description, DESCRIPTION_LIMIT)}` : ''}`;
}

function noteBlock(note: ReviewNote, index: number): string {
  const side = note.side === 'old' ? ' (removed line)' : '';
  return `${index + 1}. ${note.path}:${note.line}${side}\n> ${note.quote}\n${note.body.trim()}`;
}

/** The body of the Issue comment that records a change request. */
export function reviewComment(feedback: string, notes: readonly ReviewNote[]): string {
  return [
    ...(feedback.trim() ? [feedback.trim()] : []),
    ...(notes.length ? [`Line notes:\n\n${notes.map(noteBlock).join('\n\n')}`] : []),
  ].join('\n\n');
}

export function reviewPrompt(issue: Parameters<typeof taskHeader>[0], feedback: string, notes: readonly ReviewNote[]): string {
  return `${taskHeader(issue)}\n\nThe previous delivery was reviewed and changes are requested. Continue from the current state of the working directory.\n\n${reviewComment(feedback, notes)}`;
}

/** Local members' comments since the Issue's last successful Run, newest kept when over the limit. */
export function humanFeedbackSinceDelivery(db: DatabaseSync, workspaceId: string, issueId: string): string {
  const last = db.prepare(`SELECT max(completed_at) AS at FROM runs WHERE workspace_id=? AND issue_id=? AND status='completed'`)
    .get(workspaceId, issueId) as { at: string | null };
  if (!last.at) return '';
  const comments = db.prepare(`SELECT content FROM comments WHERE workspace_id=? AND issue_id=? AND author_type='member' AND deleted=0 AND created_at>?
    ORDER BY created_at DESC,id DESC`).all(workspaceId, issueId, last.at) as Array<{ content: string }>;
  const kept: string[] = [];
  let length = 0;
  for (const { content } of comments) {
    const text = content.trim();
    if (kept.length && length + text.length > FEEDBACK_LIMIT) break;
    kept.unshift(bounded(text, FEEDBACK_LIMIT));
    length += text.length;
  }
  if (!kept.length) return '';
  const omitted = comments.length - kept.length;
  return `Comments since the last delivery${omitted ? ` (${omitted} older omitted)` : ''}:\n\n${kept.map((text) => `- ${text}`).join('\n\n')}`;
}
