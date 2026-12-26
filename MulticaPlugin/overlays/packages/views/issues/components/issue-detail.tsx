import { useCallback, useEffect, useLayoutEffect, useState, type RefObject } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ISSUE_PRIORITIES } from '@multica/shared/domain';
import type { HostCall, IssueMutationResult, IssueView } from '@multica/dsh/types';
import { findAssigneeName, useActivity, useAssignees, useAttachments, useIssue, useIssues, useProjects, useWorkspaces } from '@multica/dsh/api/multica-data';
import { Button } from '@multica/dsh/ui/Button';
import { EmptyState } from '@multica/dsh/ui/EmptyState';
import { Markdown } from '@multica/dsh/ui/Markdown';
import { Modal } from '@multica/dsh/ui/Modal';
import { Notice } from '@multica/dsh/ui/Notice';
import { UiIcon } from '@multica/dsh/ui/Icons';
import { Select } from '@multica/dsh/ui/Select';
import { CommentInput } from './comment-input.tsx';
import { CommentCard } from './comment-card.tsx';
import { ProcessActivityBlock } from './process-activity-block.tsx';
import { canExecuteIssue, ExecutionLogSection } from './execution-log-section.tsx';
import { StatusSelect } from './list-view.tsx';

import { useMulticaLocale } from '@multica/dsh/app/locale';

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let index = 0; index < bytes.length; index += 32768) binary += String.fromCharCode(...bytes.subarray(index, index + 32768));
  return btoa(binary);
}

