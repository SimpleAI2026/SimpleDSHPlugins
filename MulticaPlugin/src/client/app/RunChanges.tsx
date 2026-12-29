import { Fragment, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ChangedFile, RunChanges as RunChangesResult } from '../../shared/contracts/actions.ts';
import type { HostCall } from '../types.ts';
import { Button } from '../ui/Button.tsx';
import { EmptyState } from '../ui/EmptyState.tsx';
import { Notice } from '../ui/Notice.tsx';
import { noteAnchor, parseUnifiedDiff, type DiffLine } from './diff-model.ts';
import { useMulticaLocale, type MulticaLocaleRuntime } from './locale.ts';
import { EMPTY_REVIEW_DRAFT, reviewDraftKey, useReviewDrafts, type ReviewNoteDraft } from './review-drafts.ts';

export function useRunChanges(call: HostCall, workspaceId: string, runId: string | null) {
  return useQuery({
    queryKey: ['run-changes', workspaceId, runId],
    enabled: Boolean(runId),
    queryFn: () => call('run.changes', { runId: runId! }, { workspaceId }),
  });
}

/** One sentence about a Run's changes, also when the files can no longer be read. */
export function changesSummary(locale: MulticaLocaleRuntime, changes: RunChangesResult): string {
  if (changes.available) return locale.t('changes.totals', changes.totals);
  const summary = changes.summary
    ? locale.t('changes.totals', { files: changes.summary.filesChanged + changes.summary.untrackedFiles, additions: changes.summary.additions, deletions: changes.summary.deletions })
    : '';
  return [locale.t(`changes.unavailable.${changes.reason}`), summary].filter(Boolean).join(' ');
}

function lineCounts(file: ChangedFile): string {
  return file.additions === null && file.deletions === null ? '' : `+${file.additions ?? '?'} −${file.deletions ?? '?'}`;
}

function DiffRows({ lines, path, notes, onAdd, onRemove }: {
  lines: DiffLine[];
  path: string;
  notes: ReviewNoteDraft[];
  onAdd?: (line: DiffLine, body: string) => void;
  onRemove: (id: string) => void;
}) {
  const locale = useMulticaLocale();
  const [editing, setEditing] = useState<number | null>(null);
  const [body, setBody] = useState('');
  const close = () => { setEditing(null); setBody(''); };
  return <table className="multica-diff" aria-label={locale.t('changes.diffAria', { path })}>
    <tbody>
      {lines.map((line, index) => {
        const anchor = noteAnchor(line);
        const attached = anchor ? notes.filter((note) => note.line === anchor.line && note.side === anchor.side) : [];
        return <Fragment key={index}>
          <tr data-kind={line.kind}>
            <td className="multica-diff-no">{line.oldNo ?? ''}</td>
            <td className="multica-diff-no">{line.newNo ?? ''}</td>
            <td className="multica-diff-add-note">{onAdd && anchor ? <button type="button" aria-label={locale.t('changes.note.add', { line: anchor.line })} onClick={() => { setEditing(index); setBody(''); }}>+</button> : null}</td>
            <td className="multica-diff-code"><span aria-hidden={line.kind === 'context' || undefined}>{line.kind === 'add' ? '+' : line.kind === 'del' ? '−' : ' '}</span>{line.text}</td>
          </tr>
          {attached.map((note) => <tr key={note.id} className="multica-diff-note"><td colSpan={4}><div><p>{note.body}</p><Button size="sm" variant="quiet" onClick={() => onRemove(note.id)}>{locale.t('common.remove')}</Button></div></td></tr>)}
          {editing === index && onAdd && <tr className="multica-diff-note"><td colSpan={4}><div>
            <textarea aria-label={locale.t('changes.note.body')} rows={2} maxLength={4000} value={body} autoFocus onChange={(event) => setBody(event.target.value)} />
            <Button size="sm" disabled={!body.trim()} onClick={() => { onAdd(line, body.trim()); close(); }}>{locale.t('changes.note.save')}</Button>
            <Button size="sm" variant="quiet" onClick={close}>{locale.t('common.cancel')}</Button>
          </div></td></tr>}
        </Fragment>;
      })}
    </tbody>
  </table>;
}

