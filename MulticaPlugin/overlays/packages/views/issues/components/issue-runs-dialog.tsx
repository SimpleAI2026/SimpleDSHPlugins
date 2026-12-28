import { useCallback, useMemo, useState } from 'react';
import type { HostCall } from '@multica/dsh/types';
import { useRuns } from '@multica/dsh/api/run-data';
import { Button } from '@multica/dsh/ui/Button';
import { Modal } from '@multica/dsh/ui/Modal';
import { Notice } from '@multica/dsh/ui/Notice';
import { useMulticaLocale } from '@multica/dsh/app/locale';
import { AgentTranscriptDialog } from '../../common/task-transcript/agent-transcript-dialog.tsx';
import { buildRunTimeline, formatRunDuration } from './issue-run-timeline.ts';

interface IssueRunsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  issueId: string;
  identifier: string;
  issueTitle?: string;
  call: HostCall;
  workspaceId: string;
}

export function IssueRunsDialog({ open, onOpenChange, issueId, identifier, issueTitle, call, workspaceId }: IssueRunsDialogProps) {
  const locale = useMulticaLocale();
  const query = useRuns(call, workspaceId, issueId);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const timeline = useMemo(() => buildRunTimeline(query.data ?? [], Date.now()), [query.data]);
  const selected = query.data?.find((run) => run.id === selectedId) ?? null;
  const close = useCallback(() => onOpenChange(false), [onOpenChange]);
  const closeTranscript = useCallback(() => setSelectedId(null), []);
  return <>
    {open && !selected && <Modal title={locale.t('run.runsTitle', { id: identifier })} description={issueTitle} onClose={close} size="wide" bodyLayout="scroll" closeLabel={locale.t('common.closeDialog')} footer={<Button onClick={close}>{locale.t('common.close')}</Button>}>
      <div className="multica-runs-dialog">
        <p>{locale.t('run.runsSummary', { active: timeline.activeCount, failed: timeline.failedCount, cancelled: timeline.cancelledCount })}</p>
        {query.isPending && <p role="status">{locale.t('run.log.loading')}</p>}
        {query.isError && <Notice tone="error" actions={<Button onClick={() => void query.refetch()}>{locale.t('common.retry')}</Button>}>{locale.t('run.log.loadFailed')}</Notice>}
        {!query.isPending && timeline.runs.length === 0 && <p>{locale.t('run.runsEmpty')}</p>}
        <div className="multica-run-history">
          {[...timeline.runs].reverse().map((item) => <button type="button" className="multica-run-history-row" key={item.task.id} onClick={() => setSelectedId(item.task.id)}><span className="multica-run-status" data-status={item.task.status}>{locale.runStatusLabel(item.task.status)}</span><span>{locale.t('run.attempt', { trigger: locale.enumLabel('trigger', item.task.triggerType), attempt: item.task.attempt })}</span><span>{locale.formatDate(item.startMs)}</span><span>{formatRunDuration(item.active ? Date.now() - item.startMs : item.durationMs)}</span></button>)}
        </div>
      </div>
    </Modal>}
    {selected && <AgentTranscriptDialog open onOpenChange={closeTranscript} task={selected} call={call} workspaceId={workspaceId} issueIdentifier={identifier} />}
  </>;
}
