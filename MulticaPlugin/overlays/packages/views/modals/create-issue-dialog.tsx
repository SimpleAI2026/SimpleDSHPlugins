import { useId, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ISSUE_PRIORITIES, ISSUE_STATUSES } from '@multica/shared/domain';
import type { HostCall, IssueMutationResult, IssueView } from '@multica/dsh/types';
import { runOutcomeMessage, runOutcomeTone } from '@multica/dsh/app/run-outcome';
import { useAssignees, useLabels, useProjects } from '@multica/dsh/api/multica-data';
import { IssueRelationSelect } from '../issues/components/issue-detail.tsx';
import { Button } from '@multica/dsh/ui/Button';
import { Modal } from '@multica/dsh/ui/Modal';
import { Notice } from '@multica/dsh/ui/Notice';
import { Select } from '@multica/dsh/ui/Select';
import { TextAreaField, TextField } from '@multica/dsh/ui/TextField';
import { useMulticaLocale } from '@multica/dsh/app/locale';

export function CreateIssueDialog({ call, workspaceId, parentIssueId, onCreated, onOpenRun, onClose }: {
  call: HostCall;
  workspaceId: string;
  parentIssueId?: string;
  onCreated: (issue: IssueView, outcome: IssueMutationResult['runOutcome']) => void;
  onOpenRun?: (runId: string, issue: IssueView) => void;
  onClose: () => void;
}) {
  const locale = useMulticaLocale();
  const formId = useId();
  const queryClient = useQueryClient();
  const assignees = useAssignees(call, workspaceId);
  const projects = useProjects(call, workspaceId);
  const labels = useLabels(call, workspaceId);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState('todo');
  const [priority, setPriority] = useState('none');
  const [assignee, setAssignee] = useState('');
  const [projectId, setProjectId] = useState('');
  const [parentId, setParentId] = useState(parentIssueId ?? '');
  const [blockedBy, setBlockedBy] = useState('');
  const [labelIds, setLabelIds] = useState<string[]>([]);
  const [createAnother, setCreateAnother] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [lastResult, setLastResult] = useState<IssueMutationResult | null>(null);
  const [relationRetry, setRelationRetry] = useState<{ created: IssueMutationResult; blockerId: string } | null>(null);

  async function finishCreated(created: IssueMutationResult, keepBlocker = false) {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['issues', workspaceId] }),
      queryClient.invalidateQueries({ queryKey: ['issue', workspaceId] }),
      queryClient.invalidateQueries({ queryKey: ['activity', workspaceId] }),
      queryClient.invalidateQueries({ queryKey: ['runs', workspaceId] }),
      queryClient.invalidateQueries({ queryKey: ['team', 'assignees', workspaceId] }),
    ]);
    setLastResult(created);
    onCreated(created.issue, created.runOutcome);
    if (createAnother) {
      setTitle('');
      setDescription('');
      if (!keepBlocker) setBlockedBy('');
    } else if (!keepBlocker) onClose();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    if (relationRetry) {
      try {
        await call('issue.relation.add', { issueId: relationRetry.created.issue.id, blockerId: relationRetry.blockerId }, { workspaceId });
        setRelationRetry(null);
        await finishCreated(relationRetry.created);
      } catch (cause) { setError(locale.errorMessage(cause)); }
      finally { setBusy(false); }
      return;
    }
    try {
      const [assigneeType, assigneeId] = assignee ? assignee.split(':') : [null, null];
      const created = await call<IssueMutationResult>('issue.create', { title: title || null, description: description || null, status, priority, assigneeType, assigneeId, parentIssueId: parentId || null, projectId: projectId || null, labelIds }, { workspaceId });
      if (blockedBy) {
        try { await call('issue.relation.add', { issueId: created.issue.id, blockerId: blockedBy }, { workspaceId }); }
        catch (cause) {
          setRelationRetry({ created, blockerId: blockedBy });
          await finishCreated(created, true);
          setError(locale.t('create.blockerFailed', { id: created.issue.identifier, error: locale.errorMessage(cause) }));
          return;
        }
      }
      await finishCreated(created);
    } catch (cause) { setError(locale.errorMessage(cause)); }
    finally { setBusy(false); }
  }

  return (
    <Modal title={locale.t('create.title')} onClose={onClose} busy={busy} closeLabel={locale.t('create.closeAria')} footer={<><Button onClick={onClose} disabled={busy}>{locale.t('common.cancel')}</Button><Button type="submit" form={formId} variant="primary" busy={busy} disabled={relationRetry ? busy : !title.trim() && !description.trim()}>{relationRetry ? locale.t('common.retry') : busy ? locale.t('create.creating') : locale.t('create.submit')}</Button></>}>
      <form id={formId} className="multica-form" onSubmit={submit}>
        <fieldset className="multica-create-fields" disabled={Boolean(relationRetry)}>
        <TextField label={locale.t('create.name')} value={title} onChange={(event) => setTitle(event.target.value)} placeholder={locale.t('create.titlePlaceholder')} />
        <TextAreaField label={locale.t('create.description')} rows={5} value={description} onChange={(event) => setDescription(event.target.value)} placeholder={locale.t('create.descriptionPlaceholder')} />
        <div className="multica-form-grid multica-create-core-fields">
          <Select label={locale.t('create.status')} value={status} onChange={(event) => setStatus(event.target.value)}>{ISSUE_STATUSES.map((item) => <option key={item} value={item}>{locale.statusLabel(item)}</option>)}</Select>
          <Select label={locale.t('create.priority')} value={priority} onChange={(event) => setPriority(event.target.value)}>{ISSUE_PRIORITIES.map((item) => <option key={item} value={item}>{locale.priorityLabel(item)}</option>)}</Select>
          <Select label={locale.t('create.assignTo')} value={assignee} onChange={(event) => setAssignee(event.target.value)}><option value="">{locale.t('issues.unassigned')}</option>{(assignees.data ?? []).map((item) => <option key={`${item.type}:${item.id}`} value={`${item.type}:${item.id}`}>{item.name} · {locale.enumLabel('assigneeType', item.type)}</option>)}</Select>
          <Select label={locale.t('create.project')} value={projectId} onChange={(event) => setProjectId(event.target.value)}><option value="">{locale.t('issues.detail.noProject')}</option>{(projects.data ?? []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select>
        </div>
        <div className="multica-form-grid multica-relation-fields">
          <IssueRelationSelect call={call} workspaceId={workspaceId} label={locale.t('create.parent')} value={parentId} emptyLabel={locale.t('create.noParent')} onChange={setParentId} />
          <IssueRelationSelect call={call} workspaceId={workspaceId} label={locale.t('create.blockedBy')} value={blockedBy} emptyLabel={locale.t('create.noBlocker')} onChange={setBlockedBy} />
        </div>
        {(labels.data ?? []).length > 0 && <fieldset className="multica-label-field"><legend>{locale.t('create.labels')}</legend>{(labels.data ?? []).map((label) => <label key={label.id}><input type="checkbox" checked={labelIds.includes(label.id)} onChange={() => setLabelIds((current) => current.includes(label.id) ? current.filter((id) => id !== label.id) : [...current, label.id])} />{label.name}</label>)}</fieldset>}
        <label className="multica-checkbox"><input type="checkbox" checked={createAnother} onChange={(event) => setCreateAnother(event.target.checked)} />{locale.t('create.createAnother')}</label>
        </fieldset>
        {lastResult && (createAnother || relationRetry) && <Notice tone={runOutcomeTone(lastResult.runOutcome)} title={lastResult.issue.identifier} actions={lastResult.runOutcome?.runId ? <Button onClick={() => onOpenRun?.(lastResult.runOutcome!.runId!, lastResult.issue)}>{locale.t('run.outcome.open')}</Button> : undefined}>{runOutcomeMessage(locale, lastResult.runOutcome)}</Notice>}
        {error && <Notice tone="error">{error}</Notice>}
      </form>
    </Modal>
  );
}
