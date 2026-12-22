import { useDialogFocus } from '../../ui/useDialogFocus.ts';
import { NEW_SESSION_TARGET } from '../../domain/ai-dispatch.ts';

export interface SessionOption {
  id: string;
  title?: string;
  cwd?: string;
}

interface Props {
  t: (key: string) => string;
  open: boolean;
  sessions: SessionOption[];
  requested: string;
  busy: boolean;
  error: string;
  onSelect: (value: string) => void;
  onConfirm: () => void;
  onCancel: () => void;
  titleKey?: string;
  hintKey?: string;
  confirmLabelKey?: string;
  busyLabelKey?: string;
}

function sessionLabel(session: SessionOption): string {
  return session.title || session.id.slice(0, 12);
}

export function SessionDispatchDialog({
  t,
  open,
  sessions,
  requested,
  busy,
  error,
  onSelect,
  onConfirm,
  onCancel,
  titleKey = 'aiDispatchTitle',
  hintKey = 'aiDispatchHint',
  confirmLabelKey = 'aiDispatchConfirm',
  busyLabelKey = 'aiDispatchSending',
}: Props) {
  const dialogRef = useDialogFocus(open, onCancel);
  if (!open) return null;

  const confirmText = busy ? t(busyLabelKey) : error ? t('aiDispatchRetry') : t(confirmLabelKey);

  return (
    <div
      className="mc-modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <div className="mc-modal mc-session-modal" ref={dialogRef} role="dialog" aria-modal="true" aria-label={t(titleKey)}>
        <div className="mc-modal-head">
          <span>{t(titleKey)}</span>
        </div>
        <div className="mc-modal-body">
          <p className="mc-meta">{t(hintKey)}</p>
          {error ? <div className="mc-notice error" role="alert">{error}</div> : null}
          <div className="mc-session-list" role="radiogroup" aria-label={t('aiDispatchSessions')}>
            {sessions.length === 0 ? <p className="mc-meta">{t('aiDispatchNoSessions')}</p> : null}
            {sessions.map((session) => {
              const active = requested === session.id;
              return (
                <button
                  key={session.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  className={`mc-session-option${active ? ' active' : ''}`}
                  disabled={busy}
                  onClick={() => onSelect(session.id)}
                >
                  <span className="mc-session-option-title">{sessionLabel(session)}</span>
                  <span className="mc-session-option-meta">{session.cwd || session.id}</span>
                </button>
              );
            })}
            <button
              type="button"
              role="radio"
              aria-checked={requested === NEW_SESSION_TARGET}
              className={`mc-session-option mc-session-option-new${requested === NEW_SESSION_TARGET ? ' active' : ''}`}
              disabled={busy}
              onClick={() => onSelect(NEW_SESSION_TARGET)}
            >
              <span className="mc-session-option-title">✦ {t('aiDispatchNewSession')}</span>
            </button>
          </div>
        </div>
        <div className="mc-modal-foot">
          <span />
          <div className="mc-row tight">
            <button type="button" className="mc-btn mc-session-cancel" onClick={onCancel}>{t('aiDispatchCancel')}</button>
            <button
              type="button"
              className="mc-btn primary mc-session-confirm"
              disabled={busy || !requested}
              onClick={onConfirm}
            >
              {confirmText}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
