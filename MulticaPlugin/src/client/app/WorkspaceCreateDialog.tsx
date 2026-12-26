import { useState, type FormEvent } from 'react';
import type { Workspace } from '../../shared/contracts/index.ts';
import type { HostCall } from '../types.ts';
import { Button } from '../ui/Button.tsx';
import { Modal } from '../ui/Modal.tsx';
import { Notice } from '../ui/Notice.tsx';
import { useMulticaLocale } from './locale.ts';

export function WorkspaceCreateDialog({ call, onSwitch, onClose }: {
  call: HostCall;
  onSwitch: (workspace: Workspace) => Promise<void>;
  onClose: () => void;
}) {
  const locale = useMulticaLocale();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ cause: unknown; workspace: Workspace | null } | null>(null);
  const [created, setCreated] = useState<Workspace | null>(null);
  const [requestId] = useState(() => crypto.randomUUID());

  async function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (busy || !trimmed) return;
    setBusy(true);
    setError(null);
    let target = created;
    try {
      if (!target) {
        target = await call<Workspace>('workspace.create', { name: trimmed }, { requestId });
        setCreated(target);
      }
      await onSwitch(target);
      onClose();
    } catch (cause) {
      setError({ cause, workspace: target });
    } finally {
      setBusy(false);
    }
  }

  let errorMessage: string | null = null;
  if (error) {
    const code = error.cause && typeof error.cause === 'object' && 'code' in error.cause ? String((error.cause as { code?: unknown }).code ?? '') : '';
    const slug = error.cause && typeof error.cause === 'object' && 'field' in error.cause ? String((error.cause as { field?: unknown }).field ?? '') : '';
    errorMessage = error.workspace
      ? locale.t('shell.workspace.create.switchFailed', { name: error.workspace.name, message: locale.errorMessage(error.cause) })
      : code === 'workspace_slug_conflict' ? locale.t('shell.workspace.create.slugConflict', { slug }) : locale.errorMessage(error.cause);
  }

  return <Modal title={locale.t('shell.workspace.create.title')} onClose={onClose} busy={busy} size="confirm" closeLabel={locale.t('common.closeDialog')} footer={<><Button onClick={onClose} disabled={busy}>{locale.t('common.cancel')}</Button><Button variant="primary" type="submit" form="multica-workspace-create" busy={busy} disabled={!name.trim()}>{locale.t(created ? 'shell.workspace.create.retrySwitch' : 'common.create')}</Button></>}>
    <form id="multica-workspace-create" className="multica-workspace-create-form" onSubmit={(event) => void submit(event)}>
      <label className="multica-select-field" htmlFor="multica-workspace-create-name">
        <span>{locale.t('shell.workspace.create.name')}</span>
        <input id="multica-workspace-create-name" name="name" value={name} onChange={(event) => setName(event.target.value)} maxLength={120} required disabled={busy || Boolean(created)} autoComplete="off" />
      </label>
      <p className="multica-field-help">{locale.t('shell.workspace.create.hint')}</p>
      {errorMessage ? <Notice tone="error">{errorMessage}</Notice> : null}
    </form>
  </Modal>;
}
