import { useState, type FormEvent } from 'react';
import type { AssigneeOption } from '@multica/dsh/types';
import { Button } from '@multica/dsh/ui/Button';
import { Markdown } from '@multica/dsh/ui/Markdown';
import { Notice } from '@multica/dsh/ui/Notice';
import { Select } from '@multica/dsh/ui/Select';
import { useMulticaLocale } from '@multica/dsh/app/locale';

interface Mention { type: 'member' | 'agent'; id: string }

export function CommentInput({ assignees, parentId, onCancelReply, onSend, primary }: {
  assignees: AssigneeOption[];
  parentId: string | null;
  onCancelReply: () => void;
  onSend: (content: string, parentId: string | null, mentions: Mention[]) => Promise<void>;
  primary?: boolean;
}) {
  const locale = useMulticaLocale();
  const [content, setContent] = useState('');
  const [mentions, setMentions] = useState<Mention[]>([]);
  const [mention, setMention] = useState('');
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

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
    try { await onSend(content, parentId, mentions); setContent(''); setMentions([]); onCancelReply(); }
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
      <div className="multica-composer-actions"><Button type="submit" variant={primary && content.trim() ? 'primary' : 'secondary'} size="sm" busy={busy} disabled={!content.trim()}>{busy ? locale.t('comment.sending') : locale.t(parentId ? 'comment.reply' : 'comment.submit')}</Button></div>
    </form>
  );
}
