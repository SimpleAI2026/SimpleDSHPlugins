import { useState, type FormEvent } from 'react';
import type { AssigneeOption } from '@multica/dsh/types';
import { Button } from '@multica/dsh/ui/Button';
import { Markdown } from '@multica/dsh/ui/Markdown';
import { Notice } from '@multica/dsh/ui/Notice';
import { Select } from '@multica/dsh/ui/Select';
import { useMulticaLocale } from '@multica/dsh/app/locale';

interface Mention { type: 'member' | 'agent'; id: string }

/** The agent an unmentioned comment can wake, or why it cannot. */
export interface CommentWake {
  name: string;
  unavailable: 'closed' | 'blocked' | 'archived' | null;
}

export function CommentInput({ inert, assignees, parentId, onCancelReply, onSend, primary, wake }: {
  assignees: AssigneeOption[];
  parentId: string | null;
  onCancelReply: () => void;
  onSend: (content: string, parentId: string | null, mentions: Mention[], wakeAssignee: boolean) => Promise<void>;
  primary?: boolean;
  wake?: CommentWake | null;
  /** Why the issue starts no run at all, mentions included. */
  inert?: 'closed' | 'blocked' | null;
}) {
  const locale = useMulticaLocale();
  const [content, setContent] = useState('');
  const [mentions, setMentions] = useState<Mention[]>([]);
  const [mention, setMention] = useState('');
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [wakeChecked, setWakeChecked] = useState(false);
  const mentionedAgents = mentions.filter((item) => item.type === 'agent').map((item) => ({ ...item, name: assignees.find((option) => option.type === 'agent' && option.id === item.id)?.name ?? item.id.slice(0, 8) }));
  const offerWake = wake && !wake.unavailable && mentionedAgents.length === 0;

  function addMention(value: string) {
    setMention(value);
    if (!value) return;
    const option = assignees.find((item) => `${item.type}:${item.id}` === value);
    if (!option || option.type === 'squad') return;
    if (!mentions.some((item) => item.type === option.type && item.id === option.id)) setMentions((current) => [...current, { type: option.type as 'member' | 'agent', id: option.id }]);
    setContent((current) => `${current}${current && !current.endsWith(' ') ? ' ' : ''}@${option.name} `);
    setMention('');
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setError('');
    try { await onSend(content, parentId, mentions, Boolean(offerWake && wakeChecked)); setContent(''); setMentions([]); setWakeChecked(false); onCancelReply(); }
    catch (cause) { setError(locale.errorMessage(cause)); }
    finally { setBusy(false); }
  }

  return (
    <form className="multica-comment-composer" onSubmit={submit}>
      {parentId && <div className="multica-reply-context"><span>{locale.t('comment.replyTo')}</span><Button variant="quiet" onClick={onCancelReply}>{locale.t('comment.cancelReply')}</Button></div>}
      <div className="multica-composer-tools">
        <Select density="compact" aria-label={locale.t('comment.mentionAria')} value={mention} onChange={(event) => addMention(event.target.value)}><option value="">{locale.t('comment.mentionPlaceholder')}</option>{assignees.filter((item) => item.type !== 'squad').map((item) => <option key={`${item.type}:${item.id}`} value={`${item.type}:${item.id}`}>{item.name} · {locale.enumLabel('assigneeType', item.type)}</option>)}</Select>
        <Button aria-pressed={preview} onClick={() => setPreview(!preview)}>{locale.t(preview ? 'comment.editMarkdown' : 'comment.preview')}</Button>
      </div>
      {preview ? <Markdown>{content}</Markdown> : <textarea aria-label={locale.t('comment.placeholderAria')} value={content} onChange={(event) => setContent(event.target.value)} rows={3} placeholder={locale.t('comment.placeholder')} />}
      {error && <Notice tone="error">{error}</Notice>}
      {mentionedAgents.length > 0 && <p className="multica-wake-preview">{locale.t(inert ? `comment.mentionWontRun.${inert}` : 'comment.willWake')}{mentionedAgents.map((item) => <button type="button" key={item.id} className="multica-wake-chip" aria-label={locale.t('comment.removeMention', { name: item.name })} onClick={() => setMentions((current) => current.filter((mentioned) => !(mentioned.type === 'agent' && mentioned.id === item.id)))}>{item.name} ×</button>)}</p>}
      {offerWake && <label className="multica-wake-option"><input type="checkbox" checked={wakeChecked} disabled={busy} onChange={(event) => setWakeChecked(event.target.checked)} />{locale.t('comment.wake', { name: wake.name })}</label>}
      {wake?.unavailable && mentionedAgents.length === 0 && <p className="multica-wake-preview">{locale.t(`comment.wakeUnavailable.${wake.unavailable}`)}</p>}
      <div className="multica-composer-actions"><Button type="submit" variant={primary && content.trim() ? 'primary' : 'secondary'} size="sm" busy={busy} disabled={!content.trim()}>{busy ? locale.t('comment.sending') : locale.t(parentId ? 'comment.reply' : 'comment.submit')}</Button></div>
    </form>
  );
}