function fromBase64(value: string): ArrayBuffer {
  const bytes = Uint8Array.from(atob(value), (character) => character.charCodeAt(0));
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

export function IssueRelationSelect({ call, workspaceId, label, value, emptyLabel, onChange, disabled = false }: {
  call: HostCall;
  workspaceId: string;
  label: string;
  value: string;
  emptyLabel: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const locale = useMulticaLocale();
  const [query, setQuery] = useState('');
  const candidates = useIssues(call, workspaceId, { query: query.trim() || undefined, limit: 50 });
  const selected = useIssue(call, workspaceId, value || null);
  const items = candidates.data?.items ?? [];
  const options = selected.data && !items.some((item) => item.id === selected.data.id) ? [selected.data, ...items] : items;
  return <div className="multica-relation-candidate">
    <input type="search" aria-label={locale.t('issues.relation.searchAria', { label })} placeholder={locale.t('issues.relation.searchPlaceholder')} value={query} onChange={(event) => setQuery(event.target.value)} disabled={disabled} />
    <Select label={label} aria-label={label} value={value} onChange={(event) => onChange(event.target.value)} disabled={disabled}>
      <option value="">{emptyLabel}</option>
      {options.map((item) => <option key={item.id} value={item.id}>{item.identifier} · {item.title}</option>)}
    </Select>
    {(candidates.data?.total ?? 0) > items.length && <small>{locale.t('issues.relation.searchMore')}</small>}
  </div>;
}

export function IssueDetail({ call, workspaceId, issueId, initialOutcome, onClose, onSelectIssue, onCreateSubIssue, onUpdate, targetCommentId, requestedRunId, onRunIntentConsumed, leaveGuard }: {
  call: HostCall;
  workspaceId: string;
  issueId: string;
  initialOutcome?: IssueMutationResult;
  onClose: () => void;
  onSelectIssue: (id: string) => void;
  onCreateSubIssue: (parentId: string) => void;
  onUpdate: (id: string, revision: number, patch: Record<string, unknown>) => Promise<IssueMutationResult>;
  targetCommentId?: string | null;
  requestedRunId?: string | null;
  onRunIntentConsumed?: () => void;
  leaveGuard?: RefObject<((action: () => void) => void) | null>;
}) {
  const locale = useMulticaLocale();
  const queryClient = useQueryClient();
  const issueQuery = useIssue(call, workspaceId, issueId);
  const activityQuery = useActivity(call, workspaceId, issueId);
  const assigneesQuery = useAssignees(call, workspaceId);
  const projectsQuery = useProjects(call, workspaceId);
  const attachmentsQuery = useAttachments(call, workspaceId, issueId);
  const subIssuesQuery = useIssues(call, workspaceId, { parentId: issueId, limit: 200 });
  const workspaceQuery = useWorkspaces(call);
  const [draft, setDraft] = useState<{ issueId: string; base: string; baseRevision: number; value: string } | null>(null);
  const [savingDescription, setSavingDescription] = useState(false);
  const [descriptionError, setDescriptionError] = useState('');
  const [leaveDescription, setLeaveDescription] = useState<(() => void) | null>(null);
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [blockerId, setBlockerId] = useState('');
  const [error, setError] = useState('');
  const [lastOutcome, setLastOutcome] = useState<IssueMutationResult | undefined>(initialOutcome);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const issue = issueQuery.data;
  const serverDescription = issue?.description ?? '';
  const currentDraft = draft?.issueId === issueId ? draft : null;
  const description = currentDraft?.value ?? serverDescription;
  const descriptionConflict = Boolean(currentDraft && currentDraft.base !== serverDescription && currentDraft.value !== serverDescription);

  useEffect(() => { setLastOutcome(initialOutcome); }, [initialOutcome]);
  useEffect(() => {
    setDraft((current) => current?.issueId === issueId ? current : null);
    setDescriptionError('');
    setLeaveDescription(null);
    setReplyTo(null);
    setBlockerId('');
    setError('');
    setConfirmDelete(false);
  }, [issueId]);
  useEffect(() => {
    if (!targetCommentId || !activityQuery.data) return;
    document.getElementById(`comment-${targetCommentId}`)?.scrollIntoView({ block: 'center' });
  }, [activityQuery.data, targetCommentId]);

  function editDescription(value: string) {
    if (!issue) return;
    setDescriptionError('');
    setDraft(value === serverDescription ? null : { issueId, base: currentDraft?.base ?? serverDescription, baseRevision: currentDraft?.baseRevision ?? issue.revision, value });
  }

  function discardDescription() {
    setDraft(null);
    setDescriptionError('');
  }

  const leaveDetail = useCallback((action: () => void) => {
    if (savingDescription) return;
    if (currentDraft) setLeaveDescription(() => action);
    else action();
  }, [currentDraft, savingDescription]);
  useLayoutEffect(() => {
    if (!leaveGuard) return;
    leaveGuard.current = leaveDetail;
    return () => { leaveGuard.current = null; };
  }, [leaveGuard, leaveDetail]);

  async function refreshIssue() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['issue', workspaceId, issueId] }),
      queryClient.invalidateQueries({ queryKey: ['issues', workspaceId] }),
      queryClient.invalidateQueries({ queryKey: ['activity', workspaceId, issueId] }),
      queryClient.invalidateQueries({ queryKey: ['attachments', workspaceId, issueId] }),
    ]);
  }

  async function update(patch: Record<string, unknown>) {
    if (!issue) return;
    setError('');
    try {
      const result = await onUpdate(issue.id, issue.revision, patch);
      setLastOutcome(result);
      await refreshIssue();
      return result;
    } catch (cause) { setError(locale.errorMessage(cause)); }
  }

  async function saveDescription() {
    if (!issue || !currentDraft || savingDescription) return;
    setSavingDescription(true);
    setDescriptionError('');
    try {
      const result = await onUpdate(issue.id, descriptionConflict ? currentDraft.baseRevision : issue.revision, { description });
      queryClient.setQueryData<IssueView>(['issue', workspaceId, issue.id], (current) =>
        current && current.revision > result.issue.revision ? current : result.issue);
      setDraft((current) => current === currentDraft ? null : current);
    } catch (cause) {
      setDescriptionError(locale.errorMessage(cause));
      await queryClient.invalidateQueries({ queryKey: ['issue', workspaceId, issue.id] });
    } finally { setSavingDescription(false); }
  }

  async function write(action: () => Promise<unknown>) {
    setError('');
    try { await action(); await refreshIssue(); return true; }
    catch (cause) { setError(locale.errorMessage(cause)); return false; }
  }

  async function sendComment(content: string, parentId: string | null, mentions: Array<{ type: 'member' | 'agent'; id: string }>) {
    await call('issue.comment', { issueId, content, parentId, mentions }, { workspaceId });
    await queryClient.invalidateQueries({ queryKey: ['activity', workspaceId, issueId] });
    await queryClient.invalidateQueries({ queryKey: ['issues', workspaceId] });
  }

  async function upload(file: File | undefined) {
    if (!file || !issue) return;
    setBusy(true); setError('');
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      await call('attachment.create', { ownerType: 'issue', ownerId: issue.id, filename: file.name, contentType: file.type || 'application/octet-stream', contentBase64: toBase64(bytes) }, { workspaceId });
      await queryClient.invalidateQueries({ queryKey: ['attachments', workspaceId, issueId] });
    } catch (cause) { setError(locale.errorMessage(cause)); }
    finally { setBusy(false); }
  }

  async function download(id: string) {
    setError('');
    try {
      const result = await call<{ metadata: { filename: string; contentType: string }; contentBase64: string }>('attachment.get', { id }, { workspaceId });
      const blob = new Blob([fromBase64(result.contentBase64)], { type: result.metadata.contentType });
      const url = URL.createObjectURL(blob);
      try {
        const anchor = document.createElement('a');
        anchor.href = url; anchor.download = result.metadata.filename; anchor.click();
      } finally { URL.revokeObjectURL(url); }
    } catch (cause) { setError(locale.errorMessage(cause)); }
  }

  if (issueQuery.isPending) return <EmptyState title={locale.t("issues.loading.detail")} loading />;
  if (!issue) return <div className="multica-detail-state" role="alert"><EmptyState title={locale.t("issues.detail.notFound")} action={<Button onClick={() => leaveDetail(onClose)}>{locale.t("issues.detail.backToIssues")}</Button>} /></div>;

  const currentMemberId = workspaceQuery.data?.member?.id;
  const subscribed = Boolean(currentMemberId && issue.subscriberIds.includes(currentMemberId));
  const subIssues = subIssuesQuery.data?.items ?? [];
  const assigneeValue = issue.assigneeType && issue.assigneeId ? `${issue.assigneeType}:${issue.assigneeId}` : '';

  return (
    <article className="multica-issue-detail">
      <header className="multica-detail-header">
        <Button variant="icon" onClick={() => leaveDetail(onClose)} aria-label={locale.t("issues.detail.closeAria")}><UiIcon name="back" size={16} /></Button>
        <strong>{issue.identifier}</strong><span>{locale.t("issues.detail.revision", { revision: issue.revision })}</span>
        <Button variant="danger" onClick={() => setConfirmDelete(true)}>{locale.t("common.delete")}</Button>
      </header>
      <h1>{issue.title}</h1>
      <div className="multica-property-bar">
        <StatusSelect issue={issue} onChange={(status) => void update({ status })} />
        <Select label={locale.t("issues.detail.priority")} value={issue.priority} onChange={(event) => void update({ priority: event.target.value })}>{ISSUE_PRIORITIES.map((value) => <option key={value} value={value}>{locale.priorityLabel(value)}</option>)}</Select>
        <Select label={locale.t("issues.detail.assignee")} value={assigneeValue} onChange={(event) => { const [assigneeType, assigneeId] = event.target.value ? event.target.value.split(':') : [null, null]; void update({ assigneeType, assigneeId }); }}><option value="">{locale.t("issues.unassigned")}</option>{(assigneesQuery.data ?? []).map((item) => <option key={`${item.type}:${item.id}`} value={`${item.type}:${item.id}`}>{item.name} · {locale.enumLabel("assigneeType", item.type)}</option>)}</Select>
        <Select label={locale.t("issues.detail.project")} value={issue.projectId ?? ''} onChange={(event) => void update({ projectId: event.target.value || null })}><option value="">{locale.t("issues.detail.noProject")}</option>{(projectsQuery.data ?? []).map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</Select>
      </div>
      {error && <Notice tone="error" onDismiss={() => setError('')} dismissLabel={locale.t("issues.detail.dismissError")}>{error}</Notice>}
      <section className="multica-description">
        <h2>{locale.t('issues.detail.description')}</h2>
        <textarea aria-label={locale.t('issues.detail.description')} value={description} onChange={(event) => editDescription(event.target.value)} readOnly={savingDescription} rows={5} />
        {descriptionConflict && <Notice tone="warning">{locale.t('issues.detail.descriptionConflict')}</Notice>}
        {descriptionError && <Notice tone="error">{descriptionError}</Notice>}
        <div className="multica-description-actions">
          <Button busy={savingDescription} disabled={!currentDraft} onClick={() => void saveDescription()}>{locale.t('issues.detail.saveDescription')}</Button>
          {currentDraft && <Button variant="quiet" disabled={savingDescription} onClick={discardDescription}>{locale.t('issues.detail.discardDescription')}</Button>}
        </div>
        {issue.description ? <Markdown>{issue.description}</Markdown> : null}
      </section>
      <ExecutionLogSection call={call} workspaceId={workspaceId} issue={issue} outcome={lastOutcome} onOutcome={setLastOutcome} identifier={issue.identifier} issueTitle={issue.title} requestedRunId={requestedRunId} onRunIntentConsumed={onRunIntentConsumed} />
      <section className="multica-detail-section"><h2>{locale.t("issues.detail.subIssues")} <span>{issue.completedSubIssueCount}/{issue.subIssueCount}</span></h2><Button onClick={() => onCreateSubIssue(issue.id)}>{locale.t("issues.detail.addSubIssue")}</Button>{subIssues.map((child) => <button type="button" className="multica-related-link" key={child.id} onClick={() => onSelectIssue(child.id)}>{child.identifier} · {child.title} · {locale.statusLabel(child.status)}</button>)}</section>
      <section className="multica-detail-section"><h2>{locale.t("issues.detail.blockedBy")} <span>{issue.blockedCount}</span></h2>{issue.blockedBy.map((blocker) => <div className="multica-relation-row" key={blocker.id}><button type="button" className="multica-related-link" onClick={() => onSelectIssue(blocker.id)}>{blocker.identifier} · {blocker.title} · {locale.statusLabel(blocker.status)}</button><Button variant="quiet" aria-label={locale.t("issues.detail.removeBlockerAria", { id: blocker.identifier })} onClick={() => void write(() => call('issue.relation.remove', { issueId: issue.id, blockerId: blocker.id }, { workspaceId }))}>{locale.t("common.remove")}</Button></div>)}<div className="multica-add-relation"><IssueRelationSelect call={call} workspaceId={workspaceId} label={locale.t("issues.detail.addBlocker")} value={blockerId} emptyLabel={locale.t("issues.detail.selectIssue")} onChange={setBlockerId} /><Button disabled={!blockerId} onClick={async () => { if (await write(() => call('issue.relation.add', { issueId: issue.id, blockerId }, { workspaceId }))) setBlockerId(''); }}>{locale.t("issues.detail.addBlocker")}</Button></div></section>
      <section className="multica-detail-section"><h2>{locale.t("issues.detail.attachments")}</h2><label className="multica-btn multica-upload">{locale.t("issues.detail.uploadFile")}<input type="file" hidden disabled={busy} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; void upload(file); }} /></label>{(attachmentsQuery.data ?? []).map((attachment) => <div className="multica-attachment-row" key={attachment.id}><button type="button" onClick={() => void download(attachment.id)}>{attachment.filename}</button><span>{locale.t("issues.detail.bytes", { size: attachment.sizeBytes })}</span></div>)}</section>
      <div className="multica-subscription-row"><Button onClick={() => void write(() => call('issue.subscribe', { issueId: issue.id, subscribed: !subscribed }, { workspaceId }))}>{locale.t(subscribed ? 'issues.detail.unsubscribe' : 'issues.detail.subscribe')}</Button></div>
      <section className="multica-activity"><h2>{locale.t("issues.detail.activity")}</h2>{activityQuery.isError && <Notice tone="error" actions={<Button onClick={() => void activityQuery.refetch()}>{locale.t("common.retry")}</Button>}>{locale.t("issues.detail.activityLoadFailed")}</Notice>}{(activityQuery.data ?? []).map((entry) => entry.kind === 'comment' ? <CommentCard key={`${entry.kind}-${entry.id}`} entry={entry} onReply={setReplyTo} actorName={findAssigneeName(assigneesQuery.data ?? [], entry.actorType, entry.actorId)} /> : <ProcessActivityBlock key={`${entry.kind}-${entry.id}`} entry={entry} />)}</section>
      <CommentInput primary={!canExecuteIssue(issue)} assignees={assigneesQuery.data ?? []} parentId={replyTo} onCancelReply={() => setReplyTo(null)} onSend={sendComment} />
      {leaveDescription && <Modal title={locale.t('issues.detail.unsavedDescription')} onClose={() => setLeaveDescription(null)} size="confirm" footer={<><Button onClick={() => setLeaveDescription(null)}>{locale.t('team.keepEditing')}</Button><Button variant="danger" onClick={() => { discardDescription(); setLeaveDescription(null); leaveDescription(); }}>{locale.t('issues.detail.discardDescription')}</Button></>}><div className="multica-delete-confirm"><p>{locale.t('issues.detail.unsavedDescriptionBody')}</p></div></Modal>}
      {confirmDelete && <Modal title={locale.t("issues.detail.deleteTitle", { id: issue.identifier })} onClose={() => setConfirmDelete(false)} busy={busy} size="confirm" closeLabel={locale.t("issues.detail.closeConfirm")} footer={<><Button onClick={() => setConfirmDelete(false)} disabled={busy}>{locale.t("common.cancel")}</Button><Button variant="danger" busy={busy} onClick={async () => { setBusy(true); try { await call('issue.delete', { id: issue.id, confirm: true }, { workspaceId }); await queryClient.invalidateQueries({ queryKey: ['issues', workspaceId] }); setConfirmDelete(false); onClose(); } catch (cause) { setError(locale.errorMessage(cause)); setConfirmDelete(false); } finally { setBusy(false); } }}>{locale.t("issues.detail.deleteConfirm")}</Button></>}><div className="multica-delete-confirm"><p>{locale.t("issues.detail.deleteBody")}</p></div></Modal>}
    </article>
  );
}
