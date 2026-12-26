import type { ActivityEntry } from '@multica/dsh/types';
import { Button } from '@multica/dsh/ui/Button';
import { Markdown } from '@multica/dsh/ui/Markdown';
import { useMulticaLocale } from '@multica/dsh/app/locale';

export function CommentCard({ entry, onReply, actorName }: { entry: ActivityEntry; onReply: (id: string) => void; actorName?: string }) {
  const locale = useMulticaLocale();
  return (
    <article className="multica-comment" id={`comment-${entry.id}`}>
      <header><strong>{actorName ?? `${entry.actorType ? locale.enumLabel('assigneeType', entry.actorType) : locale.t('team.members')} ${entry.actorId?.slice(0, 8) ?? ''}`}</strong><time>{locale.formatDate(entry.createdAt)}</time></header>
      <Markdown>{entry.text ?? ''}</Markdown>
      <footer><Button variant="quiet" onClick={() => onReply(entry.id)}>{locale.t('comment.reply')}</Button>{entry.runId && <span>{locale.t('comment.run')} {entry.runId.slice(0, 8)}</span>}</footer>
    </article>
  );
}