function FileDiff({ call, workspaceId, runId, path, annotate }: { call: HostCall; workspaceId: string; runId: string; path: string; annotate: boolean }) {
  const locale = useMulticaLocale();
  const query = useQuery({
    queryKey: ['run-changes-file', workspaceId, runId, path],
    queryFn: () => call('run.changes.file', { runId, path }, { workspaceId }),
  });
  const key = reviewDraftKey(workspaceId, runId);
  const draft = useReviewDrafts((state) => state.drafts[key] ?? EMPTY_REVIEW_DRAFT);
  const addNote = useReviewDrafts((state) => state.addNote);
  const removeNote = useReviewDrafts((state) => state.removeNote);
  const lines = useMemo(() => parseUnifiedDiff(query.data?.diff ?? ''), [query.data?.diff]);
  if (query.isPending) return <p role="status">{locale.t('changes.loading')}</p>;
  if (query.isError) return <Notice tone="error" actions={<Button onClick={() => void query.refetch()}>{locale.t('common.retry')}</Button>}>{locale.errorMessage(query.error)}</Notice>;
  const file = query.data;
  return <>
    {file.binary && <Notice tone="info">{locale.t('changes.binary')}</Notice>}
    {file.truncated && <Notice tone="warning">{locale.t('changes.truncated')}</Notice>}
    {file.note && <Notice tone="info">{locale.t(`changes.note.kind.${file.note}`)}</Notice>}
    {lines.length > 0 && <div className="multica-diff-scroll"><DiffRows
      lines={lines}
      path={path}
      notes={draft.notes.filter((note) => note.path === path)}
      onAdd={annotate ? (line, body) => addNote(key, { path, ...noteAnchor(line)!, quote: line.text.slice(0, 500), body }) : undefined}
      onRemove={(id) => removeNote(key, id)}
    /></div>}
  </>;
}

/** Changed files of a Run next to the selected file's diff; narrow containers show one at a time. */
export function RunChanges({ call, workspaceId, runId, annotate = false }: { call: HostCall; workspaceId: string; runId: string; annotate?: boolean }) {
  const locale = useMulticaLocale();
  const query = useRunChanges(call, workspaceId, runId);
  const [opened, setOpened] = useState<string | null>(null);
  const notes = useReviewDrafts((state) => state.drafts[reviewDraftKey(workspaceId, runId)]?.notes ?? EMPTY_REVIEW_DRAFT.notes);
  if (query.isPending) return <EmptyState title={locale.t('changes.loading')} loading />;
  if (query.isError) return <Notice tone="error" actions={<Button onClick={() => void query.refetch()}>{locale.t('common.retry')}</Button>}>{locale.errorMessage(query.error)}</Notice>;
  const changes = query.data;
  if (!changes.available) return <Notice tone="info">{changesSummary(locale, changes)}</Notice>;
  if (!changes.files.length) return <EmptyState title={locale.t('changes.none')} />;
  const current = changes.files.find((file) => file.path === opened)?.path ?? changes.files[0]!.path;
  return <div className="multica-changes" data-opened={opened ? 'true' : 'false'}>
    <p className="multica-changes-summary">{locale.t('changes.cumulative')} {changesSummary(locale, changes)}</p>
    {changes.omittedFiles > 0 && <Notice tone="warning">{locale.t('changes.omitted', { count: changes.omittedFiles })}</Notice>}
    {changes.incomplete && <Notice tone="warning">{locale.t('changes.incomplete')}</Notice>}
    <div className="multica-changes-layout">
      <ul className="multica-changes-files" aria-label={locale.t('changes.filesAria')}>
        {changes.files.map((file) => {
          const count = notes.filter((note) => note.path === file.path).length;
          return <li key={file.path}><button type="button" aria-current={file.path === current || undefined} onClick={() => setOpened(file.path)}>
            <span className="multica-changes-status" data-status={file.status}>{locale.t(`changes.status.${file.status}`)}</span>
            <span className="multica-changes-path" title={file.oldPath ? `${file.oldPath} → ${file.path}` : file.path}>{file.path}</span>
            <span className="multica-changes-counts">{lineCounts(file)}{count ? ` · ${locale.t('changes.note.count', { count })}` : ''}</span>
          </button></li>;
        })}
      </ul>
      <section className="multica-changes-diff" aria-label={current}>
        <Button size="sm" variant="quiet" className="multica-changes-back" onClick={() => setOpened(null)}>{locale.t('changes.back')}</Button>
        <h3>{current}</h3>
        <FileDiff key={current} call={call} workspaceId={workspaceId} runId={runId} path={current} annotate={annotate} />
      </section>
    </div>
  </div>;
}
